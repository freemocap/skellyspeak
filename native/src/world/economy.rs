//! Spending with a press: pointing at something on the shop's shelf, and building. Each runs inside
//! the caller's transaction, after earnings have been settled. Whatever is bought or given by saying
//! so is in `deeds`.
use super::{
    PurchaseMode, PurchaseShopItemInput, PurchaseShopItemResult, UpgradeBuildingInput,
    UpgradeBuildingResult, earnings, snapshot, store,
};
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

fn refuse(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::Validation, message)
}

fn require_action(action_id: &str) -> Result<()> {
    if action_id.trim().is_empty() {
        return Err(refuse("A non-empty actionId is required."));
    }
    Ok(())
}

fn afford(db: &Connection, learner: &str, cost: u32) -> Result<()> {
    let balance = earnings::balance(db, learner)?;
    if balance < i64::from(cost) {
        return Err(refuse(format!(
            "Not enough coins: need {cost}, currently have {balance}."
        )));
    }
    Ok(())
}

/// Buys one item from a village's shop by pointing at it, which costs the full price. The lower one
/// is for whoever asks for it in a talk; see `deeds`.
pub fn purchase_shop_item(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: PurchaseShopItemInput,
) -> Result<PurchaseShopItemResult> {
    require_action(&input.action_id)?;
    let learner = store::learner_id(db)?;
    store::village_exists(db, &learner, &input.village_id)?;
    earnings::settle(db, &learner, config)?;
    let policy = config.behavioral_shaping();
    let item = config
        .village_templates()
        .shop_item(&input.item_id)
        .ok_or_else(|| refuse(format!("Unknown shop item '{}'.", input.item_id)))?;
    let (shop_tier, shopkeeper): (u32, Option<String>) = db.query_row(
        "SELECT COALESCE((SELECT MAX(tier) FROM village_buildings WHERE village_id=?1 AND archetype_id='shop'),0),
                (SELECT id FROM village_npcs WHERE village_id=?1 AND role='shopkeeper')",
        [&input.village_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let shopkeeper = shopkeeper
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "This village has no shopkeeper."))?;
    if shop_tier == 0 {
        return Err(refuse("Thorns still have the shop."));
    }
    if shop_tier < item.required_shop_tier {
        return Err(refuse(format!(
            "Upgrade the shop to tier {} to unlock {}.",
            item.required_shop_tier, item.label
        )));
    }
    match input.purchase_mode {
        PurchaseMode::GestureAssisted if policy.shop_pricing.gesture_assisted_allowed => {}
        PurchaseMode::GestureAssisted => {
            return Err(refuse("This shop only sells to people who ask."));
        }
        PurchaseMode::TargetLanguage => return Err(refuse("Ask the shopkeeper for it.")),
        PurchaseMode::RewardDrop | PurchaseMode::Gift => {
            return Err(refuse("The shop does not hand out rewards or gifts."));
        }
    }
    let friendship = policy.shop_pricing.gesture_friendship_bonus;
    let price = item.base_cost;
    afford(db, &learner, price)?;
    let entry = earnings::record(
        db,
        &learner,
        config,
        earnings::Entry {
            village: Some(&input.village_id),
            delta: -i64::from(price),
            reason: "shop_purchase",
            source_kind: "transaction",
            source: &input.action_id,
            details: serde_json::json!({
                "kind": "goods",
                "itemId": item.id,
                "purchaseMode": input.purchase_mode.as_str(),
            }),
        },
    )?
    .ok_or_else(|| {
        AppError::new(
            ErrorCode::Conflict,
            "That purchase action was already recorded.",
        )
    })?;
    db.execute(
        "INSERT INTO village_inventory(id,learner_id,village_id,item_id,quantity,purchase_mode,ledger_entry_id)
         VALUES(?1,?2,?3,?4,1,?5,?6)",
        params![
            Uuid::new_v4().to_string(),
            learner,
            input.village_id,
            item.id,
            input.purchase_mode.as_str(),
            entry,
        ],
    )?;
    earnings::befriend(
        db,
        &learner,
        config,
        &input.village_id,
        &shopkeeper,
        friendship,
    )?;
    store::shopped(db, &learner)?;
    Ok(PurchaseShopItemResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        item_id: item.id.clone(),
        coins_spent: price,
        friendship_gained: friendship,
        purchase_mode: input.purchase_mode,
    })
}

/// Improves a place by one tier. The first one is never for sale: thorns have to let go of it.
pub fn upgrade_building(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: UpgradeBuildingInput,
) -> Result<UpgradeBuildingResult> {
    require_action(&input.action_id)?;
    let learner = store::learner_id(db)?;
    store::village_exists(db, &learner, &input.village_id)?;
    earnings::settle(db, &learner, config)?;
    let (archetype_id, tier): (String, u32) = db
        .query_row(
            "SELECT archetype_id,tier FROM village_buildings WHERE village_id=?1 AND slot_id=?2",
            params![input.village_id, input.slot_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That building could not be found."))?;
    let archetype = config
        .village_templates()
        .archetype(&archetype_id)
        .ok_or_else(|| {
            AppError::new(
                ErrorCode::Storage,
                format!("Unknown location archetype '{archetype_id}'."),
            )
        })?;
    if tier == 0 {
        return Err(refuse("Thorns still have that place."));
    }
    let next = archetype
        .tiers
        .iter()
        .find(|candidate| candidate.tier == tier + 1)
        .ok_or_else(|| {
            refuse(format!(
                "{} is already at its highest tier.",
                archetype.label
            ))
        })?;
    let cost = next.upgrade_cost;
    afford(db, &learner, cost)?;
    if cost > 0 {
        earnings::record(
            db,
            &learner,
            config,
            earnings::Entry {
                village: Some(&input.village_id),
                delta: -i64::from(cost),
                reason: "building_upgrade",
                source_kind: "upgrade",
                source: &input.action_id,
                details: serde_json::json!({
                    "slotId": input.slot_id,
                    "archetypeId": archetype_id,
                    "fromTier": tier,
                    "toTier": next.tier,
                }),
            },
        )?
        .ok_or_else(|| {
            AppError::new(
                ErrorCode::Conflict,
                "That upgrade action was already recorded.",
            )
        })?;
    }
    db.execute(
        "UPDATE village_buildings
         SET tier=?1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE village_id=?2 AND slot_id=?3",
        params![next.tier, input.village_id, input.slot_id],
    )?;
    Ok(UpgradeBuildingResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        slot_id: input.slot_id,
        new_tier: next.tier,
        coins_spent: cost,
    })
}
