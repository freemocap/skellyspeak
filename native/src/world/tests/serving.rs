//! Behind the counter of a café: what guests order, what they are brought, and what it pays.
use super::lifting::{raise_a, take_in};
use super::*;
use cafe::{
    CafeItem, CafeResultView, CafeServedView, CafeShiftView, SayCafeOrderInput,
    ServeCafeGuestInput, StartCafeShiftInput,
};

/// A village in Honduras that has no café.
fn town(workspace: &Store) -> VillageView {
    let village = overland::enter(workspace, "copan", None, Some(false)).village_id;
    let villages = look_around(workspace).villages.into_iter();
    villages.into_iter().find(|v| v.id == village).unwrap()
}

/// The same with one on its lot.
pub(super) fn with_cafe(workspace: &Store) -> VillageView {
    let village = town(workspace);
    save_up(workspace, 70);
    raise_a(workspace, &village, "cafe").unwrap();
    village
}

pub(super) fn begin(
    workspace: &Store,
    village: &VillageView,
    rush: bool,
) -> crate::model::Result<CafeShiftView> {
    begin_at(workspace, village, rush, None)
}

fn begin_at(
    workspace: &Store,
    village: &VillageView,
    rush: bool,
    step: Option<u8>,
) -> crate::model::Result<CafeShiftView> {
    cafe::start(
        &workspace.connection,
        &workspace.config,
        &StartCafeShiftInput {
            village_id: village.id.clone(),
            rush,
            step,
            explanation: "english".into(),
            explanation_variety: None,
        },
    )
}

pub(super) fn serve(
    workspace: &Store,
    shift: &CafeShiftView,
    nth: u32,
    tray: &[CafeItem],
    read: bool,
) -> crate::model::Result<CafeServedView> {
    cafe::serve(
        &workspace.connection,
        &workspace.config,
        &ServeCafeGuestInput {
            shift_id: shift.id.clone(),
            nth,
            tray: tray.to_vec(),
            read,
        },
    )
}

pub(super) fn finish(workspace: &Store, shift: &CafeShiftView) -> CafeResultView {
    cafe::finish(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &shift.id,
    )
    .unwrap()
}

/// Everybody gets what they want.
fn serve_all(workspace: &Store, shift: &CafeShiftView, read: bool) -> u32 {
    let coins = shift.guests.iter().map(|guest| {
        let served = serve(workspace, shift, guest.nth, &guest.wants, read).unwrap();
        assert!(served.right);
        served.coins
    });
    coins.sum()
}

pub(super) fn other_than(wants: &[CafeItem]) -> Vec<CafeItem> {
    let mut tray = wants.to_vec();
    tray[0].count += 1;
    tray
}

fn open_cards(workspace: &Store) -> i64 {
    let sql = "SELECT COUNT(*) FROM drill_items WHERE archived=0";
    let db = &workspace.connection;
    db.query_row(sql, [], |r| r.get(0)).unwrap()
}

#[test]
fn whoever_brings_what_was_ordered_is_paid_and_the_orders_get_longer() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let before = look_around(&workspace).coin_balance;
    let shift = begin(&workspace, &village, false).unwrap();
    assert_eq!((shift.guests.len(), shift.at_once), (6, 1));
    assert_eq!(shift.seconds, None);
    let menu: Vec<&str> = shift.menu.iter().map(|good| good.id.as_str()).collect();
    assert_eq!(menu, ["coffee", "tea", "water"]);
    assert_eq!(shift.menu[0].name, "un café");
    for guest in &shift.guests {
        assert!(
            guest.text.to_lowercase().contains(&guest.back),
            "{}",
            guest.text
        );
        assert!(!guest.who.voice.is_empty() && !guest.who.name.is_empty());
        assert!(guest.item_id.is_some());
    }
    assert_eq!(serve_all(&workspace, &shift, false), 12);

    let result = finish(&workspace, &shift);
    assert_eq!((result.served, result.at_once, result.tips), (6, 6, 0));
    assert_eq!((result.coins, result.bonus), (15, 3));
    assert_eq!((result.cafe.step, result.cafe.shifts), (2, 1));
    let newly: Vec<&str> = result.newly.iter().map(|good| good.id.as_str()).collect();
    assert_eq!(newly, ["cake"]);
    assert_eq!(result.snapshot.coin_balance, before + 15);
    // However often it is asked about, it pays once.
    let again = finish(&workspace, &shift);
    assert_eq!((again.coins, again.cafe.step), (15, 2));
    assert_eq!(again.snapshot.coin_balance, before + 15);
    // What was only there for saying orders back does not lie about in Practice.
    assert_eq!(open_cards(&workspace), 0);
}

