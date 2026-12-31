import { Event as EventProto } from './generated/event_pb';
import { RawItemDelta } from './item-delta';
import { RawPrayerSet } from './prayer-set';
import {
  BorkSpeed,
  Direction,
  EquipmentSlot,
  GuardianBrazierPosition,
  GuardianBrazierProperties,
  Handicap,
  MaidenCrabProperties,
  Maze,
  NpcAttack,
  NyloProperties,
  OcellusCenser,
  OcellusPhase,
  PlayerAttack,
  PlayerSpell,
  RawSkillLevel,
  Stage,
  VerzikCrabProperties,
  VerzikPhase,
  XarpusPhase,
} from './challenge';

export enum EventType {
  PLAYER_UPDATE = EventProto.Type.PLAYER_UPDATE,
  PLAYER_ATTACK = EventProto.Type.PLAYER_ATTACK,
  PLAYER_DEATH = EventProto.Type.PLAYER_DEATH,
  PLAYER_SPELL = EventProto.Type.PLAYER_SPELL,
  NPC_SPAWN = EventProto.Type.NPC_SPAWN,
  NPC_UPDATE = EventProto.Type.NPC_UPDATE,
  NPC_DEATH = EventProto.Type.NPC_DEATH,
  NPC_ATTACK = EventProto.Type.NPC_ATTACK,
  TOB_MAIDEN_CRAB_LEAK = EventProto.Type.TOB_MAIDEN_CRAB_LEAK,
  TOB_MAIDEN_BLOOD_SPLATS = EventProto.Type.TOB_MAIDEN_BLOOD_SPLATS,
  TOB_BLOAT_DOWN = EventProto.Type.TOB_BLOAT_DOWN,
  TOB_BLOAT_UP = EventProto.Type.TOB_BLOAT_UP,
  TOB_BLOAT_HANDS_DROP = EventProto.Type.TOB_BLOAT_HANDS_DROP,
  TOB_BLOAT_HANDS_SPLAT = EventProto.Type.TOB_BLOAT_HANDS_SPLAT,
  TOB_NYLO_WAVE_SPAWN = EventProto.Type.TOB_NYLO_WAVE_SPAWN,
  TOB_NYLO_WAVE_STALL = EventProto.Type.TOB_NYLO_WAVE_STALL,
  TOB_NYLO_CLEANUP_END = EventProto.Type.TOB_NYLO_CLEANUP_END,
  TOB_NYLO_BOSS_SPAWN = EventProto.Type.TOB_NYLO_BOSS_SPAWN,
  TOB_SOTE_MAZE_PROC = EventProto.Type.TOB_SOTE_MAZE_PROC,
  TOB_SOTE_MAZE_PATH = EventProto.Type.TOB_SOTE_MAZE_PATH,
  TOB_SOTE_MAZE_END = EventProto.Type.TOB_SOTE_MAZE_END,
  TOB_XARPUS_PHASE = EventProto.Type.TOB_XARPUS_PHASE,
  TOB_XARPUS_EXHUMED = EventProto.Type.TOB_XARPUS_EXHUMED,
  TOB_XARPUS_SPLAT = EventProto.Type.TOB_XARPUS_SPLAT,
  TOB_XARPUS_EXHUMES = EventProto.Type.TOB_XARPUS_EXHUMES,
  TOB_XARPUS_HEAL = EventProto.Type.TOB_XARPUS_HEAL,
  TOB_VERZIK_PHASE = EventProto.Type.TOB_VERZIK_PHASE,
  TOB_VERZIK_ATTACK_STYLE = EventProto.Type.TOB_VERZIK_ATTACK_STYLE,
  TOB_VERZIK_DAWN = EventProto.Type.TOB_VERZIK_DAWN,
  TOB_VERZIK_BOUNCE = EventProto.Type.TOB_VERZIK_BOUNCE,
  TOB_VERZIK_YELLOWS = EventProto.Type.TOB_VERZIK_YELLOWS,
  TOB_VERZIK_HEAL = EventProto.Type.TOB_VERZIK_HEAL,
  TOB_VERZIK_DAWN_DROP = EventProto.Type.TOB_VERZIK_DAWN_DROP,
  TFA_GUARDIAN_DOWN = EventProto.Type.TFA_GUARDIAN_DOWN,
  TFA_GUARDIAN_UP = EventProto.Type.TFA_GUARDIAN_UP,
  TFA_GUARDIAN_ROCKS = EventProto.Type.TFA_GUARDIAN_ROCKS,
  TFA_GUARDIAN_SHROOMS = EventProto.Type.TFA_GUARDIAN_SHROOMS,
  TFA_GUARDIAN_BRAZIER = EventProto.Type.TFA_GUARDIAN_BRAZIER,
  TFA_EZEKIEL_ENRAGE = EventProto.Type.TFA_EZEKIEL_ENRAGE,
  TFA_EZEKIEL_BLAST = EventProto.Type.TFA_EZEKIEL_BLAST,
  TFA_EZEKIEL_SWORDS = EventProto.Type.TFA_EZEKIEL_SWORDS,
  TFA_EZEKIEL_LIGHTNING = EventProto.Type.TFA_EZEKIEL_LIGHTNING,
  TFA_EZEKIEL_DUST = EventProto.Type.TFA_EZEKIEL_DUST,
  TFA_BORK_DUST = EventProto.Type.TFA_BORK_DUST,
  TFA_BORK_NAPALM = EventProto.Type.TFA_BORK_NAPALM,
  TFA_BORK_CANNON_AUTO = EventProto.Type.TFA_BORK_CANNON_AUTO,
  TFA_BORK_BOMB = EventProto.Type.TFA_BORK_BOMB,
  TFA_BORK_STUN = EventProto.Type.TFA_BORK_STUN,
  TFA_BORK_SPEEDUP = EventProto.Type.TFA_BORK_SPEEDUP,
  TFA_MOIA_ENRAGE = EventProto.Type.TFA_MOIA_ENRAGE,
  TFA_MOIA_CHANT = EventProto.Type.TFA_MOIA_CHANT,
  TFA_XARTH_BOMBS = EventProto.Type.TFA_XARTH_BOMBS,
  TFA_XARTH_BLAST = EventProto.Type.TFA_XARTH_BLAST,
  TFA_XARTH_FIRES = EventProto.Type.TFA_XARTH_FIRES,
  TFA_XARTH_CORPSE_LEAK = EventProto.Type.TFA_XARTH_CORPSE_LEAK,
  TFA_OCELLUS_PHASE = EventProto.Type.TFA_OCELLUS_PHASE,
  TFA_OCELLUS_VINE = EventProto.Type.TFA_OCELLUS_VINE,
  TFA_OCELLUS_UNLEASH = EventProto.Type.TFA_OCELLUS_UNLEASH,
  TFA_OCELLUS_OBJECTS = EventProto.Type.TFA_OCELLUS_OBJECTS,
  TFA_OCELLUS_CENSER = EventProto.Type.TFA_OCELLUS_CENSER,
  TFA_OCELLUS_PORTALS = EventProto.Type.TFA_OCELLUS_PORTALS,
  TFA_OCELLUS_SLASH = EventProto.Type.TFA_OCELLUS_SLASH,
  TFA_OCELLUS_VOIDS = EventProto.Type.TFA_OCELLUS_VOIDS,
  COLOSSEUM_HANDICAP_CHOICE = EventProto.Type.COLOSSEUM_HANDICAP_CHOICE,
  COLOSSEUM_DOOM_APPLIED = EventProto.Type.COLOSSEUM_DOOM_APPLIED,
  COLOSSEUM_TOTEM_HEAL = EventProto.Type.COLOSSEUM_TOTEM_HEAL,
  COLOSSEUM_REENTRY_POOLS = EventProto.Type.COLOSSEUM_REENTRY_POOLS,
  COLOSSEUM_SOL_DUST = EventProto.Type.COLOSSEUM_SOL_DUST,
  COLOSSEUM_SOL_GRAPPLE = EventProto.Type.COLOSSEUM_SOL_GRAPPLE,
  COLOSSEUM_SOL_POOLS = EventProto.Type.COLOSSEUM_SOL_POOLS,
  COLOSSEUM_SOL_LASERS = EventProto.Type.COLOSSEUM_SOL_LASERS,
  MOKHAIOTL_ATTACK_STYLE = EventProto.Type.MOKHAIOTL_ATTACK_STYLE,
  MOKHAIOTL_ORB = EventProto.Type.MOKHAIOTL_ORB,
  MOKHAIOTL_OBJECTS = EventProto.Type.MOKHAIOTL_OBJECTS,
  MOKHAIOTL_LARVA_LEAK = EventProto.Type.MOKHAIOTL_LARVA_LEAK,
  MOKHAIOTL_SHOCKWAVE = EventProto.Type.MOKHAIOTL_SHOCKWAVE,
}

