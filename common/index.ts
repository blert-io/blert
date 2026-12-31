export { Npc, NpcId } from './npcs/npc-id';
export { getNpcDefinition, npcFriendlyName } from './npcs/npc-definitions';

export type { ApiKey, RecordedChallenge, User } from './user';
export { RecordingType } from './user';
export {
  type Player,
  type PlayerStats,
  type PlayerExperience,
  HiscoresRateLimitError,
  anonymousPlayerName,
  hiscoreLookup,
  isAnonymousPlayerName,
  isValidRsn,
  normalizeRsn,
} from './player';
export {
  SplitType,
  adjustSplitForMode,
  allSplitModes,
  generalizeSplit,
  splitName,
  splitToStage,
  RELEVANT_PB_SPLITS,
} from './split';

export type {
  Attack,
  BloatDownEvent,
  BloatHandsDropEvent,
  BloatHandsSplatEvent,
  BorkProperties,
  ColosseumDoomAppliedEvent,
  ColosseumReentryPoolsEvent,
  ColosseumSolDustEvent,
  ColosseumSolGrappleEvent,
  ColosseumSolPoolsEvent,
  ColosseumSolLasersEvent,
  ColosseumTotemHealEvent,
  Coords,
  Event,
  EventNpc,
  GuardianProperties,
  HandicapChoiceEvent,
  MaidenBloodSplatsEvent,
  MoiaProperties,
  MokhaiotlAttackStyleEvent,
  MokhaiotlLarvaLeakEvent,
  MokhaiotlObjectsEvent,
  MokhaiotlOrbEvent,
  MokhaiotlOrb,
  MokhaiotlProperties,
  NpcAttackAction,
  NpcAttackEvent,
  NpcDeathEvent,
  NpcEvent,
  NpcSpawnEvent,
  NpcUpdateEvent,
  NyloWaveSpawnEvent,
  NyloWaveStallEvent,
  OcellusProperties,
  Player as EventPlayer,
  PlayerAttackEvent,
  PlayerEvent,
  PlayerDeathEvent,
  PlayerSpellEvent,
  PlayerUpdateEvent,
  SmorksProperties,
  SoteMazeEvent,
  SoteMazePath,
  SoteMazePathEvent,
  Spell,
  TfaBorkBombEvent,
  TfaBorkCannonAutoEvent,
  TfaBorkDustEvent,
  TfaBorkNapalmEvent,
  TfaBorkSpeedupEvent,
  TfaBorkStunEvent,
  TfaEzekielBlastEvent,
  TfaEzekielDustEvent,
  TfaEzekielEnrageEvent,
  TfaEzekielLightningEvent,
  TfaEzekielSwordsEvent,
  TfaGuardianBrazierEvent,
  TfaGuardianDownEvent,
  TfaGuardianRocksEvent,
  TfaGuardianShroom,
  TfaGuardianShroomsEvent,
  TfaGuardianUpEvent,
  TfaMoiaChantEvent,
  TfaMoiaEnrageEvent,
  TfaOcellusCenser,
  TfaOcellusCenserEvent,
  TfaOcellusObjectsEvent,
  TfaOcellusPhaseEvent,
  TfaOcellusPortalsEvent,
  TfaOcellusSlashEvent,
  TfaOcellusUnleashEvent,
  TfaOcellusVineEvent,
  TfaOcellusVoidsEvent,
  TfaXarthBlastEvent,
  TfaXarthBombsEvent,
  TfaXarthCorpseLeakEvent,
  TfaXarthFiresEvent,
  VerzikAttackStyleEvent,
  VerzikBounceEvent,
  VerzikDawnEvent,
  VerzikHealEvent,
  VerzikPhaseEvent,
  XarpusExhumed,
  XarpusExhumedEvent,
  XarpusExhumesEvent,
  XarpusHealEvent,
  XarpusPhaseEvent,
  XarpusSplat,
  XarpusSplatEvent,
  VerzikDawnDropEvent,
  VerzikYellowsEvent,
} from './event';
export {
  AttackStyle,
  DataSource,
  EventType,
  MokhaiotlOrbSource,
  SpellTarget,
  SolDustDirection,
  SolDustPattern,
  SolGrappleOutcome,
  SolLaserPhase,
  TfaEzekielLightningPattern,
  TfaGuardianShroomState,
  XarpusSplatSource,
  isNpcEvent,
  isPlayerEvent,
  renameEventPlayers,
} from './event';

export type {
  BloatDown,
  Challenge,
  ChallengePlayer,
  ColosseumChallenge,
  ColosseumChallengeStats,
  ColosseumData,
  ColosseumWave,
  GuardianBrazier,
  GuardianBrazierProperties,
  InfernoChallenge,
  InfernoChallengeStats,
  InfernoData,
  InfernoWave,
  MaidenCrab,
  MaidenCrabProperties,
  MokhaiotlChallenge,
  MokhaiotlChallengeStats,
  MokhaiotlData,
  MokhaiotlDelve,
  PlayerInfo,
  Nylo,
  NyloProperties,
  RawSkillLevel,
  RoomNpc,
  RoomNpcMap,
  Session,
  SpawnedNpc,
  TfaChallengeStats,
  TfaRaid,
  TobChallengeStats,
  TobRaid,
  TobRooms,
  VerzikCrab,
  VerzikCrabProperties,
  WaveSpawn,
} from './challenge';
export {
  BorkSpeed,
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  challengeForStage,
  challengeName,
  Direction,
  EquipmentSlot,
  equipmentSlotName,
  GuardianBrazierPosition,
  HANDICAP_LEVEL_VALUE_INCREMENT,
  Handicap,
  handicapBase,
  handicapLevel,
  MaidenCrabPosition,
  MaidenCrabSpawn,
  maxPartySize,
  Maze,
  NyloSpawn,
  NyloStyle,
  NpcAttack,
  OcellusCenser,
  OcellusPhase,
  PlayerAttack,
  PlayerSpell,
  PrimaryMeleeGear,
  renameStageDataPlayers,
  RoomNpcType,
  SESSION_ACTIVITY_DURATION_MS,
  SessionStatus,
  Skill,
  SkillLevel,
  StageStatus,
  stageName,
  stagesForChallenge,
  VerzikCrabSpawn,
  VerzikPhase,
  XarpusPhase,
} from './challenge';

