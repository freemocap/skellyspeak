# One save on all your devices

- **Status:** implemented on 29 December 2026 (workspace format 95, file-based `.skelly` export/join, encrypted Google Drive `appDataFolder` sync, server Drive OAuth/key routes, Saves UI across all 8 locales, and docs). On 30 December 2026 the join faults, mobile Drive OAuth deep-link flow, sync serialization/triggers, UI `save-joined` refresh, multi-save Drive picker, and redacted Drive/auth diagnostics were completed in source; live server `/auth/drive/*` and GCP `drive.googleapis.com` are active. Live two-device verification on PC + Android phone remains to be run on updated builds.
- **Asked for:** the same save on computer and phone, nothing of the learner on our server, opt in. It is fine if two devices differ for a while.
- **Chosen by the user:** Google Drive as the place in between, and one plan for joining saves and for Drive.
- **Chosen by Claude, open to change:** everything else on this page.

The first part is for reading. From [For whoever builds it](#for-whoever-builds-it) on it is for building.

## What you will see

![The Saves screen on the computer, with a file key and a sync switch](saves-on-the-computer.png)

1. **Saves** on the first screen gets **Save to a file** and **Add from a file**. With these you carry a save over yourself. You need no account for it.
2. It also gets a switch, **Sync with Google Drive**. You press it once on each device and say yes to Google in the browser, like when you sign in now.
3. The first time, the phone shows the save it has found. You choose **Join both saves** or **Keep separate**.
4. From then on it runs by itself. After a talk your news goes to Drive. When you open the app, it picks up what the other device left there. You can play on meanwhile.
5. The row of the save tells when each device was last there. Switching off stops it on that device, and a second key deletes the copies in Drive.

The copy in Drive is locked. Google has the file and cannot open it. Our server keeps the key and never gets the file.

![The Saves screen on a phone that has just been connected](saves-on-a-new-phone.png)

## When both devices changed something

- **Talks, coins, XP, towns and the message board** add up.
- **The same town found on both** becomes one town. The higher building and the better friendship count.
- **A setting changed on both:** the newer one counts. Theme, text size, volume, microphone and sign-in stay as they are on each device.
- **The same talk continued on both** becomes two talks.
- **The same thing paid for on both:** you get the second payment back. Coins never go below zero.
- **Places fade** only if you played on neither device.
- **What you delete** is gone everywhere, unless the other device went on with it later.

## What you have to do

1. In the Google console of `skellyspeak-api`, add the Drive permission to the sign-in screen, and look whether that screen says "In production". While it says "Testing", Google ends every connection after 7 days. Drive itself is still switched off in that project. Claude can switch it on with one command if you say so.
2. Say yes before the new server goes online. Drive cannot work in any build before that.
3. Press the switch once on the PC and once on the phone, because only you can sign in as you.

## In which order

It goes on top of the gym and the café, because your save is already in the format of the gym build.

1. **Joining, by file.** About three hours of Claude's work. Then you get a build for the PC and one for the phone, and join your two saves.
2. **Google Drive.** About two hours more, once joining does what you expect.

If one device has an older version of the app, it says so and waits until you update it.

---

## For whoever builds it

### What was tried for this plan

All of it on 29 December, on copies of a played save, with throwaway scripts.

- **The small file is enough.** A save with nothing in it but what would travel opened in the real app: 93 talks, 640 messages, their word meanings and translations, 49 towns, the same coins. It paid nothing a second time.
- **It is 1.4 MB,** of a save of 320 MB. Claude had said "under 1 MB" before, without the coach's notes and in another format.
- **An older file is no problem.** It was made in format 92, and the app of format 93 brought it up to date with the steps it has already.
- **Two pretend devices that clash on purpose** ended up the same: a talk continued on both, a talk deleted on one, a building paid for twice, a place given up by an unused phone, 35 towns found on both. Joining once more changed nothing, and the app opened both.
- **Missing:** the coach's notes, 0 of 269. They are stored inside the AI records, which stay behind, so they need a table of their own. The voice of a line that came from another device is refused too ("Execution owner is unavailable"). Step 4 is about both.

Not tried: a real phone, Google Drive itself, and a talk that is still going on while saves are joined.

### Rules that hold for every step

- Start from `main` with the gym and the café in it (formats 92 and 93). The step here is 94, or the next free number.
- Nothing of the learner reaches our server. It passes on Google's answers and keeps one random key for each Google account. No log holds a token, a key, a name or a text.
- A join is one transaction on the open save. If it fails, nothing has changed, and the log has the stage and the table.
- Joining the same file again changes nothing. The order of files makes no difference. Two devices that have joined each other's files hold the same.
- A join adds. It removes only what `deleted_items` names, and losses of places that were not due.
- Opening a joined save pays no coin a second time.
- Every table of the save has a rule. A new table without one fails a test, as in the storage report.
- Texts follow [Words](../../../ui/README.md#words), in all eight languages of the interface.
- No commit, no push and no deployment without the user's word.

### Where things go

| Place | What it does |
| --- | --- |
| `native/src/storage/join/rules.rs` | What happens to each table: which file it travels in, when two rows are the same, which one counts |
| `native/src/storage/join/small.rs` | Writes the small save and opens a received one |
| `native/src/storage/join/mod.rs` | The join itself, in one transaction |
| `native/src/storage/join/{towns,talks,after}.rs` | Same towns and people, talks that went on, and what has to be put right at the end |
| `native/src/storage/join/{practice,garden,news}.rs` | Sessions of Practice with their takes and cards, words that grow, and what villagers can write about |
| `native/src/storage/schemas/sync.sql`, `native/src/storage/store/migrations/v94_sync.rs` | The format step, see [save-format.sql](save-format.sql) |
| `native/src/sync/{mod,sign_in,lock,drive,engine}.rs` | Google Drive: the yes, the lock, the files, and when it runs. Only `drive.rs` knows Google's addresses |
| `native/src/application/commands/sync.rs` | What the screen can ask for |
| `server/app/identity/drive.py` | Google's yes for Drive, new access, the key |
| `ui/src/components/persistence/{SaveSlots,SaveSync}.tsx`, `ui/src/platform/ipc/sync.ts` | The Saves screen, on the first screen and in Settings |

### The small save

It is a normal save of the current format, packed with gzip. So the steps that upgrade a save upgrade a received file too.

- **Turns** lose what was only sent to a model: `messages`, `presenceSkills`, `presenceInstructions`, `candidateConstructs`, `skillCriteria`, `hearing`, `executionPreferences`, `executionPreferencesRevision`, `routingPolicy`, `fastModel`. They also lose `target` and `speechTarget`, which hold the id of the sign-in and the address of the server. `credential_id` is emptied. `languageContext` has to stay, or the talk does not open.
- **Who answered** (`turn_execution_owners`) travels as `legacy` with its real channel. The engines stay behind.
- **Recordings** travel as rows without sound, `error` and `diagnostics`. Without the rows the gym's takes are paid again as practice, which happened in the first try.
- **Coach's notes** travel as `received_notes`, the newest for each turn and kind.
- **What joining needs** travels too: `last_changes`, `deleted_items`, `received_turns`, and `sent_from` with the device, the part and what the Saves screen shows of it.
- **Left out:** every other table that the storage report counts as AI records, speech, dictionary or settings, and `recording_results`, `drill_previews` and `drill_candidates`. Of `learner` three preferences travel.

By hand it is one file, `SkellySpeak <date>.skelly`. In Drive it is cut into parts, because one file would grow by about 0.2 MB on a day of much play, and all of it would be sent after every talk:

- `now`: how things stand. Towns, buildings, people, settings, bag, cards. 41 kB for the save above. `village_inventory.ledger_entry_id` is empty there, because the ledger is in the weeks.
- `2026-12-28` and so on: what happened in the week that begins on that Monday, by `created_at`. A talk with everything in it belongs to the week it began in. So does a session of Practice, with its takes, what they have earned and the round that was played in it. The towns, people, partners and cards it refers to come along, and so do the towns that something was paid in. They only fill gaps.

```rust
pub(crate) enum Part { Everything, Now, Week(String) }
pub(crate) struct Small { path: PathBuf, pub from: SentFrom }
/// Changes when anything in the part does: counts, sums of revisions and newest times, one query for each table.
pub(crate) fn fingerprint(db: &Connection, part: &Part) -> Result<String>;
pub(crate) fn write(store: &Store, part: &Part, device: &str) -> Result<Vec<u8>>;
/// Unpacks into a folder of its own, checks it, and upgrades it if it is older.
pub(crate) fn open(bytes: &[u8], folder: &Path, config: &Registry) -> Result<Small>;
```

`open` trusts nothing: at most 64 MB packed and 512 MB unpacked, `application_id`, `quick_check`, `foreign_key_check`, `trusted_schema=OFF`, and exactly the tables, views and triggers of the app. A newer format is refused with a code of its own, so that the screen can say what to do.

### What happens to each table

| Rule | Tables, and when two rows are the same |
| --- | --- |
| **Adds up.** Written once, never changed. The earlier row stays | `currency_ledger` (source and reason), `effort_awards` (dimension, source), `skill_level_events` (language, policy, kind, skill, level), `village_dewdrops` (source), `village_deeds` (turn, kind, item), `village_heard` (turn), `village_visits` (talk), `village_wishes` (town, wish), `atlas_discoveries` (place, fact), `board_threads` with `board_thread_meta`, `board_replies` with `board_reply_links` and `board_reply_votes`, `board_mediations` (thread, language), `skellynet_cables` (both ends), `language_profiles`, `saved_topics` (text), `transcription_attempts`, `drill_sessions` once they and their round are over, `drill_visits`, `drill_attempts` with the next free number, `gym_rounds`, `gym_lifts`, `cafe_shifts`, `cafe_guests` |
| **Adds up in order of time,** because the last line counts | `pacing_moves` (side, source), `place_marks` (place, kind, time). Both lists are written anew, sorted |
| **The higher counts** | `village_buildings.tier`, friendship in `village_npcs`, levels and momentum in `villages`, `skellynet_nodes`, `skellynet_state`, `skellynet_translator_ops`, `board_translators.tier`, votes of others, counters of `board_state` for the same day, `board_seen_state`, the state of `cross_town_leads`, everything `claimed`, `done_at`, `lead_resolved` |
| **The newer counts,** by `last_changes` | `myLanguages`, `targetVarieties` and `pacing` in the preferences, partners, put-away contacts, titles and settings of talks, names and languages of towns, ring pace, quiet mode, `skill_choices`, `pacing_choices`, own votes |
| **Its own rule** | `villages`, `village_npcs`, `personas`, `contacts`, `conversations` with `conversation_settings` and `conversation_openings`, `turns` with `turn_execution_owners`, `messages`, `received_notes`, `received_turns`, `behavioral_state`, `streak_days`, `practice_coins`, `drill_items`, `gym_lines`, `garden_plants`, `world_news_ledger`, `village_inventory` |
| **Stays on the device** | Everything under "Left out" above |

**Towns and people** (`towns.rs`). Ids are random on each device. A town is the same by `region_id`, a villager by town and `template_npc_id`. Their ids are translated in every column and in the ids inside `source_id`, `metadata_json` and `args_json`.

- If a villager has the same name on both, their partner and contact are translated too.
- If not, whoever was talked with first stays in the town. The talks with the other one keep their own contact, put away, as `talk_anew` does today.
- An empty lot never stays where the other device has a building. Until 30 December 2026 the join took it for one, and as it was the older of both, a gym or a garden that was built on one device was an empty lot again
  after the next join, and nothing was paid back.
- Where both built something on the same lot, the building that was improved further stays, and of two alike the first one. All that the other one has cost is paid back, its improvements too, and nothing else (`Building::stays_over` in `towns.rs`).

**Talks** (`talks.rs`). Turns are the same by id.

- A turn that is new here goes to the talk that holds the turn before it. If that talk has gone on here as well, a new talk begins with it. Its id is made from the talk and the turn, so that every device makes the same one.
- A row goes where its turn is. A talk whose turns all stand elsewhere here is not taken over.
- A received turn is replaced only by a file from the device it was had on (`received_turns`), because the coach's note may come later.
- A message rewritten on both: the second rewriting begins a new talk.
- A talk in `deleted_items` is deleted, unless one of its turns is newer.

**The rest.** `behavioral_state`: the row updated last says where Skelly stands, and the first steps are done if they are done on either. `streak_days`: all days, runs counted anew. `practice_coins`: the earlier day. `drill_items`: same language, variety and text. `gym_lines`: same language and `view`, the one lifted last. `garden_plants`: same language and `view`, the one whose flower was picked more often, and then the one that has grown further. `village_inventory`: all things but those in `deleted_items`.

- **Takes go along with their session** (`practice.rs`), and with everything that they have earned. Nothing of it is sent before the session is over and its round is settled. The other device could not tell what it was made for,
  and paid for it as practice, while this one paid for the round. Everything of a session belongs to the week in which it began.
- **A card** that can be seen on one device can be seen on both. If one and the same card is put away on either, it was made for a game and stays put away, unless a line at the bar has it. Cards that were only made for a round
  which still goes on arrive put away.
- **A line that was thrown out** at the bar stays out on both.
- **News of a round** (`news.rs`) keeps its id when a better round of the same day takes its place. What somebody has written about stays as it is, and has been written about on both.

### What was wrong in 5.9.0

Found on 30 December 2026 by reading, and shown by tests that fail without the correction. Google Drive, a phone and a copy of a played save were not tried.

| Fault | What came of it |
| --- | --- |
| The part of a week tried to change lines of the ledger, which nothing may | As soon as something was paid in a town that nothing else in that week needs, no part was sent any more, by none of the devices |
| An empty lot took the place of a building | A gym, a café, a garden or a house on a lot was gone after a join, and its coins too |
| Takes were sent in the middle of a round | The other device paid for them as practice as well: 12 coins too many after four takes |
| The refund looked for `tier`, and the ledger has `toTier` | The same building put up on both devices was paid twice |
| A card or a line that one device had put away or thrown out | A learner's own card could be missing on the other one, and a line that was thrown out came again |

Fixed on 30 December 2026 (verified by unit tests): level-ups (`skill_level_events`) now travel in `Part::Now`, board posts in a town found on both devices carry their needed village/NPC stubs for ID remapping, displaced villagers whose building lost a lot conflict leave the town (with past talks archived and deeds/dewdrops/wishes preserved), and buildings that 5.9.0 turned into empty lots recover from `currency_ledger` on join.

### At the end of every join

In this order, in the same transaction (`after.rs`):

1. **Streaks:** count the runs anew.
2. **Fading:** for every time at which places were given up, work out with the rule of `settle_ring_decay_at` how many were due by all the talks now known. Take back the `lost` marks beyond that, the last ones first.
3. **Paid twice:** the later payment comes back as an `adjustment` with the source `twice:<its id>`. The same are buildings (slot, kind, `toTier`), towns on SkellyNet (rank), its heartbeat (level), cables (both ends) and hired translators. Board refreshes are not, each was used.
4. **Coins below zero:** an `adjustment` up to zero with the source `short:<id of the newest line>`.
5. `settle_world`, then `foreign_key_check` and `read_snapshot`.

### Step 1: the format

`v94_sync.rs` with [save-format.sql](save-format.sql): `last_changes`, `deleted_items`, `received_turns`, `received_notes`, `sent_from`, and the triggers that fill the first two. Triggers, so that no later code can forget it. The SQL was run on the copy of a save.

Beside it `device.json` in the app's folder: a random id for this device. The save cannot hold it, because saves are copied.

- [ ] `the_sync_step_v94_begins_empty_and_rolls_back`, from format 93 only.
- [ ] `only_what_travels_counts_as_a_change`: another theme leaves no line, another practiced language leaves one.
- [ ] `a_deleted_talk_leaves_one_line_and_a_deleted_turn_its_own`.
- [ ] `a_change_is_newer_than_everything_received`, also with a clock that is behind.
- [ ] The storage report knows the five tables.

### Step 2: the small save

`rules.rs` and `small.rs`.

- [ ] `every_table_has_a_rule`, against the tables of a new save.
- [ ] `a_small_save_opens_like_the_whole_one`: two recorded talks (`stage::perform`), written and opened. Same messages, meanings, translations, towns, coins, XP and level. `settle_world` adds no line to the ledger.
- [ ] `nothing_private_travels`: no credential id, address, sound, prompt, `error` or `diagnostics`.
- [ ] `a_week_holds_what_happened_in_it`: all parts together are the same as `Everything`.
- [ ] `the_fingerprint_changes_with_its_part_only`.
- [ ] `a_file_that_is_no_save_is_refused`: cut short, too large, another program's, with one more trigger, of a newer format.

### Step 3: joining

```rust
pub(crate) struct Joined { pub rows: u32, pub talks: u32, pub towns: u32, pub took_ms: u64 }
pub(crate) fn join(store: &mut Store, theirs: &Small) -> Result<Joined>;
```

- [ ] `two_devices_end_up_the_same`: one plays `cafe-morning`, the other `shop-present`, from the same beginning. Joined both ways, compared by meaning and not by id.
- [ ] `joining_again_changes_nothing`.
- [ ] `three_devices_in_any_order`: twenty orders from fixed seeds, all with the same end.
- [ ] One test for each line under [When both devices changed something](#when-both-devices-changed-something), and one for each rule under "Towns and people", "Talks" and "At the end".
- [ ] `a_join_that_fails_leaves_the_save_as_it_was`, broken at each stage.
- [ ] `joins_two_real_saves`, by hand, with `SKELLY_SAVE` and `SKELLY_OTHER`. Prints counts only.
- [ ] The log has `save_joined` with rows, bytes and milliseconds for each stage.

### Step 4: received messages

- `native::current_using` looks into `received_notes` when the turn was received, and `disclose` writes there.
- `prepare_speech_request` takes a received turn too. It needs the text and `languageContext`, and begins a run of its own.

- [ ] `a_received_note_reads_like_ones_own`, with what was already opened.
- [ ] `a_received_message_can_be_played_looked_up_and_rewritten`.
- [ ] Help that needs the AI records of that turn (new coaching, suggestions, explanations) shows no key on a received message.

### Step 5: the Saves screen

`save_to_file(saveId)`, `look_into_file(bytes)`, `add_save(found, 'join' | 'separate')`.

- Computers write to Downloads and show the path. Phones open the share sheet: `DiagnosticSharePlugin.kt` and `sharing_ios.rs` learn to share a given file.
- Picking a file is `<input type="file">`. Wry answers it on Android and macOS, the system does on the others.
- **Keep separate** makes a new save and joins the file into it. So there is one way in.
- Before the first join of a save, a copy of it is kept, as before an update.
- [ ] Interface tests for each state in the two pictures, for a refused file and for a newer one.
- [ ] `npm run space:check`, and a look at its pictures on a phone, in German and in Arabic.

**Then stop.** Join copies of the user's two saves with the test from step 3 first and compare the counts. Hand over both builds, the PC's and the phone's. Go on when they say so.

### Step 6: the server

- `GET /auth/start` gets `purpose`, `account` or `drive`. For `drive` it asks Google for `openid email https://www.googleapis.com/auth/drive.appdata` with `access_type=offline` and `prompt=consent`. The address to come back to stays the same, so nothing changes in the console for it.
- `GET /auth/callback/google` keeps Google's one-time code with the login code for 120 seconds. It makes no account and no session.
- `POST /auth/drive/exchange` `{code, code_verifier}` gives `{access_token, expires_in, refresh_token, account, key}` and refuses if Drive was not allowed.
- `POST /auth/drive/refresh` `{refresh_token}` gives `{access_token, expires_in}`.
- `sync_keys/{google:<id>}` holds 32 random bytes, made at the first yes. The guide for deleting an account names it.

- [ ] Tests with a pretended Google: the whole way, a code used twice, a wrong verifier, Drive not allowed, access taken back.
- [ ] `no_token_is_written_down`: neither in Firestore nor in a log line.
- [ ] `Dockerfile` copies `drive.py`, and `check_upload_manifest.py` passes.

### Step 7: Drive in the app

```rust
pub(super) struct Listed { pub id: String, pub name: String, pub properties: BTreeMap<String, String> }
pub(super) async fn list(access: &str) -> Result<(Vec<Listed>, SystemTime)>;   // and Google's time
pub(super) async fn read(access: &str, id: &str) -> Result<Vec<u8>>;
pub(super) async fn write(access: &str, known: Option<&str>, name: &str, properties: &BTreeMap<String, String>, bytes: Vec<u8>) -> Result<String>;
pub(super) async fn delete(access: &str, id: &str) -> Result<()>;
```

- **One writer for each file:** `<save>.<device>.<part>`. Drive cannot refuse a write that is out of date, so two devices never write the same file.
- **Properties,** open for Google to see: save, device, kind of device, part, fingerprint, format, time. Everything else is in the locked file.
- **The lock** is AES-256-GCM from `ring`, which is in the app already through `rustls`. Twelve random bytes in front, the file's name bound to it.
- **Up to 5 MB** in one request, above that Drive's resumable upload.
- **Refresh token and key** go into the system's key store through `credentials`, so that deleting all data removes them as well.

- [ ] Tests against a local server: list, read, write, delete, no network, Drive full, access taken back, an answer cut short.
- [ ] `a_file_put_in_place_of_another_does_not_open`.

### Step 8: when it runs

`sync.json` beside the save: on or off, account, shared id, what was sent and seen by part, time of the last look.

- **Look** at the start, when the app comes back after two minutes or more, and every ten minutes while it is open. One request. Only files with another fingerprint are read, `now` first.
- **Send** when a talk has ended or rested for a minute, when a round of practice has ended, and when the app is put away. Only parts of this device that have changed. A join alone sends nothing.
- **Join** beside the game, with the save locked for as long as the transaction takes. Then `announce("save-joined")`, and the open page asks anew.
- **The first yes** on a second device finds the other's save. With **Join both saves** the save here takes over the shared id of the one it found, and its own files are written anew under that id.
- **The switch belongs to the save that is open.** **Keep separate** makes a second save here that takes part, and the open one stays as it was.
- **Switching off** stops it on this device. A second key deletes the copies in Drive.
- **Two copies of the app with the same `device.json`** would write over each other. If a file of this device in Drive is not the one it sent last, it takes a new id.

What the screen can say, with **Retry** where it helps: "Google Drive cannot be reached", "Google Drive is full", "Connect Google Drive again", "Update SkellySpeak on this device", "The clock of this device is wrong".

- [ ] `two_apps_and_a_pretended_drive`: play here, close, open there, play there, open here.
- [ ] `nothing_is_sent_twice`, `a_join_sends_nothing` and `a_copied_app_takes_a_new_id`.
- [ ] The log has `sync_looked`, `sync_sent` and `sync_read` with bytes and milliseconds. The storage report counts `sync.json` and files on their way.

### Step 9: the words around it

- `privacy.md`: what is in the learner's Drive, that Google cannot read it, that we keep a key and never the file, how to delete it. The sentence "There is no automatic cross-device workspace synchronization" goes.
- `settings.md`: the Saves screen. The page for deleting data says that Drive keeps its copy.
- `AGENTS.md`: the settled "on-device/no-sync" becomes "sync is opt in, through the learner's own Google Drive, and nothing of it is on our server". `sync/` and `storage/join/` join the native folders.
- `native/README.md`, `server/README.md`, `workspace-migrations.md`.

### What is most likely to go wrong

1. **The other device has an older app.** It keeps its save, says "Update SkellySpeak on this device", and goes on sending its own news. Test in step 8.
2. **A phone unused for weeks.** It has given places up before it hears of the computer. They come back with the first join. Test in step 3.
3. **A clock that is wrong by days.** Google's answer carries the time. More than ten minutes off, and nothing is joined or sent. Test in step 8.
4. **The app is closed in the middle.** A file is there or not, a join is done or not. Tests in steps 3 and 7.
5. **Another Google account on the second device.** Nothing is found there. The account's address stands beside the switch on both. Test in step 5.

### Checks before each hand-over

```
npm test
npm run build
npm run contracts:check
cargo clippy --manifest-path native/Cargo.toml --lib --tests -- -D warnings
cargo test --manifest-path native/Cargo.toml --lib
uv run --project server --frozen --group dev pytest server -q
npm run space:check
```

### Not in this plan

- Sounds. The recordings and voices stay where they were made. A voice is made anew when you press play.
- A live connection, and saves shared between two people.
- Dropbox, OneDrive or a folder. `drive.rs` has four functions, and another place needs the same four.

### Sources

- The hidden folder: only the app that made it can see it ([Google](https://developers.google.com/workspace/drive/api/guides/appdata)). The permission counts as non-sensitive ([Google](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)).
- Connections end after 7 days while the sign-in screen is in "Testing", after 6 months without use, and when access is taken back ([Google](https://developers.google.com/identity/protocols/oauth2)).
- Up to 5 MB in one request ([Google](https://developers.google.com/workspace/drive/api/guides/manage-uploads)). No charge in the standard tier ([Google](https://developers.google.com/workspace/drive/api/guides/limits)).
- One file for each device, because Drive has no conditional write: a to-do app moved from its own database to its users' Drives the same way ([KanDOne](https://github.com/joka-7/KanDOne/pull/100)). RxDB has it as an extension ([RxDB](https://rxdb.info/replication-google-drive.html)).
- Whether two client ids share the hidden folder is told differently, so all devices go through the one of our server ([one report](https://github.com/bigtlb/healthcoach/issues/46)).
