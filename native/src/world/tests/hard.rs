//! How hard words and lines are for somebody, out of made-up saves in scripts that have nothing in common.
use super::lifting::{TOLD, with_gym};
use super::*;
use crate::learning::learner::pacing::record::Spot;
use hardness::{Hard, Hardness};

/// Somebody who talks with one person in a language, and everything that the two have said.
pub(super) struct Talk<'w> {
    workspace: &'w Store,
    pub village: VillageView,
    chat: String,
    turns: std::cell::Cell<u32>,
}

impl<'w> Talk<'w> {
    pub fn in_a(workspace: &'w Store, language: (&str, &str)) -> Self {
        let village = found(workspace, "oaxaca-valley", Some(language));
        let chat = talk(workspace, &village.id, &role(&village, "guide").id).conversation_id;
        Self {
            workspace,
            village,
            chat,
            turns: Default::default(),
        }
    }

    /// Both have said this, one after the other: the other person first, and the learner after that.
    pub fn goes_on(&self, told: &str, said: &str) -> String {
        let nth = self.turns.get();
        self.turns.set(nth + 1);
        let message = |number: u32| format!("talk-{number}");
        // A turn is what the learner says and what they are answered, so somebody opens the talk.
        if nth == 0 {
            let said = [("assistant", told)];
            write_down(
                self.workspace,
                &self.chat,
                "opens",
                "persona_opening",
                &said,
            );
        }
        let turn = message(nth);
        let said = [("user", said), ("assistant", told)];
        write_down(self.workspace, &self.chat, &turn, "persona_reply", &said);
        moment();
        turn
    }

    pub fn hardness(&self) -> Hardness {
        let learner = store::learner_id(&self.workspace.connection).unwrap();
        let spot = Spot {
            learner: &learner,
            language: &self.village.language_id,
            variety: &self.village.variety_id,
        };
        Hardness::of(&self.workspace.connection, &self.workspace.config, spot).unwrap()
    }
}

/// Words that came with none of these languages: a crab, lightning, a brick, a scarf and an eyelash.
const SPANISH: [&str; 5] = ["cangrejo", "relámpago", "ladrillo", "bufanda", "pestaña"];
const ARABIC: [&str; 5] = ["سَلَطْعُون", "بَرْق", "قِرْمِيد", "وِشَاح", "رِمْش"];
const JAPANESE: [&str; 5] = ["蜘蛛", "雷雨", "煉瓦", "襟巻", "睫毛"];
const IN_THREE_SCRIPTS: [((&str, &str), [&str; 5]); 3] = [
    (("spanish", "spanish-mexico"), SPANISH),
    (("arabic", "arabic-levantine"), ARABIC),
    (("japanese", "japanese-japan"), JAPANESE),
];

#[test]
fn what_one_says_is_easy_and_what_never_came_up_is_hard_in_any_script() {
    for (language, [often, once, heard, seldom, never]) in IN_THREE_SCRIPTS {
        let (_dir, workspace) = world();
        let talk = Talk::in_a(&workspace, language);
        for nth in 0..20 {
            let said = if nth == 7 { once } else { often };
            let told = match nth {
                0..5 => heard,
                5 => seldom,
                _ => "…",
            };
            talk.goes_on(told, &format!("{said}."));
        }
        talk.goes_on("…", often);
        let hardness = talk.hardness();
        let hard = |text: &str| hardness.line(text).hardness;
        let all = [often, once, heard, seldom, never].map(hard);
        assert!(
            all.windows(2).all(|two| two[0] < two[1]),
            "{language:?}: {all:?}"
        );
        assert!(all[0] <= 10 && all[4] >= 75, "{language:?}: {all:?}");
        // Whoever has said it twenty times knows it by heart, and nothing else.
        let heart = [often, once, heard, seldom, never].map(|text| hardness.line(text).by_heart);
        assert_eq!(heart, [true, false, false, false, false], "{language:?}");
        // The same without its marks and with others around it is the same word.
        assert_eq!(hard(&format!("¿{often}?")), all[0]);
        // With every word that is added it takes more.
        let space = if language.0 == "japanese" { "" } else { " " };
        let longer: Vec<u8> = (1..6)
            .map(|many| hard(&vec![once; many].join(space)))
            .collect();
        assert!(longer.windows(2).all(|two| two[0] < two[1]), "{longer:?}");
        // One word that is hard makes a line hard, and one that is easy does not make it easy.
        assert!(
            hard(&format!("{often}{space}{never}")) >= all[4],
            "{language:?}"
        );
    }
}

