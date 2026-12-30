use super::*;

/// Which of all of them was said.
fn of(texts: &[&str], said: &str) -> Option<usize> {
    let places: Vec<usize> = (0..texts.len()).collect();
    find(texts.iter().copied(), &places, said)
}

/// Each of them is known when it is said right, and so is what else was heard.
fn all(texts: &[&str], heard: &[(&str, Option<usize>)]) {
    for (place, text) in texts.iter().enumerate() {
        assert_eq!(of(texts, text), Some(place), "{text}");
    }
    for (said, place) in heard {
        assert_eq!(of(texts, said), *place, "{said}");
    }
}

#[test]
fn an_article_does_not_decide_and_whatever_tells_them_apart_does() {
    all(
        &["la mesa", "la cama", "el gato", "un café"],
        &[
            ("La mesa.", Some(0)),
            ("mesa", Some(0)),
            ("la masa", Some(0)),
            ("el mesa", Some(0)),
            ("eh, la, la cama", Some(1)),
            ("Cafe", Some(3)),
            ("la", None),
            ("el", None),
            ("la silla", None),
            ("Gracias.", None),
            ("", None),
        ],
    );
    all(
        &["der Tisch", "der Stuhl", "die Tasse", "das Bett"],
        &[
            ("die Tisch", Some(0)),
            ("Stuhl", Some(1)),
            ("die Kasse", Some(2)),
            ("der", None),
            ("die", None),
            ("das Brot", None),
        ],
    );
    // Where the noun is the same, it is the other way around.
    all(
        &["la casa", "una casa", "mi casa"],
        &[("casa", None), ("una casa grande", Some(1))],
    );
}

#[test]
fn an_article_that_is_a_part_of_the_word_does_not_decide_either() {
    all(
        &["الباب", "الكتاب", "القلم", "فنجان قهوة"],
        &[
            ("اَلْكِتَابُ", Some(1)),
            ("الكتب", Some(1)),
            ("كتاب", Some(1)),
            ("فنجان", Some(3)),
            // Two of five letters are the same, but only those that most of them have.
            ("الله", None),
            ("الكلام", None),
            ("ال", None),
        ],
    );
    // At the end of a word it is the same.
    all(
        &["huset", "bordet", "brevet", "stolen"],
        &[("bordet där", Some(1)), ("djuret", None), ("stol", Some(3))],
    );
}

#[test]
fn signs_that_several_have_do_not_decide_where_no_spaces_are_written() {
    all(
        &["水", "お茶", "お水", "コーヒー"],
        &[
            ("お茶をください", Some(1)),
            ("茶", Some(1)),
            ("コーヒ", Some(3)),
            ("お", None),
            ("はい", None),
        ],
    );
    all(
        &["红茶", "绿茶", "红酒"],
        &[("我要绿茶", Some(1)), ("茶", None), ("红", None)],
    );
    all(
        &["แมว", "หมา", "น้ำ", "น้ำชา"],
        &[("น้ำชา ครับ", Some(3)), ("แมวดำ", Some(0)), ("ครับ", None)],
    );
}

#[test]
fn a_short_word_by_itself_has_to_come_close() {
    all(
        &["sí", "no", "té", "pan"],
        &[
            ("Si", Some(0)),
            ("van", Some(3)),
            ("paz y sol", Some(3)),
            ("de", None),
            ("yo", None),
        ],
    );
    // One letter apart it has to be the one or the other.
    all(
        &["perro", "cerro", "gato", "pato"],
        &[("berro", None), ("bato", None), ("gatos", Some(2))],
    );
    all(&["pero", "perro"], &[]);
}

#[test]
fn the_longer_of_two_is_meant_only_if_what_it_has_besides_was_said() {
    all(
        &["la casa", "la casa blanca", "la casa roja"],
        &[
            ("la casa blanco", Some(1)),
            ("casa roja", Some(2)),
            ("casa", Some(0)),
            ("la casa verde", Some(0)),
        ],
    );
}

#[test]
fn two_in_one_breath_are_the_likelier_one_and_everything_at_once_is_nothing() {
    let texts = ["la mesa", "la cama", "el gato", "un café"];
    let both = "la mesa, la cama";
    assert_eq!(find(texts, &[1, 0], both), Some(1));
    assert_eq!(find(texts, &[0, 1], both), Some(0));
    assert_eq!(find(texts, &[2, 1], both), Some(1));
    assert_eq!(of(&texts, &texts.join(". ")), None);
    // What was not likely is not looked for, and the rest still tells how much a word says.
    assert_eq!(find(texts, &[2, 3], "la cama"), None);
    assert_eq!(find(texts, &[0], "la"), None);
    assert_eq!(find(texts, &[], "la cama"), None);
    assert_eq!(find(texts, &[7], "la cama"), None);
}

#[test]
fn texts_are_apart_if_neither_is_easily_taken_for_the_other() {
    for (one, other, are) in [
        ("la mesa", "la cama", true),
        ("der Stuhl", "der Tisch", true),
        ("الباب", "البيت", true),
        ("红茶", "绿茶", true),
        ("el gato", "el pato", false),
        ("pero", "perro", false),
        ("الكتاب", "الكتب", false),
        ("una taza", "una taza pintada", false),
        ("น้ำ", "น้ำชา", false),
        ("El té", "el te", false),
    ] {
        assert_eq!(apart(one, other), are, "{one} / {other}");
        assert_eq!(apart(other, one), are, "{other} / {one}");
    }
}
