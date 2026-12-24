//! Spending: shop purchases, gifts and building upgrades. Each runs inside the
//! caller's transaction, after earnings have been settled.
use super::{
    GiveItemInput, GiveItemResult, PurchaseMode, PurchaseShopItemInput, PurchaseShopItemResult,
    UpgradeBuildingInput, UpgradeBuildingResult, earnings, snapshot, store, villagers,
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

/// Buys one item from a village's shop. Pointing at it costs the full price; the
/// language price uses up one understood turn with the shopkeeper, which is also
/// what the ledger records as the reason the lower price applied.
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
    if shop_tier < item.required_shop_tier {
        return Err(refuse(format!(
            "Upgrade the shop to tier {} to unlock {}.",
            item.required_shop_tier, item.label
        )));
    }
    let (source_kind, source, friendship) = match input.purchase_mode {
        PurchaseMode::TargetLanguage => (
            "turn",
            earnings::unspent_turn(db, &learner, &shopkeeper)?
                .ok_or_else(|| refuse("Ask the shopkeeper for it first."))?,
            policy.shop_pricing.target_language_friendship_bonus,
        ),
        PurchaseMode::GestureAssisted if policy.shop_pricing.gesture_assisted_allowed => (
            "transaction",
            input.action_id.clone(),
            policy.shop_pricing.gesture_friendship_bonus,
        ),
        PurchaseMode::GestureAssisted => {
            return Err(refuse("This shop only sells to people who ask."));
        }
        PurchaseMode::RewardDrop | PurchaseMode::Gift => {
            return Err(refuse("The shop does not hand out rewards or gifts."));
        }
    };
    let via_language = input.purchase_mode == PurchaseMode::TargetLanguage;
    let price = policy.effective_shop_price(item.base_cost, via_language);
    afford(db, &learner, price)?;
    let repeated: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM currency_ledger
         WHERE learner_id=?1 AND reason='shop_purchase' AND json_extract(metadata_json,'$.actionId')=?2)",
        params![learner, input.action_id],
        |r| r.get(0),
    )?;
    let entry = if repeated {
        None
    } else {
        earnings::record(
            db,
            &learner,
            config,
            earnings::Entry {
                village: &input.village_id,
                delta: -i64::from(price),
                reason: "shop_purchase",
                source_kind,
                source: &source,
                details: serde_json::json!({
                    "actionId": input.action_id,
                    "itemId": item.id,
                    "purchaseMode": input.purchase_mode.as_str(),
                    "baseCost": item.base_cost,
                    "effectiveCost": price,
                }),
            },
        )?
    }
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
    earnings::grow_town(
        db,
        config,
        &input.village_id,
        policy.growth.town_xp_per_purchase,
    )?;
    let built_before = upgrade_discount(db, &learner, config)? == 0;
    store::advance_onboarding(
        db,
        &learner,
        &[
            "visit_welcome_center",
            "greet_neighbor",
            "visit_shop_and_buy",
        ],
        if built_before {
            "completed"
        } else {
            "complete_first_upgrade"
        },
    )?;
    Ok(PurchaseShopItemResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        item_id: item.id.clone(),
        coins_spent: price,
        discount_saved: item.base_cost - price,
        friendship_gained: friendship,
        purchase_mode: input.purchase_mode,
    })
}

/// Hands an item from the bag to a villager. It leaves the bag for good; the
/// ledger keeps the record of having bought it.
pub fn give_item(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: GiveItemInput,
) -> Result<GiveItemResult> {
    let learner = store::learner_id(db)?;
    store::village_exists(db, &learner, &input.village_id)?;
    earnings::settle(db, &learner, config)?;
    let lives_here: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM village_npcs WHERE id=?1 AND village_id=?2)",
        params![input.npc_id, input.village_id],
        |r| r.get(0),
    )?;
    if !lives_here {
        return Err(AppError::new(
            ErrorCode::NotFound,
            "That villager could not be found.",
        ));
    }
    let item_id: String = db
        .query_row(
            "SELECT item_id FROM village_inventory WHERE id=?1 AND learner_id=?2",
            params![input.inventory_id, learner],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That item is no longer in your bag."))?;
    let item = config
        .village_templates()
        .shop_item(&item_id)
        .ok_or_else(|| {
            AppError::new(
                ErrorCode::Storage,
                format!("Unknown shop item '{item_id}'."),
            )
        })?;
    if db.execute(
        "DELETE FROM village_inventory WHERE id=?1 AND quantity=1",
        [&input.inventory_id],
    )? == 0
    {
        db.execute(
            "UPDATE village_inventory SET quantity=quantity-1 WHERE id=?1",
            [&input.inventory_id],
        )?;
    }
    let new_heart = earnings::befriend(
        db,
        &learner,
        config,
        &input.village_id,
        &input.npc_id,
        item.npc_gift_bonus,
    )?;
    Ok(GiveItemResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        npc_id: input.npc_id,
        item_id,
        friendship_gained: item.npc_gift_bonus,
        new_heart,
    })
}

/// What the welcome takes off the learner's next upgrade: only their first one.
pub(super) fn upgrade_discount(db: &Connection, learner: &str, config: &Registry) -> Result<u32> {
    let onboarding = &config.behavioral_shaping().onboarding;
    let upgraded_before: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM currency_ledger WHERE learner_id=?1 AND reason='building_upgrade')",
        [learner],
        |r| r.get(0),
    )?;
    Ok(if upgraded_before || !onboarding.scripted_arrival_enabled {
        0
    } else {
        onboarding.first_upgrade_discount_coins
    })
}

/// Improves a building by one tier. Building on an empty plot also moves in the
/// villager who belongs there.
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
    let (archetype_id, tier, town_level): (String, u32, u32) = db
        .query_row(
            "SELECT b.archetype_id,b.tier,v.town_level
             FROM village_buildings b JOIN villages v ON v.id=b.village_id
             WHERE b.village_id=?1 AND b.slot_id=?2",
            params![input.village_id, input.slot_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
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
    if tier == 0 && town_level < archetype.unlock_town_level {
        return Err(refuse(format!(
            "Reach town level {} to unlock {}.",
            archetype.unlock_town_level, archetype.label
        )));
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
    let discount = upgrade_discount(db, &learner, config)?.min(next.upgrade_cost);
    let cost = next.upgrade_cost - discount;
    afford(db, &learner, cost)?;
    if cost > 0 {
        earnings::record(
            db,
            &learner,
            config,
            earnings::Entry {
                village: &input.village_id,
                delta: -i64::from(cost),
                reason: "building_upgrade",
                source_kind: "upgrade",
                source: &input.action_id,
                details: serde_json::json!({
                    "slotId": input.slot_id,
                    "archetypeId": archetype_id,
                    "fromTier": tier,
                    "toTier": next.tier,
                    "baseCost": next.upgrade_cost,
                    "firstUpgradeDiscount": discount,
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
    earnings::grow_town(
        db,
        config,
        &input.village_id,
        config.behavioral_shaping().growth.town_xp_per_upgrade,
    )?;
    store::advance_onboarding(db, &learner, &["complete_first_upgrade"], "completed")?;
    let arrived = villagers::settle_in(db, &learner, config)?;
    Ok(UpgradeBuildingResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        slot_id: input.slot_id,
        new_tier: next.tier,
        coins_spent: cost,
        first_upgrade_discount: discount,
        arrived,
    })
}
