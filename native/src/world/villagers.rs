//! The people of a village: who has moved in, what they are called, and the
//! ordinary conversation partner behind each of them.
use super::here::Here;
use super::scenes::Telling;
use super::{OpenNpcConversationResult, guests, pace, snapshot, visits};
use crate::configuration::{
    Registry, SPEECH_VOICE,
    world::{LocationRole, VillageTemplate},
    world_look::{PersonLook, Resident, WorldPaint},
};
use crate::conversations::direction::{ConversationDirection, TimeReference, TopicChoice};
use crate::learning::learner::pacing::record::Spot;
use crate::model::{
    AppError, Difficulty, ErrorCode, HelpAmount, PersonaDetails, PracticeSettings, Preferences,
    Result,
};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

/// The longest title a conversation can be renamed or archived under.
const CONVERSATION_TITLE_MAX: usize = 100;

struct Village {
    id: String,
    region_id: String,
    template_id: String,
    name: String,
    language_id: String,
    variety_id: String,
    globe_lat: f64,
    globe_lon: f64,
    seed: u32,
}

fn villages(db: &Connection, learner: &str) -> Result<Vec<Village>> {
    Ok(db
        .prepare(
            "SELECT id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,seed
             FROM villages WHERE learner_id=?1 AND archived=0
             ORDER BY created_at ASC, rowid ASC",
        )?
        .query_map([learner], |r| {
            Ok(Village {
                id: r.get(0)?,
                region_id: r.get(1)?,
                template_id: r.get(2)?,
                name: r.get(3)?,
                language_id: r.get(4)?,
                variety_id: r.get(5)?,
                globe_lat: r.get(6)?,
                globe_lon: r.get(7)?,
                seed: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

/// All open `(language_id, variety_id)` pairs a villager or café guest can converse in, derived
/// purely from bundled configuration (`tongues.yaml`, `world-regions.yaml`, and language tags).
/// Always puts the village's own `(village_language, village_variety)` first.
pub(super) fn spoken_languages(
    config: &Registry,
    village_language: &str,
    village_variety: &str,
    lat: f64,
    lon: f64,
    icon: Option<&str>,
    guest_region: Option<&str>,
) -> Vec<(String, String)> {
    let mut out = vec![(village_language.to_owned(), village_variety.to_owned())];
    let mut seen = std::collections::BTreeSet::new();
    seen.insert(village_language.to_owned());

    if let Some(region_id) = guest_region {
        if let Some(region) = config.world_regions().region(region_id)
            && config.world_regions().open(&region.default_language)
            && seen.insert(region.default_language.clone())
        {
            out.push((
                region.default_language.clone(),
                region.default_variety.clone(),
            ));
        }
        return out;
    }

    if icon == Some("pole") || lat < -89.5 {
        for lang in &config.world_regions().open_languages {
            if seen.insert(lang.clone()) {
                let variety = super::overland::choose_variety(config, lang, lat, lon);
                out.push((lang.clone(), variety));
            }
        }
        return out;
    }

    for tongue in config.tongues().heard_at(lat, lon) {
        if let Some(lang) =
            super::board::translators::tongue_code_to_language_id(config, &tongue.code)
            && config.world_regions().open(lang)
            && seen.insert(lang.to_owned())
        {
            let variety = super::overland::choose_variety(config, lang, lat, lon);
            out.push((lang.to_owned(), variety));
        }
    }
    out
}

pub(super) fn missing_content(kind: &str, id: &str) -> AppError {
    AppError::new(
        ErrorCode::Storage,
        format!("The bundled content no longer includes {kind} '{id}'."),
    )
}

/// Who plays this role in this village (for authored `world-regions.yaml` regions and fallbacks).
fn resident<'a>(
    config: &'a Registry,
    village: &Village,
    template_npc_id: &str,
) -> Result<&'a Resident> {
    config
        .world_regions()
        .resident(
            &village.region_id,
            &village.language_id,
            &village.variety_id,
            template_npc_id,
        )
        .ok_or_else(|| missing_content("anyone to play", template_npc_id))
}

struct CastMember {
    name: String,
    romanized_name: String,
    voice: String,
    look_json: String,
}

/// Deterministic 32-bit mixing step for overland cast shuffling and outfit variation.
fn mix_u32(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}

/// Varies an overland resident's outfit deterministically from `(seed, slot_index)` while keeping
/// role-appropriate aprons so villagers across overland places look like distinct individuals.
fn overland_look(
    base: &PersonLook,
    template_npc_id: &str,
    seed: u32,
    slot_index: usize,
) -> PersonLook {
    const TOPS: &[WorldPaint] = &[
        WorldPaint::Ochre,
        WorldPaint::Rose,
        WorldPaint::Sky,
        WorldPaint::Mint,
        WorldPaint::Cobalt,
        WorldPaint::Red,
        WorldPaint::Orange,
        WorldPaint::Gold,
        WorldPaint::Leaf,
        WorldPaint::Teal,
        WorldPaint::Indigo,
        WorldPaint::Violet,
        WorldPaint::Cream,
        WorldPaint::White,
    ];
    const BOTTOMS: &[WorldPaint] = &[
        WorldPaint::Charcoal,
        WorldPaint::Indigo,
        WorldPaint::Cobalt,
        WorldPaint::Wood,
        WorldPaint::Teak,
        WorldPaint::Cream,
        WorldPaint::Black,
        WorldPaint::Slate,
    ];
    let h1 = mix_u32(
        seed ^ ((slot_index as u32)
            .wrapping_add(1)
            .wrapping_mul(0x9e37_79b9)),
    );
    let h2 = mix_u32(h1.wrapping_add(0x517c_c1b7));
    let top = TOPS[(h1 as usize) % TOPS.len()];
    let mut bottom = BOTTOMS[(h2 as usize) % BOTTOMS.len()];
    if bottom == top {
        bottom = BOTTOMS[((h2 as usize) + 1) % BOTTOMS.len()];
    }
    let mut look = base.clone();
    look.top = top;
    look.bottom = bottom;
    look.apron = if matches!(template_npc_id, "shopkeeper" | "barista") {
        base.apron.or(Some(WorldPaint::Cream))
    } else {
        None
    };
    look
}

/// Chooses the resident for each slot of a village. Authored `world-regions.yaml` regions keep
/// their exact regional residents; overland places (`places.yaml` / `places-by-chance.yaml`)
/// deterministically draw across all residents who speak the village's language while avoiding
/// repeating names (and especially same-role names like the town square greeter) already active
/// in the learner's other villages.
/// Whoever has been talked with keeps their name (`known`, by who they are there), and nobody else in
/// the village gets it.
fn cast_for_village(
    config: &Registry,
    village: &Village,
    template: &VillageTemplate,
    known: &std::collections::BTreeMap<String, String>,
    used_world: &std::collections::HashMap<(String, String), usize>,
    used_slot: &std::collections::HashMap<(String, String, String), usize>,
) -> Result<Vec<CastMember>> {
    if config.world_regions().region(&village.region_id).is_some() {
        return template
            .starter_npcs
            .iter()
            .map(|npc| {
                let person = resident(config, village, &npc.id)?;
                Ok(CastMember {
                    name: person.name.clone(),
                    romanized_name: String::new(),
                    voice: String::new(),
                    look_json: String::new(),
                })
            })
            .collect();
    }

    let mut pool: Vec<&Resident> = Vec::new();
    let mut seen_names = std::collections::BTreeSet::new();
    for region in &config.world_regions().regions {
        if region.default_language != village.language_id {
            continue;
        }
        for person in &region.residents {
            if seen_names.insert(person.name.as_str()) {
                pool.push(person);
            }
        }
    }
    if pool.is_empty() {
        return template
            .starter_npcs
            .iter()
            .map(|npc| {
                let person = resident(config, village, &npc.id)?;
                Ok(CastMember {
                    name: person.name.clone(),
                    romanized_name: person.romanized_name.clone().unwrap_or_default(),
                    voice: person.voice.clone().unwrap_or_default(),
                    look_json: serde_json::to_string(&person.look)?,
                })
            })
            .collect();
    }

    let seed = if village.seed > 0 {
        village.seed
    } else {
        super::overland::place_seed(&village.region_id)
    };
    let mut order: Vec<usize> = (0..pool.len()).collect();
    let mut state = mix_u32(seed);
    for i in (1..order.len()).rev() {
        state = mix_u32(state.wrapping_add(i as u32));
        let j = (state as usize) % (i + 1);
        order.swap(i, j);
    }
    let mut rank = vec![0usize; pool.len()];
    for (pos, &pool_idx) in order.iter().enumerate() {
        rank[pool_idx] = pos;
    }

    let mut chosen_here: std::collections::BTreeSet<String> = known.values().cloned().collect();
    template
        .starter_npcs
        .iter()
        .enumerate()
        .map(|(slot_index, npc)| {
            let person = if let Some(locked_name) = known.get(&npc.id) {
                pool.iter()
                    .copied()
                    .find(|p| p.name == *locked_name)
                    .unwrap_or(pool[order[slot_index % order.len()]])
            } else {
                // Prefer residents not already in this village, least used in this exact role
                // across other villages, then least used overall in this language, then seeded rank.
                let picked = pool
                    .iter()
                    .enumerate()
                    .filter(|(_, p)| !chosen_here.contains(&p.name))
                    .min_by_key(|(idx, p)| {
                        let slot_hits = used_slot
                            .get(&(village.language_id.clone(), npc.id.clone(), p.name.clone()))
                            .copied()
                            .unwrap_or(0);
                        let world_hits = used_world
                            .get(&(village.language_id.clone(), p.name.clone()))
                            .copied()
                            .unwrap_or(0);
                        (slot_hits, world_hits, rank[*idx])
                    })
                    .map(|(_, p)| *p)
                    .unwrap_or(pool[order[slot_index % order.len()]]);
                chosen_here.insert(picked.name.clone());
                picked
            };
            let look = overland_look(&person.look, &npc.id, seed, slot_index);
            Ok(CastMember {
                name: person.name.clone(),
                romanized_name: person.romanized_name.clone().unwrap_or_default(),
                voice: person.voice.clone().unwrap_or_default(),
                look_json: serde_json::to_string(&look)?,
            })
        })
        .collect()
}
/// Lays out every place the village's layout has, puts everybody where they belong, and keeps
/// people nobody has talked with in step with the authored content. A conversation fixes who
/// they are. Only the welcome center starts out open; whoever belongs elsewhere is stuck there
/// until the thorns let go.
pub(super) fn settle_in(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    use std::collections::HashMap;
    let mut used_world: HashMap<(String, String), usize> = HashMap::new();
    let mut used_slot: HashMap<(String, String, String), usize> = HashMap::new();
    for village in villages(db, learner)? {
        let template = config
            .village_templates()
            .template(&village.template_id)
            .ok_or_else(|| missing_content("village layout", &village.template_id))?;
        // Most of the time everything stands and everybody is there, and then nothing is written.
        let mut slot_archetypes: HashMap<String, String> = db
            .prepare("SELECT slot_id, archetype_id FROM village_buildings WHERE village_id=?1")?
            .query_map([&village.id], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        for slot in &template.layout_slots {
            if slot_archetypes.contains_key(&slot.slot_id) {
                continue;
            }
            let place = config.village_templates().archetype(&slot.archetype_id);
            let open = place.is_some_and(|place| place.role.stands_open());
            db.execute(
                "INSERT INTO village_buildings(village_id,slot_id,archetype_id,tier)
                 VALUES(?1,?2,?3,?4) ON CONFLICT(village_id,slot_id) DO NOTHING",
                params![village.id, slot.slot_id, slot.archetype_id, u32::from(open)],
            )?;
            slot_archetypes.insert(slot.slot_id.clone(), slot.archetype_id.clone());
        }
        struct ExistingNpc {
            role: String,
            display_name: String,
            personality_seed: String,
            look_json: String,
            voice: String,
            romanized_name: String,
            locked: bool,
        }
        let existing_npcs: HashMap<String, ExistingNpc> = db
            .prepare(
                "SELECT template_npc_id,role,display_name,personality_seed,look_json,voice,romanized_name,
                        EXISTS(
                          SELECT 1 FROM conversations c
                          WHERE (c.contact_id=village_npcs.contact_id
                                 OR c.contact_id IN (SELECT nc.contact_id FROM village_npc_contacts nc WHERE nc.npc_id=village_npcs.id))
                            AND (EXISTS(SELECT 1 FROM turns WHERE conversation_id=c.id)
                              OR EXISTS(SELECT 1 FROM conversation_openings WHERE conversation_id=c.id)))
                 FROM village_npcs WHERE village_id=?1",
            )?
            .query_map([&village.id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    ExistingNpc {
                        role: r.get(1)?,
                        display_name: r.get(2)?,
                        personality_seed: r.get(3)?,
                        look_json: r.get(4)?,
                        voice: r.get(5)?,
                        romanized_name: r.get(6)?,
                        locked: r.get(7)?,
                    },
                ))
            })?
            .collect::<rusqlite::Result<HashMap<_, _>>>()?;
        let known: std::collections::BTreeMap<String, String> = existing_npcs
            .iter()
            .filter(|(_, npc)| npc.locked)
            .map(|(id, npc)| (id.clone(), npc.display_name.clone()))
            .collect();
        let cast = cast_for_village(config, &village, template, &known, &used_world, &used_slot)?;
        for (npc, member) in template.starter_npcs.iter().zip(cast.iter()) {
            let expected_archetype = template
                .layout_slots
                .iter()
                .find(|s| s.slot_id == npc.slot_id)
                .map(|s| s.archetype_id.as_str());
            // Match the slot that actually holds this villager's building archetype; empty `lot`
            // slots wait until the learner constructs a building on them.
            let target_slot =
                if slot_archetypes.get(&npc.slot_id).map(String::as_str) == expected_archetype {
                    Some(npc.slot_id.as_str())
                } else {
                    expected_archetype.and_then(|arch| {
                        slot_archetypes
                            .iter()
                            .find(|(_, a)| a.as_str() == arch)
                            .map(|(slot_id, _)| slot_id.as_str())
                    })
                };
            let Some(actual_slot) = target_slot else {
                continue;
            };
            if slot_archetypes.get(actual_slot).map(String::as_str) == Some("lot") {
                continue;
            }
            let assigned_name = existing_npcs
                .get(&npc.id)
                .filter(|e| e.locked)
                .map_or_else(|| member.name.clone(), |e| e.display_name.clone());
            *used_world
                .entry((village.language_id.clone(), assigned_name.clone()))
                .or_insert(0) += 1;
            *used_slot
                .entry((village.language_id.clone(), npc.id.clone(), assigned_name))
                .or_insert(0) += 1;
            let villager = config
                .village_templates()
                .villager(&npc.id)
                .ok_or_else(|| missing_content("villager role", &npc.id))?;
            if let Some(existing) = existing_npcs.get(&npc.id) {
                if existing.locked
                    || (existing.role == villager.role
                        && existing.display_name == member.name
                        && existing.personality_seed == npc.personality_seed
                        && existing.look_json == member.look_json
                        && existing.voice == member.voice
                        && existing.romanized_name == member.romanized_name)
                {
                    continue;
                }
                db.execute(
                    "UPDATE village_npcs
                     SET role=?1,display_name=?2,personality_seed=?3,look_json=?4,voice=?5,romanized_name=?6
                     WHERE village_id=?7 AND template_npc_id=?8
                       AND (role<>?1 OR display_name<>?2 OR personality_seed<>?3
                            OR look_json<>?4 OR voice<>?5 OR romanized_name<>?6)
                       AND NOT EXISTS(
                         SELECT 1 FROM conversations c
                         WHERE (c.contact_id=village_npcs.contact_id
                                OR c.contact_id IN (SELECT nc.contact_id FROM village_npc_contacts nc WHERE nc.npc_id=village_npcs.id))
                           AND (EXISTS(SELECT 1 FROM turns WHERE conversation_id=c.id)
                             OR EXISTS(SELECT 1 FROM conversation_openings WHERE conversation_id=c.id)))",
                    params![
                        villager.role,
                        member.name,
                        npc.personality_seed,
                        member.look_json,
                        member.voice,
                        member.romanized_name,
                        village.id,
                        npc.id,
                    ],
                )?;
                continue;
            }
            let id = Uuid::new_v4().to_string();
            db.execute(
                "INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed,look_json,voice,romanized_name)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(village_id,template_npc_id) DO NOTHING",
                params![
                    id,
                    village.id,
                    actual_slot,
                    npc.id,
                    villager.role,
                    member.name,
                    npc.personality_seed,
                    member.look_json,
                    member.voice,
                    member.romanized_name,
                ],
            )?;
        }
    }
    Ok(())
}

pub(super) fn preferences(db: &Connection, learner: &str) -> Result<Preferences> {
    let raw: String = db.query_row(
        "SELECT preferences FROM learner WHERE id=?1",
        [learner],
        |r| r.get(0),
    )?;
    Ok(serde_json::from_str(&raw)?)
}

/// The settings of the conversation last held in a language.
fn practice(db: &Connection, language: &str) -> Result<Option<PracticeSettings>> {
    let raw: Option<String> = db
        .query_row(
            "SELECT s.settings FROM conversations c
             JOIN conversation_settings s ON s.conversation_id=c.id
             WHERE c.language_id=?1 ORDER BY c.last_used DESC,c.id LIMIT 1",
            [language],
            |r| r.get(0),
        )
        .optional()?;
    raw.map(|raw| Ok(serde_json::from_str(&raw)?)).transpose()
}

/// Whether the learner has said anything in a language yet.
fn has_spoken(db: &Connection, language: &str) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM messages m JOIN conversations c ON c.id=m.conversation_id
         WHERE c.language_id=?1 AND m.role='user')",
        [language],
        |r| r.get(0),
    )?)
}

