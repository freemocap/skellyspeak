//! Deterministic RimWorld-style Board Storyteller (0 extra LLM calls).
//!
//! Reads the current SkellyNet topology (connected roads, Babel Borders, undersea cables),
//! real trapped neighbors (`StuckNeighborLead`), and learner-upvoted open threads to emit
//! varied, high-signal post sparks (capping "Skelly visited me" posts to at most 1 per wave)
//! and Storyteller-steered reply arcs.
use super::BoardThreadView;
use super::cadence::EligibleAuthor;
use super::games::{self, Happening};
use super::living::{RESCUE_LEAD_COINS, StuckNeighborLead, VISIT_LEAD_COINS};
use super::network::SkellyNetSnapshot;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SparkDirective {
    pub author_npc_id: String,
    pub beat: String,
    pub guidance: String,
    #[serde(default)]
    pub context_kind: String,
    #[serde(default)]
    pub context_label: String,
    #[serde(default)]
    pub lead_kind: String,
    #[serde(default)]
    pub lead_village_id: Option<String>,
    #[serde(default)]
    pub lead_place_id: Option<String>,
    #[serde(default)]
    pub lead_npc_name: String,
    #[serde(default)]
    pub lead_reward_coins: u32,
    /// What it tells of, where that has really happened.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub story: Option<Story>,
}

/// Something out of the games, as whoever writes about it is given it.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Story {
    pub happened: Vec<String>,
    /// Words that were hard there, in the language of the town. Meeting them again somewhere else is what makes them stay.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub words: Vec<String>,
    /// Its line in the ledger, which is done with once somebody has written about it.
    #[serde(skip)]
    pub news_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplyDirective {
    pub author_npc_id: String,
    pub thread_id: String,
    /// `None` targets the root post; `Some(id)` targets a specific reply in the tree.
    pub parent_reply_id: Option<String>,
    pub target_author_name: String,
    pub stance: String,
    pub guidance: String,
}

#[derive(Debug, Clone, Default)]
pub struct StorytellerPlan {
    pub sparks: Vec<SparkDirective>,
    pub reply_arcs: Vec<ReplyDirective>,
}

const ANTI_SYCOPHANCY_STANCES: &[(&str, &str)] = &[
    (
        "tease_back",
        "Playfully push back or tease the speaker's claim using a concrete detail from your own day, craft, or village.",
    ),
    (
        "compare_skelly",
        "Jump in with your own funny observation or rumor about Skelly that complicates or confirms what they said.",
    ),
    (
        "wild_theory",
        "Offer an amusingly stubborn local theory or side-take that invites another neighbor to contradict you.",
    ),
    (
        "take_sides",
        "Pick a clear side in the dispute and explain why using one concrete dish, habit, or neighborhood quirk.",
    ),
    (
        "curious_followup",
        "Ask one sharp, grounded follow-up question aimed at the speaker or Skelly to keep the debate going.",
    ),
];

/// How whoever writes about it goes about it. What a neighbor would really say of it is short: what happened, and then one
/// thing of their own, or something that they would like to know.
fn story_guidance(happening: &Happening, author: &str, lives_there: bool) -> String {
    let nth = happening.nth;
    let ask = |round: usize| format!("ask the neighbors {}", happening.question(round));
    let next = "what you are going to do there yourself the next time".to_owned();
    // What somebody wants in a café belongs to it. A word from the gym or the garden can be anything, and belongs into
    // somebody's own day.
    let (has_words, any_words) = (!happening.hard().is_empty(), happening.game() != "cafe");
    let turn = if has_words && any_words && nth % 3 != 2 {
        "what you were doing yourself at that time".to_owned()
    } else if lives_there && !happening.is_new() {
        match nth % 3 {
            0 => "what you had or did there yourself that day".to_owned(),
            1 => next,
            _ => ask(nth / 3),
        }
    } else if nth.is_multiple_of(2) {
        ask(nth / 2)
    } else {
        next
    };
    let body = if happening.runs_it(author) {
        "This is your own place, and you run it. Say that people can come in again, and one thing that they can have or do there today.".to_owned()
    } else {
        format!("First what happened, and then {turn}.")
    };
    let town = if lives_there {
        "It was in your own town, so do not name it."
    } else {
        "You have heard of it from a neighboring town, so name that town."
    };
    let words = match (has_words, any_words) {
        (true, true) if nth % 3 != 2 => {
            " In that last sentence use the one of story.words that fits best into what somebody does or has around them, word \
for word. Leave the others out, and do not point it out."
        }
        (true, false) => {
            " Where one of story.words fits into what you say about yourself, use it there word for word, and never more than \
one. Do not point it out."
        }
        _ => "",
    };
    format!(
        "Mention what is in story.happened the way one does over the fence: plainly, in everyday words, as a grown-up tells another. \
{body} {town} Skelly is a name, so write it as one. The title is a few plain words that name who or what this is about, as in a \
note to a friend. Judge nothing: no praise, no thanks, no advice, nothing about speed, records or how well it went. Say nothing \
about Skelly that is not in story.happened, and leave out sights and specialties of the place.{words}"
    )
}

