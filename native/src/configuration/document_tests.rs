use super::*;
use serde_json::{Value, json};
fn files() -> BTreeMap<String, String> {
    SEEDS
        .iter()
        .map(|(n, t)| (n.to_string(), t.to_string()))
        .collect()
}
fn edit(files: &mut BTreeMap<String, String>, path: &str, f: impl FnOnce(&mut Value)) {
    let mut value: Value = serde_yaml_ng::from_str(&files[path]).unwrap();
    f(&mut value);
    files.insert(path.into(), serde_yaml_ng::to_string(&value).unwrap());
}
#[test]
fn documents_reject_invalid_fields_references_defaults_and_content() {
    let path = "languages/arabic/arabic-language.yaml";
    let mutations: Vec<fn(&mut Value)> = vec![
        |v| v["extra"] = json!(true),
        |v| v["schema_version"] = json!(99),
        |v| v["defaults"]["orthography"] = json!({"local":"missing"}),
        |v| v["defaults"]["orthography"] = json!({"local":"arabic-vocalized","shared":"latin"}),
        |v| v["defaults"]["romanization"]["scheme"] = json!({"local":"missing"}),
        |v| v["defaults"]["supported_romanizations"] = json!([]),
        |v| v["defaults"]["scalars"]["font_scale"] = json!(-1),
        |v| v["defaults"]["variety"] = json!("missing"),
        |v| v["guidance"][0]["scope"] = json!("unknown"),
        |v| v["guidance"][0]["sources"] = json!(["missing"]),
        |v| v["definitions"]["romanization_schemes"]["ala-lc-arabic"]["review"] = json!("reviewed"),
        |v| v["conversation"]["default_partner"]["age"] = json!(2),
        |v| v["conversation"]["starters"]["food"]["varieties"] = json!(["missing"]),
        |v| {
            v["varieties"][0]["overrides"]["romanization"] =
                json!({"mode":"disabled","scheme":{"local":"ala-lc-arabic"}})
        },
    ];
    for mutation in mutations {
        let mut source = files();
        edit(&mut source, path, mutation);
        assert!(Registry::from_files(source).is_err());
    }
}
#[test]
fn shared_schemes_have_one_owner_and_explicit_references() {
    let mut source = files();
    let mut scheme = Value::Null;
    edit(&mut source, "languages/arabic/arabic-language.yaml", |v| {
        scheme = v["definitions"]["romanization_schemes"]["ala-lc-arabic"].take();
        v["definitions"]["romanization_schemes"] = json!({});
        v["defaults"]["romanization"]["scheme"] = json!({"shared":"ala-lc-arabic"});
        v["defaults"]["supported_romanizations"] = json!([{"shared":"ala-lc-arabic"}]);
    });
    assert!(Registry::from_files(source.clone()).is_err());
    edit(
        &mut source,
        "language-foundations/language-foundations.yaml",
        |v| v["romanization_schemes"]["ala-lc-arabic"] = scheme,
    );
    // Moving a scheme from a language to the shared namespace renames its key,
    // and authored romanizations are stored under that key.
    edit(
        &mut source,
        "conversation-topics/conversation-topics.yaml",
        |v| {
            for topic in v.as_array_mut().expect("topic list") {
                let romanizations = &mut topic["romanizations"];
                let value = romanizations["arabic:ala-lc-arabic"].take();
                romanizations["shared:ala-lc-arabic"] = value;
            }
        },
    );
    edit(&mut source, "languages/arabic/arabic-language.yaml", |v| {
        let romanizations = &mut v["conversation"]["greeting"]["romanizations"];
        let value = romanizations["arabic:ala-lc-arabic"].take();
        romanizations["shared:ala-lc-arabic"] = value;
    });
    let registry = Registry::from_files(source).unwrap();
    let report = registry
        .inspect_language("arabic", None, "english", None)
        .unwrap();
    assert_eq!(report.schemes[0].id, "shared:ala-lc-arabic");
    assert!(
        report.schemes[0]
            .source
            .starts_with("language-foundations/")
    );
    assert_eq!(report.schemes[0].used_by.len(), 2);
}
#[test]
fn duplicate_yaml_keys_and_duplicate_language_varieties_fail() {
    let mut source = files();
    source
        .get_mut("languages/arabic/arabic-language.yaml")
        .unwrap()
        .push_str("\nschema_version: 1\n");
    assert!(Registry::from_files(source).is_err());
    let mut source = files();
    edit(&mut source, "languages/arabic/arabic-language.yaml", |v| {
        v["varieties"][1]["id"] = v["varieties"][0]["id"].clone()
    });
    assert!(Registry::from_files(source).is_err());
}
#[test]
fn content_hash_is_semantic_and_includes_bibliography() {
    let source = files();
    let baseline = Registry::from_files(source.clone()).unwrap();
    let mut formatted = source.clone();
    edit(
        &mut formatted,
        "languages/arabic/arabic-language.yaml",
        |_| {},
    );
    assert_eq!(
        baseline.hash(),
        Registry::from_files(formatted).unwrap().hash()
    );
    let mut changed = source.clone();
    edit(&mut changed, "languages/arabic/arabic-language.yaml", |v| {
        v["identity"]["name"] = json!("Arabic fixture")
    });
    assert_ne!(
        baseline.hash(),
        Registry::from_files(changed).unwrap().hash()
    );
    let mut changed = source.clone();
    let bib = changed.get_mut("references.bib").unwrap();
    *bib = bib.replace(
        "Reference for MSA constructions",
        "Reference supporting MSA constructions",
    );
    assert_ne!(
        baseline.hash(),
        Registry::from_files(changed).unwrap().hash()
    );
    let mut bad = source;
    let bib = bad.get_mut("references.bib").unwrap();
    *bib = bib.replace("review = {abstract}", "review = {}");
    assert!(Registry::from_files(bad).is_err());
}
#[test]
fn language_without_browser_or_speech_mapping_loads_and_resolves() {
    let mut source = files();
    let mut custom: Value =
        serde_yaml_ng::from_str(&source["languages/spanish/spanish-language.yaml"]).unwrap();
    custom["identity"]["id"] = json!("test-language");
    custom["integrations"] = json!({});
    source.insert(
        "languages/test-language/test-language-language.yaml".into(),
        serde_yaml_ng::to_string(&custom).unwrap(),
    );
    // A reachable language needs a name for every starter card, because each
    // card is also the translation shown to learners explaining into it.
    edit(
        &mut source,
        "conversation-topics/conversation-topics.yaml",
        |v| {
            for topic in v.as_array_mut().expect("topic list") {
                let spanish = topic["labels"]["spanish"].clone();
                topic["labels"]["test-language"] = spanish;
            }
        },
    );
    edit(&mut source, "policies/guide-authoring.yaml", |v| {
        v["source_explanation_languages"]["test-language"] = json!("english");
    });
    // Villagers are named by a region that speaks their language, so it also
    // needs a place on the globe.
    edit(&mut source, "world/world-regions.yaml", |v| {
        let regions = v["regions"].as_array_mut().expect("region list");
        let mut region = regions
            .iter()
            .find(|region| region["default_language"] == "spanish")
            .expect("a Spanish-speaking region")
            .clone();
        region["id"] = json!("test-region");
        region["default_language"] = json!("test-language");
        regions.push(region);
    });
    // Guests come from every region, and each has something to tell about it.
    edit(&mut source, "world/guests.yaml", |v| {
        let homes = v["homes"].as_array_mut().expect("home list");
        let mut home = homes[0].clone();
        home["region"] = json!("test-region");
        homes.push(home);
    });
    let registry = Registry::from_files(source).unwrap();
    let context = registry.resolve("test-language", None, "english").unwrap();
    assert!(context.external_tags.is_empty());
    assert!(
        registry
            .language("test-language")
            .unwrap()
            .language_tag
            .is_none()
    );
    assert_eq!(registry.topics().len(), 6);
}
#[test]
fn policy_bounds_and_learner_protections_remain_required() {
    for (field, key, value) in [
        ("estimator", "due_recall", json!(1.0)),
        ("estimator", "learning_rate", json!(-1)),
        ("game", "never_from", json!([])),
        ("feedback", "correct_only", json!("all_errors")),
    ] {
        let mut source = files();
        edit(&mut source, "policies/teaching-policy.yaml", |v| {
            v[field][key] = value
        });
        assert!(Registry::from_files(source).is_err());
    }
}
#[test]
fn browser_reports_effective_values_and_ordered_rule_sources() {
    let registry = Registry::bundled().unwrap();
    for l in &registry.languages {
        for v in &l.varieties {
            let report = registry
                .inspect_language(&l.id, Some(&v.id), "mandarin", None)
                .unwrap();
            assert_eq!(report.fingerprint, registry.hash());
            assert!(report.rules.iter().all(|r| !r.source.is_empty()));
            assert!(
                report
                    .sources
                    .iter()
                    .any(|s| s.path == format!("languages/{0}/{0}-language.yaml", l.id))
            );
        }
    }
    let report = registry
        .inspect_language("arabic", None, "english", None)
        .unwrap();
    let scale = report
        .values
        .iter()
        .find(|v| v.field == "font_scale")
        .unwrap();
    assert_eq!(scale.value, "1");
    assert!(scale.source.ends_with("defaults.scalars.font_scale"));
}
#[test]
fn fresh_workspace_uses_bundled_content_without_config_directory() {
    let dir = tempfile::tempdir().unwrap();
    let store = crate::storage::store::Store::open(&dir.path().join("workspace.sqlite")).unwrap();
    assert_eq!(store.config.hash(), Registry::bundled().unwrap().hash());
    assert!(!dir.path().join("config").exists());
}

