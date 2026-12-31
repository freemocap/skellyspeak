//! Rounds that are ready before they begin. Writing and reading the lines of one takes some seconds, so it happens while somebody
//! still looks at the door, or at what came of the round before. What is ready stays for as long as the app is open, and is taken by
//! whoever begins. Nothing of it is in the workspace until then.
use super::crowd::{Crowd, Townspeople, throw};
use super::graph::{self, LINES, READ};
use super::lines::{Asked, Entry, Read, whom};
use super::reading::{Line, Round, round};
use super::{PrepareSquareRoundInput, SquareCallView, SquareRoundView, challenge, rounds};
use crate::ai::generation;
use crate::application::{Application, workspace_run};
use crate::configuration::square::SquareStep;
use crate::configuration::world_look::Headwear;
use crate::configuration::{LanguageContext, Registry, sounds_like_a_woman};
use crate::model::{AppError, ErrorCode, Result};
use crate::world::dice::Dice;
use crate::world::games::refuse;
use crate::world::people::{Speaker, is_stuck, passing_by, speaker};
use crate::world::store;
use rusqlite::Connection;
use serde_json::json;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Instant;

/// What the statistics call it.
const KIND: &str = "square_lines";
/// So many rounds are kept ready, the newest ones.
const KEPT: usize = 4;
/// So many lines are asked for in one go: every one of them is read with eleven questions, of which 64 fit into a request. Several
/// goes at the same time are done sooner than one for all.
const AT_ONCE: usize = 4;
/// So often it is tried once more where too few of the lines can be relied on.
const TRIES: usize = 2;

/// A round that can begin.
#[derive(Debug, Clone)]
pub(crate) struct Ready {
    pub village: String,
    /// The learner has chosen how hard it is.
    pub chosen: bool,
    pub view: SquareRoundView,
}

#[derive(Default)]
pub(crate) struct Waiting {
    /// Only one is made at a time.
    turn: tokio::sync::Mutex<()>,
    /// How often somebody has asked for one. Whoever has asked again meanwhile does not need the one before.
    asked: AtomicU64,
    ready: Mutex<Vec<Ready>>,
}

impl Waiting {
    fn all(&self) -> std::sync::MutexGuard<'_, Vec<Ready>> {
        // Whatever is in it is whole, or not in it.
        self.ready.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn keep(&self, ready: Ready) {
        let mut all = self.all();
        all.push(ready);
        let many = all.len();
        all.drain(..many.saturating_sub(KEPT));
    }

    pub(crate) fn find(&self, id: &str) -> Option<Ready> {
        self.all().iter().find(|ready| ready.view.id == id).cloned()
    }

    /// It has begun, and nobody can begin it once more.
    pub(crate) fn begun(&self, id: &str) {
        self.all().retain(|ready| ready.view.id != id);
    }
}

/// Everything that has to be known before a round can be thrown.
struct Plan {
    village: String,
    challenge: u8,
    chosen: bool,
    steps: Vec<SquareStep>,
    at: usize,
    town: Townspeople,
    /// Who comes by, in this order. Everybody once before anybody comes again.
    speakers: Vec<Speaker>,
    language: LanguageContext,
    /// Makes everything fall another way each time.
    dice: Dice,
}