/// How the learner practises a language now: the way they last did, so meeting somebody
/// new does not start them over. The very first conversation starts from zero, whoever it
/// is with. Setup leaves an empty chat behind, so having one says nothing: a newcomer has
/// not spoken and has not chosen a level either. Until something has been said, the words
/// stand by themselves; each kind of help with them is one press away.
fn usual(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
) -> Result<PracticeSettings> {
    let defaults = config.preference_defaults(language, &preferences(db, learner)?)?;
    let last = practice(db, language)?;
    let spoken = has_spoken(db, language)?;
    let newcomer = !spoken
        && last
            .as_ref()
            .is_none_or(|last| last.difficulty == defaults.difficulty);
    let mut usual = match last {
        Some(last) => PracticeSettings {
            explanation_language: defaults.explanation_language,
            explanation_variety_id: defaults.explanation_variety_id,
            speech_voice: defaults.speech_voice,
            ..last
        },
        None => defaults,
    };
    if newcomer {
        usual.difficulty = Difficulty::AbsoluteZero;
        usual.composing_help = HelpAmount::Generous;
    }
    if !spoken {
        usual.translation = false;
        usual.pronunciation = false;
        usual.romanization = false;
    }
    Ok(usual)
}

/// The level the learner last had a chat at in a language, whoever it was with. It is where they begin as long
/// as nothing has been counted; see `pace`.
pub(super) fn set_before(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
) -> Result<Difficulty> {
    Ok(usual(db, config, learner, language)?.difficulty)
}

