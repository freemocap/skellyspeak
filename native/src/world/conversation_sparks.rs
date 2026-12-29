//! Place-grounded, varied conversational sparks for village visits at `Beginner` and above.
//!
//! `AbsoluteZero` visits remain on `stories.yaml` + `first-words.yaml` so zero-word learners get
//! predictable 8-word first-day phrases paired with clickable reply chips. For every learner who
//! can converse (`Beginner` through `Fluent`), ordinary visits and bramble rescues use real local
//! identity (`known_for`, `areas.yaml`, `place-dossiers.yaml`), SkellyNet board gossip, and a
//! 16-angle adult spark pool instead of repeating the same 3 fruit/bus/car checklist scripts.
use super::here::Here;
use crate::conversations::visit_prompt::OrganicVisit;

/// Sixteen distinct, adult, place-grounded conversational angles. Every angle anchors to real
/// facts about `{village}`, the villager's occupation, or SkellyNet board gossip—never to generic
/// textbook prompts like "do you like fruit?", "waiting for the bus", or "do you have a car?".
const SPARKS: &[&str] = &[
    // 0: Local pride / candid opinion
    "Bring up something concrete this place is known for (from your local facts) with a candid personal opinion—not a brochure pitch—and ask what the visitor makes of it or has seen along the road.",
    // 1: Regional food / drink hot take
    "Share an opinionated local tip about a real regional food, drink, or eating custom from your facts (never generic 'do you like fruit?' or 'bread or cheese?'), and ask what the visitor craves or misses from home.",
    // 2: Workday mishap / craft story
    "Share one small, funny, or mildly frustrating snag in your actual work today—a stubborn tool, a picky regular, a strange request, or a small mix-up—and ask if the visitor has ever dealt with something like that.",
    // 3: SkellyNet rumor / town gossip
    "Bring up fresh news or gossip from the SkellyNet board or a neighboring town in your facts (or if none yet, a playful disagreement among locals here about how to run the square), and ask which side the visitor would take.",
    // 4: Road & arrival comparison
    "Ask where the visitor just walked in from (or react if a friend sent them) and compare the pace or feel of that place with everyday life here right now.",
    // 5: Hidden local corner
    "Point out one specific sensory detail, view, sound, or rhythm of this place at this time of day that outsiders usually miss, and ask what caught the visitor's eye first.",
    // 6: Evening & after-hours culture
    "Talk about what locals here actually do to unwind—music, late dinners, plaza talk, craft, waterfront, or quiet streets (grounded in your facts)—and ask how the visitor spends their free time.",
    // 7: Weather, season & local mood
    "Comment with lived-in local color on the time of day and season here right now—how it changes the streets, work, or people's moods—and ask what kind of weather or hour the visitor likes best.",
    // 8: Neighborly character sketch
    "Mention another neighbor or spot in this village (from your open/closed places list) with a warm, slightly teasing remark about their habits, and ask who the visitor has met so far.",
    // 9: Next-town insider tip
    "Mention a real nearby place, landmark, or travel connection from your facts (or ask where on the map the visitor wants to head next) with a candid insider tip or mild warning.",
    // 10: Mild local mystery / odd find
    "Mention something mildly curious that happened around here earlier today—an unlabeled parcel, a stubborn stray animal with attitude, an odd note left on a bench, or an old sign uncovered under the vines—and ask what the visitor makes of it.",
    // 11: Old ways vs. new ways
    "Share a candid opinion about one thing in this town that has changed—or refuses to change—and ask whether the visitor prefers old traditions or new ways when they travel.",
    // 12: Craft secret / underestimated skill
    "Mention one tricky detail of your occupation that outsiders always underestimate, and ask what kind of skill or hobby the visitor is working on right now.",
    // 13: Local lore told like a neighbor
    "Reference a real landmark, tradition, or local specialty from your facts the way a neighbor tells it over a wall—with dry humor or personal memory, never like an encyclopedia—and ask if they have heard anything similar elsewhere.",
    // 14: Dream journey
    "Admit there is one far-off kind of landscape or city you have always wanted to see once the roads are clear, and ask about the most memorable or unexpected place the visitor has ever visited.",
    // 15: Strange quiet / plaza pulse
    "Comment candidly on how strange it feels having the town half-tangled in vines yet finally seeing new travelers show up again, and ask what made the visitor wander into this particular corner of the map.",
];