export const isPlayerEvent = (event: BaseEvent): event is PlayerEvent => {
  return (
    event.type === EventType.PLAYER_UPDATE ||
    event.type === EventType.PLAYER_ATTACK ||
    event.type === EventType.PLAYER_DEATH ||
    event.type === EventType.PLAYER_SPELL
  );
};

export const isNpcEvent = (event: BaseEvent): event is NpcEvent => {
  return (
    event.type === EventType.NPC_SPAWN ||
    event.type === EventType.NPC_UPDATE ||
    event.type === EventType.NPC_DEATH
  );
};

/**
 * Replaces every player name in an event, in place.
 *
 * @param event The event to modify.
 * @param rename Returns the replacement for a player name.
 */
export function renameEventPlayers(
  event: Event,
  rename: (name: string) => string,
): void {
  if (isPlayerEvent(event)) {
    event.player.name = rename(event.player.name);
  }

  switch (event.type) {
    case EventType.PLAYER_SPELL:
      if (event.spell.target.type === SpellTarget.PLAYER) {
        event.spell.target.player = rename(event.spell.target.player);
      }
      break;

    case EventType.NPC_ATTACK:
      if (event.npcAttack.target !== undefined) {
        event.npcAttack.target = rename(event.npcAttack.target);
      }
      break;

    case EventType.TOB_VERZIK_DAWN:
      event.verzikDawn.player = rename(event.verzikDawn.player);
      break;

    case EventType.TOB_VERZIK_BOUNCE:
      if (event.verzikBounce.bouncedPlayer !== undefined) {
        event.verzikBounce.bouncedPlayer = rename(
          event.verzikBounce.bouncedPlayer,
        );
      }
      break;

    case EventType.TOB_VERZIK_HEAL:
      event.verzikHeal.player = rename(event.verzikHeal.player);
      break;

    case EventType.TFA_GUARDIAN_ROCKS:
      event.tfaGuardianRocks.targets =
        event.tfaGuardianRocks.targets.map(rename);
      break;

    case EventType.TFA_BORK_CANNON_AUTO:
      event.tfaBorkCannonAuto.targets =
        event.tfaBorkCannonAuto.targets.map(rename);
      break;

    case EventType.TFA_OCELLUS_VOIDS:
      event.tfaOcellusVoids.targets = event.tfaOcellusVoids.targets.map(rename);
      break;
  }
}

