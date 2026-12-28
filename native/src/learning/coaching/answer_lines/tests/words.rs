use super::super::words::{Asked, Part, made};
use super::*;

fn asked(id: &str, level: Difficulty) -> Asked {
    let prompt = &CONTENT.conversation_prompt().lines;
    asks(id, level, &cafe(), |about| Asked::new(prompt, about))
}

fn words() -> Value {
    json!({
        "answers": ["Un café, por favor. | A coffee, please.", "No quiero chocolate. | I don’t want chocolate.", "Me llamo .... | My name is ....", "¿Qué tienes? | What do you have?"],
        "asks": "¿...?", "says": "....", "pause": ",",
        "doing": ["quiero | I want", "tomo | I drink", "tengo | I have", "me gusta | I like"],
        "thing": ["café | coffee", "chocolate | chocolate", "pan | bread", "azúcar | sugar"],
        "quality": ["caliente | hot", "hoy | today", "mucho | a lot", "aquí | here"],
        "small": ["un | a", "no | not", "qué | what", "con | with"],
        "phrase": ["sí | yes", "no | no", "por favor | please"],
    })
}

fn chosen(change: impl Fn(&mut Value)) -> crate::model::Result<WordsToBuild> {
    let mut written = words();
    change(&mut written);
    made::chosen(
        &completion(&written),
        &asked("spanish", Difficulty::Beginner),
    )
}

/// The words of a kind, as they are shown.
fn of(words: &WordsToBuild, kind: WordKind) -> Vec<&str> {
    let of = words.words.iter().filter(|word| word.kind == kind);
    of.map(|word| word.text.as_str()).collect()
}

fn texts(forms: &[WordForm]) -> Vec<&str> {
    forms.iter().map(|form| form.text.as_str()).collect()
}

/// What a writer answers who has only two verbs and three other words to say something about.
fn forms(request: &graph::Request) -> Value {
    let sent = request.text_request("a".into(), "o".into()).unwrap();
    let given = &sent.messages[1].content;
    let has = |word: &str| given.contains(&format!("- {word} |"));
    let mut written = Vec::new();
    if has("quiero") {
        written.push(json!({"base": "quiero", "before": ["quise | I wanted"], "later": ["querré | I will want"],
            "now": ["quiero | I want", "quieres | you want", "quiere | he, she wants", "querer | to want"]}));
    }
    if has("tengo") {
        written.push(json!({"base": "tengo", "before": ["tuve | I had"], "later": [], "now": ["tengo | I have"]}));
    }
    if has("café") {
        written.push(json!({"base": "café", "forms": ["café | coffee", "cafés | coffees"]}));
        written.push(json!({"base": "un", "forms": ["un | a (el)", "una | a (la)"]}));
        written.push(json!({"base": "hoy", "forms": ["hoy | today"]}));
    }
    json!({"words": written})
}

#[test]
fn the_writer_is_asked_for_words_of_every_kind_and_then_for_their_forms() {
    let asked = asked("spanish", Difficulty::Beginner);
    for part in [
        "Spanish (",
        "three to six words",
        "doing: verbs, each in one form: the plain one",
        "in English",
    ] {
        assert!(asked.words.contains(part), "{part}");
    }
    assert!(asked.moment.contains("inside the café") && asked.moment.contains(SAID));
    assert!(asked.verbs.contains("before: every person") && asked.others.contains("of a noun"));
    for text in [&asked.words, &asked.verbs, &asked.others] {
        assert!(!text.contains('{'), "{text}");
        assert!(!text.contains("in Latin letters"), "{text}");
    }
    // Whoever has just begun can say something right away, and everybody else has to turn a verb first.
    let zero = self::asked("spanish", Difficulty::AbsoluteZero);
    assert!(zero.words.contains("each in one form: the one for “I”."));
    let fields = |part: Part| {
        let form = Asked::forms(part);
        let fields = form["properties"]["words"]["items"]["required"].clone();
        serde_json::from_value::<Vec<String>>(fields).unwrap()
    };
    assert_eq!(fields(Part::Verbs), ["base", "before", "later", "now"]);
    assert_eq!(fields(Part::Others), ["base", "forms"]);

    let prompt = &CONTENT.conversation_prompt().lines;
    let chat = asks("spanish", Difficulty::Beginner, &friend(), |about| {
        Asked::new(prompt, about)
    });
    assert!(chat.moment.contains("write messages") && !chat.moment.contains("brambles"));
    let mandarin = self::asked("mandarin", Difficulty::Beginner);
    assert!(mandarin.romanized && !mandarin.spaced);
    assert!(mandarin.words.contains("the same in Latin letters"));
}

