//! What the neighbors who write have to go by, and how much translators carry over for them.
use super::*;

fn next_wave(workspace: &Store) -> ai::WavePromptContext {
    let paid = TriggerBoardWaveInput { paid: true };
    prepare_board_wave(&workspace.connection, &workspace.config, &paid)
        .unwrap()
        .unwrap()
        .ctx
}

#[test]
fn a_stronger_heartbeat_lets_each_translator_carry_one_more_post() {
    let (_dir, workspace) = board_world();
    let spanish = create_village(&workspace, "oaxaca-valley", true);
    let french = create_village(&workspace, "provence-village", true);
    for village in [&spanish, &french] {
        meet_and_finish_visit(&workspace, &village.id, "guide");
    }
    give_coins(&workspace, 1000);
    let (db, session) = (&workspace.connection, &workspace.session_id);
    open_board(db, session, &workspace.config).unwrap();
    for body in ["Hay pan.", "Hay flores.", "Hay música."] {
        let post = CreateBoardPostInput {
            language_id: "spanish".into(),
            variety_id: "spanish-mexico".into(),
            body: body.into(),
        };
        create_board_post(db, session, &workspace.config, post).unwrap();
    }
    let learner = crate::world::store::learner_id(db).unwrap();
    db.execute(
        "INSERT INTO board_translators(id,learner_id,npc_id,npc_name,village_id,village_name,lang_a,lang_b,tier)
         VALUES('one',?1,'npc-tr','Inés',?2,'Oaxaca','french','spanish',1)",
        [&learner, &spanish.id],
    )
    .unwrap();
    // The newest post is left to the learner, so there are two that could be carried over.
    for (heartbeat, carried) in [(1, 1), (2, 1), (3, 2)] {
        if heartbeat > 1 {
            upgrade_skellynet_heartbeat(db, session, &workspace.config).unwrap();
        }
        assert_eq!(
            next_wave(&workspace).auto_mediations.len(),
            carried,
            "heartbeat {heartbeat}"
        );
    }
}

#[test]
fn a_writer_is_told_what_the_brambles_are_called_at_home() {
    let (_dir, workspace) = board_world();
    let village = create_village(&workspace, "oaxaca-valley", true);
    meet_and_finish_visit(&workspace, &village.id, "guide");
    give_coins(&workspace, 100);
    let (db, session) = (&workspace.connection, &workspace.session_id);
    open_board(db, session, &workspace.config).unwrap();
    let told = ai::build_wave_messages(&next_wave(&workspace));
    let (rules, given) = (&told[0].content, &told[1].content);
    assert!(rules.contains("only by the word in `brambles`"));
    assert!(!rules.to_lowercase().contains("thorn"));
    let given: serde_json::Value = serde_json::from_str(given).unwrap();
    for writer in ["postAuthors", "replyAuthors"] {
        assert_eq!(given[writer][0]["brambles"], "las zarzas");
    }
}