export interface BaseEvent {
  type: EventType;
  stage: Stage;
  tick: number;
  xCoord: number;
  yCoord: number;
  acc?: boolean;
}

export interface BasePlayerEvent extends BaseEvent {
  player: BasicPlayer;
}

export interface PlayerUpdateEvent extends BasePlayerEvent {
  type: EventType.PLAYER_UPDATE;
  player: Player;
}

export interface PlayerAttackEvent extends BasePlayerEvent {
  type: EventType.PLAYER_ATTACK;
  attack: Attack;
}

export interface PlayerSpellEvent extends BasePlayerEvent {
  type: EventType.PLAYER_SPELL;
  spell: Spell;
}

export interface PlayerDeathEvent extends BasePlayerEvent {
  type: EventType.PLAYER_DEATH;
}

export type PlayerEvent =
  PlayerUpdateEvent | PlayerAttackEvent | PlayerSpellEvent | PlayerDeathEvent;

export interface BaseNpcEvent extends BaseEvent {
  npc: EventNpc;
}

export interface NpcSpawnEvent extends BaseNpcEvent {
  type: EventType.NPC_SPAWN;
}

export interface NpcUpdateEvent extends BaseNpcEvent {
  type: EventType.NPC_UPDATE;
}

export interface NpcDeathEvent extends BaseNpcEvent {
  type: EventType.NPC_DEATH;
}

export type NpcEvent = NpcSpawnEvent | NpcUpdateEvent | NpcDeathEvent;

export interface NpcAttackEvent extends BaseEvent {
  type: EventType.NPC_ATTACK;
  npc: BasicEventNpc;
  npcAttack: NpcAttackAction;
}

