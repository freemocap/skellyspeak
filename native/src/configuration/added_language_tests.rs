use super::*;

#[test]
fn added_languages_resolve_through_the_standard_registry() {
    let registry = Registry::bundled().unwrap();
    for (id, tag, script, romanized) in [
        ("cantonese", "yue-Hant-HK", "traditional-chinese", true),
        ("greek", "el", "greek", true),
        ("thai", "th", "thai", true),
        ("korean", "ko", "hangul", true),
        ("japanese", "ja", "japanese", true),
        ("vietnamese", "vi", "latin", false),
        ("indonesian", "id", "latin", false),
        ("turkish", "tr", "latin", false),
        ("russian", "ru", "cyrillic", true),
        ("ukrainian", "uk", "cyrillic", true),
        ("bengali", "bn", "bengali", true),
        ("urdu", "ur", "arabic", true),
        ("polish", "pl", "latin", false),
        ("czech", "cs", "latin", false),
        ("slovak", "sk", "latin", false),
        ("bosnian-croatian-serbian", "hr", "latin", false),
        ("dutch", "nl", "latin", false),
        ("swedish", "sv", "latin", false),
        ("norwegian", "no", "latin", false),
        ("danish", "da", "latin", false),
        ("romanian", "ro", "latin", false),
        ("catalan", "ca", "latin", false),
        ("galician", "gl", "latin", false),
        ("hungarian", "hu", "latin", false),
        ("finnish", "fi", "latin", false),
        ("estonian", "et", "latin", false),
        ("bulgarian", "bg", "cyrillic", true),
        ("macedonian", "mk", "cyrillic", true),
        ("belarusian", "be", "cyrillic", true),
        ("marathi", "mr", "devanagari", true),
        ("malay", "ms", "latin", false),
        ("persian", "fa", "arabic", true),
        ("tagalog", "fil", "latin", false),
        ("nepali", "ne", "devanagari", true),
        ("swahili", "sw", "latin", false),
        ("kazakh", "kk", "cyrillic", true),
        ("armenian", "hy", "armenian", true),
        ("lithuanian", "lt", "latin", false),
        ("georgian", "ka", "georgian", true),
        ("latvian", "lv", "latin", false),
        ("maltese", "mt", "latin", false),
        ("icelandic", "is", "latin", false),
    ] {
        let language = registry.language(id).unwrap();
        assert_eq!(language.language_tag.as_deref(), Some(tag));
        let context = registry.resolve(id, None, "english").unwrap();
        assert_eq!(context.script, script);
        assert_eq!(
            context
                .external_tags
                .get("language_tag")
                .map(String::as_str),
            Some(tag)
        );
        assert_eq!(
            registry
                .active_romanization_scheme(id, None)
                .unwrap()
                .is_some(),
            romanized
        );
        assert_eq!(
            registry
                .starter_persona(id)
                .unwrap()
                .romanized_name
                .is_some(),
            romanized
        );
        assert!(registry.resolve(id, Some("english-us"), "english").is_err());
        let target = serde_json::to_value(&context).unwrap();
        let explanation =
            serde_json::to_value(registry.resolve("english", None, id).unwrap()).unwrap();
        assert!(
            !target["guidance"]["target_writing"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        assert!(
            !explanation["guidance"]["explanation_writing"]
                .as_array()
                .unwrap()
                .is_empty()
        );
    }
}