#[test]
fn a_word_is_easier_if_it_begins_or_ends_like_one_that_is_known() {
    for (language, known, kin, other) in [
        (
            ("spanish", "spanish-mexico"),
            "cangrejo",
            "cangrejos",
            "mariposas",
        ),
        // The article is a part of the word here, and stands at its beginning.
        (
            ("arabic", "arabic-levantine"),
            "سَلَطْعُون",
            "السَّلَطْعُون",
            "الفَرَاشَات",
        ),
        // Whatever comes after it, both signs belong together.
        (("japanese", "japanese-japan"), "蜘蛛", "蜘蛛が", "睫毛が"),
    ] {
        let (_dir, workspace) = world();
        let talk = Talk::in_a(&workspace, language);
        for _ in 0..6 {
            talk.goes_on("…", known);
        }
        let hardness = talk.hardness();
        let [known, kin, other] = [known, kin, other].map(|text| hardness.line(text).hardness);
        assert!(
            known < kin && kin + 10 < other,
            "{language:?}: {known} {kin} {other}"
        );
    }
}

#[test]
fn a_sign_with_a_meaning_of_its_own_is_known_in_any_pair_and_one_for_a_sound_is_not() {
    for (language, [known, again], [pair, other]) in [
        // “I drink” and “tea” have come up, and “I” with “tea” has not.
        (
            ("mandarin", "mandarin-mainland-china"),
            ["我喝", "绿茶"],
            ["我茶", "鲸鱼"],
        ),
        (
            ("japanese", "japanese-japan"),
            ["さく", "らも"],
            ["さも", "ぬへ"],
        ),
    ] {
        let (_dir, workspace) = world();
        let talk = Talk::in_a(&workspace, language);
        for _ in 0..6 {
            talk.goes_on(again, known);
            talk.goes_on(known, again);
        }
        let hardness = talk.hardness();
        let [known, pair, other] = [known, pair, other].map(|text| hardness.line(text).hardness);
        assert!(known < pair, "{language:?}: {known} {pair}");
        let means_something = language.0 == "mandarin";
        assert_eq!(
            pair + 10 < other,
            means_something,
            "{language:?}: {pair} {other}"
        );
    }
}

#[test]
fn a_word_that_was_looked_up_is_harder_than_one_that_was_only_heard() {
    let (_dir, workspace) = world();
    let talk = Talk::in_a(&workspace, ("spanish", "spanish-mexico"));
    // Both come up as often. In the second message one word was looked up, and nobody has written down which one.
    for known in ["mesa", "silla"] {
        for _ in 0..3 {
            talk.goes_on("…", known);
        }
    }
    talk.goes_on("La mesa y el ladrillo.", "sí");
    talk.goes_on("…", "sí");
    talk.goes_on("La silla y la bufanda.", "sí");
    let turn = talk.goes_on("…", "sí");
    let learner = store::learner_id(&workspace.connection).unwrap();
    let before = talk.hardness();
    workspace
        .connection
        .execute(
            "INSERT INTO pacing_moves(learner_id,language_id,variety_id,side,conversation_id,source_kind,source_id,cause,looked_up,
               message_units,step,in_a_row,found,below,policy_id)
             VALUES(?1,'spanish','spanish-mexico','understanding',?2,'turn',?3,'looked_up',1,5,1,0,0,0,'test')",
            [&learner, &talk.chat, &turn],
        )
        .unwrap();
    let after = talk.hardness();
    let both = |hardness: &Hardness| {
        ["ladrillo", "bufanda", "silla"].map(|text| hardness.line(text).hardness)
    };
    let ([brick, scarf, chair], [brick_now, scarf_now, chair_now]) = (both(&before), both(&after));
    assert_eq!(brick, scarf);
    // It is taken to be the one that they knew least.
    assert!(scarf_now > scarf, "{scarf} {scarf_now}");
    assert_eq!((brick_now, chair_now), (brick, chair));
}