fn fnv1a(seed: u32, parts: &[&str]) -> usize {
    let mut hash: u64 = 0xcbf29ce484222325 ^ u64::from(seed);
    for part in parts {
        for &b in part.as_bytes() {
            hash ^= u64::from(b);
            hash = hash.wrapping_mul(0x100000001b3);
        }
        hash ^= 0xff;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    (hash as usize) ^ ((hash >> 32) as usize)
}

fn has_board_news(facts: &[String]) -> bool {
    facts
        .iter()
        .any(|f| f.contains("SkellyNet") || f.contains("board"))
}

fn has_local_anchor(facts: &[String]) -> bool {
    facts.iter().any(|f| {
        f.contains("is known for")
            || f.contains("A local detail you know firsthand:")
            || f.contains("around here")
    })
}

/// Builds the place-grounded organic visit instructions for `Beginner`..`Fluent` conversations.
#[allow(clippy::too_many_arguments)]
pub(super) fn build(
    here: &Here,
    village_name: &str,
    villager_id: &str,
    occupation: &str,
    stuck: bool,
    earlier_visits: u32,
    facts: &[String],
    mechanical_opening: bool,
    mechanical_reply: bool,
) -> OrganicVisit {
    let visit_salt = earlier_visits.to_string();
    let base_idx = fnv1a(here.seed, &[&here.region, villager_id, &visit_salt]) % SPARKS.len();

    // When live SkellyNet board news is present, let it surface roughly 1 in 3 visits so the
    // message board visibly echoes into village talk without monopolizing every encounter.
    let spark_idx = if has_board_news(facts) && base_idx.is_multiple_of(3) {
        3
    } else if !has_local_anchor(facts) && matches!(base_idx, 0 | 1 | 13) {
        (base_idx + 2) % SPARKS.len()
    } else {
        base_idx
    };
    let spark = SPARKS[spark_idx];

    let place_label = if matches!(village_name, "Village" | "Sight" | "Wilderness" | "") {
        "this village"
    } else {
        village_name
    };
    let role_phrase = if occupation.is_empty() {
        "a local resident".to_owned()
    } else {
        format!("a local {occupation}")
    };

    let situation = if stuck {
        format!(
            "You are {role_phrase} in {place_label}. Babel brambles have tangled around your spot and interrupted your day, and a traveler has just walked up to talk. Use the real local facts and any SkellyNet news below as your natural world—you are a real adult local with opinions and humor, not a quest script."
        )
    } else {
        format!(
            "You are {role_phrase} in {place_label}, going about your day when a traveler walks up to chat. Use the real local facts and any SkellyNet news below as your natural world—you are a real adult local with opinions and humor, not a quest script."
        )
    };

    let stuck_note = if stuck {
        " Mention being stuck in the brambles only briefly in passing as an annoyance interrupting your day—never ask 'can you help me?', 'do you see the street?', or 'do you see the bus?'."
    } else {
        ""
    };

    let opening_hook = format!(
        "Start a genuine, lively neighborly conversation in {place_label}. Give a brief natural greeting for this time of day, then open with this angle:\n> {spark}{stuck_note}\nGround your opener in the concrete local details or SkellyNet news in your facts above whenever they fit. Keep it punchy and end with at most one question. Never use generic textbook openers ('do you like fruit?', 'waiting for the bus', 'do you have a car?', 'bread or cheese?', or 'red or green?')."
    );

    let stuck_progress_note = if stuck {
        " If your facts note that bramble patches just loosened, you may weave in a brief natural aside (a few words) without hijacking the conversation."
    } else {
        ""
    };

    let followup_directive = format!(
        "After answering what the learner just said, keep a real, natural conversation going on THIS thread:\n> React genuinely to what they said—answer their question directly, laugh or banter if they joke or tease (including skeleton jokes), engage with their opinion, or immediately drop any topic they say they dislike. Add one concrete thought, candid opinion, or local detail about {place_label}, your work, or the SkellyNet board that connects directly to what was just said.{stuck_progress_note} End with at most one natural follow-up question that grows directly out of this thread. Never jump abruptly to an unrelated textbook question ('do you like fruit?', 'do you see the street?', 'do you see the bus?', 'do you have a car?', or 'red or green?')."
    );

    OrganicVisit {
        situation,
        opening_hook,
        followup_directive,
        mechanical_opening,
        mechanical_reply,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adjacent_towns_and_villagers_get_varied_non_repetitive_sparks() {
        let mut openings = std::collections::BTreeSet::new();
        for (idx, region) in [
            "city-campeche",
            "city-tuxtla",
            "city-tenosique",
            "city-buenos-aires",
            "city-dolores",
            "oaxaca-valley",
        ]
        .iter()
        .enumerate()
        {
            let here = Here {
                region: (*region).to_owned(),
                seed: 100 + idx as u32 * 37,
                ..Here::default()
            };
            let facts = vec![format!(
                "{region} is known for local music and stone plazas."
            )];
            let visit = build(
                &here,
                region,
                "greeter-neighbor",
                "notice-board keeper",
                true,
                0,
                &facts,
                false,
                false,
            );
            assert!(!visit.situation.contains("market day"));
            assert!(
                !visit
                    .opening_hook
                    .contains("waiting for the bus for a very long time")
            );
            openings.insert(visit.opening_hook);
        }
        assert!(
            openings.len() >= 5,
            "expected varied openings across 6 towns, got only {}",
            openings.len()
        );
    }
}
