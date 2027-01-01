// Generated from Rust contracts. Run npm run contracts.
export const diagnosticCommands = ["workflow_control","start_drill_session","end_drill_session","enter_drill_visit","leave_drill_visit","get_drill_storage","set_drill_storage","conversation_drill_candidates","begin_drill_preview","cancel_drill_preview","preview_drill_items","accept_drill_items","discard_drill_preview","create_drill_item","get_practice_sets","preview_practice_set","accept_practice_phrases","get_drill_items","get_last_drill_item","drill_attempts","delete_drill_item","delete_drill_attempt","clear_drill_attempts","get_drill_attempt_audio","inspect_drill_audio","begin_reading","run_reading","get_skill_guide","get_cached_reading_audio","cancel_reading","get_reading_activity","get_saved_gloss_sources","get_update_channel","latest_github_release","read_speech_audio","inspect_message_speech","get_inference_cache_settings","save_inference_cache_settings","record_frontend_diagnostic","share_diagnostic_logs","save_diagnostic_logs","list_microphones","get_microphone","save_microphone","microphone_test_start","microphone_test_samples","microphone_test_stop","mic_start","mic_listen_start","mic_listen_push","mic_listen_status","mic_listen_spectrogram","mic_listen_stop","mic_listen_discard","mic_listen_tune","mic_wave","mic_spectrogram","mic_push","mic_cancel","mic_transcribe","mic_retry_transcription","inspect_take","factory_reset","export_workspace","list_saves","create_save","switch_save","rename_save","delete_save","save_to_file","look_into_file","add_save_from_file","get_sync_status","connect_google_drive","enable_drive_sync","sync_now","disable_drive_sync","get_startup_state","retry_credential_cleanup","get_snapshot","preferred_languages","preview_conversation_prompt","inspect_language","execute_command","get_access_settings","save_access_settings","check_access","local_server_available","connect_local_server","open_local_admin","get_connection","save_models","watch_conversation","begin_persona_generation","run_persona_generation","cancel_persona_generation","hosted_sign_in","hosted_account","hosted_diagnostics","hosted_sign_out","cancel_sign_in","select_route","get_profile","get_skill_evidence","get_learner_profile","claim_reward_events","initialize_skill_level_events","claim_skill_level_events","get_effort_progress","refresh_streaks","record_bot_inspection","get_effort_report","claim_effort_awards","export_learner_state","save_learner_state","view_conversation_yaml","save_conversation_yaml","get_reward_settings","get_playback_rate","save_playback_rate","save_reward_settings","save_skill_profile","get_language_totals","open_ai_window","get_practice_view","set_practice_view","list_turn_history","read_graph_history","read_native_graph_attempt","read_original_content","list_original_content","recording_original_content","list_native_workspace_runs","read_native_run_history","read_native_workspace_graph","ai_window_state","dock_ai_window","set_ai_view_selection","get_ai_view_selection","get_cloud_picture","get_lightning_picture","get_world_catalog","get_world_snapshot","enter_place","plant_flag","set_ring_pace","get_held_land","get_pace","steer_pace","build_on_lot","get_gym","start_gym_round","lift_gym_line","peek_gym_line","leave_out_gym_line","finish_gym_round","add_gym_equipment","get_gym_picks","start_gym_bout","throw_gym_combo","land_gym_combo","hit_gym_word","finish_gym_bout","get_gym_line_voice","get_cafe","start_cafe_shift","serve_cafe_guest","say_cafe_order","finish_cafe_shift","get_garden","start_garden_round","note_garden_call","hear_garden_word","water_garden_plant","finish_garden_round","pick_garden_flower","leave_out_garden_plant","drop_garden_seed","get_square","prepare_square_round","begin_square_round","pick_square_person","finish_square_round","set_active_village","purchase_shop_item","upgrade_building","open_npc_conversation","get_atlas_snapshot","get_board_snapshot","trigger_board_wave","create_board_post","mediate_board_thread","translator_mediate_thread","claim_board_gift","hire_board_translator","upgrade_board_moderator","reply_to_board_thread","delete_board_thread","delete_board_reply","toggle_board_vote","mark_board_seen","get_skellynet_snapshot","upgrade_skellynet_node","lay_skellynet_cable","upgrade_skellynet_heartbeat","get_storage_report","delete_update_copies","get_turn_timings","note_screen_moments","get_busy_report"] as const;
export type RecordingStarted = { deviceLabel: string | null, recordingId: string, samplesPerSecond: number, browserCapture: boolean, browserDeviceId: string | null, };
export type StorageKind = "recordings" | "speech" | "talks" | "aiRecords" | "dictionary" | "progress" | "world" | "settings" | "indexes" | "free" | "structure";
export type StorageShare = { kind: StorageKind, bytes: number,
/**
 * Recordings, pieces of speech, messages, answers, words, or whatever is counted here.
 */
items: number,
/**
 * Whether the app can make it again by itself, or ask for it again.
 */
renewable: boolean,
/**
 * How much of it is kept at most. Recordings, speech and what was sent for answers share one limit.
 */
limitBytes: number | null, };
export type StorageReport = {
/**
 * The size of the file with everything that is on its way into it. The shares add up to it.
 */
bytes: number, shares: Array<StorageShare>,
/**
 * Changes that are not in the file yet.
 */
logBytes: number,
/**
 * Beside the file: recordings from Practice, and copies made before an update changed the file.
 */
practiceAudioBytes: number, updateCopiesBytes: number, syncBytes: number, };
export type SaveSlot = { id: string, name: string, active: boolean, createdAt: string, lastPlayedAt: string, villages: number, coins: number, languages: Array<string>, started: boolean, currentVillage: string | null, unreadable: boolean, };
export type SaveList = { activeId: string, saves: Array<SaveSlot>, };
export type SaveSummary = { villages: number, talks: number, coins: number, languages: Array<string>, currentVillage: string | null, };
export type SentFrom = { device: string, kind: string, part: string, saveName: string, summary: SaveSummary, madeMs: number, };
export type Joined = { rows: number, talks: number, towns: number, tookMs: number, };
export type DeviceSyncInfo = { device: string, kind: string, lastSeenMs: number, };
export type SyncStatus = { enabled: boolean, account: string | null, sharedId: string, lastSyncMs: number | null, lastError: string | null, needsUpdate: boolean, devices: Array<DeviceSyncInfo>, };
export type RemoteSavePreview = { sharedId: string, saveName: string, device: string, kind: string, summary: SaveSummary, madeMs: number, };
export type SavedToFile = { path: string | null, fileName: string, bytes: number, };
export type FileSavePreview = { token: string, from: SentFrom, };
export type DriveConnectResult = { account: string, remoteSaves: Array<RemoteSavePreview>, };
export type TurnTiming = { turnId: string, conversationId: string,
/**
 * When the message came, since 1970.
 */
atMs: number,
/**
 * From the end of what was said to the recording, to its words, and to the message.
 */
recordedAfterMs: number | null, understoodAfterMs: number | null, sentAfterMs: number | null, saved: number | null, firstRequest: number | null, firstWords: number | null, answered: number | null,
/**
 * The core has told the screen of the answer, in so much, and the screen has heard of it.
 */
handedOver: number | null, handedOverBytes: number | null, received: number | null, speechRequest: number | null, firstSound: number | null,
/**
 * The screen has asked for the voice, has got the first of it, and it can be heard.
 */
voiceAsked: number | null, soundHandedOver: number | null, soundHandedOverBytes: number | null, playing: number | null, };
export type TalkUpdate = {
/**
 * What whoever asks knows from now on.
 */
known: string,
/**
 * What this goes on from. Without it, this is all there is.
 */
since: string | null, revision: number,
/**
 * Whatever is no list, as far as it is new or other than it was.
 */
fields: Partial<ConversationSnapshot>,
/**
 * Fields that are not there any more.
 */
gone: Array<string>,
/**
 * Each list that is new or other than it was, by its name.
 */
lists: { [list in string]: ListUpdate },
/**
 * The graphs that these turns run and nobody has been told of yet, by their identity.
 */
definitions: { [artifact in string]: import('./graph-contracts').InspectionSnapshot['artifact'] }, };
export type TalkAnswered = { sessionId: string, conversationId: string, turnId: string, messageId: string, text: string,
/**
 * Its voice, if that was asked for together with it.
 */
speechOperationId: string | null, };
export type ListUpdate = {
/**
 * What is in it now, in its order.
 */
order: Array<string>,
/**
 * The entries that are new or other than they were.
 */
changed: { [entry in string]: unknown }, };
export type MicrophoneTestStarted = { browserCapture: boolean, deviceLabel: string | null, };
export type ContinuousRecordingPolicy = { version: number, pauseOptionsMs: [number, number, number, number, number], defaultPauseMs: number,
/**
 * The shortest one that can be asked for, which is about what is left between two words that are said one by one.
 */
shortestPauseMs: number,
/**
 * The longest one that can be asked for. Whoever says something from memory thinks longer than whoever repeats it.
 */
longestPauseMs: number, silenceTimeoutOptionsMs: [number, number, number, number, number], defaultSilenceTimeoutMs: number,
/**
 * The level (dBFS) a frame must exceed to count as speech. The learner sets
 * it directly; it does not follow the measured room noise, so it stays where
 * it was put while listening.
 */
minThresholdDb: number, maxThresholdDb: number, defaultThresholdDb: number,
/**
 * Where nobody sets the level it goes by the room. Whoever speaks is so far over what is heard there otherwise,
 * whether the microphone is a weak one or the room is full of people, and within these bounds.
 */
overTheRoomDb: number, roomThresholdsDb: [number, number],
/**
 * Voiced time a take needs before it is kept; shorter bursts are ignored.
 */
minTakeOptionsMs: [number, number, number, number], defaultMinTakeMs: number, maxPendingTakes: number,
/**
 * The same where listening goes on from take to take, how many of them are understood at the same time, and after how
 * many in a row that nobody understood it is over.
 */
flowPendingTakes: number, flowTakesAtOnce: number, flowFailuresInARow: number, maxTakeSeconds: number, maxSessionSeconds: number, maxTakes: number, };
export type ListeningSettings = { pauseMs: number, silenceTimeoutMs: number, thresholdDb: number, minTakeMs: number, };
export type ListeningMode = "auto" | "once" | "flow" | "monitor" | "manual";
export type ListeningStatus = { recordingId: string, listening: boolean, speaking: boolean, queued: number, processing: boolean, completed: number, takes: Array<ListeningTake>, failure: AppError | null,
/**
 * The boundary choices in force now.
 */
settings: ListeningSettings,
/**
 * Loudest analysed frame in the latest drain, in dBFS.
 */
levelDb: number,
/**
 * The measured room noise (absent until a quiet frame has been heard) and
 * the level a frame must exceed to count as speech.
 */
noiseFloorDb: number | null, thresholdDb: number,
/**
 * Bursts that opened a take but ended shorter than the shortest take allowed.
 */
ignoredTakes: number, };
export type ListeningTake = { recordingId: string, number: number, startSeconds: number, endSeconds: number, cutSeconds: number, state: ListeningTakeState, failure: AppError | null,
/**
 * What was understood, once it was.
 */
text: string | null, };
export type LiveSpectrogram = { data: InspectionSpectrogram, endSeconds: number, };
export type ListeningTakeState = "queued" | "processing" | "completed" | "failed";
export type Theme = "light" | "dark" | "system";
export type RewardEvent = { id: string, attemptId: string, constructId: string, kind: string, tier: number, xp: number, experience: number, effort: number, quote: string, support: string, difficulty: string, novelty: string, policyHash: string, atSecs: bigint, claimed: boolean, };
export type SkillLevelEventKind = "skill_level" | "language_level";
export type SkillLevelEvent = { id: string, sequence: number, kind: SkillLevelEventKind, skillId?: string, fromLevel: number, toLevel: number, sourceAttemptId?: string, chatId?: string, messageId?: number, };
export type SkillLevelProgress = { skillId: string, points: number, level: number, currentThreshold: number, nextThreshold: number, };
export type SkillLevelSummary = { policyId: string, skills: Array<SkillLevelProgress>,
/**
 * Minimum skill level within this evidence scope, not a proficiency rating.
 */
level: number, currentThreshold: number, nextThreshold: number,
/**
 * Thresholds for levels 1 through the scope's next level, inclusive.
 */
bands: Array<number>, };
export type EffortDimension = "partner_understood" | "revisions_sent" | "practice_attempts" | "explorations" | "bot";
export type EffortAward = { id: string, dimension: EffortDimension, sourceId: string, language: string, variety: string, conversationId: string | null, policy: string, createdAt: string, claimed: boolean, };
export type EffortProgress = { target: string, partnerUnderstood: number, revisionsSent: number, practiceAttempts: number, explorations: number, bot: number, recent: Array<EffortAward>, };
export type StreakCounter = { count: number, day: number | null, celebration: string | null, };
export type StreakSnapshot = { sessionId: string, today: number, app: StreakCounter, };
export type WorldPaint = "stone" | "limestone" | "wood" | "teak" | "brick" | "plaster" | "white" | "ochre" | "rose" | "sky" | "mint" | "cobalt" | "clay" | "slate" | "charcoal" | "thatch" | "tin" | "shingle" | "red" | "orange" | "gold" | "leaf" | "teal" | "indigo" | "violet" | "pink" | "cream" | "grey" | "black" | "silver";
export type GrassTone = "meadow" | "lush" | "alpine" | "dry" | "sand";
export type PavingStyle = "dirt" | "cobble" | "flagstone" | "brick";
export type WallStyle = "stucco" | "stone" | "timber" | "boards" | "logs" | "lattice" | "brick";
export type RoofStyle = "gable" | "chalet" | "steep" | "flat" | "dome" | "eaves" | "thatch";
export type WorldPlant = "oak" | "maple" | "blossom" | "olive" | "citrus" | "pine" | "birch" | "cypress" | "palm" | "bamboo" | "banana" | "agave" | "cactus" | "bush";
export type LampStyle = "iron" | "paper";
export type VillageLandmark = "windmill" | "lighthouse" | "pines" | "none";
export type RegionLook = { grass: GrassTone, paving: PavingStyle,
/**
 * Paths, square and quay.
 */
stone: WorldPaint, cliff: WorldPaint, wall: WallStyle,
/**
 * Wall colours, handed out to buildings in turn.
 */
paints: Array<WorldPaint>, roof: RoofStyle, roof_paint: WorldPaint,
/**
 * Beams, doors and window frames.
 */
frame: WorldPaint,
/**
 * Awnings, shutters, flags and flowers.
 */
accents: Array<WorldPaint>, arched: boolean,
/**
 * Whether houses here are heated by a hearth.
 */
chimneys: boolean, trees: Array<WorldPlant>, shrubs: Array<WorldPlant>, lamp: LampStyle, landmark: VillageLandmark,
/**
 * Whether snow normally lies here in the local winter.
 */
snowy_winter: boolean, };
export type SkinTone = "porcelain" | "fair" | "tan" | "brown" | "deep";
export type HairCut = "short" | "long" | "bob" | "bun" | "curly" | "braids" | "shaved";
export type Headwear = "none" | "straw" | "cap" | "scarf" | "beret";
export type PersonLook = { skin: SkinTone, hair: WorldPaint, cut: HairCut, headwear: Headwear, top: WorldPaint, bottom: WorldPaint, skirt: boolean, apron: WorldPaint | null, beard: boolean, glasses: boolean, };
export type Resident = { villager: string,
/**
 * Written as their own language writes it.
 */
name: string,
/**
 * Present exactly when that language is shown with a romanization.
 */
romanized_name: string | null,
/**
 * How they sound: one of the app's speech voices.
 */
voice: string | null, look: PersonLook, };
export type ClimateBiome = "coastal" | "highland" | "valley" | "woodland" | "oasis" | "island" | "riverfront" | "meadow";
export type GlobeCoordinates = { lat: number, lon: number, };
export type WorldRegion = { id: string, label: string, coordinates: GlobeCoordinates,
/**
 * IANA name of the zone people there set their clocks by.
 */
time_zone: string, default_language: string, default_variety: string, default_template: string, climate_biome: ClimateBiome, architecture_seed: string, local_flavor_tags: Array<string>, look: RegionLook, residents: Array<Resident>, };
export type WorldRegions = { schema_version: number, revision: string,
/**
 * The languages whose villages are finished enough to settle in. Every other
 * place is on the globe too, and says that it is coming.
 */
open_languages: Array<string>, regions: Array<WorldRegion>, };
export type LocationRole = "welcome" | "plaza" | "shop" | "home" | "cafe" | "workshop" | "garden" | "camp" | "lot" | "gym";
export type BuildingTier = { tier: number, name: string, upgrade_cost: number, };
export type LocationArchetype = { id: string, role: LocationRole, label: string, conversation_focus: string,
/**
 * Patches of brambles that have to let go before the place is open.
 */
thorns: number, tiers: Array<BuildingTier>, };
export type ShopItemCategory = "food" | "craft" | "decor" | "tool" | "gift" | "key_item";
export type ShopItemArchetype = { id: string, category: ShopItemCategory, label: string, base_cost: number, required_shop_tier: number, npc_gift_bonus: number, };
export type MenuItem = {
/**
 * The phrase of the phrasebook that names it.
 */
phrase: string, price: number, };
export type LayoutSlot = { slot_id: string, archetype_id: string, x: number, y: number, };
export type StarterNpcTemplate = {
/**
 * The villager role this person fills.
 */
id: string,
/**
 * The place they belong to, and are stuck in until it is open.
 */
slot_id: string, personality_seed: string, };
export type Villager = { id: string, role: string, occupation: string, vibe: Array<string>, };
export type TownSetting = "crossroads" | "harbor" | "hillside" | "river-crossing" | "plaza-cathedral" | "desert-oasis" | "mountain-pass" | "island-ferry";
export type VillageTemplate = { id: string, label: string, setting: TownSetting, summary: string, ai_flavor_prompt_seed: string, starting_shop_items: Array<string>, layout_slots: Array<LayoutSlot>, starter_npcs: Array<StarterNpcTemplate>, };
export type VillageTemplates = { schema_version: number, revision: string, location_archetypes: Array<LocationArchetype>, shop_items: Array<ShopItemArchetype>, menu: Array<MenuItem>, villagers: Array<Villager>, templates: Array<VillageTemplate>, };
export type ReviewStatus = "needs_review" | "reviewed";
export type PhrasebookGroup = { id: string, label: string, };
export type PhrasebookPhrase = { id: string, group: string,
/**
 * Interface text; … marks where the learner's own word goes.
 */
meaning: string, };
export type PhrasebookThing = { id: string,
/**
 * Interface text.
 */
meaning: string, };
export type PhrasebookOpener = {
/**
 * The scene of the stories that begins with it.
 */
id: string,
/**
 * What it means, for whoever writes or reviews it.
 */
meaning: string, };
export type SceneProp = "box" | "letter" | "glass";
export type PhrasebookLine = { text: string,
/**
 * Present exactly when the variety that says it is shown with a romanization.
 */
romanized: string | null, };
export type PhrasebookVariety = {
/**
 * Told after what is true of the whole language.
 */
notes: Array<string>, lines: { [key in string]: PhrasebookLine }, goods: { [key in string]: PhrasebookLine }, asked: { [key in string]: PhrasebookLine }, things: { [key in string]: PhrasebookLine }, openers: { [key in string]: PhrasebookLine }, };
export type PhrasebookLanguage = { review: ReviewStatus,
/**
 * What somebody who has never met the language should know first. Interface text.
 */
notes: Array<string>,
/**
 * How people in the villages say “you”, where there is more than one way. The lines below do, and so does the AI.
 */
address: string | null, lines: { [key in string]: PhrasebookLine }, goods: { [key in string]: PhrasebookLine },
/**
 * The goods whose name changes where somebody asks for them, as in “Poproszę konewkę”.
 */
asked: { [key in string]: PhrasebookLine }, things: { [key in string]: PhrasebookLine }, openers: { [key in string]: PhrasebookLine },
/**
 * Only what a variety says differently.
 */
varieties: { [key in string]: PhrasebookVariety }, };
export type PhrasebookSuggestions = {
/**
 * To take leave.
 */
leaving: Array<string>,
/**
 * To take something at the price that was just said, or not.
 */
buying: Array<string>,
/**
 * To say whether something is for whoever has just asked.
 */
giving: Array<string>, };
export type Phrasebook = { schema_version: number, revision: string,
/**
 * The phrases a shop item's name completes when somebody asks for it and hands it over.
 */
request: string, offer: string,
/**
 * The phrase that makes somebody new welcome.
 */
welcome: string,
/**
 * The phrase villagers say as the learner leaves.
 */
farewell: string, suggestions: PhrasebookSuggestions, groups: Array<PhrasebookGroup>, phrases: Array<PhrasebookPhrase>, things: Array<PhrasebookThing>, openers: Array<PhrasebookOpener>, languages: { [key in string]: PhrasebookLanguage }, };
export type TransparencyCommitment = { open_book: boolean, no_deception: boolean, learner_inspectable: boolean, summary: string, };
export type OnboardingPolicy = { scripted_arrival_enabled: boolean, starting_coins: number, arrival_steps: Array<string>, };
export type VisitPolicy = { replies: number,
/**
 * For whoever runs the welcome center.
 */
guide_replies: number,
/**
 * Coming back within this time continues a visit that was not over yet.
 */
resume_within_hours: number,
/**
 * Finished and mostly understood visits at one level before the next is offered.
 */
next_level_after: number,
/**
 * Saying goodbye after more replies than this was taking leave of a visit, and pays.
 */
goodbye_after: number, };
export type ShopPricingPolicy = { gesture_assisted_allowed: boolean, target_language_discount_percent: number, target_language_friendship_bonus: number, gesture_friendship_bonus: number, };
export type ThornsPolicy = {
/**
 * Patches of thorns that a finished visit lets go of, whatever was judged of its replies.
 */
whole_visit_at_least: number,
/**
 * The last patches around somebody. Only what they understand themselves lets go of those.
 */
left_for_their_own_talk: number,
/**
 * So many lines that were picked let go of one patch together. The words were not the learner's.
 */
picked_lines_per_patch: number, };
export type MessageCoins = { said: number, typed: number, built: number, picked: number,
/**
 * A line that was picked after one that answered nothing.
 */
picked_after_a_miss: number, };
export type EconomyRewardsPolicy = {
/**
 * A message that got an answer, whoever it was from.
 */
coins_per_message: MessageCoins,
/**
 * Sending a changed version of an earlier message.
 */
coins_per_self_repair: number,
/**
 * Asking what something means, how it works or how to say it.
 */
coins_per_lookup: number,
/**
 * Looking into what the AI did.
 */
coins_per_inspection: number,
/**
 * Saying something aloud in practice.
 */
coins_per_practice: number,
/**
 * How often a day the same line pays, wherever it is said.
 */
paid_takes_per_line_a_day: number,
/**
 * Deciding something for a villager by saying it.
 */
coins_per_wish: number,
/**
 * Saying goodbye oneself, once at every visit.
 */
coins_per_goodbye: number,
/**
 * Handing something over by saying so.
 */
coins_per_gift: number, coins_per_new_heart: number, coins_per_finished_visit: number,
/**
 * Added to a finished visit for each level above the easiest.
 */
coins_per_level_step: number, };
export type MedalPolicy = { from_percent: number, coins: number, };
export type MedalsPolicy = { bronze: MedalPolicy, silver: MedalPolicy, gold: MedalPolicy, };
export type GymLengthsPolicy = { short: [number, number], middle: [number, number], long: [number, number], };
export type GymEquipmentPolicy = { bag: number, speed_bag: number, };
export type GymBeginsPolicy = { bar: number, bag: number, speed_bag: number, };
export type GymChallengePolicy = { begins_at: GymBeginsPolicy,
/**
 * So much of a hundred should come off well. Where it does, nothing changes.
 */
comes_off_percent: number,
/**
 * So far it goes up after a round in which everything came off, and so far down at most.
 */
up: number, down_at_most: number,
/**
 * So many times as far up, as long as nothing has led down yet.
 */
faster_at_first: number,
/**
 * One line of so many is easier than that, and by so much.
 */
one_easier_in: number, easier_by: number, };
export type GymBagPolicy = {
/**
 * So many are called out in a bout, and so many one can choose from.
 */
combos: number, combos_to_choose: Array<number>,
/**
 * Those there are, from easy to hard, as the numbers of the punches with a space between them.
 */
calls: Array<string>,
/**
 * From so much of a combination on it pays, of a hundred, and from so much on it was a clean one.
 */
from_percent: number, coins_per_combo: number, clean_from_percent: number, coins_per_clean_combo: number, coins_for_a_record: number, };
export type GymSpeedBagPolicy = {
/**
 * So many come in a bout, and so many one can choose from.
 */
words: number, words_to_choose: Array<number>,
/**
 * From so much of it on something was right, of a hundred.
 */
right_from_percent: number,
/**
 * So many right ones pay one coin.
 */
right_per_coin: number, coins_for_a_record: number, };
export type GymPolicy = {
/**
 * What it costs on an empty lot.
 */
price: number, equipment: GymEquipmentPolicy,
/**
 * So many lines there are in a round, and so many one can choose from.
 */
lines_per_round: number, lines_to_choose: Array<number>,
/**
 * How often each of them is lifted.
 */
lifts_per_line: number, lengths: GymLengthsPolicy,
/**
 * From this score on a line holds with as many of its words covered as there were.
 */
holds_from_percent: number, coins_per_lift: number, coins_per_rested_lift: number,
/**
 * So many coins are in the purse of a round for each of its lines. What is left of them is paid.
 */
purse_per_line: number,
/**
 * What it takes out of the purse to open a covered word, and to hear a line of which some is covered.
 */
coins_per_opened_word: number, coins_per_hearing: number,
/**
 * Days a line rests, one step further each time that it went well.
 */
rest_days: Array<number>,
/**
 * From which score of a line in a round on it rests one step longer, and from which on as long as the last time.
 */
longer_rest_from_percent: number, same_rest_from_percent: number,
/**
 * How much of a line has to come across for each lamp, of a hundred.
 */
lamps_from_percent: Array<number>,
/**
 * By the score of a round.
 */
medals: MedalsPolicy, challenge: GymChallengePolicy, bag: GymBagPolicy, speed_bag: GymSpeedBagPolicy, };
export type GardenFreedPolicy = { slingshot: number, megaphone: number, };
export type GardenCoinsPolicy = {
/**
 * A word that has grown.
 */
grown: number,
/**
 * Picking a flower.
 */
flower: number,
/**
 * More beetles freed than in any round before.
 */
record: number,
/**
 * A word that was said right while watering, once in a round.
 */
per_watered: number, freed_per_coin: GardenFreedPolicy, };
export type GardenBeginsPolicy = { slingshot: number, megaphone: number, watering: number, };
export type GardenRoundPolicy = { words: number, new: number, };
export type GardenRoundsPolicy = { slingshot: GardenRoundPolicy, megaphone: GardenRoundPolicy, watering: GardenRoundPolicy, };
export type GardenPolicy = { rounds: GardenRoundsPolicy,
/**
 * How many days a word rests once it has come so far, from a seed to a flower.
 */
rest_days: Array<number>,
/**
 * From so much of it on a word that is watered was right, of a hundred.
 */
right_from_percent: number,
/**
 * How hard it is at first. How that follows the learner from there on is the same as in the gym.
 */
begins_at: GardenBeginsPolicy, coins: GardenCoinsPolicy, };
export type SquareWay = "first_words" | "short" | "everyday" | "at_ease" | "quick";
export type SquareStep = {
/**
 * From 0 to 100.
 */
from: number,
/**
 * So many stand in the crowd.
 */
people: number,
/**
 * So many things are said about the one who is meant.
 */
things: number,
/**
 * In so many of a hundred lines one of them is something that person does not have.
 */
missing: number,
/**
 * In so many of a hundred somebody names a wrong color first, and takes it back.
 */
changes: number,
/**
 * So many of a hundred others have something in common with whoever is meant.
 */
alike: number, way: SquareWay,
/**
 * So many coins for each one who is found with the first press.
 */
at_once: number, };
export type SquareBeginsPolicy = { absolute_zero: number, beginner: number, intermediate: number, advanced: number, fluent: number, };
export type SquareCoinsPolicy = {
/**
 * Found after somebody else.
 */
later: number,
/**
 * On top, for whoever finds them at once, by ear, and before everything has been said.
 */
early: number,
/**
 * On top, where everybody was found at once.
 */
all_at_once: number,
/**
 * More coins than any round before.
 */
record: number, };
export type SquarePolicy = {
/**
 * So many people are looked for in a round, and so many more lines are written, for those that nobody could be sure of.
 */
calls: number, spare: number,
/**
 * So many of the first ones are easier than the others.
 */
easier_first: number, steps: Array<SquareStep>,
/**
 * Where it begins, by how hard talks are for the learner. How it follows them from there on is the same as in the gym.
 */
begins_at: SquareBeginsPolicy,
/**
 * Somebody who was not found after so many others gives themself away.
 */
waves_after: number, coins: SquareCoinsPolicy, };
export type CafeTell = "more" | "remark" | "instead";
export type CafeStep = {
/**
 * So many things are on the menu.
 */
menu: number, things: number, of_each: number, tells: Array<CafeTell>, };
export type CafeRushPolicy = { opens_after_shifts: number, seconds: number, at_once: number,
/**
 * So many come at most.
 */
guests: number, coins_per_guest: number, coins_for_a_record: number, };
export type CafePolicy = { guests_per_shift: number, steps: Array<CafeStep>,
/**
 * Guests of a shift that were served right at once, and by ear alone.
 */
up_from: number, down_below: number, coins_at_once: number, coins_later: number, coins_for_a_tip: number, coins_for_all_at_once: number, rush: CafeRushPolicy, };
export type GrowthPolicy = { friendship_xp_per_heart: number, friendship_xp_per_understood_turn: number, friendship_xp_per_finished_visit: number, };
export type RangePlacePolicy = { role: LocationRole,
/**
 * So much it adds as soon as one can go in there.
 */
percent: number, };
export type TownRangePolicy = {
/**
 * For every patch of brambles but those on the square, and less for a part of them.
 */
cleared: number,
/**
 * In the order in which they are listed for the learner.
 */
places: Array<RangePlacePolicy>,
/**
 * For each step that a place was improved by, and for each thing that was put into the gym.
 */
improvement: number, };
export type NearMissPolicy = { surface_when_within_percent: number, };
export type VariableRewardDrop = { id: string, label: string, probability: number, coin_amount: number, };
export type VariableRewardsPolicy = { enabled: boolean, drop_table: Array<VariableRewardDrop>, };
export type QuietModePolicy = { enabled: boolean, allow_text_and_listening_checkin: boolean, counts_toward_streak: boolean, };
export type TalksForAStep = { good_talks: number, hard_talks: number, };
export type PacingSpeed = "slow" | "normal" | "fast";
export type Speeds = { slow: TalksForAStep, normal: TalksForAStep, fast: TalksForAStep, };
export type AfterABreak = { days: number, steps: number, };
export type FreeLookup = { min_message_units: number, max_ratio_percent: number, };
export type HeavyLookup = { min_words: number, min_ratio_percent: number, };
export type WholeSentence = { words: number, letters: number, };
export type DifficultyPolicy = { speeds: Speeds, free_lookup: FreeLookup, heavy_lookup: HeavyLookup, ready_speaking_offer_min_turns: number, after_a_break: AfterABreak, new_variety_below: number, whole_sentence: WholeSentence, };
export type PacingPreferences = { speed?: PacingSpeed, };
export type PacingNumbers = { speed: PacingSpeed, goodTalks: number, hardTalks: number, freeLookupPercent: number, heavyLookupPercent: number, };
export type BehavioralShapingPolicy = { schema_version: number, revision: string, policy_id: string, transparency: TransparencyCommitment, onboarding: OnboardingPolicy, visits: VisitPolicy, shop_pricing: ShopPricingPolicy, thorns: ThornsPolicy, economy_rewards: EconomyRewardsPolicy, gym: GymPolicy, cafe: CafePolicy, garden: GardenPolicy, square: SquarePolicy, growth: GrowthPolicy, town_range: TownRangePolicy, near_miss: NearMissPolicy, variable_rewards: VariableRewardsPolicy, difficulty: DifficultyPolicy, quiet_mode: QuietModePolicy, };
export type PurchaseMode = "target_language" | "gesture_assisted" | "reward_drop" | "gift";
export type WorldPlaceKind = "city" | "village" | "sight";
export type WorldPlace = { id: string,
/**
 * Empty for a small place that nobody has written about.
 */
name: string,
/**
 * What people there call it, where that is written differently.
 */
own: string, lat: number, lon: number, kind: WorldPlaceKind, icon: string | null, knownFor: string, who: string,
/**
 * Written by hand and a good place to begin, so that it shows from space like a city.
 */
landing: boolean,
/**
 * How many thousand people live there, as far as anybody has counted them.
 */
people: number | null,
/**
 * The seat of a government, which shows from however far away.
 */
capital: boolean, };
export type WorldCatalog = { regions: WorldRegions, templates: VillageTemplates, phrasebook: Phrasebook, behavioralShaping: BehavioralShapingPolicy, policyHash: string,
/**
 * Everywhere there is somebody to talk with, whether the learner has been there or not. Large
 * cities come first, the largest of them at the very beginning.
 */
places: Array<WorldPlace>, };
export type VillageBuildingView = { slotId: string, archetypeId: string,
/**
 * 0 while thorns have it.
 */
tier: number,
/**
 * Patches of thorns that have let go, and how many it had.
 */
cleared: number, thorns: number, customName: string | null, updatedAt: string, };
export type GuestView = {
/**
 * Which chair they have, counted from the table by the counter.
 */
seat: number,
/**
 * The region they are at home in.
 */
regionId: string, };
export type NpcLanguageView = { languageId: string, varietyId: string,
/**
 * The conversation partner record for this villager in this language, once met in it.
 */
contactId: string | null,
/**
 * Something was said and the outdoor visit in this language is not over.
 */
open: boolean,
/**
 * Something was said and the indoor visit in this language is not over.
 */
roomOpen: boolean,
/**
 * Difficulty level for the next or ongoing outdoor talk in this language.
 */
level: Difficulty, asks: PacingAsks,
/**
 * Difficulty level for the next or ongoing indoor talk in this language, when they have a room.
 */
roomLevel: Difficulty | null, roomAsks: PacingAsks | null,
/**
 * Written first line for an unstarted outdoor visit in this language, if any.
 */
firstLine: string | null,
/**
 * Written first line for an unstarted indoor visit in this language, if any.
 */
roomFirstLine: string | null,
/**
 * Where the learner stands in this language and variety.
 */
pace: PaceView,
/**
 * Conversations with this villager in this language that got as far as a reply.
 */
visits: number, };
export type VillageNpcView = { id: string, slotId: string, templateNpcId: string, role: string,
/**
 * Set for whoever is here only for the day. Everybody else lives here.
 */
guest: GuestView | null, displayName: string, romanizedName: string | null, look: PersonLook, personalitySeed: string, contactId: string | null, friendshipXp: number,
/**
 * Whole hearts this friendship has filled; somebody new has none.
 */
hearts: number,
/**
 * Brambles do not have their place, so they can come and go.
 */
free: boolean,
/**
 * The talk there is to have with them for whoever walks up outside. One that is held inside
 * begins with being asked in.
 */
talk: TalkView,
/**
 * The one for whoever is inside their place already. Nothing where nobody can be.
 */
room: TalkView | null,
/**
 * They want the learner to decide something, and nobody else will.
 */
asks: boolean,
/**
 * The place where thorns let go next when they understand something. None are left without one.
 */
clears: string | null, storyHooks: Array<string>, lastVisitedAt: string | null,
/**
 * Conversations with them that got as far as a reply.
 */
visits: number,
/**
 * Languages this villager or café guest can converse in (village language first).
 */
spokenLanguages: Array<NpcLanguageView>,
/**
 * The language most recently used with this villager, if any.
 */
lastLanguageId: string | null, };
export type WishView = { id: string,
/**
 * A phrase of the phrasebook.
 */
option: string, };
export type VillageView = { id: string, regionId: string, templateId: string, name: string,
/**
 * `"village"`, `"sight"`, or `"flag"`.
 */
kind: string, seed: number, languageId: string, varietyId: string, globeLat: number, globeLon: number, look: RegionLook, setting?: TownSetting, indexicalProps?: Array<DossierPropView>, timeZone: string,
/**
 * The level somebody met here now would talk at.
 */
difficulty: Difficulty,
/**
 * The one after it, once visits at a level that the learner has chosen have gone well enough to offer it.
 */
nextDifficulty: Difficulty | null,
/**
 * Where the learner stands in what is spoken here, and what moved them last.
 */
pace: PaceView, flavor: Record<string, unknown>, createdAt: string, lastVisitedAt: string, revision: number,
/**
 * Its square is open. Until then everything but the welcome center lies behind thorns.
 */
awake: boolean,
/**
 * Lines the learner has picked here that have loosened a patch of thorns and not yet let it go.
 */
loosened: number,
/**
 * What the learner has decided for people here by saying it.
 */
wishes: Array<WishView>, buildings: Array<VillageBuildingView>, npcs: Array<VillageNpcView>, };
export type InventoryItemView = { id: string, villageId: string | null, itemId: string, quantity: number, purchaseMode: PurchaseMode, ledgerEntryId: string | null, acquiredAt: string, };
export type CurrencyLedgerEntry = { sequence: number, id: string, villageId: string | null, currencyKind: string, delta: number, reason: string, sourceKind: string, sourceId: string, policyId: string, metadata: Record<string, unknown>, createdAt: string, };
export type BehavioralStateView = { policyId: string, activeVillageId: string | null, quietModeEnabled: boolean, onboardingStep: string, onboardingCompleted: boolean, consecutiveStruggleTurns: number, consecutiveIndependentTurns: number, recentFrictionSessions: number, lastActiveAt: string | null, lastRepairedConstructId: string | null, repairPayoffTurnsRemaining: number, ringPaceDays: number, updatedAt: string, };
export type RangePlaceState = "open" | "stuck" | "lot";
export type RangePlace = { role: LocationRole, state: RangePlaceState,
/**
 * What it adds, or would.
 */
percent: number,
/**
 * What it costs on an empty lot.
 */
price: number | null, };
export type RangePart = { done: number, all: number,
/**
 * What that adds, and what all of it would.
 */
percent: number, most: number, };
export type TownRange = {
/**
 * So much farther it reaches, all in all.
 */
percent: number,
/**
 * Patches of brambles that are gone, besides those on the square.
 */
cleared: RangePart,
/**
 * Only those that stand there or could.
 */
places: Array<RangePlace>, improvements: RangePart, };
export type OverlandTongue = { code: string, name: string, own: string, };
export type OverlandTold = { by: string, whereName: string, turnId: string | null, said: string, createdAt: string, fromLat: number, fromLon: number,
/**
 * What is spoken where it was said. Nobody knows that any more once the talk and the village are both gone.
 */
languageId: string | null, varietyId: string | null, };
export type OverlandPlaceView = { id: string, name: string,
/**
 * `"village"`, `"sight"`, or `"flag"`.
 */
kind: string, lat: number, lon: number, knownFor: string, icon: string | null, who: string, gives: string, tale: string | null, landing: boolean,
/**
 * `"free"`, `"caught"`, `"told"`, or `"landing"`.
 */
status: string, free: boolean, heart: boolean, order: number, reachKm: number,
/**
 * For wilderness flags (`kind == "flag"`): how many travelers are understood out of `cast_total`.
 */
done: number, castTotal: number, villageId: string | null,
/**
 * What stands in a town that the learner has been to, as far as it reaches farther by it.
 */
range: TownRange | null, lostAt: string | null, told: OverlandTold | null, languages: Array<OverlandTongue>, };
export type OverlandRingView = { heartId: string, members: Array<string>, lastTalkedAt: string | null, };
export type OverlandSnapshot = { places: Array<OverlandPlaceView>, rings: Array<OverlandRingView>, paceDays: number, };
export type EnterPlaceInput = { placeId: string, languageId: string | null, varietyId: string | null, templateId: string | null, name: string | null,
/**
 * Optional land hint from the map (`sea`, `mountains`, `rock`, `snowcap`, etc.).
 */
land: string | null,
/**
 * True when the place borders sea on the map.
 */
coastal: boolean | null,
/**
 * Optional terrain details from the globe grid for scenic sight rendering.
 */
high: number | null, seaDx: number | null, seaDy: number | null, seaNear: number | null,
/**
 * How much of everything within three fields of the map is water, from 0 to 1. Only this tells a small island from
 * a coast.
 */
seaAround?: number, river: number | null, };
export type PlantFlagInput = { lat: number, lon: number, land: string | null, high: number | null, seaDx: number | null, seaDy: number | null, seaNear: number | null, river: number | null, languageId: string | null, varietyId: string | null, };
export type EnterPlaceResult = { snapshot: WorldSnapshot, villageId: string, };
export type PacingAsks = "word" | "sentence" | "reason";
export type PacingSide = "understanding" | "speaking";
export type PaceSide = {
/**
 * Where they stand, counted from 0. A talk that is going on can still be at another step.
 */
step: number,
/**
 * Good talks one after the other, and how many of them make the next step.
 */
goodTalks: number, enough: number,
/**
 * Their place is still a guess. As long as it is, one good talk with a whole sentence makes a step.
 */
finding: boolean, };
export type PaceCount = {
/**
 * Without help and without anything going wrong.
 */
good: number,
/**
 * With help. It counts for nothing, and never against anybody.
 */
helped: number,
/**
 * What went wrong.
 */
hard: number, };
export type PaceEvent = { "kind": "talk", conversationId: string,
/**
 * With whom, as long as the talk is there.
 */
with: string | null, understanding: PaceCount, speaking: PaceCount, at: string, } | { "kind": "step", side: PacingSide, from: number, to: number,
/**
 * They put themselves there. Otherwise their talks did.
 */
chosen: boolean, at: string, };
export type PaceOffer = { conversationId: string, side: PacingSide, from: number, to: number,
/**
 * True when the offer comes from a strained 14-day warmup talk.
 */
warmup: boolean, };
export type HeldLand = { placeId: string, lat: number, lon: number, reachKm: number, from: string,
/**
 * When the brambles took it back or it grew, or when they will take it back if nobody is talked with
 * until then. Null where they never do.
 */
until: string | null, };
export type PaceView = { languageId: string, varietyId: string,
/**
 * Talks go by what the learner's messages show. Otherwise they stay at `chosen`.
 */
follows: boolean, chosen: Difficulty | null, understanding: PaceSide, speaking: PaceSide, offer?: PaceOffer, };
export type PaceReport = { sessionId: string, pace: PaceView,
/**
 * The last talks and steps, the newest first.
 */
events: Array<PaceEvent>,
/**
 * Every other variety there is a record of.
 */
others: Array<PaceView>, numbers: PacingNumbers,
/**
 * What whoever talks with them is told, word for word: about how to talk, for each level, and about what
 * to ask, from a word to a reason.
 */
talk: Array<string>, ask: Array<string>,
/**
 * Messages are judged by themselves. Otherwise nobody can tell how well the learner speaks.
 */
judged: boolean, };
export type Steer = { "kind": "follow" } | { "kind": "stay", level: Difficulty, } | { "kind": "place", side: PacingSide, step: number,
/**
 * When true (e.g. accepting a warmup offer), keeps `found = false` so one strong talk steps back up.
 */
finding?: boolean, };
export type SteerPaceInput = { languageId: string, varietyId: string, steer: Steer, };
export type WorldSnapshot = { sessionId: string, coinBalance: number, activeVillageId: string | null, villages: Array<VillageView>, inventory: Array<InventoryItemView>, recentLedger: Array<CurrencyLedgerEntry>,
/**
 * The last things the learner did by saying them, newest first.
 */
recentDeeds: Array<DeedView>, behavioralState: BehavioralStateView, overland: OverlandSnapshot, };
export type PurchaseShopItemInput = { villageId: string, itemId: string, purchaseMode: PurchaseMode, actionId: string, };
export type PurchaseShopItemResult = { snapshot: WorldSnapshot, itemId: string, coinsSpent: number, friendshipGained: number, purchaseMode: PurchaseMode, };
export type TalkView = {
/**
 * What is going on with them. Interface text; {name} is what they are called.
 */
scene: string,
/**
 * It is held inside, with these things in front of them.
 */
inside: boolean, shows: Array<SceneProp>,
/**
 * What they are about to say first, where that is written already and no AI is asked for it.
 */
firstLine: string | null,
/**
 * Phrases of the phrasebook that answer what they said last, or are about to say first.
 */
answers: Array<string>,
/**
 * The same for a visit that is a whole one already, and goes on for as long as the learner stays: everything else
 * here is about the next one then.
 */
onward: Array<string>,
/**
 * What can be had from them by asking for it, and whether they have just asked what the
 * learner would like.
 */
wares: Array<Ware>, asksForWares: boolean,
/**
 * Something was said and the visit is not over: talking with them carries on with it.
 */
open: boolean,
/**
 * How hard the next message of this talk may be, and how much it asks for.
 */
level: Difficulty, asks: PacingAsks,
/**
 * After how many replies it is a whole one, and the learner can leave any time. Nothing as long as they are
 * stuck: that takes until they are free.
 */
replies: number | null,
/**
 * Replies understood at it so far.
 */
understood: number, };
export type Ware = {
/**
 * A shop item, or the phrase for what the café serves.
 */
id: string, price: number,
/**
 * It is drunk or eaten there and then. Everything else goes into the bag.
 */
served: boolean, };
export type DeedKind = "goodbye" | "gift" | "offer" | "request" | "purchase" | "order" | "refused";
export type DeedView = { sequence: number, villageId: string, npcId: string, conversationId: string,
/**
 * The message that did it.
 */
turnId: string, kind: DeedKind,
/**
 * A shop item, or the phrase for what the café serves; empty for a goodbye.
 */
itemId: string, price: number,
/**
 * The words that did it, as the learner put them.
 */
words: string, };
export type UpgradeBuildingInput = { villageId: string, slotId: string, actionId: string, };
export type UpgradeBuildingResult = { snapshot: WorldSnapshot, slotId: string, newTier: number, coinsSpent: number, };
export type BuildOnLotInput = { villageId: string, slotId: string, archetypeId: string, actionId: string, };
export type BuildOnLotResult = { snapshot: WorldSnapshot, slotId: string, archetypeId: string, coinsSpent: number, };
export type GymStation = "bar" | "bag" | "speed_bag";
export type GymLength = "short" | "middle" | "long" | "any";
export type GymOutcome = "came" | "nearly" | "missed";
export type GymMedal = "bronze" | "silver" | "gold";
export type GymMedals = { bronze: number, silver: number, gold: number, };
export type GymView = { languageId: string,
/**
 * Lines that have rested for long enough, those that have not, and those out of talks that were never lifted.
 */
rested: number, resting: number, fresh: number,
/**
 * In how many days the next one is rested, where none is now.
 */
restedInDays: number | null,
/**
 * Lines of which everything came once with nothing there to read.
 */
fromMemory: number, rounds: number, medals: GymMedals,
/**
 * What stands in the gym of this village, the bar first.
 */
equipment: Array<GymStation>,
/**
 * The best score of a round at the bar, of a hundred.
 */
bestRound: number | null,
/**
 * How often somebody has boxed here to the end, at either bag.
 */
bouts: number,
/**
 * The best score at the bag, of a hundred, and the most words a minute at the speed bag.
 */
bestBag: number | null, bestSpeed: number | null,
/**
 * How hard lines are here now if nobody chooses anything else.
 */
follows: GymFollows, };
export type GymFollows = { bar: number, bag: number, speedBag: number, };
export type Speaker = { npcId: string, name: string, romanizedName: string | null, look: PersonLook, town: string,
/**
 * The voice they have in their talks.
 */
voice: string, };
export type GymWord = { start: number, end: number, };
export type GymLineView = {
/**
 * Its card in Practice, which is what a recording of it belongs to.
 */
itemId: string, text: string, varietyId: string, words: Array<GymWord>,
/**
 * All that it means, in the language things are explained in, where that was found out before.
 */
meaning: string | null,
/**
 * Nobody, where it came with the language.
 */
who: Speaker | null,
/**
 * It pays as a rested line does. A new one counts as rested.
 */
rested: boolean, fresh: boolean,
/**
 * The best score that it was ever lifted with.
 */
best: number | null,
/**
 * So many of its words were covered at most when it was lifted well. The next time can begin there.
 */
held: number, };
export type GymRoundView = { id: string,
/**
 * The session of Practice that its recordings belong to.
 */
sessionId: string, lines: Array<GymLineView>,
/**
 * How hard its lines were to be, from 0 to 100.
 */
challenge: number,
/**
 * So many coins are left in its purse. With none in it, help costs nothing.
 */
purse: number, };
export type StartGymRoundInput = { villageId: string,
/**
 * So many, of those there are to choose from.
 */
lines: number, length: GymLength,
/**
 * How hard they should be, from 0 to 100. None goes by how things went for the learner.
 */
challenge: number | null,
/**
 * The language things are explained in.
 */
explanation: string, explanationVariety: string | null, };
export type LiftGymLineInput = { roundId: string, itemId: string,
/**
 * Which time around it is, from 0. It can be said again for the same one, and the better of both counts.
 */
nth: number,
/**
 * So many of its words were covered when its turn began. What was opened since is taken off here.
 */
covered: number, recordingId: string, };
export type PeekGymLineInput = { roundId: string, itemId: string,
/**
 * Which time around it is, from 0.
 */
nth: number,
/**
 * The place of the word that is opened, from 0. None hears the line.
 */
word: number | null, };
export type GymPeekView = {
/**
 * So many coins are left in the purse, and so many this took. A word that is open already takes none.
 */
purse: number, cost: number, };
export type GymLineInput = { roundId: string, itemId: string, };
export type GymLiftView = {
/**
 * Without this it does not count, and can be said again.
 */
heard: boolean, transcript: string,
/**
 * In the order of the line's words.
 */
words: Array<GymOutcome>,
/**
 * How much of it came across, of a hundred: what Practice says of the same recording. It is all of it only if every
 * word came.
 */
score: number,
/**
 * The best score of this line before.
 */
best: number | null, lamps: number,
/**
 * What it pays that was not paid for this time around before.
 */
coins: number, };
export type GymLineResult = { itemId: string,
/**
 * The middle of all times around. One that was left out counts nothing.
 */
score: number,
/**
 * The best score of this line, whenever that was.
 */
best: number | null,
/**
 * It rests for so many days from now on. None if it is rested today.
 */
restsDays: number,
/**
 * All of it came with nothing there to read, for the first time.
 */
fromMemory: boolean, };
export type GymResultView = { snapshot: WorldSnapshot, gym: GymView,
/**
 * The middle of everything that could have been lifted.
 */
score: number, medal: GymMedal | null,
/**
 * All it paid, and what of that was for the medal, and what came out of the purse.
 */
coins: number, medalCoins: number, purse: number,
/**
 * It was better than any round before.
 */
record: boolean, lines: Array<GymLineResult>, };
export type AddGymEquipmentInput = { villageId: string, station: GymStation, };
export type GymAddedView = { snapshot: WorldSnapshot, gym: GymView, };
export type GymKind = "words" | "phrases" | "sentences" | "mixed";
export type GymPick = { text: string, varietyId: string,
/**
 * What it means, as interface text, where that came with the language.
 */
label: string | null,
/**
 * The same in the language things are explained in, where that was found out before, and how all of it is read.
 */
meaning: string | null, romanized: string | null,
/**
 * Who has said it to the learner.
 */
who: Speaker | null,
/**
 * The learner has put it into Practice themself.
 */
own: boolean,
/**
 * How hard it is for them, from 0 to 100.
 */
hardness: number, };
export type GymPicksInput = { villageId: string,
/**
 * Where they are to be said.
 */
station: GymStation, kind: GymKind,
/**
 * How hard they should be, from 0 to 100. None goes by how things went for the learner.
 */
challenge: number | null,
/**
 * The language things are explained in.
 */
explanation: string, explanationVariety: string | null, };
export type GymPicksView = { kind: GymKind,
/**
 * How hard they were to be.
 */
challenge: number,
/**
 * The best ones first. The first six go well together at the bag, and so do the next six and any others that follow one
 * another. They stay the same for the day until something was said.
 */
picks: Array<GymPick>, };
export type GymPickInput = { text: string, varietyId: string, };
export type StartGymBoutInput = { villageId: string,
/**
 * One of the two bags, which has to stand there.
 */
station: GymStation, kind: GymKind,
/**
 * All that can come up. At the bag six of them at a time stand on the numbers, and which ones is up to the screen.
 */
picks: Array<GymPickInput>,
/**
 * How hard they were to be, from 0 to 100. None went by how things went for the learner.
 */
challenge: number | null,
/**
 * So many combinations, of those there are to choose from. None is as many as usual.
 */
combos: number | null,
/**
 * The language things are explained in.
 */
explanation: string, explanationVariety: string | null, };
export type GymBoutView = { id: string,
/**
 * The session of Practice that its recordings belong to, and the card in it.
 */
sessionId: string, itemId: string, station: GymStation, kind: GymKind,
/**
 * In the order in which they were picked.
 */
items: Array<GymLineView>,
/**
 * What one to six is called here when somebody counts aloud.
 */
numbers: Array<string>,
/**
 * At the bag, the combinations that are called out, one after the other. Each number is a punch, from 0. Which item is on it
 * at that moment is up to the screen.
 */
calls: Array<Array<number>>, };
export type ThrowGymComboInput = { boutId: string,
/**
 * The places of the items that are to be said, from 0. The same one can come several times.
 */
order: Array<number>,
/**
 * Nothing was heard for this one of the bout, and it comes once more.
 */
again: number | null, };
export type GymComboView = { nth: number,
/**
 * The card of the bout, which a recording of it belongs to.
 */
itemId: string, text: string, words: Array<GymWord>,
/**
 * After so many of the words each item ends.
 */
ends: Array<number>, };
export type LandGymComboInput = { boutId: string, nth: number, recordingId: string,
/**
 * How long it took to say them, where that counts.
 */
seconds: number | null, };
export type GymHitView = {
/**
 * Its place among the items of the bout.
 */
item: number,
/**
 * How much of it came across, of a hundred.
 */
score: number, words: Array<GymOutcome>, };
export type GymLandedView = {
/**
 * Without this it does not count, and can be said again.
 */
heard: boolean, transcript: string,
/**
 * In the order in which they were to be said.
 */
hits: Array<GymHitView>,
/**
 * The middle of them.
 */
score: number,
/**
 * What it pays that was not paid for this combination before.
 */
coins: number, };
export type HitGymWordInput = { boutId: string,
/**
 * The places of the items that it should have been one of, the likeliest first.
 */
places: Array<number>, recordingId: string,
/**
 * How long it took from when the word was there.
 */
seconds: number | null, };
export type GymWordHitView = {
/**
 * Somebody said something, whatever it was.
 */
heard: boolean, transcript: string,
/**
 * Which of the items it was. None if it was something else, or could have been several.
 */
place: number | null,
/**
 * How much of it came across, of a hundred, and what came of its words.
 */
score: number, words: Array<GymOutcome>,
/**
 * What it pays that was not paid before.
 */
coins: number, };
export type GymItemResult = { itemId: string,
/**
 * So often it was there to be said, and the middle of how much came across.
 */
thrown: number, score: number, };
export type GymBoutResultView = { snapshot: WorldSnapshot, gym: GymView, station: GymStation,
/**
 * The middle of all combinations.
 */
score: number,
/**
 * At the speed bag, how many right words there were to the minute.
 */
wordsPerMinute: number | null,
/**
 * All it paid, and what of that was for being better than ever before.
 */
coins: number, bonus: number, record: boolean, items: Array<GymItemResult>, };
export type CafeItem = { good: string, count: number, };
export type CafeGoodView = { id: string,
/**
 * Interface text.
 */
label: string, name: string, };
export type CafeView = { languageId: string,
/**
 * How long orders are the next time, from 1, and how many steps there are.
 */
step: number, steps: number, menu: Array<CafeGoodView>,
/**
 * Shifts without a clock, and everybody who was ever served.
 */
shifts: number, served: number, rushOpen: boolean,
/**
 * The most guests of one rush.
 */
bestRush: number | null, };
export type CafeGuestView = { nth: number, who: Speaker,
/**
 * What they say, all of it.
 */
text: string,
/**
 * What they want, as one says it back to them, and the card in Practice that a recording of it belongs to. There is no
 * card in the rush, where nobody has the time.
 */
back: string, itemId: string | null, wants: Array<CafeItem>, };
export type CafeShiftView = { id: string,
/**
 * The session of Practice that its recordings belong to.
 */
sessionId: string, varietyId: string,
/**
 * So long it lasts, or as long as it takes.
 */
seconds: number | null,
/**
 * So many stand at the counter at a time.
 */
atOnce: number, menu: Array<CafeGoodView>, guests: Array<CafeGuestView>, };
export type StartCafeShiftInput = { villageId: string, rush: boolean,
/**
 * How long the orders are, from 1. None goes by itself, and on from the one that was played last.
 */
step: number | null,
/**
 * The language things are explained in.
 */
explanation: string, explanationVariety: string | null, };
export type ServeCafeGuestInput = { shiftId: string, nth: number,
/**
 * What is on the tray.
 */
tray: Array<CafeItem>,
/**
 * The words were there to read. That costs nothing, but does not lead to longer orders either.
 */
read: boolean, };
export type CafeServedView = {
/**
 * It was what they wanted. If not, they are still there, and say it again.
 */
right: boolean, coins: number, };
export type SayCafeOrderInput = { shiftId: string, nth: number, recordingId: string, };
export type CafeSaidView = {
/**
 * Enough of it came across for a tip. It can be said again as often as one likes.
 */
understood: boolean, transcript: string, coins: number, };
export type CafeResultView = { snapshot: WorldSnapshot, cafe: CafeView, rush: boolean,
/**
 * Guests who got what they wanted, those of them who got it at once, and those who gave a tip.
 */
served: number, atOnce: number, tips: number,
/**
 * All it paid, and what of that was for everybody being served at once, or for more guests than in any rush before.
 */
coins: number, bonus: number, record: boolean,
/**
 * What there is on the menu from now on that was not there before.
 */
newly: Array<CafeGoodView>, };
export type GardenGame = "slingshot" | "megaphone" | "watering";
export type GardenPlantView = { id: number,
/**
 * Its card in Practice, where a recording of it belongs to one of its own.
 */
itemId: string | null, text: string, words: Array<GymWord>, varietyId: string,
/**
 * What it means: in the language that it was explained in, or as interface text.
 */
gloss: string | null, label: string | null,
/**
 * What there is a picture of, as in “thing:lamp”, “item:warm-loaf”, “cafe:tea” and “phrase:soup”.
 */
thing: string | null,
/**
 * Who has said it to the learner.
 */
who: Speaker | null,
/**
 * 0 is a seed, 1 a sprout, 2 are leaves, 3 is a bud and 4 a flower.
 */
step: number,
/**
 * In how many days it can grow again. Now if there are none.
 */
dueInDays: number,
/**
 * The learner has asked what it means.
 */
lookedUp: boolean,
/**
 * It has never come up in a round.
 */
isNew: boolean, };
export type GardenBests = { slingshot: number | null, megaphone: number | null, };
export type GardenFollows = { slingshot: number, megaphone: number, watering: number, };
export type GardenView = { languageId: string,
/**
 * Flowers, then those that can grow now, and then the ones that have grown furthest.
 */
plants: Array<GardenPlantView>,
/**
 * Plants that can grow now and have been in a round before.
 */
due: number, flowers: number,
/**
 * Words that could be planted, with the seeds that never came up in a round.
 */
words: number, bests: GardenBests,
/**
 * Rounds in which something was found.
 */
rounds: number,
/**
 * How hard it is here now if nobody chooses anything else.
 */
follows: GardenFollows, };
export type StartGardenRoundInput = { villageId: string, game: GardenGame,
/**
 * How hard it should be, from 0 to 100. None goes by how things went for the learner.
 */
challenge: number | null,
/**
 * The language things are explained in.
 */
explanation: string, explanationVariety: string | null, };
export type GardenRoundView = { id: string,
/**
 * The session of Practice that its recordings belong to.
 */
sessionId: string,
/**
 * The card in it that everything belongs to that is called through the megaphone.
 */
itemId: string | null, game: GardenGame,
/**
 * How hard it is to be, from 0 to 100.
 */
challenge: number, plants: Array<GardenPlantView>, };
export type NoteGardenCallInput = { roundId: string,
/**
 * The plant whose word was called.
 */
plant: number,
/**
 * The one whose beetle was hit.
 */
taken: number | null,
/**
 * The word was there to read.
 */
helped: boolean, seconds: number, };
export type HearGardenWordInput = { roundId: string, recordingId: string,
/**
 * The plants whose beetles were there, the likeliest first.
 */
there: number[],
/**
 * Those whose word was there to read or had just been heard.
 */
helped: number[], };
export type GardenHeardView = {
/**
 * Somebody said something, whatever it was.
 */
heard: boolean, transcript: string,
/**
 * Whose word it was. None if it was none of them, or could have been several.
 */
plant: number | null,
/**
 * How much of it came across, of a hundred.
 */
score: number, };
export type WaterGardenPlantInput = { roundId: string, plant: number, recordingId: string,
/**
 * The word was there to read, or had just been heard.
 */
helped: boolean, };
export type GardenWateredView = {
/**
 * Without this it does not count, and can be said again.
 */
heard: boolean, transcript: string, words: Array<GymOutcome>,
/**
 * How much of it came across, of a hundred: what Practice says of the same recording.
 */
score: number,
/**
 * The best score of this plant before.
 */
best: number | null,
/**
 * What it pays that was not paid for it in this round before.
 */
coins: number,
/**
 * They have known it by themselves, so it is one step farther once the round is over.
 */
grows: boolean, };
export type FinishGardenRoundInput = { roundId: string,
/**
 * So many beetles were freed, and so many of them one after the other at most.
 */
freed: number, chain: number,
/**
 * The plants whose words beetles got through with, because nobody knew them in time.
 */
eaten: number[], };
export type GardenPlantResult = { id: number, right: number, wrong: number, grew: boolean,
/**
 * How far it has grown now.
 */
step: number, };
export type GardenResultView = { snapshot: WorldSnapshot, garden: GardenView, plants: Array<GardenPlantResult>,
/**
 * How much of everything that was called or said came across, of a hundred. The right beetle is all of a word, and a
 * wrong one nothing, like a plant that was eaten from.
 */
score: number, freed: number, chain: number, coins: number,
/**
 * More beetles were freed than in any round before.
 */
record: boolean, };
export type GardenPlantInput = { villageId: string, plant: number, };
export type GardenPickedView = { snapshot: WorldSnapshot, garden: GardenView, coins: number, };
export type DropGardenSeedInput = { messageId: string,
/**
 * Where the word begins in the message, in UTF-16 units.
 */
start: number, };
export type SquareThing = "cat" | "dog" | "hen" | "parrot" | "book" | "letter" | "map" | "cup" | "bread" | "cake" | "ice_cream" | "flowers" | "umbrella" | "guitar" | "balloon" | "ball" | "present" | "clock";
export type SquarePersonView = { look: PersonLook, mustache: boolean, earrings: boolean, tie: boolean,
/**
 * A flower in the hair.
 */
flower: boolean, holds: SquareThing | null,
/**
 * How their hair falls, and when they blink.
 */
seed: number, };
export type SquareCallView = { nth: number, who: Speaker,
/**
 * What they say, all of it.
 */
text: string,
/**
 * Who is meant, by their number among the people of the round.
 */
person: number,
/**
 * Who comes to the square once that person has gone with them. Nobody at the end.
 */
comes: number | null, };
export type SquareRoundView = { id: string, languageId: string, varietyId: string,
/**
 * How hard it is to be, from 0 to 100.
 */
challenge: number,
/**
 * Everybody who is there at some time. Their numbers go by this.
 */
people: Array<SquarePersonView>,
/**
 * Those who stand there when it begins.
 */
there: Array<number>, calls: Array<SquareCallView>, };
export type SquareView = { languageId: string,
/**
 * How hard it is here now if nobody chooses anything else, from 0 to 100.
 */
follows: number,
/**
 * Rounds in which somebody was found.
 */
rounds: number,
/**
 * The most that one round has come to, without what a record pays on top.
 */
best: number | null, };
export type PrepareSquareRoundInput = { villageId: string,
/**
 * How hard it should be, from 0 to 100. None goes by how things went for the learner.
 */
challenge: number | null,
/**
 * The language things are explained in.
 */
explanation: string, explanationVariety: string | null, };
export type PickSquarePersonInput = { roundId: string, nth: number, person: number,
/**
 * Whoever is looking for them was still speaking.
 */
early: boolean,
/**
 * The words were there to read. That costs nothing, but does not make it harder either.
 */
read: boolean,
/**
 * How long it took, from the first word on.
 */
seconds: number, };
export type SquarePickedView = {
/**
 * They are the one.
 */
right: boolean, coins: number, };
export type SquareResultView = { snapshot: WorldSnapshot, square: SquareView,
/**
 * Everybody who was looked for, those of them who were found, and those who were found with the first press.
 */
calls: number, found: number, atOnce: number,
/**
 * And those who were found before everything was said.
 */
early: number,
/**
 * All it paid, and what of that was for finding all of them at once, or for more than in any round before.
 */
coins: number, bonus: number, record: boolean, };
export type OpenNpcConversationResult = { snapshot: WorldSnapshot, conversationId: string, contactId: string, npcId: string, languageId: string, varietyId: string,
/**
 * It is held inside the villager's place.
 */
inside: boolean,
/**
 * Whether anything has been said yet; an unstarted one opens on its scene.
 */
started: boolean, };
export type IndexicalPropKind = "kiln_pottery" | "dye_vat" | "spice_stall" | "fish_rack" | "olive_press" | "vine_trellis" | "coffee_rack" | "stone_plaque" | "aqueduct_arch" | "ferry_sign" | "milestone" | "music_stage";
export type PropSlotAffinity = "plaza" | "workshop" | "cafe" | "shore" | "bridge" | "landmark";
export type DossierPropView = { kind: IndexicalPropKind, slotAffinity: PropSlotAffinity, label: string, localLabel: string, factId: string, };
export type AtlasDiscoveryView = { id: string, placeId: string, dossierId: string, factId: string, atlasLabel: string, summary: string, sourceUrl: string, conversationId: string | null, turnId: string | null, unlockedAt: string, };
export type CrossTownLeadView = { id: string, fromPlaceId: string, toPlaceId: string, sharedThread: string, hook: string, distanceKm: number, status: string, pinnedAt: string, resolvedAt: string | null, };
export type AtlasSnapshot = { sessionId: string, discoveries: Array<AtlasDiscoveryView>, leads: Array<CrossTownLeadView>, };
export type BoardLanguageOption = { languageId: string, varietyId: string, recordingConversationId: string | null, };
export type BoardReplyView = { id: string, threadId: string, parentReplyId: string | null, stance: string, authorKind: string, authorNpcId: string | null, authorName: string, villageId: string | null, villageName: string, languageId: string, varietyId: string, body: string, score: number, learnerUpvoted: boolean, isNew: boolean, createdAt: string, };
export type BoardMediationView = { id: string, threadId: string, targetLanguageId: string, targetVarietyId: string, mediatedBy: string, translatorNpcId: string | null, mediatorName: string, body: string, quality: string, createdAt: string, };
export type BoardThreadView = { id: string, authorKind: string, authorNpcId: string | null, authorName: string, villageId: string | null, villageName: string, languageId: string, varietyId: string, topicTag: string, title: string, body: string, contextKind: string, contextLabel: string, score: number, learnerUpvoted: boolean, leadKind: string, leadVillageId: string | null, leadPlaceId: string | null, leadNpcName: string, leadItemId: string | null, leadItemLabel: string | null, leadRewardCoins: number, leadResolved: boolean, createdDay: number, createdAt: string, lastActivityAt: string, isNew: boolean, replies: Array<BoardReplyView>, mediations: Array<BoardMediationView>, };
export type BoardAuthorProfileView = { npcId: string, name: string, role: string, occupation: string, look: PersonLook, villageId: string, placeId: string, villageName: string, lat: number, lon: number, languageId: string, varietyId: string, hearts: number, stuck: boolean, hops: number | null, distanceKm: number | null, postCount: number, karma: number, lastVisitedAt: string | null, };
export type BoardTranslatorView = { id: string, npcId: string, npcName: string, villageId: string, villageName: string, langA: string, langB: string, tier: number, upgradeCost: number, feePerTranslation: number, translationsDone: number, pausedReason: string | null, };
export type BoardCandidateView = { npcId: string, npcName: string, villageId: string, villageName: string, langA: string, langB: string, hireCost: number, isGuest: boolean, };
export type BoardPairClue = { langA: string, langB: string, exampleCity: string | null, lat: number | null, lon: number | null, cafeHint: boolean, };
export type BoardBridgeEdge = { langA: string, langB: string, hops: number, viaLanguage: string | null, };
export type SkellyNetRankGain = { rank: number, maxLinkKm: number, reachKm: number,
/**
 * The names of the towns online that it would link to and does not link to now, the nearest first.
 */
links: Array<string>,
/**
 * So many places of the map would come out of the brambles' land that are not in sight now.
 */
uncovers: number, };
export type SkellyNetNodeView = { villageId: string, placeId: string, name: string, lat: number, lon: number, languageId: string, varietyId: string,
/**
 * City population in thousands when grounded to `cities.yaml`.
 */
peopleK: number | null, rank: number, upgradeCost: number, feederCount: number, synergyPct: number, radiusKm: number, maxLinkKm: number, clusterId: string,
/**
 * BFS hop distance from the learner's active village (`None` when unlinked / across unbridged border).
 */
hops: number | null,
/**
 * How far the brambles are held back around this town on the map now, in kilometers.
 */
reachKm: number,
/**
 * By how much both of these are more than by its people and its rank alone, and what that is made of.
 */
range: TownRange | null,
/**
 * What the next rank brings. `None` at rank 4.
 */
next: SkellyNetRankGain | null, };
export type SkellyNetNearMissView = { villageId: string,
/**
 * The village where that town is online, and its place on the map where its square is not cleared yet.
 */
otherId: string, otherName: string,
/**
 * So many kilometers are missing.
 */
shortKm: number,
/**
 * The lowest rank of this hub that reaches it, if one does.
 */
rankThatReaches: number | null, };
export type SkellyNetEdgeView = { id: string, villageA: string, villageB: string,
/**
 * `"road"`, `"border"`, `"bridge"`, or `"cable"`.
 */
kind: string, distanceKm: number,
/**
 * True when a smaller village feeds a larger regional hub (rendered as capillary road at close zoom).
 */
feeder: boolean, cableKind: string | null, };
export type SkellyNetClusterView = { id: string, label: string, villageIds: Array<string>, languages: Array<string>, hasBorder: boolean, };
export type SkellyNetCableOfferView = { villageA: string, villageAName: string, villageB: string, villageBName: string, cableKind: string, distanceKm: number, costCoins: number, requiredRank: number, eligible: boolean, };
export type SkellyNetSnapshot = { heartbeatLevel: number, heartbeatUpgradeCost: number, activeVillageId: string | null, componentCount: number, nodes: Array<SkellyNetNodeView>, edges: Array<SkellyNetEdgeView>, clusters: Array<SkellyNetClusterView>, cableOffers: Array<SkellyNetCableOfferView>,
/**
 * At most one for each hub.
 */
nearestMiss: Array<SkellyNetNearMissView>, };
export type BoardSnapshot = { sessionId: string, unlocked: boolean, tier: number, coins: number, paidRefreshesRemaining: number, paidRefreshCost: number, learnerPostsRemaining: number, wavePending: boolean, lastSeenAt: string, unreadCount: number, threads: Array<BoardThreadView>, authorProfiles: Array<BoardAuthorProfileView>, translators: Array<BoardTranslatorView>, hireable: Array<BoardCandidateView>, clues: Array<BoardPairClue>, bridges: Array<BoardBridgeEdge>, languages: Array<BoardLanguageOption>, network: SkellyNetSnapshot, };
export type TriggerBoardWaveInput = { paid: boolean, };
export type CreateBoardPostInput = { languageId: string, varietyId: string, body: string, };
export type ReplyToBoardThreadInput = { threadId: string, parentReplyId: string | null, body: string, };
export type ToggleBoardVoteInput = {
/**
 * `"thread"` or `"reply"`.
 */
targetKind: string, targetId: string, };
export type MediateBoardThreadInput = { threadId: string, targetLanguageId: string, targetVarietyId: string, body: string, };
export type BoardNpcInput = { npcId: string, };
export type SkellyNetNodeInput = { villageId: string, };
export type SkellyNetCableInput = { villageA: string, villageB: string, };
export type BoardPostResult = { snapshot: BoardSnapshot, threadId: string, coinsAwarded: number, };
export type BoardReplyResult = { snapshot: BoardSnapshot, replyId: string, coinsAwarded: number, };
export type ToggleBoardVoteResult = { snapshot: BoardSnapshot, upvoted: boolean, score: number, coinsAwarded: number, };
export type BoardMediationResult = { accepted: boolean, quality: string, hint: string | null, coinsAwarded: number, snapshot: BoardSnapshot, };
export type LanguageTotals = { target: string, name: string, nativeName: string, languageTag: string | null, xp: number, conversations: number, partnerUnderstood: number, revisionsSent: number, practiceAttempts: number, explorations: number, bot: number, };
export type EffortActivity = { dimension: EffortDimension, total: number, lastSevenDays: number, activeDays: number, firstAt: string, lastAt: string, };
export type EffortHistoryEntry = { id: string, dimension: EffortDimension, createdAt: string,
/**
 * Current retained source text, never another persisted copy.
 */
sourceText: string | null, };
export type EffortReport = { target: string, activity: Array<EffortActivity>, entries: Array<EffortHistoryEntry>, next: string | null, };
export type LearnerState = { learnerId: string, languageId: string, asOfSecs: number, configHash: string, constructRegistryHash: string, estimatorHash: string, estimatorVersion: number, calibration: string, choices: unknown, observations: unknown[], constructs: Array<ConstructState>, };
export type ConstructState = { constructId: string, varietyId: string, rating: number, uncertainty: number, lastSeen: number, halfLifeDays: number, n: number, independentN: number, effectiveN: number, recall: number, dueAt: number, due: boolean, insufficientEvidence: boolean, evidenceAttemptIds: Array<string>, };
export type ConnectionRoute = "hosted" | "custom";
export type SurfacePalette = "cool" | "warm";
export type MotionPreference = "system" | "full" | "reduced";
export type AppearancePreferences = { palette: SurfacePalette, motion: MotionPreference, };
export type ExecutionMode = "automatic" | "on_demand";
export type ExecutionPreferences = { assessment: ExecutionMode, replyBrief: ExecutionMode, reading: ExecutionMode, };
export type MessageHelp = "assessment" | "coaching" | "reply_brief" | "translation" | "word_gloss";
export type AccessSettings = { credentialPreviews?: { [key in string]: string }, customUrlIsUnsavedDefault: boolean, revision: number, customKeyConfigured: boolean, custom: CustomEndpoint, };
export type ProviderCredentialCheck = { diagnostics?: unknown, provider: string, state: string, status: number | null, durationMs: number, };
export type AccessCheck = { providers: Array<ProviderCredentialCheck>, };
export type CustomEndpoint = { baseUrl: string, bearerAuth: boolean, };
export type HostedAccount = { email: string, name: string, usedUsd: number, limitUsd: number, remainingUsd: number, tokensToday: number, requestsToday: number, estimatedRequestsRemaining: number, estimatedTokensRemaining: number, customLimit: boolean, resets: string, };
export type UsageSummary = { id: string, label: string, conversations: number, learnerMessages: number, personaMessages: number, attempts: number, inputTokens: number, outputTokens: number, unknownUsage: number, };
export type ProfileSnapshot = { revision: number, global: UsageSummary, languages: Array<UsageSummary>, personas: Array<UsageSummary>, };
export type AudioModelSettings = { model: string, };
export type AudioSettings = { transcription: AudioModelSettings, speech: AudioModelSettings, };
export type AssessmentAdapter = "jev_choice" | "chat_model";
export type ConnectionConfig = { assessmentAdapter: AssessmentAdapter, route: ConnectionRoute, signedIn: boolean, email: string, revision: number, configured: boolean, standardModel: string, fastModel: string, audio: AudioSettings, paused: boolean, };
export type TurnControl = "pause" | "resume" | "step" | "cancel" | "retry";
export type GlossSegmentKind = "gloss" | "literal" | "unresolved";
export type GlossCoverage = "complete" | "partial";
export type GlossSegment = { start: number, end: number, kind: GlossSegmentKind, gloss: string | null, romanization?: string, pronunciation?: string, };
export type WordGlossView = { sourceMessageId: string, targetLanguageId: string, explanationLanguageId: string, formatVersion: string, templateVersion: string, boundaryPolicy: string, operationId: string, attemptId: string, coverage: GlossCoverage, segments: Array<GlossSegment>, };
export type DiagnosticCommand = "workflow_control" | "start_drill_session" | "end_drill_session" | "enter_drill_visit" | "leave_drill_visit" | "get_drill_storage" | "set_drill_storage" | "conversation_drill_candidates" | "begin_drill_preview" | "cancel_drill_preview" | "preview_drill_items" | "accept_drill_items" | "discard_drill_preview" | "create_drill_item" | "get_practice_sets" | "preview_practice_set" | "accept_practice_phrases" | "get_drill_items" | "get_last_drill_item" | "drill_attempts" | "delete_drill_item" | "delete_drill_attempt" | "clear_drill_attempts" | "get_drill_attempt_audio" | "inspect_drill_audio" | "begin_reading" | "run_reading" | "get_skill_guide" | "get_cached_reading_audio" | "cancel_reading" | "get_reading_activity" | "get_saved_gloss_sources" | "get_update_channel" | "latest_github_release" | "read_speech_audio" | "inspect_message_speech" | "get_inference_cache_settings" | "save_inference_cache_settings" | "record_frontend_diagnostic" | "share_diagnostic_logs" | "save_diagnostic_logs" | "list_microphones" | "get_microphone" | "save_microphone" | "microphone_test_start" | "microphone_test_samples" | "microphone_test_stop" | "mic_start" | "mic_listen_start" | "mic_listen_push" | "mic_listen_status" | "mic_listen_spectrogram" | "mic_listen_stop" | "mic_listen_discard" | "mic_listen_tune" | "mic_wave" | "mic_spectrogram" | "mic_push" | "mic_cancel" | "mic_transcribe" | "mic_retry_transcription" | "inspect_take" | "factory_reset" | "export_workspace" | "list_saves" | "create_save" | "switch_save" | "rename_save" | "delete_save" | "save_to_file" | "look_into_file" | "add_save_from_file" | "get_sync_status" | "connect_google_drive" | "enable_drive_sync" | "sync_now" | "disable_drive_sync" | "get_startup_state" | "retry_credential_cleanup" | "get_snapshot" | "preferred_languages" | "preview_conversation_prompt" | "inspect_language" | "execute_command" | "get_access_settings" | "save_access_settings" | "check_access" | "local_server_available" | "connect_local_server" | "open_local_admin" | "get_connection" | "save_models" | "watch_conversation" | "begin_persona_generation" | "run_persona_generation" | "cancel_persona_generation" | "hosted_sign_in" | "hosted_account" | "hosted_diagnostics" | "hosted_sign_out" | "cancel_sign_in" | "select_route" | "get_profile" | "get_skill_evidence" | "get_learner_profile" | "claim_reward_events" | "initialize_skill_level_events" | "claim_skill_level_events" | "get_effort_progress" | "refresh_streaks" | "record_bot_inspection" | "get_effort_report" | "claim_effort_awards" | "export_learner_state" | "save_learner_state" | "view_conversation_yaml" | "save_conversation_yaml" | "get_reward_settings" | "get_playback_rate" | "save_playback_rate" | "save_reward_settings" | "save_skill_profile" | "get_language_totals" | "open_ai_window" | "get_practice_view" | "set_practice_view" | "list_turn_history" | "read_graph_history" | "read_native_graph_attempt" | "read_original_content" | "list_original_content" | "recording_original_content" | "list_native_workspace_runs" | "read_native_run_history" | "read_native_workspace_graph" | "ai_window_state" | "dock_ai_window" | "set_ai_view_selection" | "get_ai_view_selection" | "get_cloud_picture" | "get_lightning_picture" | "get_world_catalog" | "get_world_snapshot" | "enter_place" | "plant_flag" | "set_ring_pace" | "get_held_land" | "get_pace" | "steer_pace" | "build_on_lot" | "get_gym" | "start_gym_round" | "lift_gym_line" | "peek_gym_line" | "leave_out_gym_line" | "finish_gym_round" | "add_gym_equipment" | "get_gym_picks" | "start_gym_bout" | "throw_gym_combo" | "land_gym_combo" | "hit_gym_word" | "finish_gym_bout" | "get_gym_line_voice" | "get_cafe" | "start_cafe_shift" | "serve_cafe_guest" | "say_cafe_order" | "finish_cafe_shift" | "get_garden" | "start_garden_round" | "note_garden_call" | "hear_garden_word" | "water_garden_plant" | "finish_garden_round" | "pick_garden_flower" | "leave_out_garden_plant" | "drop_garden_seed" | "get_square" | "prepare_square_round" | "begin_square_round" | "pick_square_person" | "finish_square_round" | "set_active_village" | "purchase_shop_item" | "upgrade_building" | "open_npc_conversation" | "get_atlas_snapshot" | "get_board_snapshot" | "trigger_board_wave" | "create_board_post" | "mediate_board_thread" | "translator_mediate_thread" | "claim_board_gift" | "hire_board_translator" | "upgrade_board_moderator" | "reply_to_board_thread" | "delete_board_thread" | "delete_board_reply" | "toggle_board_vote" | "mark_board_seen" | "get_skellynet_snapshot" | "upgrade_skellynet_node" | "lay_skellynet_cable" | "upgrade_skellynet_heartbeat" | "get_storage_report" | "delete_update_copies" | "get_turn_timings" | "note_screen_moments" | "get_busy_report";
export type RewardSettings = { revision: number, fastMode: boolean, effectsEnabled: boolean, rewardSounds: string, masterVolume: number, voiceVolume: number, effectsVolume: number, };
export type MicrophoneSource = "native" | "browser";
export type MicrophoneDevice = { id: string, label: string, isDefault: boolean, channels: number | null, sampleRate: number | null, unavailable: string | null, };
export type MicrophoneList = { source: MicrophoneSource, devices: Array<MicrophoneDevice>, };
export type AnswerWay = "said" | "typed" | "built" | "picked";
export type LookedUp = {
/**
 * Different words whose card was opened to be read.
 */
words: number,
/**
 * All of it was read translated.
 */
translation: boolean,
/**
 * Total interactive lexical units in that villager message (script-independent denominator).
 */
units?: number,
/**
 * True when the learner explicitly toggled all inline word glosses on that message.
 */
allWords?: boolean, };
export type InputEvidence = { recording_ids?: Array<string>, modality: string, suggestion: boolean, scaffold: boolean, revision: boolean,
/**
 * Not known of messages from before there was more than one way.
 */
way?: AnswerWay,
/**
 * How many lines were picked before this one that did not answer anything. Nothing where it was not picked
 * among such lines.
 */
missed?: number, looked_up?: LookedUp, };
export type Outcome = "demonstrated" | "partial" | "not_demonstrated" | "not_observed" | "uncertain";
export type RevisionSuffixCount = { turnId: string, exchangeCount: number, coachTurnCount: number, };
export type MeaningLevel = "full" | "partial" | "none";
export type ErrorOp = "missing" | "replace" | "unnecessary";
export type ErrorSource = "transfer" | "developmental" | "slip" | "unknown";
export type ErrorTag = { op: ErrorOp, category: string, source: ErrorSource, blocks_meaning: boolean, target_hypothesis: string, hint: string, elicitation: string, metalinguistic: string, };
export type ObservedItem = { construct: string, quote: string, outcome: Outcome, error: ErrorTag | null, rationale: string, };
export type CoachObservation = { meaning_recovered: MeaningLevel, items: Array<ObservedItem>, };
export type ObservedItemSummary = { construct: string, quote: string, outcome: Outcome, rationale: string, };
export type CoachObservationView = {
/**
 * Correctable source spans, independent of skill evidence and disclosure.
 */
issues: Array<CoachIssue>, corrections: Array<Correction>, notes: Array<string>, meaningRecovered: MeaningLevel, items: Array<ObservedItemSummary>, candidatesSent: number, itemsReturned: number, };
export type CoachIssue = { quote: string, severity: CoachIssueSeverity, };
export type CoachIssueSeverity = "error" | "partial";
export type CoachMove = "partner_clarify" | "hint" | "elicit" | "metalinguistic" | "explicit";
export type Correction = { construct: string, quote: string, move: CoachMove, text: string, explanation?: string, };
export type CoachDecision = { exposedMove: CoachMove | null, shown: Correction | null, retryInvited: boolean, alsoNoticed: Array<ObservedItemSummary>, keptGoing: boolean, };
export type CoachControl = "open_card" | "show_answer" | "keep_going";
export type PartnerReaction = { kind: ReactionKind, answer: ChoiceAssessment, };
export type ReactionKind = "understood" | "confused";
export type Opening = { "kind": "learner" } | { "kind": "partner" };
export type TopicCard = { id: string,
/**
 * Decorative; the labels carry the meaning.
 */
glyph: string,
/**
 * The scene name in the conversation's target language.
 */
target: string,
/**
 * The target name transliterated, when the conversation's variety resolves
 * to a romanization scheme. `None` for Latin-script languages.
 */
romanized: string | null,
/**
 * The same scene name in the conversation's explanation language. Equal to
 * `target` when the two languages match; the surface decides whether to
 * draw it twice.
 */
translation: string, };
export type SavedTopic = { id: string, text: string, };
export type TimeReference = "any" | "past" | "future";
export type RecommendationMode = "explore" | "continuePracticing" | "coachChoice";
export type TopicChoice = { "kind": "skill", skillId: string, subskillId: string | null, } | { "kind": "builtin", id: string, } | { "kind": "coach", mode: RecommendationMode, } | { "kind": "custom", text: string, };
export type ConversationDirection = { topic: TopicChoice | null, timeReference: TimeReference, usePersonaDetails: boolean, };
export type ConversationStartConfig = {
/**
 * The learner applied the prompt editor before starting this conversation.
 */
promptEditor?: boolean, difficulty: Difficulty, varietyId: string, direction: ConversationDirection, };
export type PromptPreview = { coachFocus: CoachFocusPreview | null, configuration: ConversationStartConfig, yaml: string, systemPrompt: string, difficultyPrompts: Array<[Difficulty, string]>, };
export type CoachFocusPreview = { skillId: string, name: string, mode: RecommendationMode, experience: number, effort: number, };
export type SuggestedReply = { text: string, segments: Array<GlossSegment>, };
export type ConversationFeedback = { grammar: number | null, conversation: number | null, answers: { [key in string]: ChoiceAssessment }, };
export type ChoiceAssessment = { choice: string, probabilities: { [key in string]: number }, confidence: number, };
export type AssistedReply = { text: string, translation: string, romanization: string, pronunciation: string, };
export type ReplyAssistance = { replies: Array<AssistedReply>, frames: Array<string>, starters: Array<string>, };
export type ReplyBrief = { explanation: string, };
export type ReplyHelpKind = "brief" | "grammar" | "replies";
export type ReadingScope = { language: string, variety: string | null, explanation: string, explanationVariety: string | null, };
export type ReplyExplanation = { quote: string, title: string, body: string, example: string, contrast: string, };
export type ReplyExplanations = { cards: Array<ReplyExplanation>, };
export type AnswerLines = "pick" | "build";
export type LineToPick = { text: string,
/**
 * The same in Latin letters, where the language is written in others.
 */
romanized: string | null, meaning: string,
/**
 * It answers what has just been said.
 */
answers: boolean,
/**
 * Which question it answers instead, for one that does not.
 */
instead: string | null, };
export type LinesToPick = { lines: Array<LineToPick>, };
export type WordKind = "doing" | "thing" | "quality" | "small" | "phrase";
export type WordForm = { text: string,
/**
 * The same in Latin letters, where the language is written in others.
 */
romanized: string | null, meaning: string, };
export type WordForms = { now: Array<WordForm>,
/**
 * Of a verb, for what is over and for what is still to come.
 */
before: Array<WordForm>, later: Array<WordForm>, };
export type WordToBuild = { kind: WordKind, text: string, romanized: string | null, meaning: string,
/**
 * It never stands by itself, and is written as one with the word after it.
 */
joined: boolean,
/**
 * Not there yet, as long as this is empty.
 */
forms: WordForms | null, };
export type LineMarks = { says: string, asks: string, pause: string, };
export type LineIdea = { text: string, meaning: string, };
export type WordsToBuild = {
/**
 * The language puts spaces between its words.
 */
spaced: boolean, marks: LineMarks, ideas: Array<LineIdea>, words: Array<WordToBuild>, };
export type ChatMessage = { assessmentState?: string, assessmentError?: string, guideContext?: unknown, feedbackContext?: string, conversationFeedback?: ConversationFeedback, replyBrief?: ReplyBrief, briefState?: string, briefError?: string, readingScope?: ReadingScope, replyAssistance?: ReplyAssistance, replyExplanations?: ReplyExplanations, explanationsState?: string, explanationsError?: string, reaction?: PartnerReaction, reactionError?: string, coachDecision: CoachDecision | null, turnId: string, replacesTurnId: string | null, replacedBy: string | null, feedback?: CoachObservationView, feedbackState?: string, feedbackError?: string, suggestedReplies?: Array<SuggestedReply>, suggestionsState?: string, suggestionsError?: string,
/**
 * How the learner made it, where that is on record.
 */
way?: AnswerWay,
/**
 * For somebody who picks their answers, and for somebody who builds them.
 */
linesToPick?: LinesToPick, linesToPickState?: string, linesToPickError?: string, wordsToBuild?: WordsToBuild, wordsToBuildState?: string, wordsToBuildError?: string,
/**
 * The forms of these words, which come after them.
 */
wordFormsState?: string, wordFormsError?: string, wordGloss: WordGlossView | null, glossState: string | null, glossError: string | null, glossOperationId: string | null, translationState: string | null, translation: string | null, id: string, sequence: number, role: string, text: string, createdAt: string,
/**
 * True when this turn arrived from another device without its AI execution records.
 */
received?: boolean, };
export type SpeechRequestView = { sourceMessageId: string, id: string, state: string, };
export type TurnView = { recordingIds?: Array<string>,
/**
 * Structural product-field associations, not value/attempt provenance.
 */
nativeSurfaces?: { [key in string]: Array<string> }, awardSources?: Array<string>, nativeResponse?: unknown, channel?: string, nativePreview?: import('./graph-contracts').AttemptPreview, nativeGraph?: import('./graph-contracts').InspectionSnapshot, nativeExecutionAvailable?: boolean, replacesTurnId: string | null, replacedBy: string | null, route: ConnectionRoute, id: string, state: string, paused: boolean, hold: AppError | null, speech?: SpeechRequestView, };
export type TurnHistoryPage = { turns: Array<TurnView>, hasOlder: boolean, };
export type RecordedMessage = { role: string, content: string, };
export type AiViewSelection = { conversationId: string | null, turnId: string | null, operationKind: string | null, elsewhere?: AiElsewhereSelection, revision?: AiRevisionSelection, };
export type AiElsewhereSelection = { "kind": "workspace", entry: NativeRunEntry, } | { "kind": "transcription", id: string, };
export type AiRevisionSelection = { "kind": "live" } | { "kind": "structure" } | { "kind": "revision", revision: string, };
export type NativeAttemptInspection = { engine: string, run: string, artifact: string, revision: string, node: string, attempt: string, execution: string, owner: string, evidence: unknown, retainedText: string | null, inputs: unknown, outcome: unknown, };
export type ContentRecord = { id: string, kind: string, mediaType: string, state: string, availability: string, byteCount: number, digest: string | null, credentialsRemoved: boolean, };
export type ContentPayload = { record: ContentRecord, text: string | null, base64: string | null, };
export type NativeRunEntry = { engine: string, run: string, artifact: string, kind: string, };
export type NativeRunPage = { runs: Array<NativeRunEntry>, before: string | null, };
export type AiWindowState = { supported: boolean, open: boolean, };
export type ConversationSnapshot = {
/**
 * Ephemeral display identity, scoped by session, conversation and page.
 * Navigation may advance revision while retaining identical display fields.
 */
contentRevision: string, phraseSeed?: string, topicChoices: Array<TopicCard>,
/**
 * The greeting the start surface offers as a first thing to say, resolved
 * for this conversation's target language and variety.
 */
starterGreeting: StarterGreeting, opening: Opening | null, revisionSuffixCounts: Array<RevisionSuffixCount>, transcriptionAttempts: Array<TranscriptionAttempt>, coachMessages: Array<ChatMessage>, conversationId: string, sessionId: string, revision: number, messages: Array<ChatMessage>, turns: Array<TurnView>, connection: ConnectionConfig, hasOlder: boolean, };
export type Difficulty = "absolute_zero" | "beginner" | "intermediate" | "advanced" | "fluent";
export type HelpAmount = "minimal" | "balanced" | "generous";
export type CoachProactivity = "on_request" | "occasional" | "frequent";
export type PracticeSettings = { difficulty: Difficulty, direction: ConversationDirection, explanationLanguage: string, varietyId: string, explanationVarietyId: string, composingHelp: HelpAmount, coachProactivity: CoachProactivity, translation: boolean, pronunciation: boolean, romanization: boolean, autoSend: boolean, readAloud: boolean, speechVoice: string, };
export type SpeechUnavailableReason = "notRequested" | "cancelled" | "failed" | "unknownOutcome" | "expired";
export type SpeechAudioState = { "status": "streaming", operationId: string, messageId: string, executionId: string, sampleOffset: number, audioBase64: string, alignment: SpeechAlignment | null, delivery: SoundDelivery | null, } | { "status": "pending", operationId: string, messageId: string, } | { "status": "ready", operationId: string, attemptId: string, messageId: string, mime: string, audioBase64: string, alignment: SpeechAlignment | null, } | { "status": "unavailable", operationId: string, messageId: string, reason: SpeechUnavailableReason, message: string, attemptId: string | null, diagnostics: unknown, };
export type OnboardingStatus = "not_started" | "in_progress" | "skipped" | "completed";
export type PracticeView = "chat" | "drill";
export type Preferences = { execution: ExecutionPreferences, practiceView?: PracticeView, theme: Theme, appearance: AppearancePreferences, explanationLanguage: string, explanationVarietyId: string, interfaceLocale: string, targetVarieties: { [key in string]: string }, scriptScales?: { [key in string]: number }, voiceSpeeds?: { [key in string]: number }, pacing?: PacingPreferences, myLanguages: Array<string>, textSize: number, textSpacing: number, highContrast: boolean, onboarding: OnboardingStatus, onboardingRequired: boolean, onboardingLanguage: string | null, onboardingHelp: boolean, };
export type Learner = { id: string, name: string, revision: number, preferences: Preferences, };
export type LanguageProfile = { id: string, learnerId: string, languageId: string, };
export type PersonaDetails = { name: string,
/**
 * The name in Latin letters, present exactly when the persona's language has
 * a romanization system.
 */
romanizedName: string | null,
/**
 * Left blank until someone chooses one.
 */
age: number | null, location: string, occupation: string, background: string, currentSituation: string, interests: Array<string>, opinions: Array<string>, interestingFacts: Array<string>, favoriteBooks: Array<string>, favoriteMovies: Array<string>, manner: string, quirks: Array<string>, vibe: Array<string>, };
export type Persona = { id: string, learnerId: string, languageId: string, revision: number, details: PersonaDetails, };
export type Contact = { id: string, learnerId: string, personaId: string, archived: boolean, revision: number, };
export type Conversation = { id: string, contactId: string, languageId: string, title: string, archived: boolean, revision: number, settingsRevision: number, settings: PracticeSettings, createdAt: string, lastUsed: number, };
export type Variety = { transcriptionLanguage: string | null, direction: string, fontScale: number, romanization: string | null, id: string, name: string, description: string, };
export type Language = {
/**
 * What works in it, and how far that carries.
 */
support: LanguageSupport, transcriptionLanguage: string | null, languageTag: string | null, fontScale: number, direction: string, romanization: string | null, id: string, name: string, nativeName: string, varieties: Array<Variety>, defaultVariety: string,
/**
 * The authored greeting, at this language's default variety. Carried on the
 * catalog so choosing a language can show what saying it sounds like.
 */
greeting: StarterGreeting,
/**
 * Who the learner meets first in this language. Enough of the bundled
 * starter persona to introduce them, not the whole profile.
 */
partner: LanguagePartner, };
export type LanguageInspection = { guides: Array<GuideInspection>, fingerprint: string, language: Language, varietyId: string, review: string, family: string, values: Array<ContentValue>, rules: Array<ContentRule>, schemes: Array<SchemeInspection>, sources: Array<ContentSource>, partner: PersonaDetails, schemaJson: string, resolvedJson: string, learningJson: string, conversationJson: string, };
export type GuideInspection = { guide: TeachingGuide, fingerprint: string,
/**
 * The UI and later assessment projection compose this supplement with the core.
 */
selectedVariety: string | null, source: string, explanationName: string, explanationTag: string | null, explanationDirection: string, };
export type TeachingGuide = { id: string, target: { "kind": "script", script: string, } | { "kind": "reading", language: string, } | { "kind": "skill", language: string, skill: string, }, explanation_language: string, title: string, summary: string, sections: Array<GuideSection>, examples: Array<GuideExample>,
/**
 * Compact authored guidance; not automatically added to existing prompts.
 */
guidance: string, shared_guides: Array<string>, variants: Array<GuideVariant>, sources: Array<string>, review: "needs_review" | "reviewed", origin: "human" | "ai" | "mixed", authorship: string, };
export type GuideSection = { title: string, text: string, };
export type GuideExample = { text: string, meaning: string, note: string, };
export type GuideVariant = { variety: string, summary: string, sections: Array<GuideSection>, examples: Array<GuideExample>, guidance: string, sources: Array<string>, review: "needs_review" | "reviewed", origin: "human" | "ai" | "mixed", authorship: string, };
export type ContentSource = { path: string, yaml: string, };
export type ContentRule = { scope: string, text: string, source: string, };
export type ContentValue = { field: string, value: string, source: string, };
export type SchemeInspection = { id: string, label: string, instructions: string, examples: Array<[string, string]>, sources: Array<string>, review: string, source: string, selected: boolean, usedBy: Array<string>, };
export type Snapshot = { sessionId: string, revision: number, learner: Learner, languages: Array<Language>, languageProfiles: Array<LanguageProfile>, personas: Array<Persona>, contacts: Array<Contact>, conversations: Array<Conversation>, savedTopics: Array<SavedTopic>, };
export type StartupState = {
/**
 * Set when the workspace could not be opened, so the shell cannot mount.
 */
refusal: AppError | null,
/**
 * Set when directories a previous reset recorded still could not be cleared.
 * The app is usable; that leftover data is not cleared.
 */
cleanup: AppError | null, credentialCleanup: AppError | null, };
export type Action = { "kind": "askGuideCoach", conversationId: string, text: string, guide: GuideReference, focus?: { "kind": "subskill", subskillId: string, } | { "kind": "example", index: number, }, expectedRevision: number, } | { "kind": "startGuideConversation", sourceConversationId: string, guide: GuideReference, example: number, phrase?: string, expectedRevision: number, } | { "kind": "startSkillConversation", sourceConversationId: string, language: string, variety: string, skillId: string, subskillId: string | null, expectedRevision: number, } | { "kind": "startPhraseConversation", sourceMessageId: string, phrase: string, contactId: string, expectedRevision: number, } | { "kind": "startConversation", conversationId: string, configuration: ConversationStartConfig, message: string | null, input: InputEvidence | null, expectedRevision: number, } | { "kind": "updateConversationPrompt", conversationId: string, configuration: ConversationStartConfig, additions: Array<string>, deletions: Array<string>, expectedRevision: number, expectedSettingsRevision: number, } | { "kind": "saveTopics", additions: Array<string>, deletions: Array<string>, expectedRevision: number, } | { "kind": "coachControl", turnId: string, control: CoachControl, } | { "kind": "reviseTurn", conversationId: string, turnId: string, text: string, input: InputEvidence, expectedRevision: number, } | { "kind": "askCoach", conversationId: string, text: string, expectedRevision: number, } | { "kind": "startChat", languageId: string, } | { "kind": "sendMessage", input: InputEvidence, conversationId: string, text: string, expectedRevision: number, } | { "kind": "requestMessageSpeech", messageId: string, regenerate?: boolean, } | { "kind": "cancelMessageSpeech", operationId: string, } | { "kind": "requestSuggestions", messageId: string, } | { "kind": "requestMessageHelp", messageId: string, help: MessageHelp, retry: boolean, } | { "kind": "requestExplanations", messageId: string, } | { "kind": "requestAnswerLines", messageId: string, lines: AnswerLines, again: boolean, } | { "kind": "reassessFeedback", turnId: string, note: string, } | { "kind": "retryReplyHelp", messageId: string, helpKind: ReplyHelpKind, } | { "kind": "retryGloss", operationId: string, } | { "kind": "controlTurn", turnId: string, control: TurnControl, } | { "kind": "setPaused", paused: boolean, } | { "kind": "createContact", languageId: string, details: PersonaDetails, } | { "kind": "updatePersona", personaId: string, expectedRevision: number, details: PersonaDetails, } | { "kind": "setContactArchived", contactId: string, expectedRevision: number, archived: boolean, } | { "kind": "deleteContact", contactId: string, expectedRevision: number, } | { "kind": "createConversation", contactId: string, title: string, } | { "kind": "openConversation", conversationId: string, } | { "kind": "updateConversation", conversationId: string, expectedRevision: number, title: string, archived: boolean, } | { "kind": "updateSettings", conversationId: string, expectedRevision: number, settings: PracticeSettings, } | { "kind": "deleteConversation", conversationId: string, expectedRevision: number, } | { "kind": "updateLearner", expectedRevision: number, name: string, preferences: Preferences, };
export type Command = { sessionId: string, actionId: string, action: Action, };
export type Receipt = { actionId: string, entityId: string, revision: number, };
export type ErrorCode = "validation" | "conflict" | "not_found" | "session_expired" | "storage" | "provider" | "admission_held" | "pending_turn" | "config_load" | "unknown_outcome" | "credential" | "internal";
export type Refusal = { reason: RefusalReason, serviceWide: boolean, retryAt: number | null, requestId: string | null, };
export type StarterGreeting = { text: string, romanized: string | null, };
export type LanguagePartner = { name: string, romanizedName: string | null, vibe: Array<string>, };
export type SupportLevel = "full" | "partial" | "text" | "unsupported";
export type Writing = "listed" | "taught" | "unknown";
export type HeardFigure = {
/**
 * Whoever measured it, by the name that the interface has a page for.
 */
by: string,
/**
 * How many of 100 words came out wrong.
 */
wrong: number,
/**
 * Measured by somebody else than whoever makes the service.
 */
independent: boolean,
/**
 * The upper end of a class.
 */
atMost: boolean,
/**
 * Characters were counted, not words.
 */
characters: boolean, };
export type Hearing = "well" | "poorly" | "unrated" | "no";
export type LanguageSupport = { level: SupportLevel, hears: Hearing,
/**
 * The model that is asked to hear it.
 */
hearsWith: string | null,
/**
 * How well that one does: somebody else's figure, then its maker's, as far as there are any. The first one counts.
 */
heard: Array<HeardFigure>,
/**
 * The model that speaks it.
 */
speaksWith: string | null, writes: Writing, };
export type TranscriptionAttempt = { diagnostics?: unknown, id: string, route: ConnectionRoute, model: string, state: string, startedAt: string, finishedAt: string | null, error: string | null, };
export type TranscriptionInspectionResult = { text: string, inspection: AudioInspection, audioBase64: string, diagnostics: unknown | null, };
export type UnderstoodTake = { recordingId: string, owner: RecordingOwner, text: string, };
export type AudioInspection = { recordingId: string, owner: RecordingOwner, duration: number, sampleRate: number, waveform: InspectionWaveform, spectrogram: InspectionSpectrogram, activity: InspectionActivity, wordTiming: InspectionWordTiming, };
export type RecordingOwner = { "kind": "conversation", "id": string } | { "kind": "drillItem", "id": string } | { "kind": "coach", "id": string };
export type ConversationDrillInput = { scope: ReadingScope, cursor: string | null, limit: number, };
export type ConversationDrillPage = { preview: DrillGenerationPreview, nextCursor: string | null, };
export type DrillLength = "word" | "shortPhrase" | "sentence" | "severalSentences";
export type DrillGenerationInput = { skillTarget?: DrillSkillTarget, language: string, variety: string | null, explanation: string, explanationVariety: string | null, topic: string | null, count: number, difficulty: Difficulty, length: DrillLength, };
export type DrillSkillTarget = { "kind": "skill", skillId: string, } | { "kind": "coach", mode: RecommendationMode, };
export type DrillSkillFocus = { skill: SkillPrompt, recommendation: Recommendation | null, };
export type SkillPrompt = { id: string, name: string, overview: string, boundary: string, language_guidance: string, };
export type Candidate = { skillId: string, experience: number, effort: number, };
export type Recommendation = { policy: string, requested: RecommendationMode, selected: RecommendationMode, skill: Candidate, eligibleSkills: number, };
export type DrillSource = { "kind": "own" } | { "kind": "bundled", set: PracticeSet, contentHash: string, } | { "kind": "generated", skillFocus?: DrillSkillFocus, requestId: string, candidateId: string, topic: string | null, difficulty: Difficulty, length: DrillLength, } | { "kind": "conversation", sourceRef: DrillConversationRef, revision: string, };
export type DrillConversationRef = { conversationId: string, messageId: string, turnId: string, role: string, startByte: number, endByte: number, };
export type DrillReportedLabels = { difficulty: string | null, tags: Array<string>, };
export type DrillVerifiedProperties = { scopeMatchesRequest: boolean, lengthOk: boolean, nonEmpty: boolean, duplicate: boolean, };
export type DrillCandidate = { candidateId: string, text: string, translation: string | null, reported: DrillReportedLabels, verified: DrillVerifiedProperties, source: DrillSource, };
export type DrillShortfall = { requested: number, produced: number, reason: string, };
export type DrillGenerationPreview = { requested: DrillGenerationInput | null, requestId: string, candidates: Array<DrillCandidate>, shortfall: DrillShortfall | null, receiptId: string | null, };
export type DrillItemInput = { text: string, language: string, variety: string | null, explanation: string, explanationVariety: string | null, };
export type PracticeSet = "absolute_zero" | "beginner" | "intermediate" | "advanced" | "social" | "idiomatic";
export type PracticeSetSummary = { set: PracticeSet, count: number, sample: string, };
export type DrillStorageView = { limitMb: number, recordingBytes: number, pendingRemovalBytes: number, };
export type DrillVisitView = { id: string, itemId: string, enteredAt: string, leftAt: string | null, attempts: bigint, exactMatches: bigint, };
export type DrillItemView = { source: DrillSource, id: string, text: string, language: string, variety: string, explanation: string, explanationVariety: string, createdAt: string, attemptCount: number, bestMatchRatio: number | null, lastAttemptAt: string | null, attempts: Array<DrillAttemptView>, };
export type DrillAttemptPage = { attempts: Array<DrillAttemptView>, nextCursor: string | null, };
export type DrillAttemptView = { id: string, sequence: bigint, visitId: string | null, transcript: string, comparison: DrillComparison, audioBytes: bigint | null, audioPrunedAt: string | null, transcriptionAttemptId: string | null, countedAsPractice: boolean, createdAt: string, };
export type DrillComparison = { policy: string, reliability?: DrillReliability, target: string, transcript: string, normalizations: Array<string>, normalizedTarget: string, normalizedTranscript: string, edits: number, referenceGraphemes: number, characterErrorRate: number | null, matchRatio: number | null, words: Array<WordComparison>, scriptNote: ScriptNote, };
export type DrillReliability = { policy: number, accepted: boolean, confidence: number | null, minimumConfidence: number, speechSeconds: number, noSpeechProbability: number | null, source: string, reason: string, };
export type WordComparison = { kind: WordOutcome, target: string | null, transcript: string | null, similarity: number | null, };
export type WordOutcome = "same" | "substituted" | "missing" | "extra";
export type ScriptNote = "matches" | "mismatch" | "unknown";
export type InspectionWaveform = { binSeconds: number, min: Array<number>, max: Array<number>, };
export type InspectionSpectrogram = { frameSeconds: number, frameStartSeconds: Array<number>, windowSeconds: number, fftSize: number, bands: Array<InspectionMelBand>, minFrequencyHz: number, maxFrequencyHz: number, measuredMaxFrequencyHz: number, melScale: string, normalization: string, dbReference: string, dbMin: number, dbMax: number, bins: Array<Array<number | null>>, };
export type InspectionMelBand = { lowHz: number, centerHz: number, highHz: number, };
export type InspectionActivity = { algorithm: string, noiseFloorDbfs: number, thresholdDbfs: number, regions: Array<InspectionRegion>, pauses: Array<InspectionPause>, limitations: Array<string>, };
export type InspectionRegion = { start: number, end: number, };
export type InspectionPause = { start: number, duration: number, };
export type InspectionWordTiming = { status: InspectionTimingStatus, reason: string | null, words: Array<InspectionWord>, unsupported: Array<InspectionUnsupportedWord>, };
export type InspectionWord = { index: number, word: string, providerStart: number, providerEnd: number, start: number, end: number, clipped: boolean, };
export type InspectionUnsupportedWord = { index: number, word: string, providerStart: number, providerEnd: number, reason: string, };
export type InspectionTimingStatus = "available" | "unavailable";
export type RefusalReason = "rate_limit" | "daily_limit" | "spending_paused" | "unknown";
export type ReadingAid = "word_gloss" | "speech" | "translation" | "explanations" | "completions";
export type ReadingInput = {
/**
 * Optional conversation attribution captured by the reading surface.
 */
conversationId?: string, referenceItem?: string, text: string, language: string, variety: string | null, explanation: string, explanationVariety: string | null, aid: ReadingAid,
/**
 * Whose voice says it, where somebody in a village does. Without one it is the app's own.
 */
voice?: string, };
export type ReadingResult = { gloss: WordGlossView | null, audioBase64: string | null, audioAlignment: SpeechAlignment | null, translation: string | null, explanations: ReplyExplanations | null, receipt: unknown, };
export type SkillGuideResult = { markdown: string, explanationLanguage: string, generated: boolean, context?: GuideContext, provenance: unknown, };
export type GuideReference = { language: string, variety: string, skillId: string, editionLanguage: string, fingerprint: string, };
export type GuideContext = { reference: GuideReference, subskills: Array<string>, examples: Array<string>, };
export type SpeechAudio = { audioBase64: string, alignment: SpeechAlignment | null, };
export type TranscriptionResult = { text: string, timing: TranscriptTiming | null, };
export type TranscriptTiming = { text: string, duration: number, words: Array<Word>, };
export type Word = { word: string, start: number, end: number, };
export type SpeechAlignment = { sourceText: string, original: CharacterAlignment | null, normalized: CharacterAlignment | null, };
export type SoundDelivery = { pieces: number, firstSamples: number, samples: number, sinceFirstMs: number, largestGapMs: number, usual: UsualDelivery | null, };
export type UsualDelivery = { samplesPerSecond: number, gapMs: number, };
export type CharacterAlignment = { characters: Array<string>, starts: Array<number>, ends: Array<number>, };
export type SavedGlossQuery = { scope: ReadingScope,
/**
 * Exact surfaces from the shared reading segmenter, including the passage.
 */
surfaces: Array<string>, };
export type SavedGlossSource = { sourceId: string, dictionary?: boolean, provenance?: SavedGlossProvenance, operationId: string | null, attemptId: string | null, scope: ReadingScope, text: string, segments: Array<GlossSegment>, };
export type SavedGlossProvenance = { packageId: string, version: string, sense: string, sources: Array<string>, review: string, };
export type CacheSettings = { capacityBytes: number, usedBytes: number, resultCount: number, };
export type AppError = { diagnostics?: unknown, code: ErrorCode, message: string, refusal: Refusal | null, };
export const PERSONA_LIMITS = { nameMax: 80, ageMin: 18, ageMax: 100, locationMax: 120, occupationMax: 120, backgroundMax: 2000, currentSituationMax: 600, mannerMax: 600, itemMax: 120, interestsMax: 12, opinionsMax: 12, factsMax: 12, booksMax: 8, moviesMax: 8, quirksMax: 8, vibeMin: 2, vibeMax: 4, briefMax: 200 } as const
export const SKILL_CATALOG_VERSION = 1646978996 as const
export const TEXT_SIZE = { default: 85, min: 75, max: 160, step: 5 } as const
export const DEFAULT_EXECUTION: ExecutionPreferences = {"assessment":"automatic","replyBrief":"on_demand","reading":"automatic"}
export const DEFAULT_APPEARANCE: AppearancePreferences = {"palette":"cool","motion":"system"}
export const DIFFICULTY_LEVELS: readonly Difficulty[] = ["absolute_zero","beginner","intermediate","advanced","fluent"] as const
export const DRILL_RECORDING_MAX_MB = 100000 as const
export const DRILL_LENGTHS: readonly DrillLength[] = ["word","shortPhrase","sentence","severalSentences"] as const
export const CONTINUOUS_RECORDING_POLICY: ContinuousRecordingPolicy = {"version":6,"pauseOptionsMs":[600,1000,1500,2000,2500],"defaultPauseMs":1000,"shortestPauseMs":300,"longestPauseMs":6000,"silenceTimeoutOptionsMs":[5000,10000,15000,30000,60000],"defaultSilenceTimeoutMs":10000,"minThresholdDb":-80.0,"maxThresholdDb":-10.0,"defaultThresholdDb":-45.0,"overTheRoomDb":12.0,"roomThresholdsDb":[-60.0,-32.0],"minTakeOptionsMs":[160,300,600,1000],"defaultMinTakeMs":300,"maxPendingTakes":3,"flowPendingTakes":8,"flowTakesAtOnce":3,"flowFailuresInARow":3,"maxTakeSeconds":30,"maxSessionSeconds":600,"maxTakes":100} as const