#[test]
fn as_long_as_little_is_known_the_level_says_where_to_begin() {
    for language in ["spanish", "arabic", "japanese"] {
        let (_dir, workspace) = world();
        let variety = workspace
            .config
            .language(language)
            .unwrap()
            .default_variety
            .clone();
        let talk = Talk::in_a(&workspace, (language, &variety));
        let phrases = workspace
            .config
            .practice_phrases(language, Some(&variety))
            .unwrap();
        let levels = [
            Difficulty::AbsoluteZero,
            Difficulty::Beginner,
            Difficulty::Intermediate,
            Difficulty::Advanced,
            Difficulty::Fluent,
        ];
        let middle = |lines: &[String], hardness: &Hardness| {
            let mut all: Vec<u8> = lines
                .iter()
                .map(|line| hardness.line(line).hardness)
                .collect();
            all.sort_unstable();
            all[all.len() / 2]
        };
        let mut before: Option<[u8; 4]> = None;
        for level in levels {
            let learner = store::learner_id(&workspace.connection).unwrap();
            let spot = Spot {
                learner: &learner,
                language,
                variety: &variety,
            };
            let stay = pace::Steer::Stay {
                level: level.clone(),
            };
            pace::steer(&workspace.connection, &workspace.config, spot, &stay).unwrap();
            let hardness = talk.hardness();
            let sets = [
                &phrases.absolute_zero,
                &phrases.beginner,
                &phrases.intermediate,
                &phrases.advanced,
            ];
            let now = sets.map(|set| middle(set, &hardness));
            assert!(
                now.windows(2).all(|two| two[0] < two[1]),
                "{language} {level:?}: {now:?}"
            );
            if let Some(before) = before {
                let easier = before.iter().zip(&now).all(|(before, now)| before >= now);
                assert!(
                    easier && before[0] > now[0],
                    "{language} {level:?}: {before:?} {now:?}"
                );
            }
            before = Some(now);
        }
    }
}

/// What is known of something after all of this has happened.
fn after(events: &[(&str, &str)]) -> Hard {
    let (_dir, workspace) = world();
    let talk = Talk::in_a(&workspace, ("spanish", "spanish-mexico"));
    for (who, text) in events {
        match *who {
            "told" => talk.goes_on(text, "…"),
            _ => talk.goes_on("…", text),
        };
    }
    talk.hardness().line("ladrillo")
}

#[test]
fn hearing_a_word_helps_less_than_saying_it() {
    let heard = vec![("told", "ladrillo"); 4];
    let said = vec![("said", "ladrillo"); 4];
    let (nothing, heard, said) = (after(&[]), after(&heard), after(&said));
    assert!(said.hardness + 20 < heard.hardness, "{said:?} {heard:?}");
    assert!(heard.hardness < nothing.hardness, "{heard:?} {nothing:?}");
}

/// The same for a village in which something was played.
fn now(workspace: &Store, village: &VillageView) -> Hardness {
    let learner = store::learner_id(&workspace.connection).unwrap();
    let spot = Spot {
        learner: &learner,
        language: &village.language_id,
        variety: &village.variety_id,
    };
    Hardness::of(&workspace.connection, &workspace.config, spot).unwrap()
}

#[test]
fn a_word_that_was_opened_at_the_bar_is_harder_and_what_came_is_easier() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = lifting::begin(&workspace, &village).unwrap();
    let line = &round.lines[1];
    let words: Vec<&str> = line.text.trim_end_matches('.').split(' ').collect();
    let (opened, missed, came) = (words[3], words[7], words[4]);
    let of = || [opened, missed, came].map(|word| now(&workspace, &village).line(word).hardness);
    let before = of();
    gym::peek(
        &workspace.connection,
        &workspace.config,
        &gym::PeekGymLineInput {
            round_id: round.id.clone(),
            item_id: line.item_id.clone(),
            nth: 0,
            word: Some(3),
        },
    )
    .unwrap();
    // All of it but its last word.
    let said = words[..7].join(" ");
    let take = lifting::take(&workspace, &round, &line.item_id, &said, "accepted");
    let all = words.len() as u32;
    lifting::lift_with(&workspace, &round, &line.item_id, 0, all, &take).unwrap();
    let after = of();
    assert!(after[0] > before[0], "opened: {before:?} {after:?}");
    assert!(after[1] > before[1], "missed: {before:?} {after:?}");
    assert!(after[2] < before[2], "came: {before:?} {after:?}");
}

#[test]
fn what_was_brought_wrong_in_the_cafe_is_harder_and_what_was_understood_easier() {
    let (_dir, workspace) = world();
    let village = serving::with_cafe(&workspace);
    let shift = serving::begin(&workspace, &village, false).unwrap();
    // Nobody wants the same as whoever stood there before them. The words around it can be the same, so only the thing itself is
    // looked at, which comes last.
    let [wrong, right] = [0, 1].map(|nth| &shift.guests[nth]);
    let of = || {
        [wrong, right].map(|guest| {
            let thing = guest.back.split(' ').next_back().unwrap();
            now(&workspace, &village).line(thing).hardness
        })
    };
    let before = of();
    serving::serve(&workspace, &shift, 0, &[], false).unwrap();
    for guest in [wrong, right] {
        serving::serve(&workspace, &shift, guest.nth, &guest.wants, false).unwrap();
    }
    let after = of();
    assert!(after[0] > before[0], "{before:?} {after:?}");
    assert!(after[1] < before[1], "{before:?} {after:?}");
}