#[test]
fn language_browser_separates_local_content_from_assembled_policy() {
    let registry = Registry::bundled().unwrap();
    let report = registry
        .inspect_language("arabic", None, "english", None)
        .unwrap();
    assert_eq!(report.rules.len(), 5);
    assert_eq!(
        report
            .rules
            .iter()
            .filter(|rule| {
                rule.source.starts_with(
                    "languages/arabic/arabic-language.yaml#varieties.arabic-levantine.guidance.",
                )
            })
            .count(),
        2
    );
    let evidence = report
        .rules
        .iter()
        .find(|rule| rule.source == "languages/arabic/arabic-language.yaml#guidance.0")
        .unwrap();
    assert!(evidence.text.contains("Arabic learner evidence"));
    assert_eq!(
        report
            .rules
            .iter()
            .filter(|rule| { rule.text.contains("full vowel marks") })
            .count(),
        2
    );
    let serialized = serde_json::to_value(&report).unwrap();
    assert!(serialized.get("goals").is_none());
    assert!(serialized.get("topics").is_none());
    assert!(report.learning_json.contains("definitions"));
    let instructions = &report.schemes[0].instructions;
    assert!(
        !report
            .rules
            .iter()
            .any(|rule| rule.text.contains(instructions))
    );
    let resolved: serde_json::Value = serde_json::from_str(&report.resolved_json).unwrap();
    for shared in &registry.universal {
        assert!(
            resolved["context"]["guidance"][shared.scope.as_str()]
                .as_array()
                .unwrap()
                .iter()
                .any(|text| text == &shared.text)
        );
        assert!(!report.rules.iter().any(|rule| rule.text == shared.text));
    }
    assert!(
        report
            .sources
            .iter()
            .any(|source| source.path == "policies/teaching-policy.yaml")
    );
}