export interface MaidenBloodSplatsEvent extends BaseEvent {
  type: EventType.TOB_MAIDEN_BLOOD_SPLATS;
  maidenBloodSplats: Coords[];
}

export interface BloatDownEvent extends BaseEvent {
  type: EventType.TOB_BLOAT_DOWN;
  bloatDown: BloatDown;
}

export interface BloatUpEvent extends BaseEvent {
  type: EventType.TOB_BLOAT_UP;
}

export interface BloatHandsDropEvent extends BaseEvent {
  type: EventType.TOB_BLOAT_HANDS_DROP;
  bloatHands: Coords[];
}

export interface BloatHandsSplatEvent extends BaseEvent {
  type: EventType.TOB_BLOAT_HANDS_SPLAT;
  bloatHands: Coords[];
}

export interface NyloWaveSpawnEvent extends BaseEvent {
  type: EventType.TOB_NYLO_WAVE_SPAWN;
  nyloWave: NyloWave;
}

export interface NyloWaveStallEvent extends BaseEvent {
  type: EventType.TOB_NYLO_WAVE_STALL;
  nyloWave: NyloWave;
}

export interface NyloCleanupEndEvent extends BaseEvent {
  type: EventType.TOB_NYLO_CLEANUP_END;
}

export interface NyloBossSpawnEvent extends BaseEvent {
  type: EventType.TOB_NYLO_BOSS_SPAWN;
}

export interface SoteMazeEvent extends BaseEvent {
  type: EventType.TOB_SOTE_MAZE_PROC | EventType.TOB_SOTE_MAZE_END;
  soteMaze: SoteMaze;
}

export interface SoteMazePathEvent extends BaseEvent {
  type: EventType.TOB_SOTE_MAZE_PATH;
  soteMaze: SoteMazePath;
}

export interface XarpusPhaseEvent extends BaseEvent {
  type: EventType.TOB_XARPUS_PHASE;
  xarpusPhase: XarpusPhase;
}

export interface XarpusExhumedEvent extends BaseEvent {
  type: EventType.TOB_XARPUS_EXHUMED;
  xarpusExhumed: XarpusExhumed;
}

export interface XarpusSplatEvent extends BaseEvent {
  type: EventType.TOB_XARPUS_SPLAT;
  xarpusSplat: XarpusSplat;
}

export interface XarpusExhumesEvent extends BaseEvent {
  type: EventType.TOB_XARPUS_EXHUMES;
  xarpusExhumes: {
    spawned: { id: number; position: Coords }[];
    despawned: number[];
  };
}

export interface XarpusHealEvent extends BaseEvent {
  type: EventType.TOB_XARPUS_HEAL;
  xarpusHeal: { exhumed: number };
}

export interface VerzikPhaseEvent extends BaseEvent {
  type: EventType.TOB_VERZIK_PHASE;
  verzikPhase: VerzikPhase;
}

export interface VerzikAttackStyleEvent extends BaseEvent {
  type: EventType.TOB_VERZIK_ATTACK_STYLE;
  verzikAttack: NpcAttackStyle;
}

export interface VerzikDawnEvent extends BaseEvent {
  type: EventType.TOB_VERZIK_DAWN;
  verzikDawn: {
    attackTick: number;
    damage: number;
    player: string;
  };
}

export interface VerzikBounceEvent extends BaseEvent {
  type: EventType.TOB_VERZIK_BOUNCE;
  verzikBounce: {
    npcAttackTick: number;
    playersInRange: number;
    playersNotInRange: number;
    bouncedPlayer?: string;
  };
}

export interface VerzikYellowsEvent extends BaseEvent {
  type: EventType.TOB_VERZIK_YELLOWS;
  verzikYellows: Coords[];
}

export interface VerzikHealEvent extends BaseEvent {
  type: EventType.TOB_VERZIK_HEAL;
  verzikHeal: {
    player: string;
    healAmount: number;
  };
}

export interface VerzikDawnDropEvent extends BaseEvent {
  type: EventType.TOB_VERZIK_DAWN_DROP;
  verzikDawnDrop: {
    dropped: boolean;
  };
}

export interface TfaGuardianDownEvent extends BaseEvent {
  type: EventType.TFA_GUARDIAN_DOWN;
  tfaGuardianDown: { downNumber: number };
}

export interface TfaGuardianUpEvent extends BaseEvent {
  type: EventType.TFA_GUARDIAN_UP;
}

