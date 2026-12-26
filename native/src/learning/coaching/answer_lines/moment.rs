//! What there is to know about the message somebody answers, and how the writer is told. Nothing here
//! knows a language: what there is to say about one comes from its own configuration.
use crate::configuration::LanguageContext;
use crate::configuration::hearing::fill;
use crate::configuration::lines::LinesMoment;
use crate::model::Difficulty;

/// Where the learner is, as far as it matters for what they could say there.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Around {
    /// They stand in front of each other in a village, and here is where.
    pub place: Option<String>,
    /// Who they talk with.
    pub who: String,
    pub bag: Vec<String>,
    pub wares: Vec<String>,
}

/// What was said, oldest first, and by whom.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Said {
    pub by_learner: bool,
    pub text: String,
}

/// A message somebody answers, and what there is to know for whoever writes something for them.
#[derive(Clone, Copy)]
pub(crate) struct Moment<'a> {
    pub language: &'a LanguageContext,
    /// The language the learner reads explanations in.
    pub explanation: &'a str,
    pub level: &'a Difficulty,
    pub around: &'a Around,
    /// What came before the message, oldest first.
    pub before: &'a [Said],
    pub said: &'a str,
}

/// The moment as it is told.
pub(super) struct Told {
    pub place: String,
    pub who: String,
    pub earlier: Vec<String>,
    pub whole: String,
}

impl Moment<'_> {
    /// The language with its variety.
    pub(super) fn speech(&self) -> String {
        format!(
            "{} ({})",
            self.language.target_name, self.language.variety_name
        )
    }

    /// What the language itself has to say about something, under these words, or nothing.
    pub(super) fn rules(&self, scope: &str, under: &str) -> Option<String> {
        let rules = self.language.guidance(scope);
        (!rules.is_empty()).then(|| listed(under, &rules))
    }

    /// How meanings are written, which there always is something to say about.
    pub(super) fn explained(&self, under: &str) -> String {
        listed(under, &self.language.guidance("explanation_writing"))
    }

    pub(super) fn told(&self, words: &LinesMoment) -> Told {
        let Around {
            place,
            who,
            bag,
            wares,
        } = self.around;
        let spoken = |one: &Said| {
            let speaker = if one.by_learner {
                &words.own
            } else {
                &words.partner
            };
            format!("{speaker}: {}", one.text)
        };
        let things = |line: &str, items: &[String]| {
            let named = items.join(", ");
            let named = if items.is_empty() {
                &words.nothing
            } else {
                &named
            };
            fill(line, &[("items", named)])
        };
        let in_village = place.is_some();
        let place = place.as_ref().map_or_else(
            || words.chat.clone(),
            |place| fill(&words.place, &[("where", place)]),
        );
        let who = fill(&words.who, &[("who", who)]);
        let earlier: Vec<_> = self.before.iter().map(spoken).collect();
        let mut lines = Vec::new();
        if in_village {
            lines.push(words.village.clone());
        }
        lines.extend([place.clone(), who.clone()]);
        if in_village {
            lines.push(things(&words.bag, bag));
        }
        if !wares.is_empty() {
            lines.push(things(&words.wares, wares));
        }
        if !earlier.is_empty() {
            lines.push(words.before.clone());
            lines.extend(earlier.iter().map(|one| format!("> {one}")));
        }
        lines.push(format!("{} {}", words.said, self.said));
        Told {
            place,
            who,
            earlier,
            whole: lines.join("\n"),
        }
    }
}

fn listed(under: &str, rules: &[String]) -> String {
    let rules: String = rules.iter().map(|rule| format!("\n- {rule}")).collect();
    format!("{under}{rules}")
}
