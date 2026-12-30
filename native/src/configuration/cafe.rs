//! What guests order at the counter of a café, in every open language (`content/world/cafe.yaml`). An order is put together
//! from what somebody wants and how they say it, so that a handful of lines makes many of them.
use super::{Language, Result, error, identity::ReviewStatus};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const PATH: &str = "world/cafe.yaml";
/// Nobody wants more than so many of one thing, and nobody wants more things than that.
pub const MOST: usize = 3;
/// Where an order stands in what somebody says, and where its parts do.
const ORDER: &str = "{order}";
const PARTS: [&str; MOST] = ["{0}", "{1}", "{2}"];

/// Something from the menu. They stand in the order in which they come onto it.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CafeGood {
    pub id: String,
    /// Interface text.
    pub label: String,
}

/// Only what a variety says differently.
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields, default)]
pub struct CafeVariety {
    pub goods: BTreeMap<String, Vec<String>>,
    pub two: Option<String>,
    pub three: Option<String>,
    pub orders: Vec<String>,
    pub more: Vec<String>,
    pub instead: Vec<String>,
    pub remarks: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CafeLanguage {
    pub review: ReviewStatus,
    /// One, two and three of it, as somebody says it who orders it.
    pub goods: BTreeMap<String, Vec<String>>,
    /// How two and three things are said together.
    pub two: String,
    pub three: String,
    /// How an order is told.
    pub orders: Vec<String>,
    /// How something is added to one, and how somebody changes their mind and wants only what they say then.
    pub more: Vec<String>,
    pub instead: Vec<String>,
    /// What somebody says before that has nothing to do with it.
    pub remarks: Vec<String>,
    #[serde(default)]
    pub varieties: BTreeMap<String, CafeVariety>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CafeBook {
    pub schema_version: u32,
    pub revision: String,
    pub goods: Vec<CafeGood>,
    pub languages: BTreeMap<String, CafeLanguage>,
}

/// So many of one thing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wanted<'a> {
    pub good: &'a str,
    pub count: usize,
}

/// How somebody tells what they want.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Telling {
    Plain,
    /// The last thing comes to their mind afterwards.
    More,
    /// They want something else first, and then only the rest.
    Instead,
}

/// How people order where one variety is spoken.
#[derive(Debug, Clone, Copy)]
pub struct Counter<'c> {
    language: &'c CafeLanguage,
    variety: Option<&'c CafeVariety>,
}

/// The first letter as a capital, in scripts that have them.
fn capital(text: &str) -> String {
    let mut letters = text.chars();
    let first = letters.next().map(char::to_uppercase);
    first.into_iter().flatten().chain(letters).collect()
}

/// Whether a sentence begins after this.
fn begins(before: &str) -> bool {
    let last = before
        .trim_end()
        .trim_end_matches(['¿', '¡'])
        .trim_end()
        .chars()
        .last();
    last.is_none_or(|last| matches!(last, '.' | '!' | '?' | '…' | '。' | '！' | '？' | '।' | '۔'))
}

/// Puts words where `mark` stands, with a capital letter at the beginning of a sentence.
fn put(line: &str, mark: &str, words: &str) -> String {
    match line.split_once(mark) {
        Some((before, after)) if begins(before) => format!("{before}{}{after}", capital(words)),
        Some((before, after)) => format!("{before}{words}{after}"),
        None => line.to_owned(),
    }
}

impl<'c> Counter<'c> {
    fn lines(
        &self,
        own: impl Fn(&'c CafeVariety) -> &'c Vec<String>,
        shared: &'c [String],
    ) -> &'c [String] {
        self.variety
            .map(own)
            .filter(|lines| !lines.is_empty())
            .map_or(shared, Vec::as_slice)
    }

    fn joined(
        &self,
        own: impl Fn(&'c CafeVariety) -> Option<&'c String>,
        shared: &'c str,
    ) -> &'c str {
        self.variety.and_then(own).map_or(shared, String::as_str)
    }