export interface TfaGuardianRocksEvent extends BaseEvent {
  type: EventType.TFA_GUARDIAN_ROCKS;
  tfaGuardianRocks: { targets: string[] };
}

export interface TfaGuardianShroomsEvent extends BaseEvent {
  type: EventType.TFA_GUARDIAN_SHROOMS;
  tfaGuardianShrooms: {
    updated: TfaGuardianShroom[];
    removed: number[];
  };
}

export interface TfaGuardianBrazierEvent extends BaseEvent {
  type: EventType.TFA_GUARDIAN_BRAZIER;
  tfaGuardianBrazier: {
    roomId: number;
    position: GuardianBrazierPosition;
  };
}

export type TfaGuardianShroom = {
  id: number;
  position: Coords;
  state: TfaGuardianShroomState;
};

export enum TfaGuardianShroomState {
  SPAWNING = EventProto.TfaGuardianShrooms.State.SPAWNING,
  GROWN = EventProto.TfaGuardianShrooms.State.GROWN,
  POPPED = EventProto.TfaGuardianShrooms.State.POPPED,
}

export interface TfaEzekielEnrageEvent extends BaseEvent {
  type: EventType.TFA_EZEKIEL_ENRAGE;
}

export interface TfaEzekielBlastEvent extends BaseEvent {
  type: EventType.TFA_EZEKIEL_BLAST;
  tfaEzekielBlast: {
    tiles: Coords[];
  };
}

export interface TfaEzekielSwordsEvent extends BaseEvent {
  type: EventType.TFA_EZEKIEL_SWORDS;
  tfaEzekielSwords: {
    hit: boolean;
  };
}

export interface TfaEzekielLightningEvent extends BaseEvent {
  type: EventType.TFA_EZEKIEL_LIGHTNING;
  tfaEzekielLightning: {
    pattern: TfaEzekielLightningPattern;
  };
}

export enum TfaEzekielLightningPattern {
  UNKNOWN = EventProto.TfaEzekielLightning.Pattern.UNKNOWN,
  LEFT_MIDDLE_RIGHT = EventProto.TfaEzekielLightning.Pattern.LEFT_MIDDLE_RIGHT,
  MIDDLE_LEFT_RIGHT = EventProto.TfaEzekielLightning.Pattern.MIDDLE_LEFT_RIGHT,
  MIDDLE_RIGHT_LEFT = EventProto.TfaEzekielLightning.Pattern.MIDDLE_RIGHT_LEFT,
  RIGHT_MIDDLE_LEFT = EventProto.TfaEzekielLightning.Pattern.RIGHT_MIDDLE_LEFT,
}

export interface TfaEzekielDustEvent extends BaseEvent {
  type: EventType.TFA_EZEKIEL_DUST;
  tfaEzekielDust: {
    tiles: Coords[];
  };
}

export interface TfaBorkDustEvent extends BaseEvent {
  type: EventType.TFA_BORK_DUST;
  tfaBorkDust: {
    tiles: Coords[];
  };
}

export interface TfaBorkNapalmEvent extends BaseEvent {
  type: EventType.TFA_BORK_NAPALM;
  tfaBorkNapalm: {
    added: Coords[];
    removed: Coords[];
  };
}

export interface TfaBorkCannonAutoEvent extends BaseEvent {
  type: EventType.TFA_BORK_CANNON_AUTO;
  tfaBorkCannonAuto: {
    targets: string[];
    landingTick: number;
  };
}

export interface TfaBorkBombEvent extends BaseEvent {
  type: EventType.TFA_BORK_BOMB;
  tfaBorkBomb: {
    target: Coords;
    landingTick: number;
  };
}

export interface TfaBorkStunEvent extends BaseEvent {
  type: EventType.TFA_BORK_STUN;
  tfaBorkStun: {
    bombTick: number;
  };
}

export interface TfaBorkSpeedupEvent extends BaseEvent {
  type: EventType.TFA_BORK_SPEEDUP;
  tfaBorkSpeedup: {
    speed: BorkSpeed;
  };
}

export interface TfaMoiaEnrageEvent extends BaseEvent {
  type: EventType.TFA_MOIA_ENRAGE;
}

export interface TfaMoiaChantEvent extends BaseEvent {
  type: EventType.TFA_MOIA_CHANT;
}

