//! What the learner does by saying it: handing over something from the bag, asking for something in
//! the shop and taking it, ordering in the café, taking leave. That is found out as soon as a message
//! is sent (`hearing`), so that whoever answers knows. It comes true with their answer, so that they
//! are the one to say so.
use super::here::Here;
use super::{earnings, store, visits};
use crate::configuration::{Registry, world::LocationRole};
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DeedKind {
    /// They are leaving.
    Goodbye,
    /// Something from the bag changes hands.
    Gift,
    /// They speak of something in the bag. Whoever hears it asks whether it is for them.
    Offer,
    /// They would like something from the shop, and are told what it costs.
    Request,
    /// They take it.
    Purchase,
    /// They order something in the café, and there it stands.
    Order,
    /// It cannot be done.
    Refused,
}

impl DeedKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Goodbye => "goodbye",
            Self::Gift => "gift",
            Self::Offer => "offer",
            Self::Request => "request",
            Self::Purchase => "purchase",
            Self::Order => "order",
            Self::Refused => "refused",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        [
            Self::Goodbye,
            Self::Gift,
            Self::Offer,
            Self::Request,
            Self::Purchase,
            Self::Order,
            Self::Refused,
        ]
        .into_iter()
        .find(|kind| kind.as_str() == raw)
    }
}

/// Why something cannot be done.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Refusal {
    /// It does not fit through the thorns.
    Thorns,
    /// There is none in the bag.
    EmptyHanded,
    /// It costs more than there is.
    Short,
}

/// One thing that a message does.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Deed {
    pub kind: DeedKind,
    /// A shop item, or the phrase for what the café serves. Nothing for a goodbye.
    pub item: String,
    pub price: u32,
    /// The words that did it.
    pub words: String,
    /// Known only until whoever answers has been told.
    pub refusal: Option<Refusal>,
}

impl Deed {
    pub fn new(kind: DeedKind, item: &str, price: u32, words: &str) -> Self {
        Self {
            kind,
            item: item.to_owned(),
            price,
            words: words.to_owned(),
            refusal: None,
        }
    }

    pub fn refused(why: Refusal, item: &str, price: u32, words: &str) -> Self {
        Self {
            refusal: Some(why),
            ..Self::new(DeedKind::Refused, item, price, words)
        }
    }

    /// Whoever answers has that to say first, and what they were about to say can wait.
    pub fn takes_over(&self) -> bool {
        !matches!(self.kind, DeedKind::Purchase | DeedKind::Order)
    }
}

/// Something that can be had from somebody by asking for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Ware {
    /// A shop item, or the phrase for what the café serves.
    pub id: String,
    pub price: u32,
    /// It is drunk or eaten there and then. Everything else goes into the bag.
    pub served: bool,
}

/// What somebody sells, as far as their place has got. Asking for it is what makes it cheaper than
/// pointing at the shelf.
pub(super) fn wares(config: &Registry, here: &Here, villager: &str, home: &str) -> Vec<Ware> {
    let templates = config.village_templates();
    let tier = here.place(home).map_or(0, |place| place.tier);
    match templates.sells(villager).filter(|_| tier > 0) {
        Some(LocationRole::Shop) => templates
            .shop_items
            .iter()
            .filter(|item| item.required_shop_tier <= tier)
            .map(|item| Ware {
                id: item.id.clone(),
                price: config
                    .behavioral_shaping()
                    .effective_shop_price(item.base_cost, true),
                served: false,
            })
            .collect(),
        Some(_) => templates
            .menu
            .iter()
            .map(|item| Ware {
                id: item.phrase.clone(),
                price: item.price,
                served: true,
            })
            .collect(),
        None => Vec::new(),
    }
}