    /// So many of something, in words. Nothing if it is not on the menu here.
    pub fn say(&self, wanted: &Wanted<'_>) -> Option<&'c str> {
        let own = self.variety.and_then(|own| own.goods.get(wanted.good));
        let forms = own.or_else(|| self.language.goods.get(wanted.good))?;
        forms.get(wanted.count.checked_sub(1)?).map(String::as_str)
    }

    /// Everything that somebody wants, as they say it in one go.
    pub fn list(&self, wants: &[Wanted<'_>]) -> Option<String> {
        let said: Vec<&str> = wants
            .iter()
            .map(|wanted| self.say(wanted))
            .collect::<Option<_>>()?;
        let line = match said.len() {
            1 => return Some(said[0].to_owned()),
            2 => self.joined(|own| own.two.as_ref(), &self.language.two),
            3 => self.joined(|own| own.three.as_ref(), &self.language.three),
            _ => return None,
        };
        // Whatever stands at the beginning gets its capital with the order that it becomes a part of.
        let mut whole = line.to_owned();
        for (mark, words) in PARTS.iter().zip(said) {
            whole = whole.replacen(mark, words, 1);
        }
        Some(whole)
    }

    /// An order as somebody tells it. `first` is what comes before the last part of it: what they want besides, or what
    /// they wanted at first. `pick` chooses one of so many ways of saying something.
    pub fn tell(
        &self,
        telling: Telling,
        first: &[Wanted<'_>],
        rest: &[Wanted<'_>],
        remark: bool,
        mut pick: impl FnMut(usize) -> usize,
    ) -> Option<String> {
        let mut one = |lines: &'c [String]| lines.get(pick(lines.len())).map(String::as_str);
        let order = match telling {
            Telling::Plain => {
                let all: Vec<Wanted<'_>> = first.iter().chain(rest).cloned().collect();
                let line = one(self.lines(|own| &own.orders, &self.language.orders))?;
                put(line, ORDER, &self.list(&all)?)
            }
            Telling::More | Telling::Instead => {
                let line = one(if telling == Telling::More {
                    self.lines(|own| &own.more, &self.language.more)
                } else {
                    self.lines(|own| &own.instead, &self.language.instead)
                })?;
                put(
                    &put(line, PARTS[0], &self.list(first)?),
                    PARTS[1],
                    &self.list(rest)?,
                )
            }
        };
        if !remark {
            return Some(order);
        }
        let before = one(self.lines(|own| &own.remarks, &self.language.remarks))?;
        // Where sentences have no space between them, these have none either.
        let space = if before.ends_with(['。', '！', '？']) {
            ""
        } else {
            " "
        };
        Some(format!("{before}{space}{order}"))
    }
}

/// Whether every mark stands in a line once, and nothing else in braces does.
fn marked(line: &str, marks: &[&str]) -> bool {
    !line.trim().is_empty()
        && marks.iter().all(|mark| line.matches(mark).count() == 1)
        && line.matches(['{', '}']).count() == marks.len() * 2
}

fn check(path: &str, name: &str, lines: &[String], marks: &[&str]) -> Result<()> {
    if lines.iter().all(|line| marked(line, marks)) {
        return Ok(());
    }
    Err(error(
        format!("{path}.{name}"),
        "invalid_cafe_line",
        if marks.is_empty() {
            "Expected plain text.".to_owned()
        } else {
            format!("Every line needs {} exactly once.", marks.join(" and "))
        },
    ))
}

impl CafeBook {
    /// How people order in a variety. Nothing for a language that nobody has written the menu in.
    pub fn counter(&self, language: &str, variety: &str) -> Option<Counter<'_>> {
        let language = self.languages.get(language)?;
        Some(Counter {
            language,
            variety: language.varieties.get(variety),
        })
    }

    pub fn validate(&self, languages: &[Language], open: &[String]) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(PATH, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(PATH, "empty_revision", "Expected non-empty text."));
        }
        let mut goods = BTreeSet::new();
        for good in &self.goods {
            if good.label.trim().is_empty() || !goods.insert(good.id.as_str()) {
                return Err(error(
                    format!("{PATH}#goods.{}", good.id),
                    "invalid_good",
                    "What is on the menu needs distinct ids and a label.",
                ));
            }
        }
        if let Some(missing) = open.iter().find(|id| !self.languages.contains_key(*id)) {
            return Err(error(
                PATH,
                "missing_language",
                format!("Nobody can order anything in '{missing}' yet."),
            ));
        }
        for (id, language) in &self.languages {
            let path = format!("{PATH}#languages.{id}");
            let known = languages
                .iter()
                .find(|known| known.id == *id)
                .ok_or_else(|| error(&path, "unknown_language", "This language is not known."))?;
            Self::validate_language(&path, language, &goods)?;
            for (id, variety) in &language.varieties {
                let path = format!("{path}.varieties.{id}");
                if !known.varieties.iter().any(|variety| variety.id == *id) {
                    return Err(error(
                        path,
                        "unknown_variety",
                        "This variety is not one of the language.",
                    ));
                }
                Self::validate_variety(&path, variety, &goods)?;
            }
        }
        Ok(())
    }

    fn validate_language(
        path: &str,
        language: &CafeLanguage,
        goods: &BTreeSet<&str>,
    ) -> Result<()> {
        let written: BTreeSet<&str> = language.goods.keys().map(String::as_str).collect();
        if written != *goods {
            return Err(error(
                format!("{path}.goods"),
                "incomplete_menu",
                "Everything on the menu has a name, and nothing else has.",
            ));
        }
        Self::validate_goods(path, &language.goods)?;
        for (name, lines) in [
            ("orders", &language.orders),
            ("more", &language.more),
            ("instead", &language.instead),
            ("remarks", &language.remarks),
        ] {
            if lines.is_empty() {
                return Err(error(
                    format!("{path}.{name}"),
                    "missing_line",
                    "Expected at least one line.",
                ));
            }
        }
        check(
            path,
            "two",
            std::slice::from_ref(&language.two),
            &PARTS[..2],
        )?;
        check(path, "three", std::slice::from_ref(&language.three), &PARTS)?;
        check(path, "orders", &language.orders, &[ORDER])?;
        check(path, "more", &language.more, &PARTS[..2])?;
        check(path, "instead", &language.instead, &PARTS[..2])?;
        check(path, "remarks", &language.remarks, &[])
    }

    fn validate_variety(path: &str, variety: &CafeVariety, goods: &BTreeSet<&str>) -> Result<()> {
        if let Some(unknown) = variety.goods.keys().find(|id| !goods.contains(id.as_str())) {
            return Err(error(
                format!("{path}.goods.{unknown}"),
                "unknown_good",
                "This is not on the menu.",
            ));
        }
        Self::validate_goods(path, &variety.goods)?;
        check(path, "two", variety.two.as_slice(), &PARTS[..2])?;
        check(path, "three", variety.three.as_slice(), &PARTS)?;
        check(path, "orders", &variety.orders, &[ORDER])?;
        check(path, "more", &variety.more, &PARTS[..2])?;
        check(path, "instead", &variety.instead, &PARTS[..2])?;
        check(path, "remarks", &variety.remarks, &[])
    }

    /// One, two and three of everything are said in different ways, or nobody could tell them apart by ear.
    fn validate_goods(path: &str, goods: &BTreeMap<String, Vec<String>>) -> Result<()> {
        let mut said = BTreeSet::new();
        for (id, forms) in goods {
            let distinct = forms.iter().all(|form| said.insert(form.trim()));
            if forms.len() != MOST || !distinct || !forms.iter().all(|form| marked(form, &[])) {
                return Err(error(
                    format!("{path}.goods.{id}"),
                    "invalid_forms",
                    "Expected one, two and three of it, all of them different.",
                ));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    fn book() -> CafeBook {
        Registry::bundled().unwrap().cafe().clone()
    }

    fn want(good: &str, count: usize) -> Wanted<'_> {
        Wanted { good, count }
    }

    fn told(language: &str, variety: &str, telling: Telling, nth: usize, remark: bool) -> String {
        let book = book();
        let counter = book.counter(language, variety).unwrap();
        let first = [want("coffee", 2)];
        let rest = [want("cake", 1)];
        counter
            .tell(telling, &first, &rest, remark, |of| nth % of)
            .unwrap()
    }

    #[test]
    fn an_order_is_said_as_people_say_it_there() {
        let mexico = |telling, nth, remark| told("spanish", "spanish-mexico", telling, nth, remark);
        assert_eq!(
            mexico(Telling::Plain, 0, false),
            "Dos cafés y una rebanada de pastel, por favor."
        );
        assert_eq!(
            mexico(Telling::Plain, 2, false),
            "¡Hola! Dos cafés y una rebanada de pastel, por favor."
        );
        assert_eq!(
            mexico(Telling::Plain, 1, true),
            "Aquí huele muy bien. Quisiera dos cafés y una rebanada de pastel, por favor."
        );
        assert_eq!(
            mexico(Telling::More, 0, false),
            "Dos cafés, por favor. Ah, y una rebanada de pastel."
        );
        assert_eq!(
            mexico(Telling::Instead, 0, false),
            "Dos cafés, por favor. No, perdón, mejor una rebanada de pastel."
        );
        // A variety says what it says differently, and the rest as the whole language does.
        assert_eq!(
            told("spanish", "spanish-spain", Telling::Plain, 3, false),
            "¿Me pone dos cafés y un trozo de tarta, por favor?"
        );
        assert_eq!(
            told("japanese", "japanese-japan", Telling::Plain, 0, true),
            "すてきなお店ですね。コーヒーを二つとケーキを一つお願いします。"
        );
        assert_eq!(
            told("arabic", "arabic-levantine", Telling::Plain, 0, false),
            "فِنْجَانَيْن قَهْوِة وْقِطْعِة كَيْك، لَوْ سَمَحْت."
        );
    }

    #[test]
    fn everything_can_be_ordered_in_every_open_language_and_no_mark_is_left_in_it() {
        let config = Registry::bundled().unwrap();
        let book = config.cafe();
        let goods: Vec<&str> = book.goods.iter().map(|good| good.id.as_str()).collect();
        for open in &config.world_regions().open_languages {
            let known = config
                .languages
                .iter()
                .find(|language| language.id == *open)
                .unwrap();
            for variety in &known.varieties {
                let counter = book.counter(open, &variety.id).unwrap();
                for (at, good) in goods.iter().enumerate() {
                    let next = goods[(at + 1) % goods.len()];
                    let last = goods[(at + 2) % goods.len()];
                    for telling in [Telling::Plain, Telling::More, Telling::Instead] {
                        for nth in 0..10 {
                            let first = [want(good, 1 + nth % 3), want(next, 1 + at % 3)];
                            let rest = [want(last, 1 + (nth + at) % 3)];
                            let line = counter
                                .tell(telling, &first, &rest, nth > 4, |of| nth % of)
                                .unwrap();
                            assert!(!line.contains(['{', '}']), "{open}: {line}");
                            assert!(!line.contains("  "), "{open}: {line}");
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn a_menu_that_nobody_could_understand_is_refused() {
        let config = Registry::bundled().unwrap();
        let open = &config.world_regions().open_languages;
        let refused = |change: fn(&mut CafeBook)| {
            let mut book = book();
            change(&mut book);
            book.validate(&config.languages, open)
                .map_err(|error| error.code)
                .unwrap_err()
        };
        assert!(book().validate(&config.languages, open).is_ok());
        assert_eq!(
            refused(|book| drop(book.languages.remove("thai"))),
            "missing_language"
        );
        assert_eq!(
            refused(|book| {
                let spanish = book.languages.get_mut("spanish").unwrap();
                spanish.goods.remove("tea");
            }),
            "incomplete_menu"
        );
        // One and two of it sound the same.
        assert_eq!(
            refused(|book| {
                let spanish = book.languages.get_mut("spanish").unwrap();
                spanish.goods.get_mut("tea").unwrap()[1] = "un té".into();
            }),
            "invalid_forms"
        );
        assert_eq!(
            refused(|book| {
                let spanish = book.languages.get_mut("spanish").unwrap();
                spanish.more[0] = "{0}, por favor.".into();
            }),
            "invalid_cafe_line"
        );
        assert_eq!(
            refused(|book| {
                let spanish = book.languages.get_mut("spanish").unwrap();
                spanish
                    .varieties
                    .insert("spanish-nowhere".into(), CafeVariety::default());
            }),
            "unknown_variety"
        );
    }
}