/// How a new visit is set up.
fn settings(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language_id: &str,
    variety_id: &str,
    voice: &str,
    scene: &str,
) -> Result<PracticeSettings> {
    let mut settings = usual(db, config, learner, language_id)?;
    settings.speech_voice = voice.to_owned();
    settings.variety_id = variety_id.to_owned();
    settings.direction = direction(scene);
    config.validate_settings(language_id, &settings)?;
    Ok(settings)
}

/// Who the villager is to a conversation, whatever is going on at the moment.
#[allow(clippy::too_many_arguments)]
fn details(
    config: &Registry,
    village: &Village,
    target_language: &str,
    here: &Here,
    home: &str,
    template_npc_id: &str,
    name: &str,
    personality: &str,
    stored_romanized_name: &str,
) -> Result<PersonaDetails> {
    let villager = config
        .village_templates()
        .villager(template_npc_id)
        .ok_or_else(|| missing_content("villager role", template_npc_id))?;
    let resident = resident(config, village, template_npc_id)?;
    let raw_romanized = if !stored_romanized_name.is_empty() {
        Some(stored_romanized_name.to_owned())
    } else {
        resident
            .romanized_name
            .clone()
            .filter(|_| resident.name == name)
    };
    let target_romanized = config.language(target_language)?.romanization.is_some();
    let latin = raw_romanized.as_deref().unwrap_or(name);
    let (persona_name, romanized_name) = if target_romanized {
        (name.to_owned(), Some(latin.to_owned()))
    } else {
        (latin.to_owned(), None)
    };
    let (location, background, interests, custom_occupation) =
        if let Some(region) = config.world_regions().region(&village.region_id) {
            let location = if village.name == region.label {
                region.label.clone()
            } else {
                format!("{}, {}", village.name, region.label)
            };
            let background = format!("Lives among {}.", lower_first(&region.architecture_seed));
            let interests = region
                .local_flavor_tags
                .iter()
                .map(|tag| tag.replace('_', " "))
                .collect();
            (location, background, interests, None)
        } else if here.kind == "flag" {
            let traveler = here
                .wild_slots
                .get(home)
                .and_then(|wid| config.wild_catalog().get(wid));
            let location = if village.name == "Wilderness" {
                "a wilderness clearing".to_owned()
            } else {
                village.name.clone()
            };
            let background = match traveler {
                Some(t) => format!(
                    "A traveler out in the wilderness, {}. Nearby: {}.",
                    t.who, t.seen
                ),
                None => "A traveler out in the wilderness.".to_owned(),
            };
            (
                location,
                background,
                Vec::new(),
                Some("Traveler".to_owned()),
            )
        } else if let Some(place) = super::overland::resolve_place(config, &village.region_id) {
            let known_for = here
                .flavor
                .as_ref()
                .map(|f| f.known_for.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or(place.known_for.as_str());
            let display_place = if matches!(village.name.as_str(), "Village" | "Sight") {
                if here.kind == "sight" {
                    "a local landmark"
                } else {
                    "a small local village"
                }
            } else {
                village.name.as_str()
            };
            let background = if known_for.is_empty() {
                format!("Lives near {display_place}.")
            } else {
                format!(
                    "Lives near {display_place}, known for {}.",
                    lower_first(known_for)
                )
            };
            let custom_occupation = (here.kind == "sight")
                .then(|| "Often at this place, for a reason of their own".to_owned());
            (
                display_place.to_owned(),
                background,
                Vec::new(),
                custom_occupation,
            )
        } else {
            return Err(missing_content("region", &village.region_id));
        };
    // Somebody whom a place is known for is somebody else, whoever it is that tells about them.
    let occupation = custom_occupation.unwrap_or_else(|| villager.occupation.clone());
    Ok(PersonaDetails {
        name: persona_name,
        romanized_name,
        age: None,
        location,
        occupation,
        background,
        // Each visit brings its own scene.
        current_situation: String::new(),
        interests,
        opinions: vec![],
        interesting_facts: vec![],
        favorite_books: vec![],
        favorite_movies: vec![],
        manner: personality.to_owned(),
        quirks: vec![],
        vibe: villager.vibe.clone(),
    })
}

fn lower_first(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_lowercase().collect::<String>() + letters.as_str()
    })
}