export {
  Stage,
  type ColosseumStage,
  type CoxStage,
  type InfernoStage,
  type MokhaiotlStage,
  type TfaStage,
  type ToaStage,
  type TobStage,
  encodeTfaRoute,
  isColosseumStage,
  isCoxStage,
  isInfernoStage,
  isMokhaiotlStage,
  isTfaStage,
  isToaStage,
  isTobStage,
  TFA_ROWS,
} from './challenge';

export {
  ItemDelta,
  type ItemStack,
  applyItemDeltas,
  type RawItemDelta,
} from './item-delta';

export { AncientCurse, Prayer, PrayerBook, PrayerSet } from './prayer-set';
export type { RawPrayerSet } from './prayer-set';

export {
  type NameChange,
  NameChangeKind,
  NameChangeStatus,
} from './name-change';

export {
  type CamelToSnakeCase,
  type CamelToSnakeCaseString,
  type SnakeToCamelCase,
  type SnakeToCamelCaseString,
  camelToSnake,
  camelToSnakeObject,
  snakeToCamel,
  snakeToCamelObject,
} from './translate';

export { DataRepository } from './data-repository/data-repository';

export {
  attackDefinitionJsonToProto,
  jsonToServerMessage,
  jsonToProtoEvent,
  protoToJsonEvent,
  recordingConfigJsonToProto,
  serverMessageToJson,
  spellDefinitionJsonToProto,
} from './protocol';

export type {
  ChallengeEndRequestJson,
  ChallengeStartRequestJson,
  ChallengeStateConfirmationJson,
  ChallengeUpdateJson,
  EventJson,
  GameStateJson,
  RecordingConfigJson,
  ServerMessageJson,
} from './protocol';

export {
  attackDefinitionSchema,
  challengeEndRequestSchema,
  challengeStartRequestSchema,
  challengeStateConfirmationSchema,
  challengeUpdateSchema,
  eventSchema,
  gameStateSchema,
  recordingConfigSchema,
  serverMessageSchema,
  spellDefinitionSchema,
} from './protocol';

export {
  type QueryableEvent,
  type QueryableEventRow,
  QueryableEventField,
} from './db/queryable-event';

export {
  ACTIVITY_FEED_KEY,
  type ActivityFeedData,
  type ActivityFeedItem,
  ActivityFeedItemType,
  CHALLENGE_UPDATES_PUBSUB_KEY,
  type ChallengeEndItem,
  type ChallengeServerUpdate,
  ChallengeUpdateAction,
  type ClientStageStream,
  NAME_CHANGE_PUBSUB_KEY,
  type NameChangeMergedUpdate,
  type NameChangeRenamedUpdate,
  type NameChangeUpdate,
  NameChangeUpdateType,
  StageStreamType,
  type StageStreamEnd,
  type StageStreamEvents,
  type StageStreamMetadata,
  type StageUpdate,
  activePlayerKey,
  challengeProcessedStagesKey,
  challengeStreamsSetKey,
  challengeStageStreamKey,
  challengesKey,
  stageAttemptKey,
  stageStreamToRecord,
} from './db/redis';

export {
  isPostgresError,
  isPostgresInvalidTextRepresentation,
  isPostgresUndefinedColumn,
  isPostgresUniqueViolation,
} from './db/postgres';

export type {
  ChallengeRow,
  ChallengeSplitRow,
  SessionRow,
} from './db/challenge';

export type { TobChallengeStatsRow } from './db/challenge-stats';

import {
  PlayerAttack as PlayerAttackEnum,
  PlayerSpell as PlayerSpellEnum,
} from './challenge';
import attackDefinitionsJson from './generated/attack_definitions.json';
import spellDefinitionsJson from './generated/spell_definitions.json';

export const attackDefinitions = attackDefinitionsJson;
export const spellDefinitions = spellDefinitionsJson;

/** Lookup table of attack metadata keyed by `PlayerAttack`. */
export const attackDefinitionsById: ReadonlyMap<
  PlayerAttackEnum,
  (typeof attackDefinitionsJson)[number]
> = new Map(attackDefinitionsJson.map((d) => [d.protoId, d]));

/** Lookup table of spell metadata keyed by `PlayerSpell`. */
export const spellDefinitionsById: ReadonlyMap<
  PlayerSpellEnum,
  (typeof spellDefinitionsJson)[number]
> = new Map(spellDefinitionsJson.map((d) => [d.id, d]));

export {
  type DelayFn,
  type FetchRetryOptions,
  type RetryInfo,
  fetchWithRetry,
  isAbortError,
  parseRetryAfterMs,
} from './fetch-retry';

export {
  type LaneSpawnJson,
  NYLOCAS_WAVES,
  type NylocasWaveJson,
  type NyloJson,
  type NyloStyleJson,
} from './data/nylocas-waves';