/// What is written about, by whom, and whether they live there.
struct Telling<'a> {
    author: usize,
    happening: &'a Happening,
    lives_there: bool,
}

/// Whoever was there comes first, then somebody of the same town, and last somebody from a town that a road leads to from
/// there and where the same is spoken. Of several things that have happened it is the newest.
fn who_tells<'a>(
    games: &'a [Happening],
    authors: &[EligibleAuthor],
    linked: &dyn Fn(&str, &str) -> bool,
) -> Option<Telling<'a>> {
    let near = |author: &EligibleAuthor, one: &Happening| {
        if one.knows_it_best(&author.npc_id) {
            Some(0)
        } else if author.village_id == one.village {
            Some(1)
        } else {
            let heard =
                author.language_id == one.language && linked(&author.village_id, &one.village);
            heard.then_some(2)
        }
    };
    let all = games.iter().enumerate().flat_map(|(nth, happening)| {
        let authors = authors.iter().enumerate();
        authors.filter_map(move |(author, who)| Some((near(who, happening)?, nth, author)))
    });
    let (_, nth, author) = all.min()?;
    Some(Telling {
        author,
        happening: &games[nth],
        lives_there: authors[author].village_id == games[nth].village,
    })
}

/// Plans post sparks and threaded reply arcs purely in Rust from graph topology, trapped neighbors,
/// Skelly's real recent words/deeds, anti-repetition memory, and same-wave NPC-to-NPC banter.
/// `gift_offer` is `Some((item_id, item_label))` when a super-limited 1/day neighbor gift is eligible.
#[allow(clippy::too_many_arguments)]
pub fn plan_wave(
    network: &SkellyNetSnapshot,
    post_authors: &[EligibleAuthor],
    reply_authors: &[EligibleAuthor],
    open_threads: &[BoardThreadView],
    news_lines: &[String],
    skelly_dossier: &[String],
    stuck_leads: &[StuckNeighborLead],
    games: &[Happening],
    gift_offer: Option<(String, String)>,
    reply_budget: usize,
    day: i64,
) -> StorytellerPlan {
    let mut sparks = Vec::new();
    let node_by_vid: BTreeMap<&str, _> = network
        .nodes
        .iter()
        .map(|n| (n.village_id.as_str(), n))
        .collect();

    let mut border_villages: BTreeMap<&str, (String, String, String)> = BTreeMap::new();
    let mut cable_villages: BTreeMap<&str, (String, String, String)> = BTreeMap::new();
    let mut road_neighbors: BTreeMap<&str, Vec<(String, String, String)>> = BTreeMap::new();

    for e in &network.edges {
        let info = |vid: &str| {
            node_by_vid
                .get(vid)
                .map(|n| (n.village_id.clone(), n.place_id.clone(), n.name.clone()))
                .unwrap_or_else(|| (vid.to_owned(), vid.to_owned(), String::new()))
        };
        let a = info(&e.village_a);
        let b = info(&e.village_b);
        match e.kind.as_str() {
            "border" => {
                border_villages.insert(e.village_a.as_str(), b.clone());
                border_villages.insert(e.village_b.as_str(), a.clone());
            }
            "cable" => {
                cable_villages.insert(e.village_a.as_str(), b.clone());
                cable_villages.insert(e.village_b.as_str(), a.clone());
            }
            "road" | "bridge" => {
                road_neighbors
                    .entry(e.village_a.as_str())
                    .or_default()
                    .push(b.clone());
                road_neighbors
                    .entry(e.village_b.as_str())
                    .or_default()
                    .push(a.clone());
            }
            _ => {}
        }
    }

    // Track recently used context_kinds and already-posted rescues so waves never repeat the same beat.
    let recent_kinds: BTreeSet<&str> = open_threads
        .iter()
        .take(3)
        .map(|t| t.context_kind.as_str())
        .filter(|k| !k.is_empty())
        .collect();
    let active_rescue_names: BTreeSet<&str> = open_threads
        .iter()
        .filter(|t| t.lead_kind == "rescue" && !t.lead_resolved)
        .map(|t| t.lead_npc_name.as_str())
        .collect();

    let has_cable_news = news_lines
        .iter()
        .any(|l| l.to_ascii_lowercase().contains("cable"));
    let has_skelly_material =
        !skelly_dossier.is_empty() || post_authors.iter().any(|a| !a.recent_talk.is_empty());

    let mut used_skelly_watch = false;
    let mut used_rescue_lead = false;
    let mut used_gift = gift_offer;
    let mut used_beats: BTreeSet<&'static str> = BTreeSet::new();

    let linked = |one: &str, other: &str| {
        let neighbors = road_neighbors.get(one);
        neighbors.is_some_and(|neighbors| neighbors.iter().any(|(village, ..)| village == other))
    };
    let telling = who_tells(games, post_authors, &linked);
    let rotation_seed = usize::try_from(day.max(0)).unwrap_or(0) + open_threads.len();

    for (idx, author) in post_authors.iter().enumerate() {
        if let Some(Telling {
            happening,
            lives_there,
            ..
        }) = telling.as_ref().filter(|telling| telling.author == idx)
        {
            sparks.push(SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: if happening.is_new() {
                    "open_now"
                } else {
                    "what_happened"
                }
                .to_owned(),
                guidance: story_guidance(happening, &author.npc_id, *lives_there),
                context_kind: happening.game().to_owned(),
                context_label: happening.town().to_owned(),
                lead_kind: String::new(),
                lead_village_id: None,
                lead_place_id: None,
                lead_npc_name: String::new(),
                lead_reward_coins: 0,
                story: Some(Story {
                    happened: happening.told_to(&author.npc_id, *lives_there),
                    words: happening.hard(),
                    news_id: happening.id.clone(),
                }),
            });
            continue;
        }

        // Only offer a rescue plea for a stuck neighbor who doesn't already have an open rescue thread!
        let matching_rescue = (!used_rescue_lead && !recent_kinds.contains("rescue"))
            .then(|| {
                stuck_leads.iter().find(|l| {
                    l.language_id == author.language_id
                        && l.npc_name != author.name
                        && !active_rescue_names.contains(l.npc_name.as_str())
                })
            })
            .flatten();

        let spark = if has_cable_news
            && !used_beats.contains("cable")
            && let Some((vid, pid, across)) = cable_villages.get(author.village_id.as_str())
        {
            used_beats.insert("cable");
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "cable_landfall".to_owned(),
                guidance: format!(
                    "React to the new SkellyNet sea cable linking {} to {across}; welcome or playfully challenge them using a concrete local dish or quirk.",
                    author.village_name
                ),
                context_kind: "cable".to_owned(),
                context_label: format!("{} ↔ {across}", author.village_name),
                lead_kind: "visit".to_owned(),
                lead_village_id: Some(vid.clone()),
                lead_place_id: Some(pid.clone()),
                lead_npc_name: across.clone(),
                lead_reward_coins: VISIT_LEAD_COINS,
                story: None,
            }
        } else if !used_skelly_watch
            && has_skelly_material
            && (idx == 0 || !author.recent_talk.is_empty())
        {
            // Moltbook's #1 hook: neighbors comparing notes, speculating, or playfully teasing about Skelly's actual words/deeds!
            used_skelly_watch = true;
            used_beats.insert("skelly");
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "skelly_watch".to_owned(),
                guidance: "Talk about Skelly using a SPECIFIC concrete detail from skellyDossier or recentTalkWithSkelly — what Skelly actually said, bought, gifted, or did. Be observant, funny, or mildly bewildered ('Wait, did Skelly also tell you...?'), never sycophantic praise. End with a question or theory so neighbors chime in.".to_owned(),
                context_kind: "skelly".to_owned(),
                context_label: "Skelly watch".to_owned(),
                lead_kind: String::new(),
                lead_village_id: None,
                lead_place_id: None,
                lead_npc_name: String::new(),
                lead_reward_coins: 0,
                story: None,
            }
        } else if idx > 0
            && let Some((item_id, item_label)) = used_gift.take()
        {
            // Super-limited (1/day max) villager-generated item drop!
            used_beats.insert("gift");
            let place_id = node_by_vid
                .get(author.village_id.as_str())
                .map(|n| n.place_id.clone())
                .unwrap_or_else(|| author.region_id.clone());
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "neighbor_gift".to_owned(),
                guidance: format!(
                    "You made or ended up with one extra {item_label} at your place in {} and left it by the notice board for Skelly or a neighbor to claim. Tell a short, witty 1-2 sentence story about why you have an extra one.",
                    author.village_name
                ),
                context_kind: "gift".to_owned(),
                context_label: item_label,
                lead_kind: "gift".to_owned(),
                lead_village_id: Some(author.village_id.clone()),
                lead_place_id: Some(place_id),
                lead_npc_name: item_id,
                lead_reward_coins: 0,
                story: None,
            }
        } else if let Some(lead) = matching_rescue {
            used_rescue_lead = true;
            used_beats.insert("rescue");
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "rescue_call".to_owned(),
                guidance: format!(
                    "Post a sharp, neighborly plea: {} ({}) in {} is still stuck behind the brambles. Add one funny detail about what they are missing and ask if Skelly or anyone can drop by.",
                    lead.npc_name, lead.role, lead.village_name
                ),
                context_kind: "rescue".to_owned(),
                context_label: format!("Help {}", lead.npc_name),
                lead_kind: "rescue".to_owned(),
                lead_village_id: Some(lead.village_id.clone()),
                lead_place_id: Some(lead.place_id.clone()),
                lead_npc_name: lead.npc_name.clone(),
                lead_reward_coins: RESCUE_LEAD_COINS,
                story: None,
            }
        } else {
            // Rotate across varied Moltbook-style social beats so consecutive waves feel genuinely different!
            let has_road = road_neighbors
                .get(author.village_id.as_str())
                .is_some_and(|n| !n.is_empty());
            let has_border = border_villages.contains_key(author.village_id.as_str());
            let cycle = [
                "hot_take",
                "world_mystery",
                "ask_neighbors",
                "rivalry",
                "border",
            ];
            let mut chosen = "hot_take";
            for offset in 0..cycle.len() {
                let candidate = cycle[(rotation_seed + idx + offset) % cycle.len()];
                if used_beats.contains(candidate) {
                    continue;
                }
                if candidate == "rivalry" && !has_road {
                    continue;
                }
                if candidate == "border" && !has_border {
                    continue;
                }
                if recent_kinds.contains(candidate) && offset < 3 {
                    continue;
                }
                chosen = candidate;
                break;
            }
            used_beats.insert(chosen);
            match chosen {
                "rivalry" => {
                    let neighbors = &road_neighbors[author.village_id.as_str()];
                    let (vid, pid, rival) =
                        &neighbors[(rotation_seed + idx) % neighbors.len()];
                    SparkDirective {
                        author_npc_id: author.npc_id.clone(),
                        beat: "cross_town_rivalry".to_owned(),
                        guidance: format!(
                            "Start a funny, specific rivalry post comparing {} against {rival} over a concrete food, habit, or neighborhood brag so people from both towns argue in the replies.",
                            author.village_name
                        ),
                        context_kind: "rivalry".to_owned(),
                        context_label: format!("{} ↔ {rival}", author.village_name),
                        lead_kind: "rivalry".to_owned(),
                        lead_village_id: Some(vid.clone()),
                        lead_place_id: Some(pid.clone()),
                        lead_npc_name: rival.clone(),
                        lead_reward_coins: VISIT_LEAD_COINS,
                        story: None,
                    }
                }
                "border" => {
                    let (_, _, across) = &border_villages[author.village_id.as_str()];
                    SparkDirective {
                        author_npc_id: author.npc_id.clone(),
                        beat: "border_curiosity".to_owned(),
                        guidance: format!(
                            "You caught strange untranslated notices coming across the Babel Border from {across}. Speculate humorously about what those neighbors are arguing about and ask if Skelly or a translator can bridge it."
                        ),
                        context_kind: "border".to_owned(),
                        context_label: format!("{} ⚡ {across}", author.village_name),
                        lead_kind: String::new(),
                        lead_village_id: None,
                        lead_place_id: None,
                        lead_npc_name: String::new(),
                        lead_reward_coins: 0,
                        story: None,
                    }
                }
                "world_mystery" => SparkDirective {
                    author_npc_id: author.npc_id.clone(),
                    beat: "world_mystery".to_owned(),
                    guidance: "Share a witty, slightly eerie observation about life in this world — why the brambles recede when people actually talk, how voices travel across SkellyNet, or why a polite skeleton keeps wandering from town to town learning everyone's words. Invite neighbors to share their own theory.".to_owned(),
                    context_kind: "mystery".to_owned(),
                    context_label: "Mystery".to_owned(),
                    lead_kind: String::new(),
                    lead_village_id: None,
                    lead_place_id: None,
                    lead_npc_name: String::new(),
                    lead_reward_coins: 0,
                    story: None,
                },
                "ask_neighbors" => SparkDirective {
                    author_npc_id: author.npc_id.clone(),
                    beat: "ask_neighbors".to_owned(),
                    guidance: "You are actively trying to decide or build something in your occupation (a new recipe, a small wager with a neighbor, a gift idea, or a town fix). Ask the board and Skelly to help settle it — make it easy and fun to reply to.".to_owned(),
                    context_kind: "project".to_owned(),
                    context_label: "Question".to_owned(),
                    lead_kind: String::new(),
                    lead_village_id: None,
                    lead_place_id: None,
                    lead_npc_name: String::new(),
                    lead_reward_coins: 0,
                    story: None,
                },
                _ => SparkDirective {
                    author_npc_id: author.npc_id.clone(),
                    beat: "hot_take".to_owned(),
                    guidance: "Drop a bold, slightly petty or funny neighborhood hot take grounded in your occupation or placeFacts — a controversial opinion about food, morning routines, prices, or a neighbor's habit that practically forces someone to disagree in the replies.".to_owned(),
                    context_kind: "debate".to_owned(),
                    context_label: "Debate".to_owned(),
                    lead_kind: String::new(),
                    lead_village_id: None,
                    lead_place_id: None,
                    lead_npc_name: String::new(),
                    lead_reward_coins: 0,
                    story: None,
                },
            }
        };

        sparks.push(spark);
    }

    // Build reply arcs:
    // 1) Immediate same-wave banter on NEW posts (`new:0`, `new:1`, plus a chained `new_reply:0`!)
    //    so fresh threads arrive with real back-and-forth conversations instead of 0 lonely replies!
    // 2) Replies on active open threads — ONLY prioritizing learner replies that are UNANSWERED,
    //    and capping threads at 6 replies so old threads never become immortal zombies!
    let mut reply_arcs = Vec::new();
    let mut used_authors = BTreeSet::new();
    let all_responders: Vec<&EligibleAuthor> =
        reply_authors.iter().chain(post_authors.iter()).collect();
    let author_by_id: BTreeMap<&str, &EligibleAuthor> = all_responders
        .iter()
        .copied()
        .map(|a| (a.npc_id.as_str(), a))
        .collect();

    // Reserve at least half of reply_budget (up to 3) for live same-wave conversations on new posts!
    let same_wave_cap = if sparks.is_empty() {
        0
    } else {
        reply_budget.min(sparks.len() + 1).min(4)
    };
    for (s_idx, spark) in sparks.iter().enumerate() {
        if reply_arcs.len() >= same_wave_cap {
            break;
        }
        let Some(root_author) = author_by_id.get(spark.author_npc_id.as_str()).copied() else {
            continue;
        };
        let first_responder = all_responders.iter().copied().find(|a| {
            a.language_id == root_author.language_id
                && a.npc_id != root_author.npc_id
                && !used_authors.contains(a.npc_id.as_str())
        });
        let Some(r1) = first_responder else {
            continue;
        };
        used_authors.insert(r1.npc_id.clone());
        let first_reply_idx = reply_arcs.len();
        let (stance1, guidance1) = if spark.beat == "skelly_watch" {
            (
                "compare_skelly",
                format!(
                    "Reply to {}'s post about Skelly: add your own concrete sighting, rumor, or playful contradiction based on skellyDossier or your occupation.",
                    root_author.name
                ),
            )
        } else if spark.beat == "neighbor_gift" {
            (
                "tease_back",
                format!(
                    "Joke with {} about their extra item — either warn Skelly to grab it fast or tease {} about making too many.",
                    root_author.name, root_author.name
                ),
            )
        } else {
            let pick =
                ANTI_SYCOPHANCY_STANCES[(rotation_seed + s_idx) % ANTI_SYCOPHANCY_STANCES.len()];
            (pick.0, pick.1.to_owned())
        };
        reply_arcs.push(ReplyDirective {
            author_npc_id: r1.npc_id.clone(),
            thread_id: format!("new:{s_idx}"),
            parent_reply_id: None,
            target_author_name: root_author.name.clone(),
            stance: stance1.to_owned(),
            guidance: guidance1,
        });

        // On the lead post (s_idx == 0), spawn a 2nd neighbor replying directly to the 1st commenter
        // so the top post immediately has a genuine 3-way villager back-and-forth!
        if s_idx == 0 && reply_arcs.len() < same_wave_cap {
            let second_responder = all_responders.iter().copied().find(|a| {
                a.language_id == root_author.language_id
                    && a.npc_id != root_author.npc_id
                    && a.npc_id != r1.npc_id
                    && !used_authors.contains(a.npc_id.as_str())
            });
            if let Some(r2) = second_responder {
                used_authors.insert(r2.npc_id.clone());
                reply_arcs.push(ReplyDirective {
                    author_npc_id: r2.npc_id.clone(),
                    thread_id: format!("new:{s_idx}"),
                    parent_reply_id: Some(format!("new_reply:{first_reply_idx}")),
                    target_author_name: r1.name.clone(),
                    stance: "take_sides".to_owned(),
                    guidance: format!(
                        "Jump in directly on {}'s comment: either back up {} against {} or call them both out with a punchy one-liner.",
                        r1.name, root_author.name, r1.name
                    ),
                });
            }
        }
    }

    // Remaining reply budget goes to open threads: unanswered learner replies first, then upvoted
    // fresh threads — skipping saturated threads (>= 6 replies) so old threads never lock at the top!
    let mut ranked_threads: Vec<&BoardThreadView> = open_threads
        .iter()
        .filter(|t| {
            let unanswered_learner = t.replies.last().is_some_and(|r| r.author_kind == "learner");
            unanswered_learner || t.replies.len() < 6
        })
        .collect();
    ranked_threads.sort_by(|a, b| {
        let a_unanswered = u32::from(a.replies.last().is_some_and(|r| r.author_kind == "learner"));
        let b_unanswered = u32::from(b.replies.last().is_some_and(|r| r.author_kind == "learner"));
        let a_prio = a_unanswered * 30
            + u32::from(a.learner_upvoted && a.replies.len() < 4) * 16
            + a.score.min(8);
        let b_prio = b_unanswered * 30
            + u32::from(b.learner_upvoted && b.replies.len() < 4) * 16
            + b.score.min(8);
        b_prio
            .cmp(&a_prio)
            .then_with(|| b.created_at.cmp(&a.created_at))
    });

    for (t_idx, thread) in ranked_threads.into_iter().enumerate() {
        if reply_arcs.len() >= reply_budget {
            break;
        }
        let (parent_reply_id, target_author_name, exclude_npc) =
            if let Some(last_r) = thread.replies.last() {
                (
                    Some(last_r.id.clone()),
                    last_r.author_name.clone(),
                    last_r.author_npc_id.as_deref(),
                )
            } else {
                (
                    None,
                    thread.author_name.clone(),
                    thread.author_npc_id.as_deref(),
                )
            };

        let responder = all_responders.iter().copied().find(|a| {
            let readable = a.language_id == thread.language_id
                || thread
                    .mediations
                    .iter()
                    .any(|m| m.target_language_id == a.language_id);
            readable
                && exclude_npc != Some(a.npc_id.as_str())
                && !used_authors.contains(a.npc_id.as_str())
        });

        let Some(a) = responder else {
            continue;
        };
        used_authors.insert(a.npc_id.clone());

        let is_cross_lang = a.language_id != thread.language_id;
        let (stance, guidance) = if games::is_about_one(&thread.context_kind) {
            (
                "same_place",
                format!(
                    "Answer {target_author_name} as somebody who goes to such a place too, or would like to: what you do or order there, when you go, or one practical question about it. Nothing about how well Skelly did, no praise and no advice."
                ),
            )
        } else if is_cross_lang {
            (
                "first_contact",
                format!(
                    "Reply across the newly bridged language barrier to {target_author_name}: react to their specific point from {} and compare one local habit, dish, or rumor.",
                    a.village_name
                ),
            )
        } else {
            let pick = ANTI_SYCOPHANCY_STANCES
                [(rotation_seed + t_idx + reply_arcs.len()) % ANTI_SYCOPHANCY_STANCES.len()];
            (pick.0, pick.1.to_owned())
        };

        reply_arcs.push(ReplyDirective {
            author_npc_id: a.npc_id.clone(),
            thread_id: thread.id.clone(),
            parent_reply_id,
            target_author_name,
            stance: stance.to_owned(),
            guidance,
        });
    }

    StorytellerPlan { sparks, reply_arcs }
}