/// Fills in what a scene of `local-stories.yaml` says about this place and nowhere else.
fn local(here: &Here, scene: &str) -> String {
    let flavor = here.flavor.as_ref();
    let sent = here.sent.as_ref();
    scene
        .replace("{known}", flavor.map_or("", |flavor| &flavor.known_for))
        .replace("{who}", flavor.map_or("", |flavor| &flavor.who))
        .replace("{by}", sent.map_or("", |sent| &sent.by))
        .replace("{from}", sent.map_or("", |sent| &sent.from))
        .replace("{tie}", sent.map_or("", |sent| &sent.tie))
}

fn direction(scene: &str) -> ConversationDirection {
    ConversationDirection {
        topic: Some(TopicChoice::Custom {
            text: scene.to_owned(),
        }),
        time_reference: TimeReference::Any,
        use_persona_details: true,
    }
}

/// Who it is with and where, and from the second visit on, which one it is.
fn title(name: &str, village: &str, earlier: u32) -> String {
    let which = match earlier {
        0 => String::new(),
        _ => format!(" ({})", earlier + 1),
    };
    let place = CONVERSATION_TITLE_MAX.saturating_sub(which.chars().count());
    let mut title: String = format!("{name} · {village}").chars().take(place).collect();
    title.push_str(&which);
    title
}

