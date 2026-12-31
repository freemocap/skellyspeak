//! What becomes of the news about the games: the sentences that whoever writes a post, answers one or talks with the learner is
//! given, and what somebody could write about next.
use super::super::cadence;
use super::super::ledger::NewsRecord;
use super::{ADDED, Done, Game, Kept, News, OPENED, PLAYED, What, fresh_from};
use crate::model::Result;
use regex::Regex;
use rusqlite::{Connection, OptionalExtension, params};
use std::sync::LazyLock;

/// After a post about one of the games there are at least so many others first.
const QUIET_POSTS: usize = 3;
/// How the facts of a talk begin that are about something the learner has done in town.
pub(in crate::world) const WORD_HAS_GONE_AROUND: &str = "Word has gone around in town.";

/// So many of something that was named before.
fn some(many: u32) -> String {
    if many == 1 {
        "one".to_owned()
    } else {
        many.to_string()
    }
}

fn count(many: u32, one: &str, more: &str) -> String {
    format!("{many} {}", if many == 1 { one } else { more })
}

/// With a capital letter, as a sentence begins.
fn begin(who: &str) -> String {
    let mut letters = who.chars();
    let first = letters.next().map(|first| first.to_ascii_uppercase());
    first.into_iter().chain(letters).collect()
}

impl Game {
    fn place(self) -> &'static str {
        match self {
            Self::Cafe => "café",
            Self::Gym => "gym",
            Self::Garden => "garden",
            Self::Square => "square",
        }
    }

    /// What one could ask the neighbors about such a place, so that not every post asks the same.
    fn questions(self) -> [&'static str; 3] {
        match self {
            Self::Cafe => [
                "whether anybody wants to meet there tomorrow",
                "what the others usually order there",
                "whether it is open on Sundays",
            ],
            Self::Gym => [
                "who else goes there before work",
                "whether it is open in the evenings",
                "whether anybody wants to come along on Thursday",
            ],
            Self::Garden => [
                "who waters it at the weekend",
                "whether anybody can spare some seeds",
                "which plants are growing there by now",
            ],
            Self::Square => [
                "who else is on the square in the afternoons",
                "where the others usually meet their friends",
                "whether it is always so full there",
            ],
        }
    }
}

impl Done {
    /// What `who` did, for somebody who has never played any of this. The first sentence can go on after a day or a town.
    fn told(&self, who: &str) -> String {
        match self {
            Self::Served {
                guests, full: true, ..
            } => format!(
                "the café was full. {} worked behind the counter and served {}.",
                begin(who),
                count(*guests, "customer", "customers")
            ),
            Self::Served {
                guests, at_once, ..
            } => {
                let tried = match at_once {
                    _ if *guests < 2 => String::new(),
                    0 => " None of them got the right thing at the first try.".to_owned(),
                    all if all == guests => {
                        " Each of them got the right thing at the first try.".to_owned()
                    }
                    few => format!(
                        " {} of them got the right thing at the first try.",
                        begin(&some(*few))
                    ),
                };
                let served = count(*guests, "customer", "customers");
                format!("{who} worked behind the counter of the café and served {served}.{tried}")
            }
            Self::Lifted { lines } => format!(
                "{who} trained with the barbell in the gym. With every lift one says a line there that a neighbor has said before. {} got through {}.",
                begin(who),
                count(*lines, "line", "different lines")
            ),
            Self::Boxed { .. } => format!(
                "{who} boxed at the punching bag in the gym, where one says something with every punch."
            ),
            Self::Hurried { words } => format!(
                "{who} trained at the speed bag in the gym, where one says a word with every punch, and got through {}.",
                count(*words, "word", "words")
            ),
            Self::Freed { beetles } => format!(
                "{who} was in the garden and freed {} of the beetles there. Each of them carries a word on its back and flies off as soon as somebody knows it.",
                some(*beetles)
            ),
            Self::Watered { plants } => format!(
                "{who} watered {} in the garden.",
                count(*plants, "plant", "plants")
            ),
            Self::Found { people, at_once } => {
                let tried = match at_once {
                    _ if *people < 2 => String::new(),
                    all if all == people => {
                        " It was the right person at the first try each time.".to_owned()
                    }
                    0 => " It took more than one try each time.".to_owned(),
                    few => format!(
                        " {} of them were found at the first try.",
                        begin(&some(*few))
                    ),
                };
                format!(
                    "the square was full of people. {} helped neighbors who were looking for somebody there, and found {} for them.{tried}",
                    begin(who),
                    count(*people, "person", "people")
                )
            }
        }
    }
}