export interface TfaXarthBombsEvent extends BaseEvent {
  type: EventType.TFA_XARTH_BOMBS;
  tfaXarthBombs: {
    tiles: Coords[];
    landingTick: number;
  };
}

export interface TfaXarthBlastEvent extends BaseEvent {
  type: EventType.TFA_XARTH_BLAST;
  tfaXarthBlast: {
    full: Coords[];
    partial: Coords[];
  };
}

export interface TfaXarthFiresEvent extends BaseEvent {
  type: EventType.TFA_XARTH_FIRES;
  tfaXarthFires: {
    added: Coords[];
    removed: Coords[];
  };
}

export interface TfaXarthCorpseLeakEvent extends BaseEvent {
  type: EventType.TFA_XARTH_CORPSE_LEAK;
  tfaXarthCorpseLeak: {
    roomId: number;
  };
}

export interface TfaOcellusPhaseEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_PHASE;
  tfaOcellusPhase: {
    phase: OcellusPhase;
    quadrantNumber: number;
  };
}

export interface TfaOcellusVineEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_VINE;
  tfaOcellusVine: {
    direction: Direction;
  };
}

export interface TfaOcellusUnleashEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_UNLEASH;
  tfaOcellusUnleash: {
    stacks: number;
  };
}

export interface TfaOcellusObjectsEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_OBJECTS;
  tfaOcellusObjects: {
    censers: TfaOcellusCenser[];
    voids: Coords[];
    teleports: Coords[];
    pools: Coords[];
    debris: Coords[];
    cracks: Coords[];
  };
}

export type TfaOcellusCenser = {
  censer: OcellusCenser;
  position: Coords;
  active: boolean;
};

export interface TfaOcellusCenserEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_CENSER;
  tfaOcellusCenser: {
    censer: OcellusCenser;
  };
}

export interface TfaOcellusPortalsEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_PORTALS;
  tfaOcellusPortals: {
    safeArea: Coords | null;
  };
}

export interface TfaOcellusSlashEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_SLASH;
  tfaOcellusSlash: {
    tiles: Coords[];
    insolence: boolean;
  };
}

export interface TfaOcellusVoidsEvent extends BaseEvent {
  type: EventType.TFA_OCELLUS_VOIDS;
  tfaOcellusVoids: { targets: string[] };
}

export interface HandicapChoiceEvent extends BaseEvent {
  type: EventType.COLOSSEUM_HANDICAP_CHOICE;
  handicap: Handicap;
}

export interface ColosseumDoomAppliedEvent extends BaseEvent {
  type: EventType.COLOSSEUM_DOOM_APPLIED;
}

export interface ColosseumTotemHealEvent extends BaseEvent {
  type: EventType.COLOSSEUM_TOTEM_HEAL;
  colosseumTotemHeal: {
    source: BasicEventNpc;
    target: BasicEventNpc;
    startTick: number;
    healAmount: number;
  };
}

export interface ColosseumReentryPoolsEvent extends BaseEvent {
  type: EventType.COLOSSEUM_REENTRY_POOLS;
  colosseumReentryPools: {
    primarySpawned: Coords[];
    secondarySpawned: Coords[];
    primaryDespawned: Coords[];
    secondaryDespawned: Coords[];
  };
}

export interface ColosseumSolDustEvent extends BaseEvent {
  type: EventType.COLOSSEUM_SOL_DUST;
  colosseumSolDust: {
    pattern: SolDustPattern;
    direction?: SolDustDirection;
  };
}

export interface ColosseumSolGrappleEvent extends BaseEvent {
  type: EventType.COLOSSEUM_SOL_GRAPPLE;
  colosseumSolGrapple: {
    attackTick: number;
    target: EquipmentSlot;
    outcome: SolGrappleOutcome;
  };
}

export interface ColosseumSolPoolsEvent extends BaseEvent {
  type: EventType.COLOSSEUM_SOL_POOLS;
  colosseumSolPools: {
    pools: Coords[];
  };
}

export interface ColosseumSolLasersEvent extends BaseEvent {
  type: EventType.COLOSSEUM_SOL_LASERS;
  colosseumSolLasers: {
    phase: SolLaserPhase;
  };
}

export interface MokhaiotlAttackStyleEvent extends BaseEvent {
  type: EventType.MOKHAIOTL_ATTACK_STYLE;
  mokhaiotlAttackStyle: NpcAttackStyle;
}