#[test]
fn something_else_is_not_taken_and_they_say_it_again() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let shift = begin(&workspace, &village, false).unwrap();
    let guest = &shift.guests[0];
    let wrong = serve(&workspace, &shift, 0, &other_than(&guest.wants), false).unwrap();
    assert!(!wrong.right);
    assert_eq!(wrong.coins, 0);
    assert!(!serve(&workspace, &shift, 0, &[], false).unwrap().right);
    let right = serve(&workspace, &shift, 0, &guest.wants, false).unwrap();
    assert_eq!((right.right, right.coins), (true, 1));
    // Whoever has it keeps it.
    let kept = serve(&workspace, &shift, 0, &[], false).unwrap();
    assert_eq!((kept.right, kept.coins), (true, 1));

    // In the next shift the same things come up again, and the orders stay as short as they are.
    for guest in &shift.guests[1..] {
        serve(
            &workspace,
            &shift,
            guest.nth,
            &other_than(&guest.wants),
            false,
        )
        .unwrap();
        serve(&workspace, &shift, guest.nth, &guest.wants, false).unwrap();
    }
    let result = finish(&workspace, &shift);
    assert_eq!((result.served, result.at_once), (6, 0));
    assert_eq!((result.coins, result.bonus, result.cafe.step), (6, 0, 1));
}

#[test]
fn reading_what_they_say_costs_nothing_and_does_not_make_it_harder() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let shift = begin(&workspace, &village, false).unwrap();
    assert_eq!(serve_all(&workspace, &shift, true), 12);
    let result = finish(&workspace, &shift);
    assert_eq!((result.coins, result.cafe.step), (15, 1));
}

#[test]
fn an_order_that_is_said_back_brings_one_tip() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let shift = begin(&workspace, &village, false).unwrap();
    let guest = &shift.guests[0];
    let item = guest.item_id.clone().unwrap();
    let say = |said: &str| {
        let recording = take_in(&workspace, &shift.session_id, &item, said, "accepted");
        cafe::say_back(
            &workspace.connection,
            &workspace.config,
            &SayCafeOrderInput {
                shift_id: shift.id.clone(),
                nth: 0,
                recording_id: recording,
            },
        )
        .unwrap()
    };
    let nothing = say("Buenas noches");
    assert_eq!((nothing.understood, nothing.coins), (false, 0));
    assert_eq!(nothing.transcript, "Buenas noches");
    let said = say(&guest.back);
    assert_eq!((said.understood, said.coins), (true, 1));
    let again = say(&guest.back);
    assert_eq!((again.understood, again.coins), (true, 0));
    serve(&workspace, &shift, 0, &guest.wants, false).unwrap();
    let before = look_around(&workspace).coin_balance;
    let result = finish(&workspace, &shift);
    // Two for the order and one for saying it, and nothing for the takes besides.
    assert_eq!((result.coins, result.tips), (3, 1));
    assert_eq!(result.snapshot.coin_balance, before + 3);
}

#[test]
fn a_shift_that_is_broken_off_pays_what_was_served_and_leads_nowhere() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let before = look_around(&workspace).coin_balance;
    let shift = begin(&workspace, &village, false).unwrap();
    serve(&workspace, &shift, 0, &shift.guests[0].wants, false).unwrap();
    // The app was closed meanwhile.
    crate::drill::sessions::recover(&workspace.connection).unwrap();
    let refused = serve(&workspace, &shift, 1, &shift.guests[1].wants, false).unwrap_err();
    assert_eq!(refused.message, "That shift is over.");
    assert_eq!(look_around(&workspace).coin_balance, before + 2);
    let next = begin(&workspace, &village, false).unwrap();
    assert_eq!(next.menu.len(), 3);
}