impl News {
    /// What there is to say of it about `who`, to somebody who may run the place themself.
    fn told(&self, who: &str, to: Option<&str>) -> String {
        let place = self.game.place();
        match &self.what {
            What::Played(done) => done.told(who),
            What::Built => {
                format!("{who} built a {place} on an empty lot. Everybody can go in.")
            }
            What::Cleared { out } => {
                let out = match out {
                    Some(out) if Some(out.npc.as_str()) == to => ", and you are out".to_owned(),
                    Some(out) => format!(", and {} is out", out.name),
                    None => String::new(),
                };
                format!("the brambles around the {place} let go. It is open again{out}.")
            }
            What::Added { called } => format!("{who} hung a {called} in the gym."),
        }
    }

    /// Whose line, word or order something was, and what became of it, for one of the neighbors: their own part if they had one,
    /// and otherwise that of somebody else.
    fn part(&self, who: &str, npc: &str) -> Option<String> {
        let of = |word: &&Kept, own: bool| {
            let whose = word.who.as_ref();
            whose.is_some_and(|whose| (whose.npc == npc) == own)
        };
        let own = self.words.iter().find(|word| of(word, true));
        let word = own.or_else(|| self.words.iter().find(|word| of(word, false)))?;
        let theirs = match (&word.who, &word.from) {
            (Some(whose), Some(town)) => format!("{} from {town}", whose.name),
            (Some(whose), None) => whose.name.clone(),
            (None, _) => return None,
        };
        let (text, theirs) = (&word.text, if own.is_some() { "You" } else { &theirs });
        if self.game == Game::Cafe {
            let again = if word.hard {
                ", got something else at first, and had to say it again"
            } else {
                ""
            };
            let guests = if own.is_some() {
                "You were one of the customers. "
            } else {
                ""
            };
            return Some(format!("{guests}{theirs} asked for “{text}”{again}."));
        }
        if self.game == Game::Square {
            let again = if word.hard {
                ", and it took more than one try"
            } else {
                ""
            };
            let helped = if own.is_some() {
                "You were one of those who were looking for somebody. "
            } else {
                ""
            };
            return Some(format!("{helped}{theirs} said: “{text}”{again}."));
        }
        let kind = if self.is_a_line(word) { "line" } else { "word" };
        Some(if own.is_some() {
            format!("One of these {kind}s was yours, because you had once said to {who}: “{text}”")
        } else {
            format!("One of these {kind}s was something that {theirs} had once said: “{text}”")
        })
    }

    /// Whether something is a whole sentence. At the bar everything is, and elsewhere what ends like one, in any script.
    fn is_a_line(&self, word: &Kept) -> bool {
        static ENDS: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(r"\p{Sentence_Terminal}[\p{Quotation_Mark}\p{Pe}]*$")
                .expect("a valid pattern")
        });
        matches!(self.what, What::Played(Done::Lifted { .. })) || ENDS.is_match(&word.text)
    }
}

/// The day of something, as people say it.
fn day_of(day: i64, today: i64) -> String {
    match today - day {
        ..=0 => "Today".to_owned(),
        1 => "Yesterday".to_owned(),
        days => format!("{days} days ago"),
    }
}

/// One line for whoever has to know of it, about Skelly. Nothing for any other kind of news.
pub(in crate::world::board) fn line(record: &NewsRecord) -> Option<String> {
    if ![PLAYED, OPENED, ADDED].contains(&record.event_kind.as_str()) {
        return None;
    }
    let news: News = serde_json::from_value(record.args.clone()).ok()?;
    Some(format!(
        "In {}, {}",
        news.village,
        news.told("Skelly", None)
    ))
}

/// Something that somebody can write about.
#[derive(Debug, Clone)]
pub struct Happening {
    /// Its line in the ledger.
    pub id: String,
    pub village: String,
    pub language: String,
    /// So many of these things were written about before it.
    pub nth: usize,
    /// Who would know best.
    witness: Option<String>,
    when: String,
    news: News,
}

impl Happening {
    pub fn town(&self) -> &str {
        &self.news.village
    }

    /// What kind of place it was in, as the board keeps it.
    pub fn game(&self) -> &'static str {
        self.news.game.key()
    }

    /// Something has opened or was added, and nobody has played anything.
    pub fn is_new(&self) -> bool {
        !matches!(self.news.what, What::Played(_))
    }

    pub fn runs_it(&self, npc: &str) -> bool {
        matches!(&self.news.what, What::Cleared { out: Some(out) } if out.npc == npc)
    }

    pub fn knows_it_best(&self, npc: &str) -> bool {
        let is_theirs = |word: &Kept| word.who.as_ref().is_some_and(|whose| whose.npc == npc);
        self.witness.as_deref() == Some(npc) || self.news.words.iter().any(is_theirs)
    }

    /// What happened and when, for one of the neighbors, and what they or somebody else had to do with it. The town is only
    /// named for whoever lives somewhere else.
    pub fn told_to(&self, npc: &str, lives_there: bool) -> Vec<String> {
        let town = if lives_there {
            String::new()
        } else {
            format!("in {} ", self.news.village)
        };
        let told = self.news.told("Skelly", Some(npc));
        let part = self.news.part("Skelly", npc);
        std::iter::once(format!("{} {town}{told}", self.when))
            .chain(part)
            .collect()
    }

    /// The words that went wrong or were hard there, in the language of the town. A whole line is only ever somebody's own.
    pub fn hard(&self) -> Vec<String> {
        let hard = self.news.words.iter().filter(|word| word.hard);
        hard.filter(|word| !self.news.is_a_line(word))
            .map(|word| word.text.clone())
            .collect()
    }

    /// One thing to ask the neighbors about such a place, another one each time.
    pub fn question(&self, nth: usize) -> &'static str {
        let questions = self.news.game.questions();
        questions[nth % questions.len()]
    }
}

