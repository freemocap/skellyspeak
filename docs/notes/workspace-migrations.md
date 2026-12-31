# Workspace migrations

Status: implemented; verification results below. Approved direction: preserve
workspace history through consecutive upgrades beginning at format 45. This
supersedes the previous development reset policy for supported workspaces.

Current format: **86**. The steps since [format 79](#format-79-where-a-talk-is-held-and-what-is-done-in-it), each of which says more in its own file under
`native/src/storage/store/migrations/`:

| Step | What it does |
| --- | --- |
| 79 → 80 | A new table for what was heard in a message |
| 80 → 81 | The map: places with a kind and a seed, looks of residents, `place_marks` |
| 81 → 82 | How fast idle rings fade |
| 82 → 83 | Marker: a voice speed for each language |
| 83 → 84 | Where a learner stands in each variety; whoever has talked goes on at their level |
| 84 → 85 | Marker: graph steps and sounds may be packed. Older ones are packed while nothing goes on (`ai/results/tidy.rs`) |
| 85 → 86 | Marker: a new engine follows one that is full, and turns do not keep the instructions after the hearing |

Earlier steps: Format 72 → 73 marks compatibility for the learner-owned Appearance motion preference. Existing JSON remains unchanged; an absent motion value means Follow system. The marker prevents older builds from opening a workspace after the new field is saved. Format 71 → 72 adds workspace-owned daily streak facts and presentation claims. It starts empty, retains activity after source-message deletion, and changes no existing XP or evidence. Format 70 → 71 makes cache payload ownership graph-only. Format 69 → 70 gives native assessment receipts explicit producer engine/run ownership. Format 68 → 69 adds message-owned native helper requests for explicit regeneration. Format 67 → 68 adds workspace-owned native engines and bounded reading projections. Format 66 → 67 adds message-owned native playback requests and a read-only union of conversation run owners. Format 65 → 66 is a no-op compatibility marker retained for development workspaces that may already have opened at 66. It changes no data, checkpoint contracts or SQL ownership. Format 64 → 65 adds native consumer-owned audio delivery
evidence: the delivered audio digest, exact source message, adopted attempt and
receipt. It adds no permanent audio copy and preserves all historical rows.
Delivery records follow native engine, turn, message and receipt deletion; cache
eviction leaves them intact so inspection can verify already-delivered audio.

 Format 63 → 64 adds native audio receipts and evictable
cache associations under the existing cache budget. Format 62 → 63 adds native assessment receipts and
receipt-owned disclosure decisions without rewriting historical assessment data.

Format 64 is additive: it does not convert or delete legacy execution receipts,
cached audio, recordings, messages or learning evidence. Native audio receipts
belong to their graph engine/execution and retain original/normalized alignment
as protected source data. Cache eviction removes only the payload association;
receipt deletion follows graph ownership, under the current revision-retention
policy when that host integration is completed. Audio bytes share the existing
blob store and capacity setting. Provider response and billing evidence stay in
the native execution log. Fresh SQL and the frozen migration are kept identical.

Format 61 → 62 adds optional effect-owned reply source
reservations. New graph reply publication uses the identity admitted for downstream
reading; existing messages and effects are unchanged. See the format-62 section
below for ownership and validation details.

Format 60 → 61 extends native reply effect roles to partner
replies and openings. It transactionally rebuilds the effects/publications tables,
preserving every effect ID, publication, message link, captured attribution and
award. At that historical format, publications are the only foreign-key children of effects and are copied
before either table is replaced. Historical attribution is restored without
rechecking admission against mutable current turn settings; new inserts retain
the owner/channel/attribution checks. Existing coach records are not reclassified.
This enables publication for subsequent workflow conversion; it does not switch
partner execution to the graph runtime by itself.

Format 59 → 60 adds initially empty native producer-to-wire
identity bindings. Engine/execution, artifact and operation contract identify the
producer; immutable unique wire attempt/operation IDs are staged in its Dispatch
transaction. Existing graph bytes, publications, messages and learner credit remain
unchanged. Historical requests are not inferred or backfilled. Bindings share the
engine's lifetime and conversation deletion cascade; they are transport provenance,
not independently earned learner evidence. See the
[wire identity checkpoint](ai-graph-production-integration.md#producer-wire-identity-checkpoint).

Format 58 → 59 adds initially empty graph effect and
publication tables. Stable domain effects capture owner, output binding and credit
attribution independently of attempts. Publication provenance binds the accepted
message to exact native attempt/producer IDs. Legacy messages and awards are
unchanged; migration does not manufacture historical graph results. See the
[publication checkpoint](ai-graph-production-integration.md#accepted-publication-checkpoint).

Format 57 → 58 adds immutable turn executor/channel
ownership. Existing turns remain legacy; retained primary operations establish
their channels, missing evidence becomes unknown, and conflicting evidence rejects
the migration. Original turns, attempts and credit are unchanged. New turn admission
writes ownership in its command transaction, and startup rejects missing ownership.
Graph references are deferred until commit so first engine admission remains atomic;
constraints reject cross-conversation ownership. Graph workflow routing remains
subsequent work. See the
[turn ownership checkpoint](ai-graph-production-integration.md#turn-execution-ownership-checkpoint).

Format 56 → 57 adds initially empty native graph engine,
record and archive tables. It does not convert historical turns or execution rows,
alter preferences, rewrite learner evidence or award credit. Each engine belongs
to one conversation and exact artifact catalog; conversation deletion cascades to
its protected native records and archives. See the
[graph storage checkpoint](ai-graph-production-integration.md#workspace-graph-storage-checkpoint).
This is a workspace format change, not an application release version change.

Format 54 → 55 adds imported-reading records; 55 → 56
preserves both imported tables while admitting explicit editorial review alongside
source checking. See [the reading expansion](reading-preload-plan.md#expansion-checkpoint-2026-10-07). Format 53 → 54 restores v4 Turbo for saved v3 selections after listening tests reproduced an accent regression; plain-source synthesis remains in place. See the format-54 section below. The 51 → 52 step adopts the bundled v4 Turbo synthesis default while preserving historical receipts and custom model IDs. The preceding format 51 introduced explicit skill/subskill conversation targets. The 50 → 51 step preserves records and expands the closed direction contract. The 49 → 50 step removes only the coaching activation
preference: coaching is required on new turns. Captured turn policy, operations,
learner revision, evidence and awards remain unchanged. The removed preference
is intentionally retired; the three optional-work preferences retain their values.

 The 48 → 49 step adds the four execution preferences to
learner preferences. It preserves learner revision, accepted operations, captured
turn policy and saved results. Defaults match new workspaces; malformed existing
values fail validation and roll back.

The 47 → 48 step cancels unfinished assessment operations
while retaining completed results, source messages, awards and attempt metadata.
Interrupted running attempts retain unknown provider/billing outcomes. New turns
use the combined ten-question assessment. See the
[ownership and verification record](eight-group-learning/content-implementation.md#workspace-format-48-ownership-treatment).

The 46 → 47 step adds an initially empty
`skill_level_events` table. Existing XP, evidence, settings and award claim flags
are unchanged. Explicit runtime initialization derives catch-up from eligible
credits; ordinary reads and the migration do not award or rewrite XP. Receipts
survive source-conversation deletion to prevent repeat celebrations and contain
only identifiers and levels, not message text. Factory Reset removes them with
the workspace. The released 45 → 46 step remains unchanged.

Verified with the full native suite: real skill credits and XP claim flags survive
both supported starting formats, migration failures roll back, repeated startup
does not repeat upgrades, and fresh/migrated schemas match. See the
[native/UI handoff](skill-radar-levels-handoff-2026-09-30.md) for integration details.

## Scope and behavior

The local native SQLite workspace owns learner history. This change does not
migrate the hosted service or change XP formulas, award amounts or level thresholds.
Application release numbers remain independent of database formats.

Format 46 is the first destination. Its 45 → 46 step makes existing optional startup
tables part of the required schema: skill choices, reward preferences, playback rate,
microphone choice, inference results, recording results and audio analysis caches.
Existing values survive; absent tables/default rows are created. Schema validation
accepts source-file LF/CRLF differences while continuing to reject changed table,
index and trigger definitions. Unknown extra objects are retained, as before.

The frozen version-45 contract contains the original core and generation DDL.
An additional frozen script records optional startup tables and their defaults.
Historical validation never executes these scripts against the user's database;
it builds in-memory reference databases. The migration applies only its frozen
optional-table script and reviewed retirement statements. Future steps must freeze
their own SQL/JSON transformations and destination validators. The current fresh
schema is maintained separately and compared against upgraded databases in tests.

Startup retains the workspace lock, verifies the migration chain and source
identity/integrity/schema, and creates a consistent SQLite recovery image before
migration writes. One immediate transaction encompasses every pending step, its
version update and output validation. Current schema and learner-facing snapshot
validation run before commit. The whole file is read for damage and broken references three
times, however many steps there are: the source, the recovery image, and the result before
commit. Until 2026-12-27 it was read again after every step. Four steps on 232 MB took 3.1 s
then and take 2.0 s now, and all 41 steps on an almost empty workspace half a second. Snapshot validation covers preferences, personas,
conversation settings and saved topics; it is not an exhaustive semantic audit of
every historical result JSON. Each future migration must validate the records it
transforms, including any newly required JSON shapes and meaning.

Ordinary interrupted-work recovery, cache pruning and session-receipt cleanup run
after successful migration. They retain their existing behavior, including the
workspace revision increment at startup. Runtime schema creation has been removed
from those recovery paths; small feature bootstrap helpers remain test-only.

Pre-45 files are refused without modification. Newer files ask for a newer app.
Unknown, damaged, failed-to-migrate and unsupported files are never automatically
reset. A missing/duplicate registry step or a format bump without a corresponding
step fails explicitly. Current workspaces skip the migration and backup path.

## Retirement review

The first step moves the existing retirement of `inference_holds`,
`drill_references` and `inference_profiles` out of ordinary startup. These are
retired access lockouts and regenerable discovery/reference caches, not learner
evidence, awards, conversation records, recording ownership or durable execution
receipts. Integrity and foreign-key checks run before and after the step. No
other product records are deleted by this migration. The recovery image also
retains these tables when present in the source.

Historical effort awards retain their source identity, policy, timestamps and
claimed state. This change neither recalculates XP nor issues new awards. Future
formula changes need an explicit product decision about derived level displays
and historical credit; the migration framework does not make that decision.

## Recovery ownership and limitations

Recovery files live in `migration-backups/` beside the database, named with source
and destination versions plus a unique token. SQLite `VACUUM INTO` includes
committed WAL pages. A private staging file is checked for database integrity,
flushed and renamed before any upgrade. Failures report useful typed diagnostics;
partial-copy removal errors are included rather than ignored. On Unix the recovery
directory and files use private permissions and the directory is flushed after
publication. Windows uses the enclosing application's data-directory access policy.

Copies contain private local database records. They are never uploaded or
automatically pruned. Explicit Factory Reset clears them with the other workspace
data. Files and credential stores are outside the migration transaction and are
not modified by migration steps. These database images are not full backups of
audio files or credentials; recovery is manual, with no new restore UI. Stop the
application and retain the original workspace and sidecars before manual recovery;
do not replace a live SQLite database or combine an old image with newer WAL files.

Failed steps explicitly roll back the complete chain and retain step, phase,
source/target versions and nested redacted cause diagnostics. Failed commit or
rollback operations report uncertainty instead of asserting that data is unchanged.
Retry after a rolled-back failure starts from the original persisted version.

## How upgrades are tested

A format is only ever reached from the one before it, so an old workspace takes the same steps as any other.

- **Each step by itself**, from the format right before it: what it does, what it leaves alone, and that a failure takes all of it back.
  `at(path, N)` in `migrations/tests.rs` gives a workspace of format N. All tests share one walk through the chain for that.
- **The whole chain** from format 45, in a handful of tests that a new step does not touch: history and settings, one recovery copy, reopening,
  the same tables as a new workspace, and a talk that goes on afterwards.

Until 2026-12-27 many steps were tested from every older format up to today's, each through the whole chain: 138 complete upgrades, more with every
format, and 12 of the 20 minutes that all tests took on the build service. They found nothing that these do not.

## Verification

Automated tests exercise a frozen baseline independently of current schema
creation, populated history/settings preservation, recovery-copy contents and WAL
records, fresh/upgraded schema equivalence, current-version reopening, unsupported
and damaged sources, backup refusal, JSON validation rollback, registry gaps and
duplicates, failure after earlier DDL and data changes, and successful retry after
rollback. A supplementary application flow verifies that conversation ownership,
original messages and continued reading survive the whole chain.

Verification on 2026-09-30:

- `cargo test --manifest-path native/Cargo.toml --lib --quiet`: 738 passed,
  2 failed, 5 ignored. All ten migration tests and the existing startup/storage
  suites passed. The two failures are unrelated Arabic content fixture mismatches:
  `drill::bundled::tests::previews_preserve_scripts_and_selected_variety_without_writes`
  and `language::languages::citation_tests::arabic_gloss_prompt_snapshot_has_explicit_scheme_and_preserves_source`.
  Neither those tests nor their content sources were changed here.
- `cargo clippy --manifest-path native/Cargo.toml --lib --tests -- -D warnings`:
  failed on four findings outside this change: `chunks_exact_to_as_chunks` in
  `ai/transport/speech_stream.rs`, `collapsible_if` in
  `application/commands/workspace.rs`, `manual_is_multiple_of` in
  `speech/stream_delivery.rs`, and `cloned_ref_to_slice_refs` in
  `learning/effort/tests.rs`. No migration-file findings were reported.
- `cargo fmt --manifest-path native/Cargo.toml -- --check`: passed.
- `git diff --check`: passed.

After the final startup ordering review,
`cargo test --manifest-path native/Cargo.toml --lib storage:: --quiet` passed all
51 storage tests, including all ten migration tests.
No live learner workspace was opened or upgraded during these tests; no deployment
was performed. All work remains uncommitted.

## Format 51: skill-directed conversations

The conversation direction's closed `topic` union admits a `skill` value with a
main `skillId` and optional `subskillId`. Format 50 → 51 validates the source
contract and expands the permitted values without rewriting any settings,
messages, captured turns, assessment records, receipts or earned awards. No SQL
objects, audio files or credentials change. The migration runner owns the recovery
copy, version write and transaction. A format-50 application rejects a format-51
workspace before attempting to interpret its skill targets.

Guide attachments are optional metadata in new turn contexts; existing contexts
need no backfill. Guide translation cache payloads keep their existing shape;
source action references are derived at retrieval time. Migration tests cover
all supported starting formats, recovery-copy reuse, populated-record preservation,
rollback and repeated startup. No live learner workspace was migrated by the agent.

## Format 53: speech reliability default

Format 52 → 53 changes only `ai_config.audio_settings.speech.model` from
`eleven_v4_turbo` to `eleven_v3`, incrementing the connection revision when changed.
Other model selections and settings remain intact. The released format-52 step
is preserved, so older supported formats still traverse the complete chain.
At format 53, fresh workspaces also started with v3. Shared declared capabilities select v4 when
v3 cannot serve the language; there is no retry after a provider failure.

The existing setting has no provenance distinguishing the former default from
an explicit v4 choice. Both switch to v3 once under the approved reliability
policy; a subsequent explicit learner selection remains respected on reopen.
This is a workspace format increment, not an application release version change.
No conversation, receipt, learner evidence, audio blob, cache, or file migration
is involved. The ordinary migration runner provides transaction rollback and a
recovery copy. Tests use temporary workspaces only.

## Format 54: restore speech fidelity

Format 53 → 54 changes saved `eleven_v3` speech selections to `eleven_v4_turbo`
once and increments the connection revision only for changed rows. The learner
explicitly approved including deliberate v3 selections because format 53 retained
no provenance distinguishing them from automatic changes. Later explicit model
choices remain respected; other models and transcription settings are preserved.
Historical migration steps remain unchanged.

Fresh workspaces and the server's advertised default prefer v4 Turbo. Shared
capability routing retains v3 for languages without listed v4 support, including
Irish. Exact-source synthesis without accent instructions remains in place.
The [listening investigation](arabic-speech-investigation-2026-10-06.md) records
the reproduced v3 accent failure and accepted v4 Arabic/repetition controls.

No conversation, audio, cache, evidence or receipt is deleted or rewritten by
this migration. The existing transaction and recovery-copy protocol applies.
Tests cover every supported start, all non-settings tables across the new step,
unchanged custom models, rollback, fresh-default equivalence, repeated startup
and learner changes after migration. Tests use temporary workspaces only.


## Format 62: graph reply source reservations

Implemented: format 61 → 62 adds `conversation_graph_reply_sources` and guards
linking each optional reservation to its declared reply effect. The message ID is
reserved at native Begin and used by publication at Adopt, so downstream graph
reading inputs and the actual conversation message refer to the same source.
The reservation is not an execution ID, an award ID, or a placeholder message.

Ownership review: the effect owns the reservation and deletes it by cascade.
No message, effect, publication, learner evidence or award is rewritten or removed.
Existing effects have no reservation and retain their established publication
behavior; previously published IDs remain unchanged. New declarations derive
reservations from the executable's actual reply-source bindings, not node names
maintained by the viewer. Conflicting source bindings and already-used message IDs
are rejected within the owner transaction. Publication cannot use another ID.

This is an additive workspace-format migration, not an application release bump.
Historical migration SQL remains unchanged. The normal recovery-copy and atomic
chain protocol applies. Tests cover rollback, preservation of existing publications,
fresh-schema equivalence, immutable reservations and exact-source publication.
Broader verification and running-application conversion remain separately tracked
in [production integration](ai-graph-production-integration.md).

## Format 63: native assessment receipts

Implemented: format 62 → 63 adds `conversation_graph_assessments` and
`conversation_graph_disclosures`. A receipt binds the domain result to its exact
learner message, graph turn owner, node, native attempt and execution. Its opaque
ID is used by existing product receipt fields, including the historically named
`inferenceAttemptId`; it does not identify or create a legacy attempt. Native
history decides whether a receipt is current; these tables do not mirror runtime
state or scheduling. Disclosure choices belong to that receipt, never to the next
assessment of the same message.

Ownership review: source deletion cascades through its native assessment receipts
and their disclosures. This follows domain ownership and does
not remove earned lifetime awards. Existing legacy assessment/disclosure tables,
messages, learning evidence and awards are unchanged. Historical results remain
readable through their existing ownership route. No backfill invents native
provenance for old attempts. Current graph and historical domain reads share one
database transaction; invalid native history fails rather than falling back to a
legacy result.

The migration has rollback, preservation, source-ownership, immutability and
cascade tests. Product publication tests exercise real application captures and
native adoption, including rejected adoption, disclosure and restart without
duplicate credit. Full verification is tracked in the production integration note.


## Format 67: requested speech ownership

`graph_speech_requests` binds an explicit playback run to its existing assistant
message, turn, native engine/artifact and scope. It contains no runtime state or
audio bytes. `graph_conversation_runs` is a SQL union of these owners and existing
turn owners for host routing; executable artifacts still own topology and state.
Engine ownership is deferred until the same Begin transaction commits, matching
existing native admission. Immutable ownership and source/conversation checks
prevent retargeting requests.

Ownership review: deleting a source message or its turn removes its playback
ownership and deliveries through existing foreign keys. Graph execution history
may remain, as approved; no selective history-erasure mechanism is introduced.
Existing messages, receipts, learner evidence, awards, cached audio and execution
history are unchanged by migration. There is no backfill or fabricated legacy row.
The new request flag `regenerate` is optional and omitted when absent, preserving
old serialized command receipts. Migration failure rollback and preservation are
covered by the format-67 test; supported-start and repeated-startup coverage is
part of the full native suite.


## Format 68: workspace native execution

Adds workspace-owned native engines, records, archives, transport identities and
immutable product run ownership. These use the same graph storage adapter and
native commit/replay contracts as conversation engines. Existing conversation
engine identities and records are unchanged. No historical execution is rewritten
or synthesized. The owner is the existing learner/workspace, without creating a
fake conversation for standalone work.

`workspace_reading_cache` is an evictable projection linked to its native run.
Its payload uses the existing shared blob LRU and capacity setting. It can be
removed without deleting native provenance, reading receipts or exploration
awards. It is not a second execution ledger. Fresh requests get a new reuse scope;
cache eviction ends reuse of that cache generation. Provider results already
submitted may settle after their consumer closes, without publishing or crediting
the closed consumer.

The consecutive migration is additive and transaction-only. It retires no data
and touches no audio files or credentials. The additive upgrade/rollback test
preserves messages and checks schema equivalence; the supported-format chain and
repeated-startup checks remain required before step-5 closure.

## Format 69: fresh helper ownership

Implemented and verified in step 5.11. The additive
`graph_helper_requests` table binds each explicit fresh helper run to its native
engine/artifact, existing turn/message, reuse scope and operation contract.
The conversation-run view includes these owners, so scheduling, source checks,
usage and source deletion use the existing native machinery. Ownership is
immutable and constrained to the engine's conversation and message's turn.

Ownership review: no message, result, evidence, award or execution is deleted or
rewritten. The previous conversation-run view is reconstructible from its owner
tables; replacing that view adds helper owners while preserving its earlier rows.
Fresh and upgraded databases use the same definition. The migration is one
transaction; rollback, all supported starting versions, history preservation and
fresh/upgraded schema equivalence passed. See the production-integration note for
the test-run evidence and corrected historical-target fixtures.

## Format 70: explicit assessment producer ownership

Implementation under verification in step 5.12. Assessment receipts now name the
producing engine and run, so feedback from an explicit helper is not attributed
to the original conversation graph. Attempt uniqueness is scoped to the native
engine. Receipt IDs, sources, result JSON and disclosure IDs remain unchanged.

Ownership review: the migration copies both assessment and disclosure tables in
its transaction, reconstructs them with explicit ownership, and restores all
rows. Existing producers are backfilled from their immutable turn execution
owners. No result, disclosure, evidence or award is intentionally retired. Any
missing/inconsistent ownership or uniqueness violation fails the migration and
rolls back. The historical format-63 schema is retained for migration tests;
fresh databases use the format-70 definition. Preservation, rollback and supported
upgrade/restart checks are required before closure.

## Format 71: graph-owned cache payloads

The current cache stores shared blobs and learner-selected capacity separately
from graph execution records. Reading and transcription projections belong to
workspace graph runs; audio projections belong to graph audio receipts. Cache
pruning cannot remove execution evidence.

Ownership review: the user explicitly retired support for inference execution,
consumer and result records. This step drops those three tables and their indexes.
It preserves graph data, product messages, learning evidence, awards, settings and
shared blobs. Normal cache maintenance reclaims unreferenced blobs after commit.
The step changes transactional database structures only. Its regression verifies
failure rollback and byte-for-byte preservation of graph cache rows and settings.
The migration, rollback, schema-equivalence and supported-start regressions passed.

## Format 75: cache reference indexes

Implementation: five additive indexes support blob reachability lookups for
original-content chunks, conversation/workspace speech, reading and transcription.
The consecutive 74-to-75 step changes no row, serialized contract, identity,
ownership relationship, source bytes, evidence or awards. Format 74's schema and
all earlier migration steps remain unchanged. Fresh databases create the same
indexes. This is a workspace format change, not an application release bump.

Verification is recorded with the performance batch in
[the efficiency audit](ai-graph-efficiency-audit.md). The regression covers
transaction rollback, preservation of original records/chunks and reopening;
the existing migration suite covers all supported starting formats and schema
equivalence.

## Format 77: villages and coins

Implementation: six new tables hold villages, their buildings and villagers, the
coin ledger, the bag, and the game's own state. The consecutive 76-to-77 step
creates them empty. It changes no existing row, identity, evidence or award, and
pays nothing for practice that happened earlier.

A villager points to an ordinary contact. Conversations, evidence and effort
awards keep their owners; the ledger refers to the turn that was paid for. When a
partner is deleted, the villager stays in the village and can be met again, but is
never paid for twice.

The ledger refuses changes to its lines. SQLite would have to change one to clear
its village, so a village that has paid coins cannot be deleted. Use `archived`
to retire one. Nothing in the application deletes villages.

Verification: `world_game_tests.rs` covers every supported starting format,
rollback after a failed validation, equality with a new workspace, refused changes
to the ledger and one payment per source. The older preservation test in
`tests.rs` now removes these tables when it rebuilds a format-45 workspace.

## Format 78: dewdrops beside coins

Implementation: the consecutive 77-to-78 step adds three tables and changes no existing line, table,
evidence or award. An arrival that was waiting for its first building counts as completed, because that
step no longer exists.

- `village_dewdrops`: one line for each understood reply, with the place whose thorns it cleared. The
  reply is its key, so it can never count twice. How far a place is open follows from these lines.
- `village_wishes`: what the learner has decided for somebody by saying it. The first answer stays.
- `practice_coins`: from when on looking something up, repeating a message, practicing aloud and looking
  into the AI's work bring coins. It is set as the step runs, so nothing done before is paid for later.

Coins and their ledger stay as they are, balances included. A village founded before there were thorns
keeps every place it had: a place with a stage above 0 is open and has none.

The step was written twice before it was released. The first draft turned coins into dewdrops; only a
test build ever had it, under an identity of its own. A save from that build is refused.

Verification: `native/src/world/tests/` and the migration tests cover every supported starting format,
rollback after a failed validation, equality with a new workspace, and lines that refuse to be changed.

## Format 79: where a talk is held, and what is done in it

Implementation: the consecutive 78-to-79 step adds two tables, empty, and changes no existing line, table,
evidence or award.

- `village_visits`: what a visit is about, and whether it is held inside somebody's place or in front
  of it. It is written down before anything is said, and stays from then on. A visit from before has no line;
  what it was about follows from the others, by the rule that chose it then.
- `village_deeds`: what the learner does by saying it, one line for each thing a message does, with the
  words that did it. It is written with the message and comes true with the answer, which is when coins
  and things change hands. Coins still go through the ledger, once for each source.

Conversations are named by their id without a foreign key, so that a present that was given stays given when
its conversation is deleted.

Verification of format 79: `native/src/world/tests/{rooms,doing}.rs` and the migration tests cover every supported starting
format, rollback after a failed validation, equality with a new workspace, talks on record without a scene, a
message said differently, and one that nobody answered.

## Format 80: what a message was heard to do

Implementation: the consecutive 79-to-80 step adds one table, empty, and changes no existing line, table, evidence or award.

- `village_heard`: one line for each message to a villager, with how the talk goes on after it, what it decides, and which version of
  the decision model said so. It is written before anybody is asked for an answer, in the transaction that adopts the conclusion. What
  the message brings about stands in `village_deeds`, as before.

Messages from before have no line. What they did is in `village_deeds` and `village_wishes` already, and nothing is asked about them
afterwards. A message has one line at most: another try at a failed answer goes by what was heard before, and a message that is said
differently is a message of its own.

Verification: `native/src/world/hearing/tests/`, `native/src/conversations/execution/tests/village_replies.rs` and the migration tests: every
supported starting format, rollback after a failed validation, equality with a new workspace, a message said differently, a failed
hearing and a second try.

## Formats 81 and 82: the map

Implementation: 80 to 81 gives places on the map their kind and seed, lets residents keep a settled look and voice, and adds the append-only
`place_marks` (seen, told of, planted, freed, lost). Villages that exist become seen, and freed where their square is open. 81 to 82 adds how often a
ring of freed places wants a visit. No coin, friendship, talk or award changes.

## Format 83: a voice speed for each language

Implementation: a marker only. Learner preferences may hold `voiceSpeeds`, by language, and nothing is written into existing ones: a language
without a speed of its own plays at the one that is kept on the device.

## Format 84: where the learner stands

Implementation: the consecutive 83-to-84 step adds two tables and changes no existing line, table, evidence or award. Learner preferences may
hold `pacing`, how fast the difficulty follows; it is absent until somebody sets it. Saves of 2026-12-26 can hold numbers of the first rule there. They are read, not
used, and left out when the preferences are written again.

- `pacing_moves`: append-only, one line for each talk that began and each message that somebody could judge, on each side it says something
  about, with the reason and with the step its talk was held at. It refers to a conversation without a foreign key: deleting a talk takes nobody back.
- `pacing_choices`: a level somebody has chosen for a variety. No line means that talks follow them.

Whoever has talked already goes on at the level of the chat they last used in each language: one line for each side, from `upgrade`. Nothing they said earlier is judged
again, and no line says that a place was found, so one good talk with a whole sentence is still worth a step.

The rule changed on 2026-12-27 without a new format: every line names the policy it was written under, and lines of an older one are read as the highest step since
somebody last chose one. See [the note on difficulty](town-game-transition/19-difficulty-follows-you.md).

Verification: `native/src/world/tests/pacing.rs`, `native/src/learning/learner/pacing/tests.rs` and the migration tests: every supported starting format, rollback
after a failed validation, equality with a new workspace, and somebody with several chats in several varieties.

## Format 85: packed

Implementation: the consecutive 84-to-85 step changes no data. It marks that `graph_records`, `graph_archives` and their workspace
counterparts may hold zlib streams instead of JSON, and `inference_blobs` packed WAV (`SKW1`) instead of WAV or speech written out as
base64. Both forms are read; an application that knows only the older one does not open the file. Existing rows are rewritten a
little at a time while nothing is going on (`ai/results/tidy.rs`), so the step itself takes no time on a phone.

Retired: the second copy of each spoken answer, which stood as base64 in the kept response of the speech service. The sound itself,
its receipt, its timing and the rest of that response stay. Nothing a learner has said or earned is touched; recordings come back
byte for byte.

## Format 92: the gym

Implementation: the consecutive 91-to-92 step adds three empty tables and changes nothing else. Nobody has been in a gym before.

- `gym_lines`: a line that was in a round, once for each language however often it was said, with how long it rests. It refers to its card in
  Practice (`drill_items`) and to whoever said it. Whoever throws the card away does not want the line either: the reference goes, the line stays as
  known and is never picked again.
- `gym_rounds`: one round, its lines in order and what came of it. It goes with its session of Practice.
- `gym_lifts`: one line said once, with how many of its words came across and what that paid. A recording can only be one lift.

What a gym costs and pays is one entry each in `currency_ledger`, whose shape is the same as before. Awards for practice that were earned before stay as they are; from
now on the same line pays three times a day in Practice (`settle_practice`), and what is said in a round is paid there and not twice.

Verification: `the_gym_v92_begins_empty_and_rolls_back` in the migration tests, `native/src/world/tests/lifting.rs`, and a copy of a played save of 289 MB
that was upgraded and played with on 29 December 2026.

## Format 93: serving in the café

Implementation: the consecutive 92-to-93 step adds two empty tables and changes nothing else. Nobody has stood behind a counter before.

- `cafe_shifts`: one shift, with or without a clock, how long its orders were, and what came of it. It goes with its session of Practice.
- `cafe_guests`: everybody who came in it, what they said and wanted, how often they were brought something else, and what they paid. `drill_item_id` is the card that
  a recording belongs to when an order is said back. Cards made only for that are put away at the end of the shift.

What a shift pays is one entry in `currency_ledger`, whose shape is the same as before.

Verification: `the_cafe_v93_begins_empty_and_rolls_back` in the migration tests, `native/src/world/tests/serving.rs`, and a copy of the same save, in which a shift and a rush
were played on 29 December 2026.

## Format 94: scores and boxing in the gym

Implementation: the consecutive 93-to-94 step rebuilds two tables with every row in them and adds three empty ones.

- `gym_rounds` gets `lifts_per_line`, which is 3 for every round until now, and `score`, how much of everything that could have been lifted came across. For rounds that are over it is worked
  out from their lifts. Their lamps, medals and coins stay as they were.
- `gym_lifts` goes by which time around it was (`nth`) and how many words were covered (`covered`) instead of `shown`: all of the line there to read is the first time with nothing covered, every
  other word covered is the second time with half of the words, and only the meaning is the third time with all of them. Its `score` is the share of its words that came, with half for one that
  nearly did, which is what its lamps went by. New lifts get the percentage that Practice has for the same recording.
- `gym_equipment`: what the learner has put into the gym of a village besides the bar, and for how much. It goes with its village.
- `gym_bouts`: one bout at a bag, what was said in it and what came of it. It goes with its session of Practice.
- `gym_combos`: several things said in one go, with the best recording of it, how much of each came across, how long it took and what it paid.

Cards in Practice that were only made for a bout are put away at its end, and taken out again when the same thing is said once more, so that there are not more of them with every bout.

Verification: `the_gym_v94_keeps_every_lift_with_a_score_and_rolls_back` in the migration tests, `native/src/world/tests/lifting.rs` and `boxing.rs`, and a copy of a real save of 334 MB on
29 December 2026. Its two rounds and sixteen lifts kept their lamps, medals and coins, and no other table lost anything but what every start clears (receipts and what the AI has answered long ago). After that
a round at the bar, a bout at the bag and a run at the speed bag were played in it.

## Format 95: cross-device save joining and sync metadata

Implementation: the consecutive 94-to-95 step adds five empty tables (`last_changes`, `deleted_items`, `received_turns`, `received_notes`, `sent_from`), the `change_clock` view, and triggers tracking mutable field updates and deletions.

- `last_changes` records the monotonic timestamp of mutable traveling preferences and labels so the newer edit wins across devices.
- `deleted_items` records deletions of talks, turns, partners, cards, attempts, topics, and bag items so other devices do not resurrect deleted records.
- `received_turns` and `received_notes` retain provenance and coach notes for turns imported from another device without bringing over local AI execution records.
- `sent_from` carries the header envelope inside compact `.skelly` saves and stays empty in ordinary workspaces.

Verification: `the_sync_step_v95_begins_empty_and_rolls_back`, `only_what_travels_counts_as_a_change`, `a_deleted_talk_leaves_one_line_and_a_deleted_turn_its_own`, `a_change_is_newer_than_everything_received`, and `native/src/storage/join/tests.rs`.

## Format 96: the garden, one card for a bout, and how hard a round is

Implementation: the consecutive 95-to-96 step adds four empty tables and some columns to the rounds and bouts of the gym (`v96_garden.sql`, then `v96_gym_challenge.sql`). Nobody has been in a garden before.

- `garden_plants`: a word that grows in the gardens of a language, once for each language however often it was met. It has what it means (in the language it was explained in, or as interface text),
  what there is a picture of, who has said it and whether the learner has looked it up, how far it has grown, and from which day on it can grow again. There is no such day for a seed that never came up in a
  round. A word that the learner has thrown out stays known and is never planted again.
- `garden_rounds`: one round of one of the three games, its plants in order with what became of each, how many beetles were freed and what it paid. It has how hard it was to be, whether the learner had chosen that, and
  how much came off without any help (`came_off`), which the next round goes by. That is empty where too little came up to say it or the round was broken off. A round goes with its session of Practice.
- `garden_finds`: a word was called or said once, whether that was right, what was taken for it, and whether something was there to help. A recording can only be one find.
- `gym_bouts` gets `drill_item_id` and `own_card`: everything that is said in a bout belongs to one card in Practice now, so that the microphone can stay on for all of it. Bouts from before have none. Their
  combinations keep the cards that they had, which are still put away with a bout that was never counted, and `gym_combos` stays as it is.
- `gym_bouts` and `gym_rounds` get `challenge` and `chosen` as well. Of rounds from before nobody knows how hard they were to be, so that is empty in them. `gym_bouts.kind` can be `mixed` now. SQLite does not
  change what a column allows, so it is a new column with the old name, and every bout keeps its kind.
- `gym_rounds` gets `purse` and `purse_paid`: the coins that help was paid with in a round, and those that were left and paid. Both are 0 in rounds from before, which had none.
- `gym_peeks`: a covered word that was opened, or a line that was heard once more, and what it took out of the purse. It goes with its round.
- In `gym_rounds.lines_json` and `gym_bouts.items_json` every line can have a `hardness`, which is how hard it was for the learner then. While a bout is going on, an item that has not come up yet has no card in Practice, and
  what would stand on it is in `waits`. At its end that is taken out again. Neither is there in rounds and bouts from before.

What a round and a flower pay is one entry each in `currency_ledger`, whose shape is the same as before. Cards that were only made for a round are put away at its end.

When two saves are joined (`storage/join/garden.rs`), a word that grows in both is one plant. It is as it was first, with whatever only the other one knew, and it stands where it got further: a flower that was
picked is further than one that is still there.

Verification: `the_garden_v96_begins_empty_keeps_every_bout_and_rolls_back` in the migration tests, from format 95 only; `native/src/world/tests/growing/`, `lifting.rs` and `boxing.rs`, and
`native/src/storage/join/garden_tests.rs`. A copy of a played save (346 MB) went through it each time that the games were played in the real app on 30 December 2026.

## Format 97: the square

Implementation: the consecutive 96-to-97 step adds two empty tables (`v97_square.sql`). Nobody has played on a square before.

- `square_rounds`: one round, how hard it was to be and whether the learner had chosen that, how many of a hundred were found at once and by ear alone (`came_off`), and what it paid. The next round goes by `came_off`, which is empty
  where fewer than four people were looked for without anything to read. A round goes with its session of Practice.
- `square_calls`: whoever was looking for somebody in it, what they said, who was meant by the number that person had in the round, how many others were pressed first, whether it was there to read, whether the right one was found
  before all of it was said, how long it took and what it paid. What people in the crowd looked like is not kept.

Rounds that are ready and were not played are in memory only (`native/src/world/square/waiting.rs`).

Verification: `the_square_v97_begins_empty_keeps_everything_and_rolls_back`, `native/src/world/tests/finding.rs` and `native/src/storage/join/square_tests.rs`.