export interface MokhaiotlOrbEvent extends BaseEvent {
  type: EventType.MOKHAIOTL_ORB;
  mokhaiotlOrb: MokhaiotlOrb;
}

export interface MokhaiotlObjectsEvent extends BaseEvent {
  type: EventType.MOKHAIOTL_OBJECTS;
  mokhaiotlObjects: {
    rocksSpawned: Coords[];
    rocksDespawned: Coords[];
    splatsSpawned: Coords[];
    splatsDespawned: Coords[];
  };
}

export interface MokhaiotlLarvaLeakEvent extends BaseEvent {
  type: EventType.MOKHAIOTL_LARVA_LEAK;
  mokhaiotlLarvaLeak: {
    roomId: number;
    healAmount: number;
  };
}

export interface MokhaiotlShockwaveEvent extends BaseEvent {
  type: EventType.MOKHAIOTL_SHOCKWAVE;
  mokhaiotlShockwave: {
    tiles: Coords[];
  };
}

export type MokhaiotlOrb = {
  source: MokhaiotlOrbSource;
  sourcePoint: Coords;
  style: AttackStyle;
  startTick: number;
  endTick: number;
};

export enum MokhaiotlOrbSource {
  UNKNOWN = 0,
  MOKHAIOTL = 1,
  BALL = 2,
}

export type NpcAttackStyle = {
  style: AttackStyle;
  npcAttackTick: number;
};

export type Event =
  | PlayerUpdateEvent
  | PlayerAttackEvent
  | PlayerDeathEvent
  | PlayerSpellEvent
  | NpcSpawnEvent
  | NpcUpdateEvent
  | NpcDeathEvent
  | NpcAttackEvent
  | MaidenBloodSplatsEvent
  | BloatDownEvent
  | BloatUpEvent
  | BloatHandsDropEvent
  | BloatHandsSplatEvent
  | NyloWaveSpawnEvent
  | NyloWaveStallEvent
  | NyloCleanupEndEvent
  | NyloBossSpawnEvent
  | SoteMazeEvent
  | SoteMazePathEvent
  | XarpusExhumedEvent
  | XarpusSplatEvent
  | XarpusExhumesEvent
  | XarpusHealEvent
  | XarpusPhaseEvent
  | VerzikPhaseEvent
  | VerzikAttackStyleEvent
  | VerzikBounceEvent
  | VerzikDawnEvent
  | VerzikYellowsEvent
  | VerzikHealEvent
  | VerzikDawnDropEvent
  | TfaGuardianDownEvent
  | TfaGuardianUpEvent
  | TfaGuardianRocksEvent
  | TfaGuardianShroomsEvent
  | TfaGuardianBrazierEvent
  | TfaEzekielEnrageEvent
  | TfaEzekielBlastEvent
  | TfaEzekielSwordsEvent
  | TfaEzekielLightningEvent
  | TfaEzekielDustEvent
  | TfaBorkDustEvent
  | TfaBorkNapalmEvent
  | TfaBorkCannonAutoEvent
  | TfaBorkBombEvent
  | TfaBorkStunEvent
  | TfaBorkSpeedupEvent
  | TfaMoiaEnrageEvent
  | TfaMoiaChantEvent
  | TfaXarthBombsEvent
  | TfaXarthBlastEvent
  | TfaXarthFiresEvent
  | TfaXarthCorpseLeakEvent
  | TfaOcellusPhaseEvent
  | TfaOcellusVineEvent
  | TfaOcellusUnleashEvent
  | TfaOcellusObjectsEvent
  | TfaOcellusCenserEvent
  | TfaOcellusPortalsEvent
  | TfaOcellusSlashEvent
  | TfaOcellusVoidsEvent
  | HandicapChoiceEvent
  | ColosseumDoomAppliedEvent
  | ColosseumTotemHealEvent
  | ColosseumReentryPoolsEvent
  | ColosseumSolDustEvent
  | ColosseumSolGrappleEvent
  | ColosseumSolPoolsEvent
  | ColosseumSolLasersEvent
  | MokhaiotlAttackStyleEvent
  | MokhaiotlOrbEvent
  | MokhaiotlObjectsEvent
  | MokhaiotlLarvaLeakEvent
  | MokhaiotlShockwaveEvent;