/// Walks up to a villager. A visit that is not over carries on; otherwise a new one
/// begins, with the partner the villager has always been. Until something has been said
/// the scene keeps following the village: a shop that has grown since the last look
/// mentions its new stock. Either way it is held where the learner stands in what is spoken
/// here, or from now on at the level they ask for. `inside` is where the learner is: in the villager's room, where they
/// talk about what is in there, or outside. Whoever has nothing to talk about there is talked with
/// at the other place.
pub fn open_npc_conversation(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    village_id: &str,
    npc_id: &str,
    inside: bool,
    difficulty: Option<Difficulty>,
) -> Result<OpenNpcConversationResult> {
    open_npc_conversation_with_options(
        db, session_id, config, village_id, npc_id, inside, difficulty, false, None,
    )
}

/// Like `open_npc_conversation`, with an optional `restart` flag that archives any open visit
/// (preserving all turns, evidence, and earned awards) and begins a fresh conversation, and an
/// optional `language_id` to converse in one of the villager's or guest's spoken languages.
#[allow(clippy::too_many_arguments)]
pub fn open_npc_conversation_with_options(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    village_id: &str,
    npc_id: &str,
    inside: bool,
    difficulty: Option<Difficulty>,
    restart: bool,
    language_id: Option<&str>,
) -> Result<OpenNpcConversationResult> {
    let learner = super::store::learner_id(db)?;
    settle_in(db, &learner, config)?;
    let village = villages(db, &learner)?
        .into_iter()
        .find(|village| village.id == village_id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That village could not be found."))?;
    let mut here = Here::look(db, config, village_id)?;
    guests::meet(db, config, &here, npc_id)?;
    let (
        template_npc_id,
        role,
        name,
        personality,
        home,
        primary_contact,
        stored_voice,
        stored_romanized,
    ): (
        String,
        String,
        String,
        String,
        String,
        Option<String>,
        String,
        String,
    ) = db
        .query_row(
            "SELECT template_npc_id,role,display_name,personality_seed,slot_id,
                    (SELECT id FROM contacts WHERE id=village_npcs.contact_id AND archived=0),
                    voice,romanized_name
             FROM village_npcs WHERE id=?1 AND village_id=?2",
            params![npc_id, village_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That villager could not be found."))?;
    let guest = here.guest(&template_npc_id).cloned();
    let spoken = spoken_languages(
        config,
        &village.language_id,
        &village.variety_id,
        village.globe_lat,
        village.globe_lon,
        here.icon.as_deref(),
        guest.as_ref().map(|g| g.region.as_str()),
    );
    let (target_language, target_variety) =
        match language_id.map(str::trim).filter(|s| !s.is_empty()) {
            Some(asked) => {
                if !config.world_regions().open(asked) {
                    return Err(AppError::new(
                        ErrorCode::Validation,
                        "That language is not open for villages yet.",
                    ));
                }
                spoken
                    .iter()
                    .find(|(lang, _)| lang == asked)
                    .cloned()
                    .ok_or_else(|| {
                        AppError::new(
                            ErrorCode::Validation,
                            "That villager does not speak that language.",
                        )
                    })?
            }
            None => (village.language_id.clone(), village.variety_id.clone()),
        };
    here.set_language(&target_language, &target_variety);

    let details = match &guest {
        Some(guest) => {
            let language = config.language(&target_language)?;
            guest.details(config, language.romanization.is_some())?
        }
        None => details(
            config,
            &village,
            &target_language,
            &here,
            &home,
            &template_npc_id,
            &name,
            &personality,
            &stored_romanized,
        )?,
    };
    let voice = if !stored_voice.is_empty() {
        stored_voice.as_str()
    } else if guest.is_some() {
        SPEECH_VOICE
    } else {
        resident(config, &village, &template_npc_id)?
            .voice
            .as_deref()
            .unwrap_or(SPEECH_VOICE)
    };

    let existing_for_lang: Option<String> = db
        .query_row(
            "SELECT c.id FROM village_npc_contacts nc
             JOIN contacts c ON c.id=nc.contact_id AND c.archived=0
             WHERE nc.npc_id=?1 AND nc.language_id=?2",
            params![npc_id, target_language],
            |r| r.get(0),
        )
        .optional()?;
    let fallback_contact = if existing_for_lang.is_none() && target_language == village.language_id
    {
        primary_contact.as_ref().and_then(|cid| {
            let matches: bool = db
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM contacts c JOIN personas p ON p.id=c.persona_id WHERE c.id=?1 AND p.language_id=?2)",
                    params![cid, target_language],
                    |r| r.get(0),
                )
                .unwrap_or(false);
            matches.then(|| cid.clone())
        })
    } else {
        None
    };

    let contact_id = match existing_for_lang.or(fallback_contact) {
        Some(contact) => {
            db.execute(
                "INSERT INTO village_npc_contacts(npc_id, language_id, contact_id)
                 VALUES(?1,?2,?3) ON CONFLICT(npc_id, language_id) DO UPDATE SET contact_id=excluded.contact_id",
                params![npc_id, target_language, contact],
            )?;
            one_job(db, &contact, &details.occupation)?;
            contact
        }
        None => {
            let (_, contact) = crate::storage::store::create_persona(
                db,
                config,
                &learner,
                &target_language,
                details.clone(),
            )?;
            db.execute(
                "INSERT INTO village_npc_contacts(npc_id, language_id, contact_id)
                 VALUES(?1,?2,?3) ON CONFLICT(npc_id, language_id) DO UPDATE SET contact_id=excluded.contact_id",
                params![npc_id, target_language, contact],
            )?;
            if target_language == village.language_id || primary_contact.is_none() {
                db.execute(
                    "UPDATE village_npcs SET contact_id=?1 WHERE id=?2",
                    params![contact, npc_id],
                )?;
            }
            contact
        }
    };
    let who = visits::Who {
        role: &role,
        id: &template_npc_id,
        home: &home,
    };
    let mut visits = visits::recorded(db, config, &here, &contact_id, who)?;
    if restart {
        let mut archived_any = false;
        for visit in &visits {
            if visit.open {
                db.execute(
                    "UPDATE conversations SET archived=1 WHERE id=?1",
                    [&visit.conversation],
                )?;
                archived_any = true;
            }
        }
        if archived_any {
            visits = visits::recorded(db, config, &here, &contact_id, who)?;
        }
    }
    let telling = Telling::new(config, &here, &template_npc_id, &home, &visits)?;
    let playing = telling.next_anywhere(inside)?;
    let inside = playing.inside;
    let current = telling.current(inside);
    let earlier = visits::had(&visits, current.map(|visit| visit.conversation.as_str()));
    let shop = here
        .places
        .iter()
        .find(|place| place.role == LocationRole::Shop)
        .map_or(0, |place| place.tier);
    let policy = config.behavioral_shaping();
    let scene_place = if here.kind == "flag" && village.name == "Wilderness" {
        "this wilderness clearing"
    } else if here.kind == "sight" && village.name == "Sight" {
        "this landmark"
    } else if matches!(village.name.as_str(), "Village" | "Sight") {
        "this village"
    } else {
        village.name.as_str()
    };
    let scene = playing.scene.told(
        config.village_templates(),
        config.phrasebook(),
        scene_place,
        shop,
        |price| policy.effective_shop_price(price, true),
    );
    let scene = local(&here, &scene);
    let scene = guest
        .as_ref()
        .map_or_else(|| scene.clone(), |guest| guest.fill(&scene));
    let title = title(&details.name, &village.name, earlier);
    let spot = Spot {
        learner: &learner,
        language: &target_language,
        variety: &target_variety,
    };
    if let Some(level) = difficulty {
        pace::steer(db, config, spot, &pace::Steer::Stay { level })?;
    }
    let (conversation_id, started) = match current {
        Some(visit) => {
            if !visit.started && earlier == 0 {
                update_partner(db, config, &target_language, &contact_id, &details)?;
            }
            let level = pace::now(db, config, spot, Some(&visit.conversation))?.level;
            update_visit(db, &target_variety, visit, &title, &scene, voice, level)?;
            (visit.conversation.clone(), visit.started)
        }
        None => {
            let settings = PracticeSettings {
                difficulty: pace::at_first(db, config, spot)?.level,
                ..settings(
                    db,
                    config,
                    &learner,
                    &target_language,
                    &target_variety,
                    voice,
                    &scene,
                )?
            };
            let conversation = crate::storage::store::create_conversation(
                db,
                &contact_id,
                &target_language,
                &title,
                &settings,
            )?;
            pace::begin(db, config, spot, &conversation)?;
            (conversation, false)
        }
    };
    if !started {
        visits::settle_on(db, &conversation_id, &playing.scene.id, inside)?;
    }
    db.execute(
        "UPDATE village_npcs SET last_visited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        [npc_id],
    )?;
    super::store::activate_village(db, &learner, config, village_id)?;
    Ok(OpenNpcConversationResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        conversation_id,
        contact_id,
        npc_id: npc_id.to_string(),
        language_id: target_language,
        variety_id: target_variety,
        inside,
        started,
    })
}

