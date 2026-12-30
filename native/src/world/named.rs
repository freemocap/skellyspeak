//! What came with a language and has a name there: things in people's rooms, what the shop sells and the café serves, and the
//! lines of the phrasebook.
use crate::configuration::cafe::Wanted;
use crate::configuration::{LanguageContext, Registry};

/// The parts of the phrasebook that name things. Everything else in it is a phrase.
pub(super) const NAMING: [&str; 3] = ["choosing", "eating", "when"];
/// Where the learner's own word goes in a phrase.
const OPEN: char = '…';

pub(super) struct Named {
    /// What it is, as in “thing:lamp”, “item:warm-loaf”, “cafe:tea” and “phrase:soup”.
    pub id: String,
    pub text: String,
    /// What it means, as interface text.
    pub label: String,
}

/// The names of things.
pub(super) fn things(config: &Registry, context: &LanguageContext) -> Vec<Named> {
    things_in(config, &context.language_id, &context.variety_id)
}

/// The same in one variety of a language.
pub(super) fn things_in(config: &Registry, language: &str, variety: &str) -> Vec<Named> {
    let book = config.phrasebook();
    let things = book.things.iter().filter_map(|thing| {
        let line = book.thing(language, variety, &thing.id)?;
        Some(Named {
            id: format!("thing:{}", thing.id),
            text: line.text.clone(),
            label: thing.meaning.clone(),
        })
    });
    let goods = config.village_templates().shop_items.iter();
    let goods = goods.filter_map(|item| {
        Some(Named {
            id: format!("item:{}", item.id),
            text: book.name(language, variety, &item.id)?.to_owned(),
            label: item.label.clone(),
        })
    });
    let counter = config.cafe().counter(language, variety);
    let served = config.cafe().goods.iter().filter_map(|good| {
        let one = Wanted {
            good: &good.id,
            count: 1,
        };
        Some(Named {
            id: format!("cafe:{}", good.id),
            text: counter?.say(&one)?.to_owned(),
            label: good.label.clone(),
        })
    });
    things
        .chain(goods)
        .chain(served)
        .chain(phrases_in(config, language, variety, |group| {
            NAMING.contains(&group)
        }))
        .collect()
}

/// The lines of some parts of the phrasebook that are whole as they are.
pub(super) fn phrases<'c>(
    config: &'c Registry,
    context: &'c LanguageContext,
    wanted: impl Fn(&str) -> bool + 'c,
) -> impl Iterator<Item = Named> + 'c {
    phrases_in(config, &context.language_id, &context.variety_id, wanted)
}

/// The same in one variety of a language.
pub(super) fn phrases_in<'c>(
    config: &'c Registry,
    language: &'c str,
    variety: &'c str,
    wanted: impl Fn(&str) -> bool + 'c,
) -> impl Iterator<Item = Named> + 'c {
    let book = config.phrasebook();
    book.phrases
        .iter()
        .filter(move |phrase| wanted(&phrase.group))
        .filter_map(move |phrase| {
            let line = book.line(language, variety, &phrase.id)?;
            Some(Named {
                id: format!("phrase:{}", phrase.id),
                text: line.to_owned(),
                label: phrase.meaning.clone(),
            })
        })
        .filter(|named| !named.text.contains(OPEN) && !named.label.contains(OPEN))
}

/// What a phrase or a thing means, without the article that one of two may have.
pub(super) fn meaning(label: &str) -> String {
    let small = label.to_lowercase();
    let bare = ["a ", "an ", "the "]
        .into_iter()
        .find_map(|article| small.strip_prefix(article));
    bare.unwrap_or(&small).trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_parts_of_the_phrasebook_that_name_things_are_in_it() {
        let config = Registry::bundled().unwrap();
        let groups = &config.phrasebook().groups;
        for named in NAMING {
            assert!(groups.iter().any(|group| group.id == named), "{named}");
        }
        assert_eq!(meaning("A cat"), meaning("The cat"));
        assert_ne!(meaning("The cups"), meaning("A cup"));
    }

    #[test]
    fn everything_that_has_a_name_is_called_by_what_it_is() {
        let config = Registry::bundled().unwrap();
        let context = config
            .resolve("spanish", Some("spanish-mexico"), "english")
            .unwrap();
        let all = things(&config, &context);
        for (id, text, label) in [
            ("thing:lamp", "la lámpara", "The lamp"),
            ("item:warm-loaf", "un pan", "Loaf of bread"),
            ("cafe:tea", "un té", "Tea"),
            ("phrase:tomatoes", "Jitomates", "Tomatoes"),
        ] {
            let named = all.iter().find(|named| named.id == id).expect(id);
            assert_eq!((named.text.as_str(), named.label.as_str()), (text, label));
        }
        assert!(all.iter().all(|named| !named.text.contains('…')));
    }
}