export enum DataSource {
  PRIMARY = EventProto.Player.DataSource.PRIMARY,
  SECONDARY = EventProto.Player.DataSource.SECONDARY,
}

export interface BasicPlayer {
  name: string;
}

export interface Player extends BasicPlayer {
  source: DataSource;
  offCooldownTick: number;
  hitpoints?: RawSkillLevel;
  prayer?: RawSkillLevel;
  attack?: RawSkillLevel;
  strength?: RawSkillLevel;
  defence?: RawSkillLevel;
  ranged?: RawSkillLevel;
  magic?: RawSkillLevel;
  prayerSet: RawPrayerSet;
  equipmentDeltas?: RawItemDelta[];
  /**
   * If true, this event carries the player's complete state. Delta-based fields
   * should be applied as if the previous state was null.
   */
  snapshot?: boolean;
}

export type Item = {
  id: number;
  name: string;
  quantity: number;
};

export interface BasicEventNpc {
  id: number;
  roomId: number;
}

export type MokhaiotlProperties = {
  charging: boolean;
  shield?: RawSkillLevel;
};

export type GuardianProperties = {
  enraged: boolean;
  shield?: RawSkillLevel;
};

export type BorkProperties = {
  speed: BorkSpeed;
};

export type SmorksProperties = {
  speed: BorkSpeed;
};

export type MoiaProperties = {
  enraged: boolean;
};

export type OcellusProperties =
  | { phase: 'p1'; charge?: number }
  | { phase: 'p2' }
  | { phase: 'p3'; quadrantNumber: number }
  | {
      phase: 'p4';
      cycle: 'ranged' | 'melee';
      startTick: number;
    };

export interface EventNpc extends BasicEventNpc {
  hitpoints: RawSkillLevel;
  prayers: RawPrayerSet;
  maidenCrab?: MaidenCrabProperties;
  nylo?: NyloProperties;
  verzikCrab?: VerzikCrabProperties;
  mokhaiotl?: MokhaiotlProperties;
  guardian?: GuardianProperties;
  guardianBrazier?: GuardianBrazierProperties;
  bork?: BorkProperties;
  smorks?: SmorksProperties;
  moia?: MoiaProperties;
  ocellus?: OcellusProperties;
}

export type Attack = {
  type: PlayerAttack;
  weapon?: Item;
  target?: BasicEventNpc;
  distanceToTarget: number;
};

export enum SpellTarget {
  NONE,
  PLAYER,
  NPC,
}

export type Spell = {
  type: PlayerSpell;
  target:
    | { type: SpellTarget.NONE }
    | { type: SpellTarget.PLAYER; player: string }
    | { type: SpellTarget.NPC; npc: BasicEventNpc };
};

export type NpcAttackAction = {
  /** Style of the attack. */
  attack: NpcAttack;
  /** Username of the player the attack targets. Undefined if no target. */
  target?: string;
};

export type Coords = {
  x: number;
  y: number;
};

export type BloatDown = {
  downNumber: number;
  upTicks: number;
  walkTime: number;
};

export type NyloWave = {
  wave: number;
  nylosAlive: number;
  roomCap: number;
};

export type SoteMaze = {
  maze: Maze;
};

export type SoteMazePath = SoteMaze & { activeTiles: Coords[] };

export type XarpusExhumed = {
  spawnTick: number;
  healAmount: number;
  healTicks: number[];
};

export enum XarpusSplatSource {
  UNKNOWN = 0,
  XARPUS = 1,
  BOUNCE = 2,
}

export type XarpusSplat = {
  source: XarpusSplatSource;
  bounceFrom: Coords | null;
  startTick: number | null;
};

export enum AttackStyle {
  MELEE = EventProto.AttackStyle.Style.MELEE,
  RANGE = EventProto.AttackStyle.Style.RANGE,
  MAGE = EventProto.AttackStyle.Style.MAGE,
}

export enum SolDustPattern {
  TRIDENT_1 = 0,
  TRIDENT_2 = 1,
  SHIELD_1 = 2,
  SHIELD_2 = 3,
}

export enum SolDustDirection {
  NORTH = 0,
  EAST = 1,
  SOUTH = 2,
  WEST = 3,
}

export enum SolGrappleOutcome {
  HIT = 0,
  DEFEND = 1,
  PARRY = 2,
}

export enum SolLaserPhase {
  SCAN = 0,
  SHOT = 1,
}