fn update_partner(
    db: &Connection,
    config: &Registry,
    language_id: &str,
    contact: &str,
    details: &PersonaDetails,
) -> Result<()> {
    crate::partners::persona::validate_for_language(details, &config.language(language_id)?)?;
    db.execute(
        "UPDATE personas SET details=?1,revision=revision+1
         WHERE id=(SELECT persona_id FROM contacts WHERE id=?2) AND details<>?1",
        params![serde_json::to_string(details)?, contact],
    )?;
    Ok(())
}

/// Whoever runs a welcome center used to be given the job of somebody whom the place is known for as well, with their own
/// in brackets behind it. People who have been talked with keep who they are, so theirs is put right here. What the
/// learner has written about somebody stays.
fn one_job(db: &Connection, contact: &str, occupation: &str) -> Result<()> {
    let behind = format!(" ({})", lower_first(occupation));
    db.execute(
        "UPDATE personas SET details=json_set(details,'$.occupation',?1),revision=revision+1
         WHERE id=(SELECT persona_id FROM contacts WHERE id=?2)
           AND substr(json_extract(details,'$.occupation'),-length(?3))=?3",
        params![occupation, contact, behind],
    )?;
    Ok(())
}

/// Walking up to somebody again. What a visit is about is settled by its first words;
/// until then it follows the authored content. Its people go on speaking the way their
/// village does, whichever variety has been chosen for the open chat in the meantime, and
/// a level reached with somebody else is not lost by coming back to them.
fn update_visit(
    db: &Connection,
    variety_id: &str,
    visit: &visits::Recorded,
    title: &str,
    scene: &str,
    voice: &str,
    difficulty: Difficulty,
) -> Result<()> {
    let raw: String = db.query_row(
        "SELECT settings FROM conversation_settings WHERE conversation_id=?1",
        [&visit.conversation],
        |r| r.get(0),
    )?;
    let mut settings: PracticeSettings = serde_json::from_str(&raw)?;
    settings.variety_id = variety_id.to_owned();
    settings.speech_voice = voice.to_owned();
    settings.difficulty = difficulty;
    if !visit.started {
        settings.direction = direction(scene);
        db.execute(
            "UPDATE conversations SET title=?1,revision=revision+1 WHERE id=?2 AND title<>?1",
            params![title, visit.conversation],
        )?;
    }
    db.execute(
        "UPDATE conversation_settings SET settings=?1,revision=revision+1
         WHERE conversation_id=?2 AND settings<>?1",
        params![serde_json::to_string(&settings)?, visit.conversation],
    )?;
    Ok(())
}

