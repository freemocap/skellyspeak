use super::{speech::*, *};

#[test]
fn capabilities_select_without_language_specific_overrides() {
    let catalog = Catalog::bundled();
    for (tag, expected) in [
        ("ga-IE", "scribe_v2"),
        ("gle", "scribe_v2"),
        ("ast", "scribe_v2"),
        ("ig", "scribe_v2"),
        ("en-US", "whisper-large-v3"),
        ("es-MX", "whisper-large-v3"),
        ("zh-Hans", "whisper-large-v3"),
        ("yue", "whisper-large-v3"),
    ] {
        let resolution = catalog
            .resolve(
                Task::Transcription,
                tag,
                &Preferences::default(),
                "whisper-large-v3",
                None,
            )
            .unwrap();
        assert_eq!(resolution.model, expected, "{tag}");
    }
    // Whoever is published to hear a language wrong half as often, or ten words in a hundred less, is asked if it is there.
    let heard_by = |tag: &str, available: Option<&[String]>, own: Option<&str>| {
        let preferred = Preferences {
            transcription: own.map(|id| vec![id.to_owned()]),
            ..Preferences::default()
        };
        let default = "whisper-large-v3";
        catalog
            .resolve(Task::Transcription, tag, &preferred, default, available)
            .unwrap()
    };
    for (tag, expected) in [
        ("bn", "scribe_v2"),
        ("el", "scribe_v2"),
        ("ml", "scribe_v2"),
        ("da", "scribe_v2"),
        ("hu", "scribe_v2"),
        ("is", "scribe_v2"),
        // By its maker Whisper is wrong 9.6 times in Arabic, and in a test that had both 32.6 times to Scribe's 20.7.
        ("ar-LB", "scribe_v2"),
        ("ca", "scribe_v2"),
        ("hi", "scribe_v2"),
        ("pl", "whisper-large-v3"),
        ("nl", "whisper-large-v3"),
        ("ko", "whisper-large-v3"),
        // Better, but not by far.
        ("es", "whisper-large-v3"),
        ("tr", "whisper-large-v3"),
        // Scribe is worse in a test by others, and Whisper is in none of them.
        ("ur", "whisper-large-v3"),
    ] {
        assert_eq!(heard_by(tag, None, None).model, expected, "{tag}");
    }
    let greek = heard_by("el", None, None);
    assert_eq!(greek.reason, "published_figures");
    assert_eq!(greek.language_code, "el");
    let only = ["whisper-large-v3".to_owned()];
    assert_eq!(heard_by("el", Some(&only), None).model, only[0]);
    assert_eq!(heard_by("el", None, Some(&only[0])).model, only[0]);
    // A model that nobody has measured is neither left for another one nor taken for one.
    let unmeasured = catalog
        .resolve(
            Task::Transcription,
            "el",
            &Preferences::default(),
            "whisper-large-v3-turbo",
            None,
        )
        .unwrap();
    assert_eq!(unmeasured.model, "whisper-large-v3-turbo");
    for task in [Task::Transcription, Task::Speech] {
        for tag in ["chr", "gd"] {
            assert!(
                catalog
                    .resolve(
                        task,
                        tag,
                        &Preferences::default(),
                        if task == Task::Speech {
                            "eleven_v3"
                        } else {
                            "whisper-large-v3"
                        },
                        None
                    )
                    .is_err()
            );
        }
    }
    assert!(
        catalog
            .resolve(
                Task::Speech,
                "ga",
                &Preferences::default(),
                "eleven_v3",
                None
            )
            .is_ok()
    );
    // Recognition support does not imply synthesis support.
    assert!(
        catalog
            .resolve(
                Task::Transcription,
                "ig",
                &Preferences::default(),
                "whisper-large-v3",
                None
            )
            .is_ok()
    );
    assert!(
        catalog
            .resolve(
                Task::Speech,
                "ig",
                &Preferences::default(),
                "eleven_v3",
                None
            )
            .is_err()
    );
}

#[test]
fn preferences_and_availability_are_ordered_and_never_change_access() {
    let catalog = Catalog::bundled();
    let preferred = Preferences {
        transcription: Some(vec!["scribe_v2".into()]),
        ..Default::default()
    };
    let choice = catalog
        .resolve(
            Task::Transcription,
            "en",
            &preferred,
            "whisper-large-v3",
            None,
        )
        .unwrap();
    assert_eq!(choice.model, "scribe_v2");
    assert_eq!(choice.reason, "language_preference");
    let choice = catalog
        .resolve(
            Task::Transcription,
            "en",
            &preferred,
            "whisper-large-v3",
            Some(&["whisper-large-v3".into()]),
        )
        .unwrap();
    assert_eq!(choice.model, "whisper-large-v3");
    assert!(
        catalog
            .resolve(
                Task::Transcription,
                "ga",
                &preferred,
                "whisper-large-v3",
                Some(&["whisper-large-v3".into()])
            )
            .is_err()
    );
    assert!(
        catalog
            .resolve(
                Task::Speech,
                "en",
                &Preferences::default(),
                "eleven_v3",
                Some(&[])
            )
            .is_err()
    );
    assert_eq!(
        catalog
            .resolve(
                Task::Transcription,
                "en",
                &Preferences::default(),
                "custom-model",
                None
            )
            .unwrap()
            .reason,
        "custom_model_unverified"
    );
}

