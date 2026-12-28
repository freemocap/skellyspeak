//! Task policy captured with each turn, independent of prompt wording.
use crate::ai::connections::access::ResolvedTarget;
use crate::model::Difficulty;
pub fn target(base: &ResolvedTarget, role: &str, fast: &str) -> ResolvedTarget {
    let mut target = base.clone();
    target.model = if role == "fast" {
        fast.into()
    } else {
        base.model.clone()
    };
    target
}
/// Who speaks for a conversation partner. A villager answers the learner, says what their scene has
/// in store and keeps to a dozen words, all in one message; the fast model lets go of one of the
/// three. See docs/notes/town-game-transition/08-talks-that-make-sense.md.
pub fn reply_role(villager: bool) -> &'static str {
    if villager { "standard" } else { "fast" }
}
/// Sampling policy for structured tasks, shared by all consumers.
pub const TASK_TEMPERATURE: f64 = 0.7;
/// How freely a conversation partner writes. The one for chats was chosen among several; see
/// docs/notes/conversation-prompts. A villager has something particular to say, and at absolute zero only puts a line
/// that is there already into their language: at 1.1 “Will you help me?” came back as “Do I help you?”.
pub fn reply_temperature(villager: bool, level: &Difficulty) -> f64 {
    match (villager, level) {
        (false, _) => 1.1,
        (true, Difficulty::AbsoluteZero) => 0.3,
        (true, _) => TASK_TEMPERATURE,
    }
}
/// Model role for text-to-audio requests.
pub(crate) const SPEECH_ROLE: &str = "speech";

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn declared_role_selects_model_without_changing_access() {
        let base = ResolvedTarget {
            audio_resolution: None,
            route: crate::model::ConnectionRoute::Custom,
            revision: 1,
            url: "https://example.test/v1/operations".into(),
            model: "chosen-standard".into(),
            credential: Some("test".into()),
        };
        for (role, expected) in [("standard", "chosen-standard"), ("fast", "chosen-fast")] {
            let resolved = target(&base, role, "chosen-fast");
            assert_eq!(resolved.model, expected);
            assert_eq!(resolved.url, base.url);
            assert_eq!(resolved.credential, base.credential);
            assert_eq!(resolved.route, base.route);
        }
    }
    #[test]
    fn villagers_have_more_to_keep_in_mind_than_partners_in_a_chat() {
        assert_eq!((reply_role(true), reply_role(false)), ("standard", "fast"));
    }
    #[test]
    fn whoever_only_puts_a_line_into_their_language_takes_no_liberties() {
        let zero = reply_temperature(true, &Difficulty::AbsoluteZero);
        let later = reply_temperature(true, &Difficulty::Fluent);
        assert!(zero < later && later < reply_temperature(false, &Difficulty::Fluent));
        let chat = |level| reply_temperature(false, &level);
        assert_eq!(chat(Difficulty::AbsoluteZero), chat(Difficulty::Advanced));
    }
}