#[cfg(test)]
mod cast_dedup_tests {
    use crate::storage::store::Store;
    use crate::world::overland::{EnterPlaceInput, enter_place};
    use std::collections::BTreeSet;

    #[test]
    fn consecutive_overland_villages_avoid_repeating_villager_and_plaza_names() {
        let dir = tempfile::tempdir().unwrap();
        let workspace = Store::open(&dir.path().join("dedup.sqlite3")).unwrap();
        let places: Vec<String> = workspace
            .config
            .place_dossiers()
            .dossiers
            .iter()
            .filter(|d| {
                d.language_id == "spanish"
                    && workspace
                        .config
                        .world_regions()
                        .region(&d.place_id)
                        .is_none()
            })
            .take(3)
            .map(|d| d.place_id.clone())
            .collect();
        assert!(places.len() >= 3);

        let mut entered = Vec::new();
        let mut last_snap = None;
        for place_id in &places {
            let res = enter_place(
                &workspace.connection,
                &workspace.session_id,
                &workspace.config,
                EnterPlaceInput {
                    place_id: place_id.clone(),
                    language_id: None,
                    variety_id: None,
                    template_id: None,
                    name: None,
                    land: None,
                    coastal: None,
                    high: None,
                    sea_dx: None,
                    sea_dy: None,
                    sea_near: None,
                    sea_around: None,
                    river: None,
                },
            )
            .unwrap();
            entered.push(res.village_id);
            last_snap = Some(res.snapshot);
        }

        let snap = last_snap.unwrap();
        let names_of = |vid: &str| -> Vec<(String, String)> {
            snap.villages
                .iter()
                .find(|v| v.id == vid)
                .unwrap()
                .npcs
                .iter()
                .map(|n| (n.template_npc_id.clone(), n.display_name.clone()))
                .collect()
        };

        let first = names_of(&entered[0]);
        let second = names_of(&entered[1]);
        let third = names_of(&entered[2]);
        let set1: BTreeSet<&str> = first.iter().map(|(_, n)| n.as_str()).collect();
        let set2: BTreeSet<&str> = second.iter().map(|(_, n)| n.as_str()).collect();
        assert!(
            set1.is_disjoint(&set2),
            "First two Spanish overland villages should not repeat names: {first:?} vs {second:?}"
        );

        let plaza_names: BTreeSet<&str> = [&first, &second, &third]
            .iter()
            .filter_map(|cast| {
                cast.iter()
                    .find(|(role, _)| role == "greeter-neighbor")
                    .map(|(_, n)| n.as_str())
            })
            .collect();
        assert_eq!(
            plaza_names.len(),
            3,
            "Three consecutive villages must have three distinct town-square greeters: {plaza_names:?}"
        );
    }
}