#[tokio::test]
async fn first_come_the_words_and_then_their_forms() {
    let answer = |request: &graph::Request| {
        let choosing = request.schema().unwrap()["properties"]["doing"].is_object();
        if choosing { words() } else { forms(request) }
    };
    let beginner = Wanted::Words(asked("spanish", Difficulty::Beginner));
    let (steps, made) = run(beginner, answer).await;
    let turn = "conversation.turn-words-to-build: writer";
    assert_eq!(
        steps,
        [
            "conversation.choose-words-to-build: writer",
            turn,
            turn,
            turn
        ]
    );
    let mut words: WordsToBuild = serde_json::from_value(made[0]["value"].clone()).unwrap();
    assert!(words.spaced);
    assert_eq!(words.marks.asks, "¿…?");
    assert_eq!(
        (words.marks.says.as_str(), words.marks.pause.as_str()),
        ("….", ",")
    );
    // What only the learner knows is left open.
    let ideas: Vec<_> = words
        .ideas
        .iter()
        .map(|idea| idea.meaning.as_str())
        .collect();
    assert_eq!(
        ideas,
        [
            "A coffee, please.",
            "I don’t want chocolate.",
            "My name is …",
            "What do you have?"
        ]
    );
    assert_eq!(
        of(&words, WordKind::Doing),
        ["quiero", "tomo", "tengo", "me gusta"]
    );
    // The same word by itself and within a line are two.
    assert!(of(&words, WordKind::Small).contains(&"no"));
    assert_eq!(of(&words, WordKind::Phrase), ["sí", "no", "por favor"]);
    // Nobody has to wait for the forms of what is only said whole.
    let settled = |words: &WordsToBuild| {
        let settled = words.words.iter().filter(|word| word.forms.is_some());
        settled.count()
    };
    assert_eq!(settled(&words), 3);

    for part in &made[1..] {
        assert_eq!(part["source"]["id"], "message");
        words.turn(serde_json::from_value(part["value"].clone()).unwrap());
    }
    assert_eq!(settled(&words), words.words.len());
    let forms = |text: &str| {
        let word = words.words.iter().find(|word| word.text == text);
        word.unwrap().forms.clone().unwrap()
    };
    let want = forms("quiero");
    assert_eq!(texts(&want.now), ["quiero", "quieres", "quiere", "querer"]);
    assert_eq!(
        (texts(&want.before), texts(&want.later)),
        (vec!["quise"], vec!["querré"])
    );
    assert_eq!(texts(&forms("tengo").before), ["tuve"]);
    assert_eq!(texts(&forms("café").now), ["café", "cafés"]);
    // One that has only itself never changes, and neither does one that nothing was said about.
    assert_eq!(forms("hoy"), WordForms::default());
    assert_eq!(forms("pan"), WordForms::default());
}

#[test]
fn an_idea_is_written_the_way_a_line_is_written() {
    let words = chosen(|written| {
        written["answers"][0] = json!("Sí , hablo ... | Yes , I speak ...");
        written["answers"][1] = json!("¿ Qué tal ? | Ça va ?");
    });
    let ideas = words.unwrap().ideas;
    let written = |nth: usize| [ideas[nth].text.as_str(), ideas[nth].meaning.as_str()];
    assert_eq!(written(0), ["Sí, hablo …", "Yes, I speak …"]);
    // A space before a question mark is right in French.
    assert_eq!(written(1)[1], "Ça va ?");
}

