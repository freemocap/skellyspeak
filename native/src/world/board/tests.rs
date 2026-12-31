use super::*;
use crate::storage::store::Store;
use crate::world::{CreateVillageInput, thorns, villagers};
use rusqlite::params;
use tempfile::TempDir;

mod writers;

fn board_world() -> (TempDir, Store) {
    let dir = tempfile::tempdir().unwrap();
    let workspace = Store::open(&dir.path().join("board.sqlite3")).unwrap();
    let has_table: bool = workspace
        .connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='board_state')",
            [],
            |r| r.get(0),
        )
        .unwrap();
    if !has_table {
        workspace
            .connection
            .execute_batch(include_str!("../../storage/schemas/board.sql"))
            .unwrap();
    }
    (dir, workspace)
}

fn create_village(workspace: &Store, region: &str, clear_plaza: bool) -> crate::world::VillageView {
    let snap = crate::world::store::create_village(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        CreateVillageInput {
            region_id: region.into(),
            template_id: None,
            name: None,
            language_id: None,
            variety_id: None,
            flavor: None,
        },
    )
    .unwrap();
    let village = snap
        .villages
        .into_iter()
        .find(|v| Some(&v.id) == snap.active_village_id.as_ref())
        .unwrap();
    if clear_plaza {
        thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    }
    village
}

fn give_coins(workspace: &Store, coins: i64) {
    workspace.connection.execute(
        "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
         SELECT ?1,id,?2,'adjustment','transaction',?1,'test' FROM learner",
        params![Uuid::new_v4().to_string(), coins],
    ).unwrap();
}

fn meet_and_finish_visit(
    workspace: &Store,
    village_id: &str,
    template_npc_id: &str,
) -> (String, String) {
    let npc_id: String = workspace
        .connection
        .query_row(
            "SELECT id FROM village_npcs WHERE village_id=?1 AND template_npc_id=?2",
            params![village_id, template_npc_id],
            |r| r.get(0),
        )
        .unwrap();
    let conv = villagers::open_npc_conversation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        village_id,
        &npc_id,
        false,
        None,
    )
    .unwrap();
    let turn_id = Uuid::new_v4().to_string();
    workspace.connection.execute(
        "INSERT INTO turns(id,conversation_id,state,paused,profile_revision,credential_id,route,model,context)
         VALUES(?1,?2,'completed',0,1,'cred','hosted','model','{}')",
        params![turn_id, conv.conversation_id],
    ).unwrap();
    workspace.connection.execute(
        "INSERT INTO turn_execution_owners(turn_id,executor,channel) VALUES(?1,'legacy','persona_reply')",
        [&turn_id],
    ).unwrap();
    for (role, text) in [("user", "Hola"), ("assistant", "¡Hola!")] {
        workspace.connection.execute(
            "INSERT INTO messages(id,conversation_id,turn_id,sequence,role,text)
             SELECT ?1,?2,?3,COALESCE(MAX(sequence),0)+1,?4,?5 FROM messages WHERE conversation_id=?2",
            params![format!("{turn_id}-{role}"), conv.conversation_id, turn_id, role, text],
        ).unwrap();
    }
    workspace.connection.execute(
        "INSERT INTO currency_ledger(id,learner_id,village_id,delta,reason,source_kind,source_id,policy_id,metadata_json)
         SELECT ?1,id,?2,10,'favor_completed','bonus_drop','visit:'||?3,'test','{\"kind\":\"visitFinished\"}' FROM learner",
        params![Uuid::new_v4().to_string(), village_id, conv.conversation_id],
    ).unwrap();
    (npc_id, conv.conversation_id)
}

#[test]
fn unlock_requires_plaza_and_prunes_legacy_welcome_stubs() {
    let (_dir, workspace) = board_world();
    let village = create_village(&workspace, "oaxaca-valley", false);

    let locked = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert!(!locked.unlocked);
    assert_eq!(locked.tier, 0);
    assert!(locked.threads.is_empty());

    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let (_npc_id, conv_id) = meet_and_finish_visit(&workspace, &village.id, "guide");
    let unlocked = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert!(unlocked.unlocked);
    assert_eq!(unlocked.tier, 1);
    // No 1-word placeholder greeting; wave_pending triggers a real grounded wave instead.
    assert!(unlocked.threads.is_empty());
    assert!(unlocked.wave_pending);
    assert_eq!(unlocked.languages.len(), 1);
    assert_eq!(
        unlocked.languages[0].recording_conversation_id.as_deref(),
        Some(conv_id.as_str())
    );

    // Unvisited villages in other languages do not pollute bridge/filter language options.
    create_village(&workspace, "provence-village", false);
    let after_unvisited = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert_eq!(after_unvisited.languages.len(), 1);
    assert_eq!(after_unvisited.languages[0].language_id, "spanish");

    // A legacy short 'welcome' stub ("¡Hola!") is pruned on open and re-arms wave_pending.
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    workspace
        .connection
        .execute(
            "UPDATE board_state SET last_generated_day=999999 WHERE learner_id=?1",
            [&learner],
        )
        .unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO board_threads(id,learner_id,author_kind,author_name,village_name,language_id,variety_id,topic_tag,body,created_day)
             VALUES('legacy-stub',?1,'npc','Mateo','Oaxaca','spanish','spanish-mexico','welcome','¡Hola!',1)",
            [&learner],
        )
        .unwrap();
    let pruned = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert!(pruned.threads.is_empty());
    assert!(pruned.wave_pending);
}