fn plan(db: &Connection, config: &Registry, input: &PrepareSquareRoundInput) -> Result<Plan> {
    let learner = store::learner_id(db)?;
    let town = rounds::stands(db, config, &learner, &input.village_id)?;
    if input.challenge.is_some_and(|challenge| challenge > 100) {
        return Err(refuse("Nothing is harder than 100."));
    }
    let language = config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    let follows = challenge::follows(db, config, &learner, &town)?;
    let policy = &config.behavioral_shaping().square;
    let challenge = input.challenge.unwrap_or(follows);
    let mut dice = Dice::of(&uuid::Uuid::new_v4().to_string());
    let neighbors: Vec<String> = db
        .prepare("SELECT id FROM village_npcs WHERE village_id=?1 AND role<>'guest'")?
        .query_map([&input.village_id], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let mut townspeople = Townspeople::default();
    for npc in &neighbors {
        if let Some(who) = speaker(db, config, npc)? {
            townspeople.skins.push(who.look.skin);
            townspeople.hair.push(who.look.hair);
            townspeople.headscarves |= who.look.headwear == Headwear::Scarf;
        }
    }
    let mut known = Vec::new();
    for npc in passing_by(db, &learner, &town.language, &input.village_id)? {
        if !is_stuck(db, &npc)? {
            known.extend(speaker(db, config, &npc)?);
        }
    }
    if known.is_empty() {
        return Err(refuse("Nobody lives here who could come by."));
    }
    let many = (policy.calls + policy.spare) as usize;
    let mut speakers: Vec<Speaker> = Vec::with_capacity(many);
    while speakers.len() < many {
        speakers.extend(dice.shuffled(known.clone()));
    }
    Ok(Plan {
        village: input.village_id.clone(),
        challenge,
        chosen: input.challenge.is_some(),
        steps: policy.steps.clone(),
        at: policy.step(challenge),
        town: townspeople,
        speakers,
        language,
        dice,
    })
}

/// Has some lines written and read.
async fn heard_of(
    app: &Arc<Application>,
    language: &LanguageContext,
    asked: Asked,
) -> Result<(Vec<Option<String>>, Vec<Read>)> {
    let request = {
        let store = app.lock()?;
        generation::Request::capture_context(&store, KIND, language.clone(), None)?
    };
    let failed = crate::ai::workspace_graph::error;
    let inputs = graph::capture(&asked, &request.target, &request.install_id).map_err(failed)?;
    let compiled = graph::compile(workspace_run::provider(app)).map_err(failed)?;
    let context = json!({"scope": {"language": language.language_id}});
    let values = workspace_run::finish(app, request, compiled, inputs, context).await?;
    let of = |name: &str| values.get(name).cloned().unwrap_or_default();
    Ok((
        serde_json::from_value(of(LINES))?,
        serde_json::from_value(of(READ))?,
    ))
}

/// All lines that were written for a crowd. Where one of the goes has failed the others may still be enough.
async fn written(
    app: &Arc<Application>,
    plan: &Plan,
    asked: Vec<(Asked, usize)>,
) -> Result<Vec<Line>> {
    let goes: Vec<_> = asked
        .into_iter()
        .map(|(asked, first)| {
            let (app, language) = (app.clone(), plan.language.clone());
            let go = async move { heard_of(&app, &language, asked).await };
            (first, tauri::async_runtime::spawn(go))
        })
        .collect();
    let (mut lines, mut failure) = (Vec::new(), None);
    for (first, go) in goes {
        let ended = AppError::new(ErrorCode::Internal, "Writing the lines did not finish.");
        let go = go.await.unwrap_or_else(|cause| {
            let stage = "square_lines_worker";
            Err(crate::diagnostics::failures::join(&cause, stage, ended))
        });
        match go {
            Err(error) => failure = Some(error),
            Ok((said, read)) => {
                for (nth, (text, read)) in said.into_iter().zip(read).enumerate() {
                    if let Some(text) = text {
                        let tell = first + nth;
                        lines.push(Line { tell, text, read });
                    }
                }
            }
        }
    }
    match failure {
        Some(error) if lines.is_empty() => Err(error),
        _ => Ok(lines),
    }
}

/// The round as it is shown. People are counted anew, in the order in which they are there.
fn shown(plan: &Plan, crowd: &Crowd, lines: &[Line], round: &Round) -> SquareRoundView {
    let number = |many: usize| u32::try_from(many).unwrap_or(u32::MAX);
    let come = round.heard.iter().filter_map(|one| one.comes);
    let people: Vec<usize> = round.there.iter().copied().chain(come).collect();
    let place = |person: usize| {
        let place = people.iter().position(|one| *one == person);
        number(place.unwrap_or(usize::MAX))
    };
    let calls = round.heard.iter().enumerate().map(|(nth, one)| {
        let line = &lines[one.line];
        SquareCallView {
            nth: number(nth),
            who: plan.speakers[line.tell].clone(),
            text: line.text.clone(),
            person: place(crowd.tells[line.tell].person),
            comes: one.comes.map(place),
        }
    });
    SquareRoundView {
        id: uuid::Uuid::new_v4().to_string(),
        language_id: plan.language.language_id.clone(),
        variety_id: plan.language.variety_id.clone(),
        challenge: plan.challenge,
        people: people
            .iter()
            .map(|one| crowd.people[*one].view.clone())
            .collect(),
        there: (0..number(round.there.len())).collect(),
        calls: calls.collect(),
    }
}

/// Throws a crowd, has the lines written, and puts together what can be heard of them.
async fn made(app: &Arc<Application>, plan: &mut Plan) -> Result<SquareRoundView> {
    let config = app.lock()?.config.clone();
    let policy = &config.behavioral_shaping().square;
    let (calls, many) = (
        policy.calls as usize,
        (policy.calls + policy.spare) as usize,
    );
    let easier = policy.easier_first as usize;
    let book = config.square();
    let mut best: Option<SquareRoundView> = None;
    for _ in 0..TRIES {
        let began = Instant::now();
        let steps = (plan.steps.as_slice(), plan.at);
        let crowd = throw(steps, (easier, many), &plan.town, &mut plan.dice)
            .ok_or_else(|| refuse("Nobody here can be told from the others."))?;
        let women = crowd
            .tells
            .iter()
            .map(|tell| crowd.people[tell.person].woman);
        let whom = whom(book, women, &mut plan.dice);
        let entries: Option<Vec<Entry>> = crowd
            .tells
            .iter()
            .zip(whom)
            .zip(&plan.speakers)
            .map(|((tell, who), speaker)| {
                let woman = sounds_like_a_woman(&speaker.voice);
                Entry::new(book, &plan.steps, tell, who, woman)
            })
            .collect();
        let entries = entries.ok_or_else(|| refuse("There are no words for somebody here."))?;
        let asked = entries
            .chunks(AT_ONCE)
            .enumerate()
            .map(|(nth, some)| {
                let asked = Asked::new(book, &plan.language, some.to_vec());
                (asked, nth * AT_ONCE)
            })
            .collect();
        let lines = written(app, plan, asked).await?;
        let round = round(&crowd, &lines, calls, book.reading.enough);
        crate::diagnostics::measured(
            "square_round_prepared",
            json!({"ms": u64::try_from(began.elapsed().as_millis()).unwrap_or(u64::MAX),
                "step": plan.at, "asked": many, "written": lines.len(), "heard": round.heard.len()}),
        );
        let view = shown(plan, &crowd, &lines, &round);
        if view.calls.len() == calls {
            return Ok(view);
        }
        if best
            .as_ref()
            .is_none_or(|best| best.calls.len() < view.calls.len())
        {
            best = Some(view);
        }
        // A few less are still a round.
        if best
            .as_ref()
            .is_some_and(|best| best.calls.len() * 4 >= calls * 3)
        {
            break;
        }
    }
    best.filter(|best| best.calls.len() * 2 >= calls)
        .ok_or_else(|| {
            AppError::new(
                ErrorCode::Provider,
                "Nobody could be described clearly enough.",
            )
        })
}

/// Has a round ready for this square, and says what it is. One that is ready already is good enough if it is as hard.
pub(crate) async fn prepare(
    app: Arc<Application>,
    session: String,
    input: PrepareSquareRoundInput,
) -> Result<SquareRoundView> {
    let waiting = &app.square;
    let mine = waiting.asked.fetch_add(1, Ordering::SeqCst) + 1;
    let _turn = waiting.turn.lock().await;
    if waiting.asked.load(Ordering::SeqCst) != mine {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "Another round was asked for meanwhile.",
        ));
    }
    let mut plan = {
        let store = app.lock()?;
        if store.session_id != session {
            return Err(AppError::new(
                ErrorCode::SessionExpired,
                "The workspace session changed.",
            ));
        }
        plan(&store.connection, &store.config, &input)?
    };
    let policy = {
        let store = app.lock()?;
        store.config.behavioral_shaping().square.clone()
    };
    let as_hard = |ready: &&mut Ready| {
        ready.village == plan.village
            && ready.view.variety_id == plan.language.variety_id
            && policy.step(ready.view.challenge) == plan.at
    };
    if let Some(ready) = waiting.all().iter_mut().find(as_hard) {
        // It says how hard it is as the learner wants it now, which is in the same step.
        ready.view.challenge = plan.challenge;
        ready.chosen = plan.chosen;
        return Ok(ready.view.clone());
    }
    let view = made(&app, &mut plan).await?;
    waiting.keep(Ready {
        village: plan.village,
        chosen: plan.chosen,
        view: view.clone(),
    });
    Ok(view)
}