/// A line of the ledger: which one, the village, who knows it best, the language, and what happened.
type Line = (String, String, Option<String>, Option<String>, String);

/// What has happened in the last days, the newest first. `written` with what somebody has written about already.
fn lately(
    db: &Connection,
    learner: &str,
    village: Option<&str>,
    written: bool,
) -> Result<Vec<Happening>> {
    let today = cadence::current_day(db)?;
    let nth: i64 = db.query_row(
        "SELECT COUNT(*) FROM world_news_ledger WHERE learner_id=?1 AND event_kind IN (?2,?3,?4) AND times_referenced>0",
        params![learner, PLAYED, OPENED, ADDED],
        |r| r.get(0),
    )?;
    let lines: Vec<Line> = db
        .prepare(
            "SELECT id,village_id,npc_id,language_id,args_json FROM world_news_ledger
             WHERE learner_id=?1 AND event_kind IN (?2,?3,?4) AND village_id IS NOT NULL
               AND (?5 IS NULL OR village_id=?5) AND (?6 OR times_referenced=0)
               AND json_extract(args_json,'$.day')>=?7
             ORDER BY json_extract(args_json,'$.day') DESC,salience DESC,created_at DESC,rowid DESC",
        )?
        .query_map(
            params![learner, PLAYED, OPENED, ADDED, village, written, fresh_from(db)?],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )?
        .collect::<rusqlite::Result<_>>()?;
    lines
        .into_iter()
        .map(|(id, village, witness, language, args)| {
            let news: News = serde_json::from_str(&args)?;
            Ok(Happening {
                id,
                village,
                language: language.unwrap_or_default(),
                nth: usize::try_from(nth).unwrap_or(0),
                witness,
                when: day_of(news.day, today),
                news,
            })
        })
        .collect()
}

/// Whether a post is about one of the games, by what the board keeps of it.
pub(in crate::world::board) fn is_about_one(context_kind: &str) -> bool {
    let games = [Game::Cafe, Game::Gym, Game::Garden, Game::Square];
    games.iter().any(|game| game.key() == context_kind)
}

/// What somebody could write about in a wave of so many posts, because nobody has yet. Nothing as long as one of the last
/// posts of neighbors was about such a thing: it is something they mention now and then, and no report.
pub(in crate::world::board) fn to_write_about(
    db: &Connection,
    learner: &str,
    posts: usize,
) -> Result<Vec<Happening>> {
    let last: Vec<String> = db
        .prepare(
            "SELECT COALESCE(m.context_kind,'') FROM board_threads t LEFT JOIN board_thread_meta m ON m.thread_id=t.id
             WHERE t.learner_id=?1 AND t.author_kind='npc' ORDER BY t.created_at DESC,t.rowid DESC LIMIT ?2",
        )?
        .query_map(params![learner, posts.max(QUIET_POSTS) as i64], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    if last.iter().any(|kind| is_about_one(kind)) {
        return Ok(Vec::new());
    }
    lately(db, learner, None, false)
}

/// The last thing that Skelly has done in one of the games, wherever that was.
pub(in crate::world::board) fn latest(db: &Connection, learner: &str) -> Result<Option<String>> {
    let last = lately(db, learner, None, true)?.into_iter().next();
    Ok(last.map(|last| {
        let told = last.news.told("Skelly", None);
        format!("{} in {} {told}", last.when, last.news.village)
    }))
}

/// What somebody knows of the last days in their own town, as facts for a talk: the learner was there, and maybe so were they.
pub(in crate::world) fn known_to(
    db: &Connection,
    learner: &str,
    village: &str,
    contact: &str,
) -> Result<Vec<String>> {
    const WHO: &str = "the learner";
    let last = lately(db, learner, Some(village), true)?.into_iter().next();
    let Some(Happening { when, news, .. }) = last else {
        return Ok(Vec::new());
    };
    let npc: Option<String> = db
        .query_row(
            "SELECT id FROM village_npcs WHERE contact_id=?1 LIMIT 1",
            [contact],
            |r| r.get(0),
        )
        .optional()?;
    let told = news.told(WHO, npc.as_deref());
    let part = npc.and_then(|npc| news.part(WHO, &npc));
    Ok(
        std::iter::once(format!("{WORD_HAS_GONE_AROUND} {when} {told}"))
            .chain(part)
            .collect(),
    )
}