#[test]
fn every_word_that_can_change_is_asked_about_once() {
    let asked = asked("spanish", Difficulty::AbsoluteZero);
    let words = chosen(|_| ()).unwrap();
    let given = Part::ALL.map(|part| asked.turning(part, &words)[1].clone());
    let times = |word: &str| {
        let line = format!("- {word} |");
        given.iter().filter(|given| given.contains(&line)).count()
    };
    for word in &words.words {
        // What is only said whole has no forms.
        let phrase = word.kind == WordKind::Phrase && word.text != "no";
        assert_eq!(times(&word.text), usize::from(!phrase), "{}", word.text);
    }
    let [verbs, more, others] = given;
    assert!(
        verbs.contains("- quiero | I want (verb)") && more.contains("- me gusta | I like (verb)")
    );
    assert!(others.contains("- un | a (small word)"));
    assert!(verbs.contains("Lines:\n- Un café, por favor."), "{verbs}");
}

#[test]
fn an_entry_that_cannot_be_used_is_left_out() {
    let words = chosen(|written| {
        written["thing"] = json!([
            "café",
            "pan | bread",
            "Pan | loaf",
            " | nothing",
            "azúcar |  sugar "
        ]);
    });
    assert_eq!(of(&words.unwrap(), WordKind::Thing), ["pan", "azúcar"]);
    // With next to nothing to choose from there is no line of one's own.
    let expected = |failure: crate::model::AppError| failure.diagnostics.unwrap().to_string();
    let few =
        chosen(|written| written["doing"] = json!(["quiero | I want", "tomo", "tengo", "voy"]));
    assert!(expected(few.unwrap_err()).contains("at least two verbs"));
}

#[test]
fn no_word_is_lost_over_a_mark() {
    let whole = chosen(|_| ()).unwrap();
    for (field, strange) in [
        ("says", json!("… . , … !")),
        ("says", json!("Quiero un café, por favor. ¿Y tú?")),
        ("asks", json!("¿ … ? , ¡ … !")),
        ("pause", json!("… , …")),
        ("pause", json!("coma")),
    ] {
        let made = chosen(|written| written[field] = strange.clone()).unwrap();
        assert_eq!(made, whole, "{field}: {strange}");
    }
    // They are missing altogether, or there is something that nobody asked for.
    let made = chosen(|written| {
        written.as_object_mut().unwrap().remove("says");
        written["note"] = json!("…");
    });
    assert_eq!(made.unwrap().words, whole.words);
}

#[test]
fn marks_are_what_stands_around_the_words_in_any_writing() {
    for (says, asks, pause, expected) in [
        ("....", "¿...?", ",", ["….", "¿…?", ","]),
        ("…。", "…？", "，", ["…。", "…？", "，"]),
        ("...", "...؟", "،", ["…", "…؟", "،"]),
        // The writer leaves out where the words go.
        (".", "؟", "،", ["….", "…؟", "،"]),
        ("", "¿?", ",", ["…", "¿…?", ","]),
        (
            "Quiero un café.",
            "¿Quieres un café?",
            ",",
            ["….", "¿…?", ","],
        ),
        // A word that asks lies there as a word, and is no mark.
        ("…。", "…吗？", "、", ["…。", "…？", "、"]),
    ] {
        let words = chosen(|written| {
            written["says"] = json!(says);
            written["asks"] = json!(asks);
            written["pause"] = json!(pause);
        });
        let LineMarks { says, asks, pause } = words.unwrap().marks;
        assert_eq!([says, asks, pause], expected);
    }
}

