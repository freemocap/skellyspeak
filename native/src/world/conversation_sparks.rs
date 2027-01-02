//! Place-grounded, varied conversational sparks for village visits across ALL difficulty levels
//! (`AbsoluteZero` through `Fluent`).
//!
//! Ordinary visits and bramble rescues use real local identity (`known_for`, `areas.yaml`,
//! `place-dossiers.yaml`), SkellyNet board gossip, and a 16-angle adult spark pool instead of
//! railroading learners onto fixed `stories.yaml` / `stories.more` checklists. Linguistic
//! difficulty is controlled strictly by the difficulty ceiling, decoupled from conversational
//! agency.
//!
//! No two people of a village begin with the same angle, and nobody comes back to one before they have been through all
//! the others.
use super::board::games::WORD_HAS_GONE_AROUND;
use super::details::Teller;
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

/// The same for what the learner has done in the café, the gym or the garden here. It is the learner whom they are talking with,
/// so nobody tells it like news of somebody else.
const PLAYED: &str = "Mention what the visitor has been doing in this town, which your facts say, the way one brings it up with whoever it was: where you were when you saw it or who told you, and one detail that is in your facts. Then say in a few words what you go to that place for yourself, and ask one thing about it that you would like to know. No praise, no thanks, and nothing that is not in your facts.";

/// The angles that need something the place is known for.
const LOCAL: [usize; 3] = [0, 1, 13];
/// The one for news from the message board.
const NEWS: usize = 3;
/// So many people live in a village, and each of them takes the next angle. So the second time around in a village nobody
/// begins with what one of them has begun with before, and neither does anybody in the next one. Seven shares nothing with
/// 16, or with the 13 that are left where a place is known for nothing, so every angle has its turn before one comes back.
const PEOPLE: usize = 7;

fn has_board_news(facts: &[String]) -> bool {
    facts
        .iter()
        .any(|f| f.contains("SkellyNet") || f.contains("board"))
}

/// The learner has done something here that people talk about.
fn has_played(facts: &[String]) -> bool {
    facts
        .iter()
        .any(|fact| fact.starts_with(WORD_HAS_GONE_AROUND))
}

fn has_local_anchor(facts: &[String]) -> bool {
    facts.iter().any(|f| {
        f.contains("is known for")
            || f.contains("A local detail you know firsthand:")
            || f.contains("around here")
    })
}

/// Which angle somebody opens a visit with.
fn angle(here: &Here, teller: Teller, facts: &[String]) -> usize {
    let anchored = has_local_anchor(facts);
    let angles = (0..SPARKS.len()).filter(|one| anchored || !LOCAL.contains(one));
    let angles: Vec<usize> = angles.collect();
    let round = here.round + teller.visits;
    let at = |nth: usize| angles[(round * PEOPLE + nth) % angles.len()];
    // What is new on the board is told by one of them at a time: whoever has that angle anyway, or whose turn it is.
    let has_it = here.people.iter().any(|nth| at(*nth) == NEWS);
    let turn = here
        .people
        .iter()
        .cycle()
        .nth(round % here.people.len().max(1));
    let news = has_board_news(facts) || has_played(facts);
    if news && !has_it && turn == Some(&teller.nth) {
        NEWS
    } else {
        at(teller.nth)
    }
}

/// Formats a villager occupation cleanly into a role phrase (handling verb-led templates such as
/// `"Runs the village's welcome center"` without producing `"a local Runs..."`).
fn role_phrase(occupation: &str) -> String {
    let trimmed = occupation.trim();
    if trimmed.is_empty() {
        return "a local resident".to_owned();
    }
    let first_word = trimmed.split_whitespace().next().unwrap_or("");
    let verb_led = matches!(
        first_word.to_ascii_lowercase().as_str(),
        "runs"
            | "keeps"
            | "tends"
            | "makes"
            | "brews"
            | "works"
            | "lives"
            | "looks"
            | "sells"
            | "watches"
    );
    if verb_led {
        let mut chars = trimmed.chars();
        let lowered = chars.next().map_or_else(String::new, |first| {
            first.to_lowercase().collect::<String>() + chars.as_str()
        });
        format!("a local resident who {lowered}")
    } else {
        format!("a local {trimmed}")
    }
}