#[test]
fn board_ai_request_uses_grouped_compatible_uuid_and_strict_mediation_schema() {
    let target = crate::ai::connections::access::ResolvedTarget {
        audio_resolution: None,
        route: crate::model::ConnectionRoute::Hosted,
        revision: 1,
        url: "http://127.0.0.1:8765/v1".into(),
        model: "test-model".into(),
        credential: None,
    };
    let live = ai::LiveTarget {
        target,
        model: "test-model".into(),
        install_id: "install-1".into(),
    };
    let req = ai::build_text_request(&live, vec![], 0.5);
    let hex = req.operation.replace('-', "");
    assert_eq!(hex.len(), 32);
    assert!(
        hex.chars()
            .all(|c| c.is_ascii_digit() || matches!(c, 'a'..='f'))
    );
    let (ts, rest) = req
        .attempt
        .split_once('-')
        .expect("attempt needs timestamp-hex");
    assert_eq!(ts.len(), 10);
    assert!(ts.chars().all(|c| c.is_ascii_digit()));
    assert_eq!(rest.len(), 32);
    assert!(
        rest.chars()
            .all(|c| c.is_ascii_digit() || matches!(c, 'a'..='f'))
    );

    let schema = ai::mediation_check_schema();
    assert_eq!(schema["properties"]["hint"]["type"], "string");
    let full = ai::parse_mediation_verdict(r#"{"quality":"full","hint":""}"#).unwrap();
    assert_eq!(full.quality, ai::MediationQuality::Full);
    assert!(full.hint.is_none());
    let missed =
        ai::parse_mediation_verdict(r#"{"quality":"missed","hint":"Mention the bakery."}"#)
            .unwrap();
    assert_eq!(missed.quality, ai::MediationQuality::Missed);
    assert_eq!(missed.hint.as_deref(), Some("Mention the bakery."));
}

#[test]
fn catch_up_cap_limits_elapsed_days_to_single_wave() {
    assert_eq!(cadence::wave_plan(100, 100, 1).waves, 0);

    let one_day = cadence::wave_plan(100, 101, 1);
    assert_eq!(
        (
            one_day.waves,
            one_day.post_count,
            one_day.reply_count,
            one_day.digest
        ),
        (1, 3, 4, false)
    );

    let weeks_away = cadence::wave_plan(100, 145, 1);
    assert_eq!(
        (weeks_away.waves, weeks_away.post_count, weeks_away.digest),
        (1, 4, true)
    );
}

#[test]
fn paid_refresh_is_atomic_on_adoption_and_capped_at_three_per_day() {
    let (_dir, workspace) = board_world();
    let village = create_village(&workspace, "oaxaca-valley", true);
    meet_and_finish_visit(&workspace, &village.id, "guide");
    give_coins(&workspace, 100);

    let start_coins = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap()
    .coins;
    let _prepared = prepare_board_wave(
        &workspace.connection,
        &workspace.config,
        &TriggerBoardWaveInput { paid: true },
    )
    .unwrap()
    .unwrap();
    // Preparing alone must NOT debit coins (protects learner on provider failure).
    assert_eq!(
        read_board_snapshot(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config
        )
        .unwrap()
        .coins,
        start_coins
    );

    for i in 1..=cadence::MAX_PAID_REFRESHES_PER_DAY {
        let prep = prepare_board_wave(
            &workspace.connection,
            &workspace.config,
            &TriggerBoardWaveInput { paid: true },
        )
        .unwrap()
        .unwrap();
        let wave = ai::fallback_wave(&workspace.config, &prep.ctx);
        let snap = adopt_board_wave(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            &prep,
            &wave,
        )
        .unwrap();
        assert_eq!(
            snap.coins,
            start_coins - i64::from(i * cadence::PAID_REFRESH_COST)
        );
        assert_eq!(
            snap.paid_refreshes_remaining,
            cadence::MAX_PAID_REFRESHES_PER_DAY - i
        );
    }
    assert!(
        prepare_board_wave(
            &workspace.connection,
            &workspace.config,
            &TriggerBoardWaveInput { paid: true }
        )
        .is_err()
    );
    assert_eq!(
        read_board_snapshot(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config
        )
        .unwrap()
        .coins,
        start_coins - i64::from(cadence::MAX_PAID_REFRESHES_PER_DAY * cadence::PAID_REFRESH_COST)
    );
}

#[test]
fn hard_monolingual_reply_barrier_blocks_unmediated_cross_language_replies() {
    let (_dir, workspace) = board_world();
    let es_village = create_village(&workspace, "oaxaca-valley", true);
    let fr_village = create_village(&workspace, "provence-village", true);
    let (es_npc, _) = meet_and_finish_visit(&workspace, &es_village.id, "guide");
    let (fr_npc, _) = meet_and_finish_visit(&workspace, &fr_village.id, "guide");

    let _snap = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    let (created, _) = create_board_post(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        CreateBoardPostInput {
            language_id: "spanish".into(),
            variety_id: "spanish-mexico".into(),
            body: "Hay pan recién horneado en la plaza hoy.".into(),
        },
    )
    .unwrap();
    let es_thread_id = created.thread_id;

    assert!(
        translators::can_npc_reply_to_thread(&workspace.connection, &es_thread_id, "spanish")
            .unwrap()
    );
    assert!(
        !translators::can_npc_reply_to_thread(&workspace.connection, &es_thread_id, "french")
            .unwrap()
    );

    let prep = prepare_board_wave(
        &workspace.connection,
        &workspace.config,
        &TriggerBoardWaveInput { paid: false },
    )
    .unwrap()
    .unwrap();
    let rogue_wave = ai::GeneratedWave {
        posts: vec![],
        replies: vec![
            ai::GeneratedReply {
                thread_id: es_thread_id.clone(),
                parent_reply_id: None,
                stance: String::new(),
                author_npc_id: fr_npc,
                body: "Bonjour sans traduction!".into(),
            },
            ai::GeneratedReply {
                thread_id: es_thread_id.clone(),
                parent_reply_id: None,
                stance: "local_comparison".into(),
                author_npc_id: es_npc,
                body: "¡Qué buena noticia!".into(),
            },
        ],
        auto_mediations: vec![],
    };
    let after = adopt_board_wave(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &prep,
        &rogue_wave,
    )
    .unwrap();
    let thread = after.threads.iter().find(|t| t.id == es_thread_id).unwrap();
    assert_eq!(thread.replies.len(), 1);
    assert_eq!(thread.replies[0].language_id, "spanish");

    let med_prep = prepare_mediation(
        &workspace.connection,
        &workspace.config,
        &MediateBoardThreadInput {
            thread_id: es_thread_id.clone(),
            target_language_id: "french".into(),
            target_variety_id: "french-france".into(),
            body: "Bonjour à tous sur la place !".into(),
        },
    )
    .unwrap();
    let verdict = ai::fallback_check_mediation(&med_prep.ctx);
    let (med_res, follow_up) = adopt_mediation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &med_prep,
        &verdict,
    )
    .unwrap();
    assert!(med_res.accepted);
    assert_eq!(med_res.coins_awarded, cadence::MEDIATION_COINS);
    assert!(
        translators::can_npc_reply_to_thread(&workspace.connection, &es_thread_id, "french")
            .unwrap()
    );
    assert!(follow_up.is_some());
}

#[test]
fn two_hop_relay_bfs_and_overlap_clues_work_dynamically() {
    let registry = Registry::bundled().unwrap();
    let hired = vec![
        BoardTranslatorView {
            id: "t1".into(),
            npc_id: "n1".into(),
            npc_name: "Nadia".into(),
            village_id: "v1".into(),
            village_name: "Tangier".into(),
            lang_a: "arabic".into(),
            lang_b: "spanish".into(),
            tier: 1,
            upgrade_cost: 140,
            fee_per_translation: 3,
            translations_done: 0,
            paused_reason: None,
        },
        BoardTranslatorView {
            id: "t2".into(),
            npc_id: "n2".into(),
            npc_name: "Carlos".into(),
            village_id: "v2".into(),
            village_name: "Miami".into(),
            lang_a: "english".into(),
            lang_b: "spanish".into(),
            tier: 1,
            upgrade_cost: 140,
            fee_per_translation: 3,
            translations_done: 0,
            paused_reason: None,
        },
    ];
    let bridges = translators::compute_bridges(&hired);
    assert_eq!(bridges.len(), 3);
    let relay = bridges
        .iter()
        .find(|b| b.lang_a == "arabic" && b.lang_b == "english")
        .unwrap();
    assert_eq!(
        (relay.hops, relay.via_language.as_deref()),
        (2, Some("spanish"))
    );

    let es_en = translators::compute_clues(&registry, &["spanish".into(), "english".into()], &[]);
    assert_eq!(es_en.len(), 1);
    assert!(!es_en[0].cafe_hint && es_en[0].example_city.is_some());

    let ja_es = translators::compute_clues(&registry, &["japanese".into(), "spanish".into()], &[]);
    assert_eq!(ja_es.len(), 1);
    assert!(ja_es[0].cafe_hint);
}

#[test]
fn hire_and_upgrade_bilingual_translator_debits_coins_and_raises_tier() {
    let (_dir, workspace) = board_world();
    let village = create_village(&workspace, "oaxaca-valley", true);
    workspace
        .connection
        .execute(
            "UPDATE villages SET globe_lat=25.76, globe_lon=-80.19, name='Miami' WHERE id=?1",
            [&village.id],
        )
        .unwrap();
    let (npc_id, _) = meet_and_finish_visit(&workspace, &village.id, "guide");
    give_coins(&workspace, 300);

    let before = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert_eq!(before.tier, 1);
    assert!(before.hireable.iter().any(|c| c.npc_id == npc_id));

    let hired = hire_translator(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        BoardNpcInput {
            npc_id: npc_id.clone(),
        },
    )
    .unwrap();
    assert_eq!(hired.tier, 2);
    assert_eq!(
        hired.coins,
        before.coins - i64::from(translators::TRANSLATOR_HIRE_COST)
    );
    assert_eq!(hired.translators[0].tier, 1);

    let upgraded = upgrade_translator(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        BoardNpcInput { npc_id },
    )
    .unwrap();
    assert_eq!(upgraded.tier, 3);
    assert_eq!(
        upgraded.coins,
        hired.coins - i64::from(translators::MODERATOR_UPGRADE_COST)
    );
    assert_eq!(
        (
            upgraded.translators[0].tier,
            upgraded.translators[0].upgrade_cost
        ),
        (2, 0)
    );
}

#[test]
fn skelly_posts_award_coins_up_to_three_per_day_and_mediation_awards_once() {
    let (_dir, workspace) = board_world();
    create_village(&workspace, "oaxaca-valley", true);
    let start_coins = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap()
    .coins;

    let mut post_ids = Vec::new();
    for i in 1..=4 {
        let (res, _) = create_board_post(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            CreateBoardPostInput {
                language_id: "spanish".into(),
                variety_id: "spanish-mexico".into(),
                body: format!("Hola vecinos, nota {i}."),
            },
        )
        .unwrap();
        post_ids.push(res.thread_id);
        assert_eq!(
            res.coins_awarded,
            if i <= 3 {
                cadence::LEARNER_POST_COINS
            } else {
                0
            }
        );
    }
    let after_posts = read_board_snapshot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert_eq!(
        (after_posts.coins, after_posts.learner_posts_remaining),
        (start_coins + 24, 0)
    );

    let missed_prep = prepare_mediation(
        &workspace.connection,
        &workspace.config,
        &MediateBoardThreadInput {
            thread_id: post_ids[0].clone(),
            target_language_id: "english".into(),
            target_variety_id: "english-united-states".into(),
            body: ".".into(),
        },
    )
    .unwrap();
    let (missed_res, _) = adopt_mediation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &missed_prep,
        &ai::fallback_check_mediation(&missed_prep.ctx),
    )
    .unwrap();
    assert!(
        !missed_res.accepted
            && missed_res.quality == "missed"
            && missed_res.hint.is_some()
            && missed_res.coins_awarded == 0
    );

    let ok_prep = prepare_mediation(
        &workspace.connection,
        &workspace.config,
        &MediateBoardThreadInput {
            thread_id: post_ids[0].clone(),
            target_language_id: "english".into(),
            target_variety_id: "english-united-states".into(),
            body: "Hello neighbors, note one from the square.".into(),
        },
    )
    .unwrap();
    let (ok_res, _) = adopt_mediation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &ok_prep,
        &ai::fallback_check_mediation(&ok_prep.ctx),
    )
    .unwrap();
    assert!(ok_res.accepted && ok_res.coins_awarded == cadence::MEDIATION_COINS);
    assert_eq!(
        ok_res.snapshot.coins,
        after_posts.coins + i64::from(cadence::MEDIATION_COINS)
    );

    assert!(
        prepare_mediation(
            &workspace.connection,
            &workspace.config,
            &MediateBoardThreadInput {
                thread_id: post_ids[0].clone(),
                target_language_id: "english".into(),
                target_variety_id: "english-united-states".into(),
                body: "Duplicate attempt.".into(),
            }
        )
        .is_err()
    );
}

