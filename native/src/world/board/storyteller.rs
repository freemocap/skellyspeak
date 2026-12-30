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
        "friendly_disagreement",
        "Playfully push back or tease the speaker's claim using your own town's dish, craft, or landmark.",
    ),
    (
        "local_comparison",
        "Compare what they described with something specific from your own village or occupation.",
    ),
    (
        "rumor_twist",
        "Add a humorous or unexpected concrete detail from your neighborhood or recent talk with Skelly.",
    ),
    (
        "curious_followup",
        "Ask one sharp, grounded follow-up question that invites another neighbor to jump in.",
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
/// and learner-steered thread upvotes. `games` is what somebody may write about that the learner has done; one post at most
/// is about that.
#[allow(clippy::too_many_arguments)]
pub fn plan_wave(
    network: &SkellyNetSnapshot,
    post_authors: &[EligibleAuthor],
    reply_authors: &[EligibleAuthor],
    open_threads: &[BoardThreadView],
    news_lines: &[String],
    stuck_leads: &[StuckNeighborLead],
    games: &[Happening],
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

    let has_cable_news = news_lines
        .iter()
        .any(|l| l.to_ascii_lowercase().contains("cable"));
    let mut used_skelly_echo = false;
    let mut used_rescue_lead = false;
    let linked = |one: &str, other: &str| {
        let neighbors = road_neighbors.get(one);
        neighbors.is_some_and(|neighbors| neighbors.iter().any(|(village, ..)| village == other))
    };
    let telling = who_tells(games, post_authors, &linked);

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
        // Check for a real stuck neighbor in the same language (preferring same village or connected town)
        let matching_rescue = (!used_rescue_lead)
            .then(|| {
                stuck_leads
                    .iter()
                    .find(|l| l.language_id == author.language_id && l.npc_name != author.name)
            })
            .flatten();

        let spark = if has_cable_news
            && let Some((vid, pid, across)) = cable_villages.get(author.village_id.as_str())
        {
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "cable_landfall".to_owned(),
                guidance: format!(
                    "React to the new SkellyNet sea cable linking {} to {across}; welcome or playfully challenge them using a local craft or dish.",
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
        } else if let Some(lead) = matching_rescue {
            used_rescue_lead = true;
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "rescue_call".to_owned(),
                guidance: format!(
                    "Post a practical neighborly plea: {} ({}) in {} is still stuck behind the brambles. Ask if anyone can go talk to {} soon.",
                    lead.npc_name, lead.role, lead.village_name, lead.npc_name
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
        } else if let Some(neighbors) = road_neighbors.get(author.village_id.as_str())
            && !neighbors.is_empty()
            && idx % 2 == 0
        {
            let (vid, pid, rival) =
                &neighbors[(usize::try_from(day.max(0)).unwrap_or(0) + idx) % neighbors.len()];
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "cross_town_rivalry".to_owned(),
                guidance: format!(
                    "Now that the road to {rival} is open, start a playful food, market, or craft debate comparing {} against {rival} so neighbors pick sides.",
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
        } else if let Some((_, _, across)) = border_villages.get(author.village_id.as_str())
            && idx % 2 == 1
        {
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "border_curiosity".to_owned(),
                guidance: format!(
                    "Mention seeing notices across the Babel Border from {across} in another tongue and wonder aloud what those neighbors are arguing about."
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
        } else if !used_skelly_echo && !author.recent_talk.is_empty() {
            used_skelly_echo = true;
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "reputation_echo".to_owned(),
                guidance: "Share one funny or concrete detail from your recent chat with Skelly (NOT generic praise—a specific dish, joke, or odd question) so neighbors chime in.".to_owned(),
                context_kind: "chat".to_owned(),
                context_label: format!("After chat in {}", author.village_name),
                lead_kind: String::new(),
                lead_village_id: None,
                lead_place_id: None,
                lead_npc_name: String::new(),
                lead_reward_coins: 0,
                story: None,
            }
        } else {
            SparkDirective {
                author_npc_id: author.npc_id.clone(),
                beat: "local_debate".to_owned(),
                guidance: "Start a concrete neighborhood debate about a local dish, craft, shop price, or weather quirk from placeFacts that neighbors can playfully argue over. Do NOT mention Skelly.".to_owned(),
                context_kind: "local".to_owned(),
                context_label: author.village_name.clone(),
                lead_kind: String::new(),
                lead_village_id: None,
                lead_place_id: None,
                lead_npc_name: String::new(),
                lead_reward_coins: 0,
                story: None,
            }
        };

        sparks.push(spark);
    }

    // Storyteller Steering: prioritize threads the learner upvoted or replied to, then high-score threads!
    let mut ranked_threads: Vec<&BoardThreadView> = open_threads.iter().collect();
    ranked_threads.sort_by(|a, b| {
        let a_prio = u32::from(a.learner_upvoted) * 20
            + u32::from(a.replies.iter().any(|r| r.author_kind == "learner")) * 15
            + a.score;
        let b_prio = u32::from(b.learner_upvoted) * 20
            + u32::from(b.replies.iter().any(|r| r.author_kind == "learner")) * 15
            + b.score;
        b_prio
            .cmp(&a_prio)
            .then_with(|| b.last_activity_at.cmp(&a.last_activity_at))
    });

    let mut reply_arcs = Vec::new();
    let mut used_authors = BTreeSet::new();
    let all_responders: Vec<&EligibleAuthor> =
        reply_authors.iter().chain(post_authors.iter()).collect();

    for (t_idx, thread) in ranked_threads.into_iter().enumerate() {
        if reply_arcs.len() >= reply_budget {
            break;
        }
        let (parent_reply_id, target_author_name, exclude_npc) = if let Some(learner_r) = thread
            .replies
            .iter()
            .rev()
            .find(|r| r.author_kind == "learner")
        {
            (
                Some(learner_r.id.clone()),
                learner_r.author_name.clone(),
                None,
            )
        } else if let Some(last_r) = thread.replies.last() {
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
                    "Reply across the newly bridged language barrier to {target_author_name}: greet them from {} and compare one local food, harbor, or landmark.",
                    a.village_name
                ),
            )
        } else {
            let pick = ANTI_SYCOPHANCY_STANCES[(usize::try_from(day.max(0)).unwrap_or(0)
                + t_idx
                + reply_arcs.len())
                % ANTI_SYCOPHANCY_STANCES.len()];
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