/// Builds the place-grounded organic visit instructions for village conversations (`AbsoluteZero`
/// through `Fluent`). Uses calibrated turn-taking instead of a rigid alternating question ban.
#[allow(clippy::too_many_arguments)]
pub(super) fn build(
    here: &Here,
    village_name: &str,
    occupation: &str,
    stuck: bool,
    teller: Teller,
    facts: &[String],
    _asked: bool,
    mechanical_opening: bool,
    mechanical_reply: bool,
) -> OrganicVisit {
    let spark = match angle(here, teller, facts) {
        NEWS if has_played(facts) => PLAYED,
        nth => SPARKS[nth],
    };

    let place_label = if matches!(village_name, "Village" | "Sight" | "Wilderness" | "") {
        "this village"
    } else {
        village_name
    };
    let role_phrase = role_phrase(occupation);

    let situation = if stuck {
        format!(
            "You are {role_phrase} in {place_label}. Babel brambles hold you outside your place and a traveler has just walked up. Be a real adult neighbor with opinions and dry humor, not a quest script."
        )
    } else {
        format!(
            "You are {role_phrase} in {place_label}, going about your day when a traveler walks up to chat. Be a real adult neighbor with opinions and dry humor, not a quest script."
        )
    };

    let stuck_note = if stuck {
        " Mention being stuck in the brambles briefly as an everyday annoyance—never ask 'do you see the street?' or 'do you see the bus?'."
    } else {
        ""
    };

    let opening_hook = format!(
        "OPENING TURN in {place_label}: Give a brief natural greeting for this time of day, then open with this angle:\n> {spark}{stuck_note}\nAnchor it to one concrete detail from what is on your mind above whenever it fits, and invite an easy reply (for Pre-A1, a simple yes/no or two-choice question). Never use textbook clichés ('Are you tired?', 'Do you like fruit?', 'Do you have a car?')."
    );

    let stuck_progress_note = if stuck {
        " If your facts note bramble patches just loosened, you may add a brief natural aside without hijacking the thread."
    } else {
        ""
    };

    let followup_directive = format!(
        "REPLY TURN:\n\
         1. Stay on the learner's thread and respond directly to what they just meant—banter on jokes (including skeleton jokes), accept refusals immediately, and drop your hooks the moment they steer elsewhere.{stuck_progress_note} Never repeat a question or phrase you already used in an earlier turn.\n\
         2. If they ask how to say something or mix in another language, stay in character in the target language and model the exact word or phrase in one short sentence.\n\
         3. CALIBRATED TURN-TAKING: If they asked a question or actively steered the chat, answer warmly without interrogating (add a follow-up only if it genuinely extends their point). If they gave a brief passive reply ('yes', 'no', 'hello'), move the chat forward with one concrete detail from {place_label} or your hooks AND one easy question or two-choice offer."
    );

    OrganicVisit {
        situation,
        opening_hook,
        followup_directive,
        asks_nothing: false,
        mechanical_opening,
        mechanical_reply,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    /// One after the other, the way somebody comes to them.
    fn towns() -> impl Iterator<Item = Here> {
        let regions = [
            "city-campeche",
            "city-tuxtla",
            "city-tenosique",
            "city-buenos-aires",
            "city-dolores",
            "oaxaca-valley",
        ];
        regions.into_iter().enumerate().map(|(nth, region)| Here {
            region: region.to_owned(),
            round: 812 + nth,
            people: (0..PEOPLE).collect(),
            ..Here::default()
        })
    }

    fn known_for(here: &Here) -> Vec<String> {
        vec![format!(
            "{} is known for local music and stone plazas.",
            here.region
        )]
    }

    fn news() -> Vec<String> {
        vec!["Somebody has written on the SkellyNet board.".to_owned()]
    }

    /// What they open with, all of them at the same visit.
    fn opened(here: &Here, visits: usize, facts: &[String]) -> Vec<usize> {
        let teller = |nth| Teller {
            nth,
            visits,
            ..Teller::default()
        };
        (0..PEOPLE)
            .map(|nth| angle(here, teller(nth), facts))
            .collect()
    }

    fn told(here: &Here, facts: &[String], asked: bool) -> OrganicVisit {
        let (name, keeper) = (here.region.as_str(), "notice-board keeper");
        let teller = Teller::default();
        build(here, name, keeper, true, teller, facts, asked, false, false)
    }

    #[test]
    fn adjacent_towns_and_villagers_get_varied_non_repetitive_sparks() {
        let mut openings = BTreeSet::new();
        for here in towns() {
            let visit = told(&here, &known_for(&here), false);
            assert!(!visit.situation.contains("market day"));
            assert!(
                !visit
                    .opening_hook
                    .contains("waiting for the bus for a very long time")
            );
            openings.insert(visit.opening_hook.replace(&here.region, "the town"));
        }
        assert_eq!(openings.len(), 6);
        // Nobody in a town begins like somebody in the one before.
        let first: Vec<Vec<usize>> = towns()
            .map(|here| opened(&here, 0, &known_for(&here)))
            .collect();
        for two in first.windows(2) {
            assert!(!two[1].iter().any(|one| two[0].contains(one)), "{two:?}");
        }
    }

    /// Two people in one town both talked about the cacao, because what they had to begin with was the same.
    #[test]
    fn neighbors_differ_and_nothing_comes_back_before_everything_was_told() {
        for here in towns() {
            for (facts, all) in [
                (known_for(&here), SPARKS.len()),
                (vec![], SPARKS.len() - LOCAL.len()),
            ] {
                let round = |visits| opened(&here, visits, &facts);
                for visits in 0..2 * all {
                    let different: BTreeSet<usize> = round(visits).into_iter().collect();
                    assert_eq!(different.len(), PEOPLE, "{} {visits}", here.region);
                }
                for nth in 0..PEOPLE {
                    let own: BTreeSet<usize> = (0..all).map(|visits| round(visits)[nth]).collect();
                    assert_eq!(own.len(), all, "{} {nth}", here.region);
                }
                // Whoever comes around a second time hears nothing that a neighbor has begun with, as far as there is enough.
                let before: BTreeSet<usize> = round(0).into_iter().collect();
                let again = round(1).into_iter().filter(|one| before.contains(one));
                assert_eq!(again.count(), (2 * PEOPLE).saturating_sub(all));
            }
        }
    }

    #[test]
    fn a_place_known_for_nothing_has_nobody_who_brings_that_up() {
        for here in towns() {
            for visits in 0..SPARKS.len() {
                let opened = opened(&here, visits, &[]);
                assert!(!opened.iter().any(|one| LOCAL.contains(one)), "{opened:?}");
            }
        }
    }

    #[test]
    fn news_from_the_board_is_told_by_one_neighbor_at_a_time() {
        for here in towns() {
            let mut tellers = BTreeSet::new();
            for visits in 0..PEOPLE {
                let opened = opened(&here, visits, &news());
                let telling = opened.iter().enumerate().filter(|(_, one)| **one == NEWS);
                let telling: Vec<usize> = telling.map(|(nth, _)| nth).collect();
                assert_eq!(telling.len(), 1, "{} {visits}: {opened:?}", here.region);
                let different: BTreeSet<&usize> = opened.iter().collect();
                assert_eq!(different.len(), PEOPLE);
                tellers.extend(telling);
            }
            // It is not always the same one.
            assert!(tellers.len() > 3, "{}: {tellers:?}", here.region);
            // Not everybody lives there from the first day on.
            let early = Here {
                people: vec![2, 1, 0],
                ..here
            };
            for visits in 0..PEOPLE {
                let opened = opened(&early, visits, &news());
                let telling = opened[..3].iter().filter(|one| **one == NEWS);
                assert_eq!(telling.count(), 1, "{visits}: {opened:?}");
            }
        }
    }

    #[test]
    fn what_the_learner_has_done_is_brought_up_with_them_and_comes_before_the_board() {
        let here = towns().next().unwrap();
        let played = format!("{WORD_HAS_GONE_AROUND} Today the learner served 6 customers.");
        let facts = [news(), vec![played]].concat();
        let opens = |visits: usize, facts: &[String]| -> Vec<bool> {
            let teller = |nth| Teller {
                nth,
                visits,
                ..Teller::default()
            };
            let all = (0..PEOPLE).map(|nth| {
                let place = here.region.as_str();
                build(
                    &here,
                    place,
                    "",
                    false,
                    teller(nth),
                    facts,
                    false,
                    false,
                    false,
                )
            });
            all.map(|visit| visit.opening_hook.contains(PLAYED))
                .collect()
        };
        for visits in 0..PEOPLE {
            let telling = opens(visits, &facts);
            assert_eq!(telling.iter().filter(|tells| **tells).count(), 1);
            assert!(!opens(visits, &news()).contains(&true));
        }
    }

    #[test]
    fn calibrated_turn_taking_replaces_hard_alternating_question_lock() {
        let here = towns().next().unwrap();
        let [asks, tells] = [false, true].map(|asked| told(&here, &known_for(&here), asked));
        assert!(!asks.asks_nothing && !tells.asks_nothing);
        assert!(
            asks.followup_directive
                .contains("Stay on the learner's thread")
        );
        assert!(asks.followup_directive.contains("CALIBRATED TURN-TAKING"));
        assert!(asks.followup_directive.contains(&here.region));
        assert_eq!(asks.opening_hook, tells.opening_hook);
        assert_eq!(
            role_phrase("Runs the village's welcome center"),
            "a local resident who runs the village's welcome center"
        );
        assert_eq!(role_phrase("woodworker"), "a local woodworker");
    }
}