#[test]
fn the_rush_comes_after_a_first_shift_and_pays_for_more_guests_than_ever() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let early = begin(&workspace, &village, true).unwrap_err();
    assert_eq!(
        early.message,
        "The rush begins after a first shift without a clock."
    );
    let shift = begin(&workspace, &village, false).unwrap();
    serve_all(&workspace, &shift, false);
    assert!(finish(&workspace, &shift).cafe.rush_open);

    let rush = |served: usize| {
        let shift = begin(&workspace, &village, true).unwrap();
        assert_eq!((shift.seconds, shift.at_once), (Some(90), 3));
        assert_eq!(shift.guests.len(), 30);
        assert!(shift.guests.iter().all(|guest| guest.item_id.is_none()));
        for guest in &shift.guests[..served] {
            serve(&workspace, &shift, guest.nth, &guest.wants, false).unwrap();
        }
        finish(&workspace, &shift)
    };
    let first = rush(5);
    assert_eq!(
        (first.coins, first.record, first.cafe.best_rush),
        (5, false, Some(5))
    );
    let worse = rush(3);
    assert_eq!(
        (worse.coins, worse.record, worse.cafe.best_rush),
        (3, false, Some(5))
    );
    let best = rush(7);
    assert_eq!((best.coins, best.bonus), (12, 5));
    assert_eq!((best.record, best.cafe.best_rush), (true, Some(7)));
    // It says nothing about how long the orders should be.
    assert_eq!(best.cafe.step, 2);
}

#[test]
fn orders_are_as_long_as_somebody_wants_them_and_go_on_from_there() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let read = || cafe::read(&workspace.connection, &workspace.config, &village.id).unwrap();
    assert_eq!((read().step, read().steps), (1, 7));
    for step in [0, 8] {
        let refused = begin_at(&workspace, &village, false, Some(step)).unwrap_err();
        assert_eq!(
            refused.message,
            "Orders do not get that long, or that short."
        );
    }
    // Whoever only has a look at it stays where they are.
    let shift = begin_at(&workspace, &village, false, Some(6)).unwrap();
    assert_eq!(shift.menu.len(), 8);
    assert_eq!(finish(&workspace, &shift).cafe.step, 1);
    // From the one that was played it goes on by itself.
    let shift = begin_at(&workspace, &village, false, Some(5)).unwrap();
    serve_all(&workspace, &shift, false);
    assert_eq!(finish(&workspace, &shift).cafe.step, 6);
    let shift = begin(&workspace, &village, false).unwrap();
    assert_eq!(shift.menu.len(), 8);
    serve(&workspace, &shift, 0, &shift.guests[0].wants, false).unwrap();
    assert_eq!(finish(&workspace, &shift).cafe.step, 6);
    // The same is so of a rush, to which so many come that somebody wants as many different things as there can be. It is a step
    // easier only if nobody has chosen one.
    let rush = |step: Option<u8>| {
        let rush = begin_at(&workspace, &village, true, step).unwrap();
        let most = rush.guests.iter().map(|guest| guest.wants.len()).max();
        serve(&workspace, &rush, 0, &rush.guests[0].wants, false).unwrap();
        (most, finish(&workspace, &rush).cafe.step)
    };
    assert_eq!(rush(None), (Some(2), 6));
    assert_eq!(rush(Some(6)), (Some(3), 6));
    assert_eq!(rush(Some(3)), (Some(2), 3));
}

#[test]
fn nobody_serves_where_there_is_no_open_cafe() {
    let (_dir, workspace) = world();
    let village = town(&workspace);
    let refused = begin(&workspace, &village, false).unwrap_err();
    assert_eq!(refused.message, "There is no open café here yet.");
}