#[test]
fn news_ledger_sifts_top_four_for_board_and_two_nearby_for_village_facts() {
    let (_dir, workspace) = board_world();
    let oaxaca = create_village(&workspace, "oaxaca-valley", true);
    let kyoto = create_village(&workspace, "kyoto-lanes", true);
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();

    for (idx, salience) in [(1, 1), (2, 5), (3, 3), (4, 4), (5, 2)] {
        ledger::record_news(&workspace.connection, &learner, ledger::NewsEntry {
            event_kind: "deed_done", village_id: Some(&oaxaca.id), npc_id: None, language_id: Some("spanish"),
            summary_key: "deed_done",
            args: serde_json::json!({ "village": oaxaca.name, "npc": format!("Neighbor {idx}"), "item": format!("errand {idx}") }),
            salience,
        }).unwrap();
    }

    let top = ledger::top_news_for_board(&workspace.connection, &learner, 10).unwrap();
    assert_eq!(top.len(), 4);
    assert!(top[0].1.contains("Neighbor 2"));

    ledger::mark_referenced(&workspace.connection, &[top[0].0.clone()]).unwrap();
    let next = ledger::top_news_for_board(&workspace.connection, &learner, 4).unwrap();
    assert!(!next[0].1.contains("Neighbor 2"));

    assert_eq!(
        ledger::preceding_reputation_for_village(&workspace.connection, &learner, &oaxaca.id, 5)
            .unwrap()
            .len(),
        2
    );
    assert!(
        ledger::preceding_reputation_for_village(&workspace.connection, &learner, &kyoto.id, 5)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn skellynet_multi_scale_upgrades_cables_tree_replies_and_translator_fee() {
    let (_dir, workspace) = board_world();
    let oaxaca = create_village(&workspace, "oaxaca-valley", true);
    let kyoto = create_village(&workspace, "kyoto-lanes", true);
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    give_coins(&workspace, 1500);

    let initial = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert_eq!(initial.network.nodes.len(), 2);
    assert_eq!(initial.network.component_count, 2);
    assert_eq!(initial.network.heartbeat_level, 1);

    // Upgrade both hubs to Rank 3 to qualify for a trans-oceanic cable (Oaxaca <-> Kyoto).
    for _ in 0..2 {
        upgrade_skellynet_node(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            SkellyNetNodeInput {
                village_id: oaxaca.id.clone(),
            },
        )
        .unwrap();
        upgrade_skellynet_node(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            SkellyNetNodeInput {
                village_id: kyoto.id.clone(),
            },
        )
        .unwrap();
    }
    let ranked = read_skellynet_snapshot(&workspace.connection, &workspace.config).unwrap();
    assert!(ranked.nodes.iter().all(|n| n.rank == 3));
    assert!(
        ranked
            .cable_offers
            .iter()
            .any(|c| c.eligible && c.cable_kind == "ocean")
    );

    // Lay permanent trans-oceanic cable -> fuses the 2 disconnected clusters into 1 component!
    let cabled = lay_skellynet_cable(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        SkellyNetCableInput {
            village_a: oaxaca.id.clone(),
            village_b: kyoto.id.clone(),
        },
    )
    .unwrap();
    assert_eq!(cabled.network.component_count, 1);
    assert!(cabled.network.edges.iter().any(|e| e.kind == "cable"));

    // Upgrade Heartbeat 1 -> 2.
    let boosted = upgrade_skellynet_heartbeat(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert_eq!(boosted.network.heartbeat_level, 2);

    // Direct Skelly tree reply targeting root, then nested reply targeting Skelly's reply.
    let (posted, _) = create_board_post(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        CreateBoardPostInput {
            language_id: "spanish".into(),
            variety_id: "spanish-mexico".into(),
            body: "El pan de yema de Oaxaca es el mejor.".into(),
        },
    )
    .unwrap();
    let (r1, _) = reply_to_board_thread(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        ReplyToBoardThreadInput {
            thread_id: posted.thread_id.clone(),
            parent_reply_id: None,
            body: "Totalmente de acuerdo.".into(),
        },
    )
    .unwrap();
    assert_eq!(r1.coins_awarded, cadence::LEARNER_REPLY_COINS);

    let (r2, _) = reply_to_board_thread(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        ReplyToBoardThreadInput {
            thread_id: posted.thread_id.clone(),
            parent_reply_id: Some(r1.reply_id.clone()),
            body: "Sobre todo con chocolate caliente.".into(),
        },
    )
    .unwrap();
    let thread = r2
        .snapshot
        .threads
        .iter()
        .find(|t| t.id == posted.thread_id)
        .unwrap();
    assert_eq!(thread.replies.len(), 2);
    assert_eq!(thread.replies[0].parent_reply_id, None);
    assert_eq!(
        thread.replies[1].parent_reply_id.as_deref(),
        Some(r1.reply_id.as_str())
    );

    // Per-translation fee: deducts fee when coins are available, gracefully pauses when broke.
    let tid = "tr-fee-test";
    workspace
        .connection
        .execute(
            "INSERT INTO board_translators(id,learner_id,npc_id,npc_name,village_id,village_name,lang_a,lang_b,tier)
             VALUES(?1,?2,'npc-tr','Marcus',?3,'Belize City','english','spanish',1)",
            rusqlite::params![tid, learner, oaxaca.id],
        )
        .unwrap();
    let paid = translators::charge_auto_mediation_fee(
        &workspace.connection,
        &learner,
        &workspace.config,
        "npc-tr",
        &posted.thread_id,
        "english",
    )
    .unwrap();
    assert!(paid);
    let tr_list = translators::list_translators(&workspace.connection, &learner).unwrap();
    assert_eq!(tr_list[0].translations_done, 1);
    assert_eq!(tr_list[0].fee_per_translation, 3);
    assert_eq!(tr_list[0].paused_reason, None);

    // Drain balance to 0 -> fee pauses gracefully with zero error!
    let bal = crate::world::earnings::balance(&workspace.connection, &learner).unwrap();
    crate::world::earnings::record(
        &workspace.connection,
        &learner,
        &workspace.config,
        crate::world::earnings::Entry {
            village: None,
            delta: -bal,
            reason: "shop_purchase",
            source_kind: "transaction",
            source: "drain-for-pause-test",
            details: serde_json::json!({}),
        },
    )
    .unwrap();
    let paused = translators::charge_auto_mediation_fee(
        &workspace.connection,
        &learner,
        &workspace.config,
        "npc-tr",
        &posted.thread_id,
        "french",
    )
    .unwrap();
    assert!(!paused);
    let tr_list2 = translators::list_translators(&workspace.connection, &learner).unwrap();
    assert_eq!(tr_list2[0].paused_reason.as_deref(), Some("low_coins"));
}

#[test]
fn living_board_upvotes_profiles_unread_and_leads_work_end_to_end() {
    let (_dir, workspace) = board_world();
    let oaxaca = create_village(&workspace, "oaxaca-valley", true);
    let _ = meet_and_finish_visit(&workspace, &oaxaca.id, "guide");
    let _ = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();

    // Run an offline wave to create an NPC thread with metadata + rescue lead (other villagers are still stuck!).
    let prepared = prepare_board_wave(
        &workspace.connection,
        &workspace.config,
        &TriggerBoardWaveInput { paid: false },
    )
    .unwrap()
    .expect("daily wave should be ready");
    let generated = ai::fallback_wave(&workspace.config, &prepared.ctx);
    let snap = adopt_board_wave(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &prepared,
        &generated,
    )
    .unwrap();

    assert!(!snap.threads.is_empty());
    assert!(!snap.author_profiles.is_empty());
    assert!(snap.unread_count >= 1);
    let first = &snap.threads[0];
    assert!(first.is_new);
    assert!(!first.title.is_empty());
    assert!(first.score >= 1);

    // Author profile carries valid PersonLook, coordinates, and karma.
    let profile = snap
        .author_profiles
        .iter()
        .find(|p| Some(p.npc_id.as_str()) == first.author_npc_id.as_deref())
        .expect("author profile present");
    assert_eq!(profile.village_id, oaxaca.id);
    assert!(profile.karma >= first.score);

    // Upvote thread: increments score, awards +2 coins ONCE even when toggled repeatedly.
    let v1 = toggle_board_vote(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &living::ToggleBoardVoteInput {
            target_kind: "thread".into(),
            target_id: first.id.clone(),
        },
    )
    .unwrap();
    assert!(v1.upvoted);
    assert_eq!(v1.score, first.score + 1);
    assert_eq!(v1.coins_awarded, living::THREAD_UPVOTE_COINS);

    let v2 = toggle_board_vote(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &living::ToggleBoardVoteInput {
            target_kind: "thread".into(),
            target_id: first.id.clone(),
        },
    )
    .unwrap();
    assert!(!v2.upvoted);
    assert_eq!(v2.coins_awarded, 0);

    let v3 = toggle_board_vote(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &living::ToggleBoardVoteInput {
            target_kind: "thread".into(),
            target_id: first.id.clone(),
        },
    )
    .unwrap();
    assert!(v3.upvoted);
    assert_eq!(v3.coins_awarded, 0);

    // Mark seen clears unread_count to 0.
    let seen = mark_board_seen(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert_eq!(seen.unread_count, 0);
    assert!(seen.threads.iter().all(|t| !t.is_new));

    // If a rescue lead was generated, freeing all buildings in the village resolves it and pays out!
    if let Some(lead_t) = seen.threads.iter().find(|t| t.lead_kind == "rescue") {
        assert!(!lead_t.lead_resolved);
        workspace
            .connection
            .execute(
                "UPDATE village_buildings SET tier=1 WHERE village_id=?1",
                [&oaxaca.id],
            )
            .unwrap();
        let after_rescue = open_board(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
        )
        .unwrap();
        let resolved = after_rescue
            .threads
            .iter()
            .find(|t| t.id == lead_t.id)
            .unwrap();
        assert!(resolved.lead_resolved);
        assert!(after_rescue.coins >= seen.coins + i64::from(lead_t.lead_reward_coins));
    }
}

#[test]
fn skellynet_population_lookup_uses_both_cities_and_gazetteer() {
    let config = crate::configuration::Registry::bundled().unwrap();
    // Major metro from cities.yaml
    assert_eq!(
        network::match_city_people_k(&config, "city-tampa", "Tampa", 27.95, -82.46),
        Some(3200)
    );
    // Regional cities from place-gazetteer.yaml (previously fell back to None / 0!)
    assert_eq!(
        network::match_city_people_k(&config, "city-campeche", "Campeche", 19.84, -90.53),
        Some(220)
    );
    assert_eq!(
        network::match_city_people_k(&config, "city-tuxtla", "Tuxtla Gutiérrez", 16.75, -93.12),
        Some(481)
    );
    assert_eq!(
        network::match_city_people_k(&config, "w59-65", "Villahermosa", 17.99, -92.93),
        Some(354)
    );
    // Proportionate ranges scale smoothly above the 150 km village floor
    let campeche_link = network::base_link_km(Some(220));
    let tuxtla_link = network::base_link_km(Some(481));
    assert!(campeche_link > 350.0 && tuxtla_link > campeche_link);
}

#[test]
fn same_wave_banter_skelly_dossier_and_limited_board_gifts_work() {
    let (_dir, workspace) = board_world();
    let oaxaca = create_village(&workspace, "oaxaca-valley", true);
    // Clear all buildings so multiple neighbors in the town can banter even with 1 met villager!
    workspace
        .connection
        .execute(
            "UPDATE village_buildings SET tier=1 WHERE village_id=?1",
            [&oaxaca.id],
        )
        .unwrap();
    let _ = meet_and_finish_visit(&workspace, &oaxaca.id, "guide");
    let _ = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();

    let prep = prepare_board_wave(
        &workspace.connection,
        &workspace.config,
        &TriggerBoardWaveInput { paid: false },
    )
    .unwrap()
    .expect("wave should prepare");
    // Multi-voice board even with 1 met villager, plus Skelly dossier & same-wave reply arcs!
    assert!(prep.ctx.authors.len() >= 2);
    assert!(!prep.ctx.skelly_dossier.is_empty());
    assert!(
        prep.ctx
            .reply_arcs
            .iter()
            .any(|r| r.thread_id.starts_with("new:")),
        "expected immediate same-wave reply arcs on new posts"
    );
    assert!(
        prep.ctx
            .reply_arcs
            .iter()
            .any(|r| r.parent_reply_id.as_deref() == Some("new_reply:0")),
        "expected chained 3-way banter reply in same wave"
    );

    let wave = ai::fallback_wave(&workspace.config, &prep.ctx);
    let snap = adopt_board_wave(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &prep,
        &wave,
    )
    .unwrap();
    // Newly generated posts immediately arrive with chained replies!
    assert!(snap.threads.iter().any(|t| t.replies.len() >= 2));

    // Super-limited gift lead: claimable once, adds 1 item to village_inventory, blocks 2nd gift same day.
    let gift_thread = snap
        .threads
        .iter()
        .find(|t| t.lead_kind == "gift")
        .expect("eligible wave should generate a limited gift drop");
    assert!(!gift_thread.lead_resolved);
    assert!(gift_thread.lead_item_id.is_some());

    let claimed = claim_board_gift(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &living::ClaimBoardGiftInput {
            thread_id: gift_thread.id.clone(),
        },
    )
    .unwrap();
    assert!(living::BOARD_GIFT_ITEM_IDS.contains(&claimed.item_id.as_str()));
    let inv_count: i64 = workspace
        .connection
        .query_row(
            "SELECT COUNT(*) FROM village_inventory WHERE item_id=?1 AND purchase_mode='gift'",
            [&claimed.item_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(inv_count, 1);
    // Double-claiming is rejected and no second gift is offered the same day.
    assert!(
        claim_board_gift(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            &living::ClaimBoardGiftInput {
                thread_id: gift_thread.id.clone(),
            },
        )
        .is_err()
    );
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    let today = cadence::current_day(&workspace.connection).unwrap();
    assert!(!living::can_offer_board_gift(&workspace.connection, &learner, today).unwrap());
}

#[test]
fn close_friend_translator_and_on_demand_mediation_work_for_non_overlap_languages() {
    let (_dir, workspace) = board_world();
    let oaxaca = create_village(&workspace, "oaxaca-valley", true);
    let kyoto = create_village(&workspace, "kyoto-lanes", true);
    let (es_npc, _) = meet_and_finish_visit(&workspace, &oaxaca.id, "guide");
    let (_ja_npc, _) = meet_and_finish_visit(&workspace, &kyoto.id, "guide");
    give_coins(&workspace, 300);

    // Raise es_npc to 2+ hearts so they become hireable even though Oaxaca & Kyoto don't overlap!
    let per_heart = workspace
        .config
        .behavioral_shaping()
        .growth
        .friendship_xp_per_heart
        .max(1);
    workspace
        .connection
        .execute(
            "UPDATE village_npcs SET friendship_xp=?1 WHERE id=?2",
            params![per_heart * 2, es_npc],
        )
        .unwrap();

    let open = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert!(
        open.hireable
            .iter()
            .any(|c| c.npc_id == es_npc && c.lang_a == "japanese" && c.lang_b == "spanish"),
        "2-heart friend should be hireable for non-overlapping language pair"
    );

    let hired = hire_translator(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        BoardNpcInput {
            npc_id: es_npc.clone(),
        },
    )
    .unwrap();
    let (created, _) = create_board_post(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        CreateBoardPostInput {
            language_id: "spanish".into(),
            variety_id: "spanish-mexico".into(),
            body: "El café de hoy está increíble.".into(),
        },
    )
    .unwrap();

    let prep = prepare_translator_mediation(
        &workspace.connection,
        &workspace.config,
        &TranslatorMediateBoardThreadInput {
            thread_id: created.thread_id.clone(),
            target_language_id: "japanese".into(),
            target_variety_id: kyoto.variety_id.clone(),
        },
    )
    .unwrap();
    let med = ai::GeneratedAutoMediation {
        thread_id: prep.task.thread_id.clone(),
        target_language_id: prep.task.target_language_id.clone(),
        target_variety_id: prep.task.target_variety_id.clone(),
        translator_npc_id: prep.task.translator_npc_id.clone(),
        translator_name: prep.task.translator_name.clone(),
        body: "今日のコーヒーは最高です。".into(),
    };
    let (after, follow_up) = adopt_translator_mediation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &prep,
        &med,
    )
    .unwrap();
    let thread = after
        .threads
        .iter()
        .find(|t| t.id == created.thread_id)
        .unwrap();
    assert_eq!(thread.mediations.len(), 1);
    assert_eq!(thread.mediations[0].target_language_id, "japanese");
    assert_eq!(after.translators[0].translations_done, 1);
    assert!(follow_up.is_some());
    assert!(after.coins < hired.coins + i64::from(cadence::LEARNER_POST_COINS));
}

#[test]
fn delete_board_reply_reparents_children_and_delete_board_thread_cascades() {
    let (_dir, workspace) = board_world();
    let oaxaca = create_village(&workspace, "oaxaca-valley", true);
    let _ = meet_and_finish_visit(&workspace, &oaxaca.id, "guide");
    let _ = open_board(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();

    let (created, _) = create_board_post(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        CreateBoardPostInput {
            language_id: "spanish".into(),
            variety_id: "spanish-mexico".into(),
            body: "Hola vecinos de Oaxaca.".into(),
        },
    )
    .unwrap();
    let (r1, _) = reply_to_board_thread(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        ReplyToBoardThreadInput {
            thread_id: created.thread_id.clone(),
            parent_reply_id: None,
            body: "Primer comentario.".into(),
        },
    )
    .unwrap();
    let (r2, _) = reply_to_board_thread(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        ReplyToBoardThreadInput {
            thread_id: created.thread_id.clone(),
            parent_reply_id: Some(r1.reply_id.clone()),
            body: "Respuesta hija.".into(),
        },
    )
    .unwrap();

    // Deleting the parent reply removes only r1 and promotes r2 to top-level.
    let after_reply_del = delete_board_reply(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &DeleteBoardReplyInput {
            reply_id: r1.reply_id.clone(),
        },
    )
    .unwrap();
    let thread = after_reply_del
        .threads
        .iter()
        .find(|t| t.id == created.thread_id)
        .expect("thread still exists");
    assert_eq!(thread.replies.len(), 1);
    assert_eq!(thread.replies[0].id, r2.reply_id);
    assert_eq!(thread.replies[0].parent_reply_id, None);

    // Deleting the thread removes it and cascades its remaining reply cleanly.
    let after_thread_del = delete_board_thread(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &DeleteBoardThreadInput {
            thread_id: created.thread_id.clone(),
        },
    )
    .unwrap();
    assert!(
        after_thread_del
            .threads
            .iter()
            .all(|t| t.id != created.thread_id)
    );
}
