use super::*;
use serde_json::json;

fn talk(messages: &[(&str, &str)], turns: &[(&str, &str, &str)], more: Value) -> Value {
    let messages: Vec<_> = messages
        .iter()
        .map(|(id, text)| json!({"id": id, "text": text}))
        .collect();
    let turns: Vec<_> = turns
        .iter()
        .map(|(id, state, graph)| {
            json!({"id": id, "state": state, "nativeGraph": {"artifact_id": graph, "artifact": {"nodes": format!("all of {graph}")}}})
        })
        .collect();
    let mut talk = json!({"revision": 1, "sessionId": "s", "messages": messages, "turns": turns, "coachMessages": [], "transcriptionAttempts": [], "revisionSuffixCounts": []});
    for (name, value) in more.as_object().unwrap() {
        talk[name] = value.clone();
    }
    talk
}

/// The way of the page, in short.
fn follow(
    before: Option<&Value>,
    update: &TalkUpdate,
    seen: &mut BTreeMap<String, Value>,
) -> Value {
    seen.extend(update.definitions.clone());
    let mut now = match (&update.since, before) {
        (Some(_), Some(before)) => before.clone(),
        _ => json!({}),
    };
    for (name, value) in &update.fields {
        now[name] = value.clone();
    }
    for name in &update.gone {
        now.as_object_mut().unwrap().remove(name);
    }
    for (name, list) in &update.lists {
        let key = LISTS.iter().find(|(list, _)| list == name).unwrap().1;
        let old = now[name].as_array().cloned().unwrap_or_default();
        let entries = list.order.iter().map(|id| {
            let mut entry = match list.changed.get(id) {
                Some(entry) => entry.clone(),
                None => old.iter().find(|entry| entry[key] == **id).unwrap().clone(),
            };
            if let Some(graph) = entry.get_mut("nativeGraph") {
                graph["artifact"] = seen[graph["artifact_id"].as_str().unwrap()].clone();
            }
            entry
        });
        now[name] = entries.collect();
    }
    now["revision"] = update.revision.into();
    now
}

#[test]
fn whoever_goes_on_from_what_they_know_has_the_same_as_whoever_is_told_everything() {
    let states = [
        talk(
            &[("m1", "Hola")],
            &[("t1", "pending", "g1")],
            json!({"seed": "once"}),
        ),
        talk(
            &[("m1", "Hola"), ("m2", "\"artifact\":\"in definitions\"")],
            &[("t1", "completed", "g1")],
            json!({"opening": null}),
        ),
        talk(
            &[("m2", "otra"), ("m3", "qué tal")],
            &[("t2", "pending", "g2"), ("t1", "completed", "g1")],
            json!({"seed": "again"}),
        ),
        talk(
            &[("m2", "otra"), ("m3", "qué tal")],
            &[("t2", "pending", "g2"), ("t1", "completed", "g1")],
            json!({"seed": "again"}),
        ),
    ];
    let mut told = Told::default();
    let (mut known, mut shown, mut seen) = (String::new(), None, BTreeMap::new());
    for (nth, state) in states.iter().enumerate() {
        let parts = Arc::new(Parts::of(state).unwrap());
        let update = told.update("talk", &known, &parts, nth as i32);
        let update: TalkUpdate = serde_json::from_str(&update).unwrap();
        assert_eq!(update.since.is_some(), nth > 0);
        let mut expected = state.clone();
        expected["revision"] = nth.into();
        assert_eq!(
            serde_json::from_str::<Value>(&parts.whole(nth as i32)).unwrap(),
            expected
        );
        shown = Some(follow(shown.as_ref(), &update, &mut seen));
        assert_eq!(shown.as_ref(), Some(&expected));
        known = update.known;
        let sent = |list: &str| {
            update
                .lists
                .get(list)
                .map(|list| list.changed.keys().cloned().collect::<Vec<_>>())
        };
        match nth {
            1 => assert_eq!(
                (sent("messages"), update.definitions.len()),
                (Some(vec!["m2".into()]), 0)
            ),
            2 => assert_eq!(
                (sent("turns"), update.definitions.len()),
                (Some(vec!["t2".into()]), 1)
            ),
            3 => assert!(
                update.fields.is_empty() && update.lists.is_empty() && update.gone.is_empty()
            ),
            _ => {}
        }
    }
}

#[test]
fn an_unknown_or_foreign_name_gets_everything_and_only_the_last_names_are_kept() {
    let parts =
        Arc::new(Parts::of(&talk(&[("m1", "Hola")], &[("t1", "done", "g1")], json!({}))).unwrap());
    let mut told = Told::default();
    let update = |told: &mut Told, talk: &str, since: &str| -> TalkUpdate {
        serde_json::from_str(&told.update(talk, since, &parts, 1)).unwrap()
    };
    let first = update(&mut told, "one", "never heard of");
    assert!(
        first.since.is_none() && first.lists.len() == LISTS.len() && first.definitions.len() == 1
    );
    assert!(update(&mut told, "other", &first.known).since.is_none());
    // Two questions that went out with the same name both go on from it.
    for _ in 0..2 {
        let next = update(&mut told, "one", &first.known);
        assert_eq!(next.since.as_ref(), Some(&first.known));
        assert!(next.lists.is_empty() && next.definitions.is_empty());
    }
    for _ in 0..Told::KEPT {
        update(&mut told, "other", "");
    }
    assert_eq!(told.len(), Told::KEPT);
    assert!(update(&mut told, "one", &first.known).since.is_none());
}