/// What the learner has with them, one entry for each kind of thing. What the message `replaced`
/// has handed over already counts, since the new one is said in its place.
pub(super) fn bag(db: &Connection, learner: &str, replaced: Option<&str>) -> Result<Vec<String>> {
    Ok(db
        .prepare(
            "SELECT item_id FROM village_inventory WHERE learner_id=?1
             UNION SELECT item_id FROM village_deeds WHERE turn_id=?2 AND kind='gift' AND done_at IS NOT NULL",
        )?
        .query_map(params![learner, replaced], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Option<Deed>> {
    let raw: String = r.get("kind")?;
    let Some(kind) = DeedKind::parse(&raw) else {
        return Ok(None);
    };
    Ok(Some(Deed {
        kind,
        item: r.get("item_id")?,
        price: r.get("price")?,
        words: r.get("words")?,
        refusal: None,
    }))
}

/// What one message does.
pub(super) fn of(db: &Connection, turn: &str) -> Result<Vec<Deed>> {
    let deeds = db
        .prepare(
            "SELECT kind,item_id,price,words FROM village_deeds WHERE turn_id=?1 ORDER BY sequence",
        )?
        .query_map([turn], row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(deeds.into_iter().flatten().collect())
}

/// Keeps what a message does along with it. What the message it `replaces` has done already is not
/// done again.
pub(super) fn remember(
    db: &Connection,
    contact: &str,
    conversation: &str,
    turn: &str,
    replaces: Option<&str>,
    deeds: &[Deed],
) -> Result<()> {
    for deed in deeds {
        db.execute(
            "INSERT INTO village_deeds(learner_id,village_id,npc_id,conversation_id,turn_id,kind,item_id,price,words,done_at)
             SELECT v.learner_id,v.id,n.id,?2,?3,?4,?5,?6,?7,
                    (SELECT done_at FROM village_deeds WHERE turn_id=?8 AND kind=?4 AND item_id=?5)
             FROM village_npcs n JOIN villages v ON v.id=n.village_id
             WHERE n.id=COALESCE(
                 (SELECT nc.npc_id FROM village_npc_contacts nc WHERE nc.contact_id=?1),
                 (SELECT vn.id FROM village_npcs vn WHERE vn.contact_id=?1)
             )
             ON CONFLICT(turn_id,kind,item_id) DO NOTHING",
            params![
                contact,
                conversation,
                turn,
                deed.kind.as_str(),
                deed.item,
                deed.price,
                deed.words,
                replaces
            ],
        )?;
    }
    Ok(())
}

struct Waiting {
    sequence: i64,
    village: String,
    npc: String,
    conversation: String,
    turn: String,
    deed: Deed,
}

/// Lets everything come true that has been answered.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let waiting = db
        .prepare(&format!(
            "SELECT d.sequence,d.village_id,d.npc_id,d.conversation_id,d.turn_id,d.kind,d.item_id,d.price,d.words
             FROM village_deeds d JOIN turns t ON t.id=d.turn_id AND {}
             WHERE d.learner_id=?1 AND d.done_at IS NULL ORDER BY d.sequence",
            visits::ANSWERED
        ))?
        .query_map([learner], |r| {
            let Some(deed) = row(r)? else { return Ok(None) };
            Ok(Some(Waiting {
                sequence: r.get(0)?,
                village: r.get(1)?,
                npc: r.get(2)?,
                conversation: r.get(3)?,
                turn: r.get(4)?,
                deed,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for waiting in waiting.into_iter().flatten() {
        // Something else may have used up the coins or the present in the meantime.
        let done = match waiting.deed.kind {
            DeedKind::Goodbye => take_leave(db, learner, config, &waiting)?,
            DeedKind::Gift => hand_over(db, learner, config, &waiting)?,
            DeedKind::Purchase | DeedKind::Order => sell(db, learner, config, &waiting)?,
            DeedKind::Offer | DeedKind::Request | DeedKind::Refused => true,
        };
        db.execute(
            "UPDATE village_deeds SET kind=?2,done_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE sequence=?1",
            params![
                waiting.sequence,
                if done { waiting.deed.kind } else { DeedKind::Refused }.as_str()
            ],
        )?;
    }
    Ok(())
}

/// Whoever says goodbye themselves gets something for it, once for a visit that was one.
fn take_leave(db: &Connection, learner: &str, config: &Registry, at: &Waiting) -> Result<bool> {
    let policy = config.behavioral_shaping();
    let coins = policy.economy_rewards.coins_per_goodbye;
    let replies: u32 = db.query_row(
        &format!(
            "SELECT COUNT(*) FROM turns t WHERE t.conversation_id=?1 AND {}",
            visits::ANSWERED
        ),
        [&at.conversation],
        |r| r.get(0),
    )?;
    if coins > 0 && replies > policy.visits.goodbye_after {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: Some(&at.village),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("goodbye:{}", at.conversation),
                details: serde_json::json!({ "kind": "goodbye", "npcId": at.npc }),
            },
        )?;
    }
    Ok(true)
}

fn hand_over(db: &Connection, learner: &str, config: &Registry, at: &Waiting) -> Result<bool> {
    let item = &at.deed.item;
    let held: Option<(String, u32)> = db
        .query_row(
            "SELECT id,quantity FROM village_inventory WHERE learner_id=?1 AND item_id=?2
             ORDER BY acquired_at,rowid LIMIT 1",
            params![learner, item],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (Some((held, quantity)), Some(good)) = (held, config.village_templates().shop_item(item))
    else {
        return Ok(false);
    };
    if quantity > 1 {
        db.execute(
            "UPDATE village_inventory SET quantity=quantity-1 WHERE id=?1",
            [held],
        )?;
    } else {
        db.execute("DELETE FROM village_inventory WHERE id=?1", [held])?;
    }
    earnings::befriend(
        db,
        learner,
        config,
        &at.village,
        &at.npc,
        good.npc_gift_bonus,
    )?;
    let coins = config.behavioral_shaping().economy_rewards.coins_per_gift;
    if coins > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: Some(&at.village),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("gift:{}:{item}", at.turn),
                details: serde_json::json!({ "kind": "gift", "npcId": at.npc, "itemId": item }),
            },
        )?;
    }
    Ok(true)
}

fn sell(db: &Connection, learner: &str, config: &Registry, at: &Waiting) -> Result<bool> {
    let Deed {
        kind, item, price, ..
    } = &at.deed;
    if earnings::balance(db, learner)? < i64::from(*price) {
        return Ok(false);
    }
    let bought = *kind == DeedKind::Purchase;
    let entry = if *price == 0 {
        None
    } else {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: Some(&at.village),
                delta: -i64::from(*price),
                reason: "shop_purchase",
                source_kind: "transaction",
                source: &format!("{}:{item}", at.turn),
                details: serde_json::json!({
                    "kind": if bought { "goods" } else { "served" },
                    "npcId": at.npc, "itemId": item, "purchaseMode": "target_language",
                }),
            },
        )?
    };
    if !bought {
        return Ok(true);
    }
    db.execute(
        "INSERT INTO village_inventory(id,learner_id,village_id,item_id,quantity,purchase_mode,ledger_entry_id)
         VALUES(?1,?2,?3,?4,1,'target_language',?5)",
        params![Uuid::new_v4().to_string(), learner, at.village, item, entry],
    )?;
    let policy = config.behavioral_shaping();
    earnings::befriend(
        db,
        learner,
        config,
        &at.village,
        &at.npc,
        policy.shop_pricing.target_language_friendship_bonus,
    )?;
    store::shopped(db, learner)?;
    Ok(true)
}

/// Something the learner did, for the screen.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DeedView {
    pub sequence: u32,
    pub village_id: String,
    pub npc_id: String,
    pub conversation_id: String,
    /// The message that did it.
    pub turn_id: String,
    pub kind: DeedKind,
    /// A shop item, or the phrase for what the café serves; empty for a goodbye.
    pub item_id: String,
    pub price: u32,
    /// The words that did it, as the learner put them.
    pub words: String,
}

const RECENT: u32 = 40;

/// The last things that came true, newest first.
pub(super) fn recent(db: &Connection, learner: &str) -> Result<Vec<DeedView>> {
    db.prepare(
        "SELECT sequence,village_id,npc_id,conversation_id,kind,item_id,price,words,turn_id FROM village_deeds
         WHERE learner_id=?1 AND done_at IS NOT NULL ORDER BY sequence DESC LIMIT ?2",
    )?
    .query_map(params![learner, RECENT], |r| {
        Ok((
            r.get::<_, String>(4)?,
            DeedView {
                sequence: r.get(0)?,
                village_id: r.get(1)?,
                npc_id: r.get(2)?,
                conversation_id: r.get(3)?,
                turn_id: r.get(8)?,
                kind: DeedKind::Refused,
                item_id: r.get(5)?,
                price: r.get(6)?,
                words: r.get(7)?,
            },
        ))
    })?
    .map(|found| {
        let (raw, view) = found?;
        let kind = DeedKind::parse(&raw).ok_or_else(|| {
            AppError::new(ErrorCode::Storage, format!("Unknown kind of deed '{raw}'."))
        })?;
        Ok(DeedView { kind, ..view })
    })
    .collect()
}
