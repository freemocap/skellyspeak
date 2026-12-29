//! Deterministic RimWorld-style Board Storyteller (0 extra LLM calls).
//!
//! Reads the current SkellyNet topology (connected roads, Babel Borders, undersea cables) and
//! open thread trees to emit concrete post sparks and anti-sycophancy reply directives with
//! strict `thread_id` and `parent_reply_id` anchors.
use super::BoardThreadView;
use super::cadence::EligibleAuthor;
use super::network::SkellyNetSnapshot;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SparkDirective {
    pub author_npc_id: String,
    pub beat: String,
    pub guidance: String,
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
        "Add a humorous or unexpected concrete detail about Skelly or your neighborhood based on your recent talk.",
    ),
    (
        "curious_followup",
        "Ask one sharp, grounded follow-up question that invites another neighbor to jump in.",
    ),
];

/// Plans post sparks and threaded reply arcs purely in Rust from graph topology & active threads.
pub fn plan_wave(
    network: &SkellyNetSnapshot,
    post_authors: &[EligibleAuthor],
    reply_authors: &[EligibleAuthor],
    open_threads: &[BoardThreadView],
    news_lines: &[String],
    reply_budget: usize,
    day: i64,
) -> StorytellerPlan {
    let mut sparks = Vec::new();
    let node_by_vid: BTreeMap<&str, _> = network
        .nodes
        .iter()
        .map(|n| (n.village_id.as_str(), n))
        .collect();

    let mut border_villages: BTreeMap<&str, String> = BTreeMap::new();
    let mut cable_villages: BTreeMap<&str, String> = BTreeMap::new();
    let mut road_neighbors: BTreeMap<&str, Vec<String>> = BTreeMap::new();

    for e in &network.edges {
        let name_a = node_by_vid
            .get(e.village_a.as_str())
            .map(|n| n.name.clone())
            .unwrap_or_default();
        let name_b = node_by_vid
            .get(e.village_b.as_str())
            .map(|n| n.name.clone())
            .unwrap_or_default();
        match e.kind.as_str() {
            "border" => {
                border_villages.insert(e.village_a.as_str(), name_b.clone());
                border_villages.insert(e.village_b.as_str(), name_a.clone());
            }
            "cable" => {
                cable_villages.insert(e.village_a.as_str(), name_b.clone());
                cable_villages.insert(e.village_b.as_str(), name_a.clone());
            }
            "road" | "bridge" => {
                road_neighbors
                    .entry(e.village_a.as_str())
                    .or_default()
                    .push(name_b.clone());
                road_neighbors
                    .entry(e.village_b.as_str())
                    .or_default()
                    .push(name_a.clone());
            }
            _ => {}
        }
    }

    let has_cable_news = news_lines
        .iter()
        .any(|l| l.to_ascii_lowercase().contains("cable"));

    for (idx, author) in post_authors.iter().enumerate() {
        let (beat, guidance) = if has_cable_news
            && let Some(across) = cable_villages.get(author.village_id.as_str())
        {
            (
                "cable_landfall",
                format!(
                    "React to the new SkellyNet sea cable linking {} to {across}; welcome or playfully challenge them using a local craft or food.",
                    author.village_name
                ),
            )
        } else if let Some(across) = border_villages.get(author.village_id.as_str())
            && idx % 2 == 1
        {
            (
                "border_curiosity",
                format!(
                    "Mention seeing garbled notices across the Babel Border toward {across} and wonder aloud what those neighbors are talking about."
                ),
            )
        } else if let Some(neighbors) = road_neighbors.get(author.village_id.as_str())
            && !neighbors.is_empty()
            && idx % 2 == 0
        {
            let rival =
                &neighbors[(usize::try_from(day.max(0)).unwrap_or(0) + idx) % neighbors.len()];
            (
                "cross_town_rivalry",
                format!(
                    "Now that the road to {rival} is clear, boast playfully about your village's specialty or invite neighbors to compare."
                ),
            )
        } else if !author.recent_talk.is_empty() {
            (
                "reputation_echo",
                "Share a funny or specific detail from your recent chat with Skelly so neighboring towns hear word of the traveler.".to_owned(),
            )
        } else {
            (
                "local_craft",
                "Share a concrete observation from your occupation, market, or landmark that neighbors can playfully argue about.".to_owned(),
            )
        };

        sparks.push(SparkDirective {
            author_npc_id: author.npc_id.clone(),
            beat: beat.to_owned(),
            guidance,
        });
    }

    // Plan depth 2–3 threaded replies targeting either the latest learner reply, latest NPC reply, or root post.
    let mut reply_arcs = Vec::new();
    let mut used_authors = BTreeSet::new();
    let all_responders: Vec<&EligibleAuthor> =
        reply_authors.iter().chain(post_authors.iter()).collect();

    for (t_idx, thread) in open_threads.iter().enumerate() {
        if reply_arcs.len() >= reply_budget {
            break;
        }
        // Prefer targeting Skelly's most recent direct reply so the learner feels immediately heard,
        // otherwise target the newest reply (depth 2->3 banter), otherwise the root post.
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

        // Pick an eligible responder who can legally read this thread (same language or mediated)
        // and isn't replying directly to themselves.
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
        let (stance, guidance) = if is_cross_lang {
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