#[test]
fn a_word_that_leans_on_the_next_one_is_known_by_its_hyphen() {
    let arabic = asked("arabic", Difficulty::Beginner);
    let mut written = words();
    written["small"] = json!([
        "و- | wa- | and",
        "شُو | shū | what",
        "مَا | mā | not",
        "مَع | ma‘ | with"
    ]);
    written["doing"] = json!(["بِدِّي | biddī | I want", "بَحِبّ | baḥibb | I like"]);
    let words = made::chosen(&completion(&written), &arabic).unwrap();
    let small: Vec<_> = words
        .words
        .iter()
        .filter(|word| word.kind == WordKind::Small)
        .collect();
    assert_eq!((small[0].text.as_str(), small[0].joined), ("و", true));
    assert!(small[1..].iter().all(|word| !word.joined));
    assert_eq!(small[1].romanized.as_deref(), Some("shū"));

    // An article that is part of the word stays, and a slip into other letters does not.
    let turned = |word: &str, forms: Value| {
        let mut words = words.clone();
        words.words[0].kind = WordKind::Thing;
        words.words[0].text = word.into();
        let written = json!({"words": [{"base": word, "forms": forms}]});
        let turned = made::turned(&completion(&written), &arabic, &words, Part::Others).unwrap();
        let forms = turned.into_iter().find(|one| one.nth == 0).unwrap().forms;
        texts(&forms.now)
            .into_iter()
            .map(str::to_owned)
            .collect::<Vec<_>>()
    };
    assert_eq!(
        turned(
            "خُبِز",
            json!([
                "خُبِز | khubiz | bread",
                "الخُبِز | al-khubiz | the bread",
                "خُبtِز | khubtiz | bread"
            ])
        ),
        ["خُبِز", "الخُبِز"]
    );
}

#[test]
fn a_form_can_stand_where_its_word_stands() {
    let spanish = asked("spanish", Difficulty::Beginner);
    let words = chosen(|_| ()).unwrap();
    let turned = |part, written: Value| {
        made::turned(
            &completion(&json!({"words": written})),
            &spanish,
            &words,
            part,
        )
        .unwrap()
    };
    let nouns = turned(
        Part::Others,
        json!([{"base": "cafe", "forms": ["el café | the coffee", "cafés | coffees", "cafés | coffees", "cafés"]}]),
    );
    // The article lies there as a word of its own, and whoever turned the word can turn it back.
    let coffee = &nouns
        .iter()
        .find(|one| words.words[one.nth].text == "café")
        .unwrap()
        .forms;
    assert_eq!(texts(&coffee.now), ["café", "cafés"]);
    assert_eq!(coffee.now[0].meaning, "coffee");
    // The writer names it the way a dictionary would, and has the word itself among its forms.
    let verbs = turned(
        Part::MoreVerbs,
        json!([{"base": "gustar", "now": ["te gusta | you like", "me gusta | I like"], "before": [], "later": []}]),
    );
    assert_eq!(verbs.len(), 2);
    let like = verbs
        .iter()
        .find(|one| words.words[one.nth].text == "me gusta")
        .unwrap();
    assert_eq!(texts(&like.forms.now), ["te gusta", "me gusta"]);
}

#[test]
fn the_same_words_keep_the_forms_that_are_there() {
    let bare = chosen(|_| ()).unwrap();
    let mut there = bare.clone();
    there.turn(vec![made::Turned {
        nth: 0,
        forms: WordForms {
            before: vec![there_form()],
            ..WordForms::default()
        },
    }]);
    assert_eq!(bare.clone().keeping(Some(there.clone())), there);
    assert_eq!(bare.clone().keeping(None), bare);
    let others = chosen(|written| written["thing"][0] = json!("té | tea")).unwrap();
    assert_eq!(others.clone().keeping(Some(there)), others);
}

fn there_form() -> WordForm {
    WordForm {
        text: "quise".into(),
        romanized: None,
        meaning: "I wanted".into(),
    }
}