#[test]
fn authored_preferences_inherit_per_task_and_invalid_references_fail_loading() {
    let mut files: BTreeMap<String, String> = SEEDS
        .iter()
        .map(|(n, t)| (n.to_string(), t.to_string()))
        .collect();
    let path = "languages/irish/irish-language.yaml";
    let mut doc: serde_json::Value = serde_yaml_ng::from_str(&files[path]).unwrap();
    doc["defaults"]["speech_routes"] =
        serde_json::json!({"transcription":["scribe_v2"],"speech":["eleven_v3"]});
    doc["varieties"][0]["overrides"]["speech_routes"] =
        serde_json::json!({"transcription":["whisper-large-v3-turbo","scribe_v2"]});
    files.insert(path.into(), serde_yaml_ng::to_string(&doc).unwrap());
    let registry = Registry::from_files(files.clone()).unwrap();
    let context = registry.resolve("irish", None, "english").unwrap();
    assert_eq!(
        context.speech_routes.transcription.unwrap(),
        ["whisper-large-v3-turbo", "scribe_v2"]
    );
    assert_eq!(context.speech_routes.speech.unwrap(), ["eleven_v3"]);
    for value in [
        serde_json::json!([]),
        serde_json::json!(["unknown"]),
        serde_json::json!(["scribe_v2"]),
        serde_json::json!(["eleven_v3", "eleven_v3"]),
    ] {
        doc["defaults"]["speech_routes"]["speech"] = value;
        files.insert(path.into(), serde_yaml_ng::to_string(&doc).unwrap());
        assert!(Registry::from_files(files.clone()).is_err());
    }
}

#[test]
fn malformed_tags_do_not_become_provider_defaults() {
    for tag in [
        "",
        "ga_IE",
        "en--US",
        "EN",
        "en-",
        "en-toolongsubtag",
        "en\n",
    ] {
        assert!(
            Catalog::bundled()
                .resolve(
                    Task::Transcription,
                    tag,
                    &Preferences::default(),
                    "whisper-large-v3",
                    None
                )
                .is_err()
        );
    }
}

#[test]
fn every_offered_variety_has_listed_recognition_and_synthesis() {
    let catalog = Catalog::bundled();
    let registry = Registry::bundled().unwrap();
    for language in &registry.languages {
        for variety in &language.varieties {
            let context = registry
                .resolve(&language.id, Some(&variety.id), "english")
                .unwrap();
            for task in [Task::Transcription, Task::Speech] {
                let resolution = catalog
                    .resolve(
                        task,
                        &context.external_tags["language_tag"],
                        &context.speech_routes,
                        if task == Task::Speech {
                            "eleven_v3"
                        } else {
                            "whisper-large-v3"
                        },
                        None,
                    )
                    .unwrap_or_else(|error| panic!("{} / {}: {error:?}", language.id, variety.id));
                assert_ne!(resolution.reason, "unlisted_language_attempt");
                assert_ne!(resolution.reason, "custom_model_unverified");
                if task == Task::Speech {
                    assert_eq!(resolution.model, "eleven_v3");
                }
            }
        }
    }
}

#[test]
fn a_missing_model_never_turns_one_language_into_another() {
    let catalog = Catalog::bundled();
    let models = vec!["eleven_v3".into()];
    // Only Turbo speaks it, and nothing that is close to it takes its place.
    assert!(
        catalog
            .resolve(
                Task::Speech,
                "bo",
                &Preferences::default(),
                "eleven_v4_turbo",
                Some(&models)
            )
            .is_err()
    );
    let cantonese = catalog
        .resolve(
            Task::Speech,
            "yue-Hant-HK",
            &Preferences::default(),
            "eleven_v4_turbo",
            Some(&models),
        )
        .unwrap();
    assert_eq!(cantonese.language_code, "yue");
    let irish = catalog
        .resolve(
            Task::Speech,
            "ga",
            &Preferences::default(),
            "eleven_v4_turbo",
            Some(&models),
        )
        .unwrap();
    assert_eq!(irish.model, "eleven_v3");
    assert_eq!(irish.language_code, "ga");
}
