use super::*;
fn settings(pause_ms: u32) -> ListeningSettings {
    ListeningSettings {
        pause_ms,
        silence_timeout_ms: 10000,
        threshold_db: -60.0,
        min_take_ms: 160,
    }
}
fn block(s: &mut Segmenter, seconds: f32, level: f32) -> Vec<Clip> {
    s.push(&vec![level; (8000.0 * seconds) as usize]).unwrap()
}
#[test]
fn silence_timeout_counts_from_start_resets_on_sound_and_obeys_tuning() {
    let mut s = Segmenter::new(8000, settings(1000)).unwrap();
    block(&mut s, 9.98, 0.0);
    assert!(!s.silence_expired());
    block(&mut s, 0.02, 0.0);
    assert!(s.silence_expired());
    // Sound later in the same buffered upload cannot restart a timed-out run.
    assert!(block(&mut s, 1.0, 0.1).is_empty());
    let mut s = Segmenter::new(8000, settings(1000)).unwrap();
    block(&mut s, 9.0, 0.0);
    block(&mut s, 0.5, 0.1);
    assert_eq!(block(&mut s, 1.0, 0.0).len(), 1);
    assert!(!s.silence_expired());
    s.tune(ListeningSettings {
        silence_timeout_ms: 5000,
        ..settings(1000)
    })
    .unwrap();
    block(&mut s, 4.0, 0.0);
    assert!(s.silence_expired());
    assert!(
        ListeningSettings {
            silence_timeout_ms: 0,
            ..settings(1000)
        }
        .validate()
        .is_err()
    );
}
#[test]
fn three_repetitions_split_and_short_hesitation_does_not() {
    let mut s = Segmenter::new(8000, settings(1000)).unwrap();
    assert!(block(&mut s, 1.0, 0.0).is_empty());
    for _ in 0..3 {
        assert!(block(&mut s, 0.5, 0.1).is_empty());
        assert!(block(&mut s, 0.4, 0.0).is_empty());
        assert!(block(&mut s, 0.5, 0.1).is_empty());
        assert_eq!(block(&mut s, 1.2, 0.0).len(), 1);
    }
    assert!(!s.speaking());
    assert!(s.finish().is_none());
}
#[test]
fn silence_clicks_partial_frames_and_stop_are_bounded() {
    let mut s = Segmenter::new(
        8000,
        ListeningSettings {
            silence_timeout_ms: 15000,
            ..settings(600)
        },
    )
    .unwrap();
    assert!(block(&mut s, 10.0, 0.0).is_empty());
    assert!(block(&mut s, 0.04, 0.5).is_empty());
    assert!(block(&mut s, 1.0, 0.0).is_empty());
    for _ in 0..200 {
        s.push(&[0.1; 13]).unwrap();
    }
    assert!(s.finish().is_some());
    assert!(s.finish().is_none());
    assert!(s.push(&[f32::NAN]).is_err());
    assert!(Segmenter::new(8000, settings(100)).is_err());
}
#[test]
fn cut_bounds_match_retained_pcm_and_survive_a_discard_offset() {
    let mut segmenter = Segmenter::new(8000, settings(1000)).unwrap();
    segmenter.set_offset(8000 * 7);
    block(&mut segmenter, 1.0, 0.0);
    block(&mut segmenter, 0.5, 0.1);
    let clips = block(&mut segmenter, 1.2, 0.0);
    assert_eq!(clips.len(), 1);
    let clip = &clips[0];
    assert!(clip.start_seconds >= 7.8 && clip.start_seconds <= 8.0);
    assert!(
        (clip.end_seconds - clip.start_seconds - clip.samples.len() as f64 / 8000.0).abs() < 1e-9
    );
    assert!((clip.cut_seconds - clip.end_seconds - 0.8).abs() < 1e-9);
}
#[test]
fn short_bursts_below_the_shortest_take_are_counted_and_dropped() {
    let mut s = Segmenter::new(
        8000,
        ListeningSettings {
            min_take_ms: 600,
            ..settings(600)
        },
    )
    .unwrap();
    assert!(block(&mut s, 1.0, 0.0).is_empty());
    // About 0.3 s of sound: enough to open a take, too short to keep.
    assert!(block(&mut s, 0.3, 0.1).is_empty());
    assert!(block(&mut s, 1.0, 0.0).is_empty());
    assert_eq!(s.ignored(), 1);
    assert!(block(&mut s, 0.8, 0.1).is_empty());
    assert_eq!(block(&mut s, 1.0, 0.0).len(), 1);
    assert_eq!(s.ignored(), 1);
}
#[test]
fn a_higher_threshold_ignores_sound_a_lower_one_keeps() {
    let quiet = 0.003; // about -50 dBFS
    let mut sensitive = Segmenter::new(8000, settings(600)).unwrap();
    let mut strict = Segmenter::new(
        8000,
        ListeningSettings {
            threshold_db: -40.0,
            ..settings(600)
        },
    )
    .unwrap();
    for s in [&mut sensitive, &mut strict] {
        block(s, 1.0, 0.0005);
        block(s, 0.6, quiet);
    }
    assert_eq!(block(&mut sensitive, 1.0, 0.0005).len(), 1);
    assert!(block(&mut strict, 1.0, 0.0005).is_empty());
    let levels = strict.levels();
    assert_eq!(levels.threshold_db, -40.0);
    assert!(levels.noise_floor_db.is_some_and(|noise| noise < -60.0));
    assert!(levels.level_db < levels.threshold_db);
}
#[test]
fn the_threshold_stays_where_it_is_set_while_room_noise_changes() {
    let mut s = Segmenter::new(8000, settings(600)).unwrap();
    assert_eq!(s.levels().noise_floor_db, None);
    assert_eq!(s.levels().threshold_db, -60.0);
    block(&mut s, 1.0, 0.0002); // about -74 dBFS
    let quiet_room = s.levels().noise_floor_db.unwrap();
    block(&mut s, 3.0, 0.0008); // about -62 dBFS
    let louder_room = s.levels().noise_floor_db.unwrap();
    assert!(louder_room > quiet_room + 6.0);
    assert_eq!(s.levels().threshold_db, -60.0);
    // Set below the room noise, the learner's choice still stands.
    s.tune(ListeningSettings {
        threshold_db: -80.0,
        ..settings(600)
    })
    .unwrap();
    assert_eq!(s.levels().threshold_db, -80.0);
}
/// A room, somebody speaking in it, and the room again, as one who follows it hears them and as one who does not.
fn takes(room: f32, voice: f32, follows: bool) -> usize {
    let mut s = Segmenter::new(
        8000,
        ListeningSettings {
            threshold_db: -45.0,
            min_take_ms: 300,
            ..settings(1000)
        },
    )
    .unwrap();
    s.follow_room(follows);
    assert!(block(&mut s, 0.6, room).is_empty());
    assert!(!(follows && s.speaking()), "Nobody has said anything yet.");
    let during = block(&mut s, 1.0, voice).len();
    during + block(&mut s, 1.4, room).len()
}
#[test]
fn a_weak_microphone_and_a_loud_room_are_both_understood_by_whoever_follows_the_room() {
    // About -80 and -54 dBFS: a weak microphone in a quiet room.
    assert_eq!(
        (takes(0.0001, 0.002, false), takes(0.0001, 0.002, true)),
        (0, 1)
    );
    // About -42 and -16 dBFS: a café. Without following it the take never ends.
    assert_eq!(
        (takes(0.008, 0.15, false), takes(0.008, 0.15, true)),
        (0, 1)
    );
    // What has always worked goes on working.
    assert_eq!((takes(0.001, 0.1, false), takes(0.001, 0.1, true)), (1, 1));
    // A microphone that sends nothing at all while nobody speaks.
    assert_eq!(takes(0.0, 0.002, true), 1);
}
#[test]
fn a_device_that_is_still_starting_says_nothing_about_the_room() {
    let mut s = Segmenter::new(8000, settings(1000)).unwrap();
    s.follow_room(true);
    block(&mut s, 0.3, 0.0);
    block(&mut s, 2.0, 0.003);
    assert!(!s.speaking(), "The room is no voice.");
    block(&mut s, 1.0, 0.1);
    assert_eq!(block(&mut s, 1.2, 0.003).len(), 1);
}
#[test]
fn whoever_is_recorded_once_keeps_what_was_said_by_the_longest_take() {
    let mut s = Segmenter::new(8000, settings(1000)).unwrap();
    s.follow_room(true);
    block(&mut s, 0.5, 0.0001);
    let said: Vec<Clip> = (0..31).flat_map(|_| block(&mut s, 1.0, 0.1)).collect();
    assert_eq!(said.len(), 1);
    assert_eq!(said[0].samples.len(), 8000 * 30);
    // Whoever goes on speaking is in the middle of the next one.
    assert!(s.speaking());
    assert_eq!(block(&mut s, 1.2, 0.0001).len(), 1);
}
#[test]
fn two_words_fall_apart_at_a_pause_of_300_milliseconds() {
    let words = |pause_ms| {
        let mut s = Segmenter::new(8000, settings(pause_ms)).unwrap();
        s.follow_room(true);
        block(&mut s, 0.5, 0.0001);
        let mut said = Vec::new();
        for _ in 0..2 {
            said.extend(block(&mut s, 0.4, 0.1));
            said.extend(block(&mut s, 0.3, 0.0001));
        }
        said.extend(s.finish());
        said
    };
    let apart = words(300);
    assert_eq!(apart.len(), 2);
    assert!(apart[0].end_seconds <= apart[1].start_seconds);
    // It takes no longer than the pause until the first of them is known.
    assert!((apart[0].cut_seconds - 1.2).abs() < 1e-9);
    assert_eq!(words(600).len(), 1);
    assert!(Segmenter::new(8000, settings(280)).is_err());
}
#[test]
fn tuning_rejects_out_of_policy_values_and_moves_the_threshold() {
    let mut s = Segmenter::new(8000, settings(1000)).unwrap();
    block(&mut s, 1.0, 0.0005);
    s.tune(ListeningSettings {
        threshold_db: -30.0,
        ..settings(1000)
    })
    .unwrap();
    assert_eq!(s.levels().threshold_db, -30.0);
    for out_of_policy in [-81.0, -5.0, f64::NAN] {
        assert!(
            s.tune(ListeningSettings {
                threshold_db: out_of_policy,
                ..settings(1000)
            })
            .is_err()
        );
    }
    assert!(
        s.tune(ListeningSettings {
            min_take_ms: 50,
            ..settings(1000)
        })
        .is_err()
    );
}
#[test]
fn stop_sends_the_sound_in_progress_however_short_and_nothing_in_silence() {
    let strict = || {
        Segmenter::new(
            8000,
            ListeningSettings {
                min_take_ms: 1000,
                ..settings(1000)
            },
        )
        .unwrap()
    };
    // Mid-take, shorter than the shortest take: Stop still sends it.
    let mut s = strict();
    block(&mut s, 1.0, 0.0);
    block(&mut s, 0.4, 0.1);
    assert!(s.speaking());
    let clip = s.finish_on_stop().unwrap();
    assert!(clip.end_seconds - clip.start_seconds >= 0.4);
    // Sound that has not yet passed onset debounce is still the take.
    let mut s = strict();
    block(&mut s, 1.0, 0.0);
    block(&mut s, 0.06, 0.1);
    assert!(!s.speaking());
    assert!(s.finish_on_stop().is_some());
    // Stopping in silence sends nothing.
    let mut s = strict();
    block(&mut s, 1.0, 0.0);
    assert!(s.finish_on_stop().is_none());
}
#[test]
fn long_unbroken_audio_fails_explicitly() {
    let mut s = Segmenter::new(8000, settings(1000)).unwrap();
    assert!(s.push(&vec![0.1; 8000 * 31]).is_err());
}
