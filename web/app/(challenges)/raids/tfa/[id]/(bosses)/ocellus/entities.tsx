import {
  Coords,
  Direction,
  Event,
  EventType,
  NpcAttack,
  NpcId,
  OcellusCenser,
  OcellusPhase,
  RoomNpcType,
  TfaOcellusPhaseEvent,
  TfaOcellusVineEvent,
} from '@blert/common';

import {
  AnyEntity,
  AreaEntity,
  CYCLES_PER_TICK,
  cycleToTick,
  NpcEntity,
  ObjectEntity,
  Placement,
  PlayerEntity,
  ProjectileDefinition,
  ProjectileEntity,
  SpotAnimDefinition,
  SpotAnimEntity,
  TileSetEntity,
} from '@/components/map-renderer';
import {
  EnhancedRoomNpc,
  EventTickMap,
  EventTypeMap,
  PlayerStateMap,
} from '@/utils/boss-room-state';
import { centerOf, inRect, pseudoRandomQuarterTurns } from '@/utils/coords';
import { getModelUrl } from '@/utils/model';

// Stop. There is nothing to see in this file.
//
// Respect your own time by reading some actual meaningful logic instead of 1500
// lines of placing objects into an array.

const P1_MAGIC_PROJECTILE: ProjectileDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-magic.glb'),
  startHeight: 578,
  endHeight: 124,
  slope: 40,
  startDistance: 0,
};

const P1_RANGED_PROJECTILE: ProjectileDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-ranged.glb'),
  startHeight: 578,
  endHeight: 124,
  slope: 40,
  startDistance: 0,
};

const LAUNCH_CYCLE = 30;
const NEAR_DISTANCE = 4;
const NEAR_FLIGHT_CYCLES = 65;
const FAR_FLIGHT_CYCLES = 95;

const P1_VINE_STRAIGHT_START_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-vine-straight-start.glb'),
  cycles: 120,
};

const P1_VINE_STRAIGHT_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-vine-straight.glb'),
  cycles: 120,
};

const P1_VINE_STRAIGHT_END_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-vine-straight-end.glb'),
  cycles: 38,
};

const P1_VINE_DIAGONAL_START_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-vine-diagonal-start.glb'),
  cycles: 120,
};

const P1_VINE_DIAGONAL_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-vine-diagonal.glb'),
  cycles: 120,
};

const P1_VINE_DIAGONAL_END_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-vine-diagonal-end.glb'),
  cycles: 38,
};

type VinePieces = {
  startPiece: SpotAnimDefinition;
  plainPiece: SpotAnimDefinition;
  endPiece: SpotAnimDefinition;
};

const STRAIGHT_VINE_PIECES: VinePieces = {
  startPiece: P1_VINE_STRAIGHT_START_SPOT_ANIM,
  plainPiece: P1_VINE_STRAIGHT_SPOT_ANIM,
  endPiece: P1_VINE_STRAIGHT_END_SPOT_ANIM,
};

const DIAGONAL_VINE_PIECES: VinePieces = {
  startPiece: P1_VINE_DIAGONAL_START_SPOT_ANIM,
  plainPiece: P1_VINE_DIAGONAL_SPOT_ANIM,
  endPiece: P1_VINE_DIAGONAL_END_SPOT_ANIM,
};

type VineLayout = {
  stepTowardsOcellus: Coords;
  orientation: number;
  diagonal: boolean;
};

const VINE_LAYOUT_BY_DIRECTION: Record<Direction, VineLayout> = {
  [Direction.EAST]: {
    stepTowardsOcellus: { x: -1, y: 0 },
    orientation: 1536,
    diagonal: false,
  },
  [Direction.NORTH]: {
    stepTowardsOcellus: { x: 0, y: -1 },
    orientation: 1024,
    diagonal: false,
  },
  [Direction.NORTHEAST]: {
    stepTowardsOcellus: { x: -1, y: -1 },
    orientation: 1024,
    diagonal: true,
  },
  [Direction.NORTHWEST]: {
    stepTowardsOcellus: { x: 1, y: -1 },
    orientation: 512,
    diagonal: true,
  },
  [Direction.SOUTH]: {
    stepTowardsOcellus: { x: 0, y: 1 },
    orientation: 0,
    diagonal: false,
  },
  [Direction.SOUTHEAST]: {
    stepTowardsOcellus: { x: -1, y: 1 },
    orientation: 1536,
    diagonal: true,
  },
  [Direction.SOUTHWEST]: {
    stepTowardsOcellus: { x: 1, y: 1 },
    orientation: 0,
    diagonal: true,
  },
  [Direction.WEST]: {
    stepTowardsOcellus: { x: 1, y: 0 },
    orientation: 512,
    diagonal: false,
  },
};

const STRAIGHT_VINE_TILES = 8;
const DIAGONAL_VINE_TILES_BY_DISTANCE_FROM_CENTER = new Map([
  [3, 8],
  [7, 6],
]);

const P1_SLAM_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p1-slam.glb'),
  cycles: 38,
};

const SLAM_OUTER_RING_DELAY_CYCLES = 2;

const P2_ORANGE_PORTAL_MODEL_URL = getModelUrl(
  'tfa/ocellus/p2-portal-orange.glb',
);
const P2_PURPLE_PORTAL_MODEL_URL = getModelUrl(
  'tfa/ocellus/p2-portal-purple.glb',
);

const P2_PORTAL_PROJECTILE: ProjectileDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p2-portal-projectile.glb'),
  startHeight: 100,
  endHeight: 100,
  slope: 127,
  startDistance: 100,
};

const P2_PORTAL_PROJECTILES: Record<CardinalDirection, ProjectileDefinition> = {
  e: P2_PORTAL_PROJECTILE,
  n: P2_PORTAL_PROJECTILE,
  s: { ...P2_PORTAL_PROJECTILE, startDistance: 250 },
  w: { ...P2_PORTAL_PROJECTILE, startDistance: 250 },
};

type PortalLane = {
  side: CardinalDirection;
  quadrant: Quadrant;
  reachByPortal: number[];
};

const P2_PORTAL_LANES: Record<CardinalDirection, PortalLane[]> = {
  e: [
    { side: 'n', quadrant: 'ne', reachByPortal: [14, 14, 14, 14, 12, 10] },
    { side: 's', quadrant: 'se', reachByPortal: [15, 15, 15, 14, 12, 10] },
  ],
  n: [
    { side: 'e', quadrant: 'ne', reachByPortal: [14, 14, 14, 14, 12, 10] },
    { side: 'w', quadrant: 'nw', reachByPortal: [14, 14, 14, 14, 12, 10] },
  ],
  s: [
    { side: 'e', quadrant: 'se', reachByPortal: [14, 14, 14, 13, 11, 9] },
    { side: 'w', quadrant: 'sw', reachByPortal: [14, 14, 14, 13, 11, 9] },
  ],
  w: [
    { side: 'n', quadrant: 'nw', reachByPortal: [14, 14, 14, 13, 11, 9] },
    { side: 's', quadrant: 'sw', reachByPortal: [15, 15, 15, 13, 11, 9] },
  ],
};

const PORTALS_PER_ARM = 6;
const PORTALS_SPAWN_TICKS_BEFORE_P2 = 5;
const PORTAL_FLIGHT_CYCLES_PER_TILE = 6;
const FINAL_SET_PORTAL_FLIGHT_CYCLES_PER_TILE = 5;

const ARMS_BESIDE_QUADRANTS: Record<
  Quadrant,
  { horizontal: CardinalDirection; vertical: CardinalDirection }
> = {
  ne: { horizontal: 'e', vertical: 'n' },
  nw: { horizontal: 'w', vertical: 'n' },
  se: { horizontal: 'e', vertical: 's' },
  sw: { horizontal: 'w', vertical: 's' },
};
const SAFE_AREA_COLOR = '#22c55e';
const SAFE_AREA_SIZE = 2;

const P2_POOL_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p2-pool.glb'),
  cycles: 180,
};
const POOL_CYCLE_WHILE_NOT_INTERPOLATING = 30;

const P2_TELEPORT_SPAWN_MODEL_URL = getModelUrl(
  'tfa/ocellus/p2-teleport-spawn.glb',
);
const P2_TELEPORT_MODEL_URL = getModelUrl('tfa/ocellus/p2-teleport.glb');
const P2_TELEPORT_DESPAWN_MODEL_URL = getModelUrl(
  'tfa/ocellus/p2-teleport-despawn.glb',
);

const P3_SLASH_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/slash.glb'),
  cycles: 92,
};
const P3_INSOLENCE_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/slash-insolence.glb'),
  cycles: 92,
};
const SLASH_CYCLE_WHILE_NOT_INTERPOLATING = 40;
const SLASH_DELAY_CYCLES_PER_TILE = 2;

const P3_UNTETHER_FLOOR_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/p3-untether-floor.glb'),
  cycles: 180,
};
const UNTETHER_FLOOR_START_TICKS_BEFORE_OUT = 4;
const UNTETHER_DANGER_TICKS_BEFORE_OUT = 1;
const QUADRANT_ORIENTATIONS: Record<Quadrant, number> = {
  ne: 1024,
  nw: 512,
  se: 1536,
  sw: 0,
};

const DANGER_AREA_COLOR = '#dc2626';
const DANGER_AREA_OPACITY = 0.25;

const P4_CYCLE_MODEL_URLS: Record<
  'melee' | 'ranged',
  { start: string; loop: string; end: string }
> = {
  melee: {
    start: getModelUrl('tfa/ocellus/deflect-arena-melee-start.glb'),
    loop: getModelUrl('tfa/ocellus/deflect-arena-melee-loop.glb'),
    end: getModelUrl('tfa/ocellus/deflect-arena-melee-end.glb'),
  },
  ranged: {
    start: getModelUrl('tfa/ocellus/deflect-arena-range-start.glb'),
    loop: getModelUrl('tfa/ocellus/deflect-arena-range-loop.glb'),
    end: getModelUrl('tfa/ocellus/deflect-arena-range-end.glb'),
  },
};
const P4_CYCLE_LOOP_TICKS: Record<'melee' | 'ranged', number> = {
  melee: 18,
  ranged: 20,
};
const P4_CYCLE_LOOP_PLAY_TICKS = 3;
const P4_CYCLE_END_TICKS = 2;

const VOID_MODEL_URL = getModelUrl('tfa/ocellus/void.glb');

const VOID_SPAWN_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/void-spawn.glb'),
  cycles: 30,
};

const VOID_ORB_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/void-orb.glb'),
  cycles: 30,
};

const VOID_DROP_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/void-drop.glb'),
  cycles: 35,
};

const VOID_IMPACT_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/void-impact.glb'),
  cycles: 30,
};

const ORB_PLAYS = 2;
const ORB_HEIGHT = 452;
const MIN_VOID_FOLLOW_TICKS = 2;

const DEBRIS_MODEL_URL = getModelUrl('tfa/ocellus/debris.glb');
const DEBRIS_FALL_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ocellus/debris-fall.glb'),
  cycles: 154,
};
const DEBRIS_FALL_START_TICKS_BEFORE_LISTED = 5;

const CRACKS_MODEL_URL = getModelUrl('tfa/ocellus/cracks.glb');

const CENSER_MODEL_URLS: Record<OcellusCenser, string> = {
  [OcellusCenser.ARMADYLEAN]: getModelUrl('tfa/ocellus/censer-armadylean.glb'),
  [OcellusCenser.BANDOSIAN]: getModelUrl('tfa/ocellus/censer-bandosian.glb'),
  [OcellusCenser.SARADOMIN]: getModelUrl('tfa/ocellus/censer-saradomin.glb'),
  [OcellusCenser.ZAROSIAN]: getModelUrl('tfa/ocellus/censer-zarosian.glb'),
};

const CENSER_ACTIVATE_MODEL_URLS: Record<OcellusCenser, string> = {
  [OcellusCenser.ARMADYLEAN]: getModelUrl(
    'tfa/ocellus/censer-armadylean-activate.glb',
  ),
  [OcellusCenser.BANDOSIAN]: getModelUrl(
    'tfa/ocellus/censer-bandosian-activate.glb',
  ),
  [OcellusCenser.SARADOMIN]: getModelUrl(
    'tfa/ocellus/censer-saradomin-activate.glb',
  ),
  [OcellusCenser.ZAROSIAN]: getModelUrl(
    'tfa/ocellus/censer-zarosian-activate.glb',
  ),
};

const CENSER_INACTIVE_MODEL_URLS: Record<OcellusCenser, string> = {
  [OcellusCenser.ARMADYLEAN]: getModelUrl(
    'tfa/ocellus/censer-armadylean-inactive.glb',
  ),
  [OcellusCenser.BANDOSIAN]: getModelUrl(
    'tfa/ocellus/censer-bandosian-inactive.glb',
  ),
  [OcellusCenser.SARADOMIN]: getModelUrl(
    'tfa/ocellus/censer-saradomin-inactive.glb',
  ),
  [OcellusCenser.ZAROSIAN]: getModelUrl(
    'tfa/ocellus/censer-zarosian-inactive.glb',
  ),
};

const CENSER_GLOW_SPOT_ANIMS: Record<OcellusCenser, SpotAnimDefinition> = {
  [OcellusCenser.ARMADYLEAN]: {
    modelUrl: getModelUrl('tfa/ocellus/censer-armadylean-glow.glb'),
    cycles: 67,
  },
  [OcellusCenser.BANDOSIAN]: {
    modelUrl: getModelUrl('tfa/ocellus/censer-bandosian-glow.glb'),
    cycles: 67,
  },
  [OcellusCenser.SARADOMIN]: {
    modelUrl: getModelUrl('tfa/ocellus/censer-saradomin-glow.glb'),
    cycles: 67,
  },
  [OcellusCenser.ZAROSIAN]: {
    modelUrl: getModelUrl('tfa/ocellus/censer-zarosian-glow.glb'),
    cycles: 67,
  },
};

type Quadrant = 'ne' | 'nw' | 'se' | 'sw';

const ALL_QUADRANTS: Quadrant[] = ['ne', 'nw', 'se', 'sw'];

type CardinalDirection = 'e' | 'n' | 's' | 'w';

const ALL_CARDINAL_DIRECTIONS: CardinalDirection[] = ['e', 'n', 's', 'w'];

const ARENA_CENTER_TILE: Coords = { x: 4127, y: 5673 };
const ARENA_RADIUS = 16;

const QUADRANT_START_DISTANCE_FROM_CENTER = 2;
const QUADRANT_SIZE = 11;

const ARENA_BRIDGE_MODEL_URL = getModelUrl('tfa/ocellus/arena-bridge.glb');
const ARENA_CENTER_MODEL_URL = getModelUrl('tfa/ocellus/arena-center.glb');
const ARENA_LANDING_MODEL_URL = getModelUrl('tfa/ocellus/arena-landing.glb');

const ARENA_ARM_MODEL_URLS = [
  getModelUrl('tfa/ocellus/arena-arm-e.glb'),
  getModelUrl('tfa/ocellus/arena-arm-n.glb'),
  getModelUrl('tfa/ocellus/arena-arm-s.glb'),
  getModelUrl('tfa/ocellus/arena-arm-w.glb'),
];

const ARENA_CRACKING_ARM_MODEL_URLS = [
  getModelUrl('tfa/ocellus/arena-arm-e-cracking.glb'),
  getModelUrl('tfa/ocellus/arena-arm-n-cracking.glb'),
  getModelUrl('tfa/ocellus/arena-arm-s-cracking.glb'),
  getModelUrl('tfa/ocellus/arena-arm-w-cracking.glb'),
];

const ARENA_COLLAPSING_ARM_MODEL_URLS = [
  getModelUrl('tfa/ocellus/arena-arm-e-collapsing.glb'),
  getModelUrl('tfa/ocellus/arena-arm-n-collapsing.glb'),
  getModelUrl('tfa/ocellus/arena-arm-s-collapsing.glb'),
  getModelUrl('tfa/ocellus/arena-arm-w-collapsing.glb'),
];

const ARENA_SLICE_MODEL_URLS: Record<Quadrant, string[]> = {
  ne: [
    getModelUrl('tfa/ocellus/arena-ne-slice-1.glb'),
    getModelUrl('tfa/ocellus/arena-ne-slice-2.glb'),
  ],
  nw: [
    getModelUrl('tfa/ocellus/arena-nw-slice-1.glb'),
    getModelUrl('tfa/ocellus/arena-nw-slice-2.glb'),
  ],
  se: [
    getModelUrl('tfa/ocellus/arena-se-slice-1.glb'),
    getModelUrl('tfa/ocellus/arena-se-slice-2.glb'),
  ],
  sw: [
    getModelUrl('tfa/ocellus/arena-sw-slice-1.glb'),
    getModelUrl('tfa/ocellus/arena-sw-slice-2.glb'),
  ],
};

const ARENA_COLLAPSE_MODEL_URLS: Record<Quadrant, string[]> = {
  ne: [
    getModelUrl('tfa/ocellus/arena-ne-collapse-1.glb'),
    getModelUrl('tfa/ocellus/arena-ne-collapse-2.glb'),
    getModelUrl('tfa/ocellus/arena-ne-collapse-3.glb'),
  ],
  nw: [
    getModelUrl('tfa/ocellus/arena-nw-collapse-1.glb'),
    getModelUrl('tfa/ocellus/arena-nw-collapse-2.glb'),
    getModelUrl('tfa/ocellus/arena-nw-collapse-3.glb'),
  ],
  se: [
    getModelUrl('tfa/ocellus/arena-se-collapse-1.glb'),
    getModelUrl('tfa/ocellus/arena-se-collapse-2.glb'),
    getModelUrl('tfa/ocellus/arena-se-collapse-3.glb'),
  ],
  sw: [
    getModelUrl('tfa/ocellus/arena-sw-collapse-1.glb'),
    getModelUrl('tfa/ocellus/arena-sw-collapse-2.glb'),
    getModelUrl('tfa/ocellus/arena-sw-collapse-3.glb'),
  ],
};

const ARENA_STONES_MODEL_URLS: Record<CardinalDirection, string> = {
  e: getModelUrl('tfa/ocellus/arena-stones-e.glb'),
  n: getModelUrl('tfa/ocellus/arena-stones-n.glb'),
  s: getModelUrl('tfa/ocellus/arena-stones-s.glb'),
  w: getModelUrl('tfa/ocellus/arena-stones-w.glb'),
};

const ARENA_STONES_SPAWN_MODEL_URLS: Record<CardinalDirection, string> = {
  e: getModelUrl('tfa/ocellus/arena-stones-e-spawn.glb'),
  n: getModelUrl('tfa/ocellus/arena-stones-n-spawn.glb'),
  s: getModelUrl('tfa/ocellus/arena-stones-s-spawn.glb'),
  w: getModelUrl('tfa/ocellus/arena-stones-w-spawn.glb'),
};

const ARENA_STONES_DESPAWN_MODEL_URLS: Record<CardinalDirection, string> = {
  e: getModelUrl('tfa/ocellus/arena-stones-e-despawn.glb'),
  n: getModelUrl('tfa/ocellus/arena-stones-n-despawn.glb'),
  s: getModelUrl('tfa/ocellus/arena-stones-s-despawn.glb'),
  w: getModelUrl('tfa/ocellus/arena-stones-w-despawn.glb'),
};

const QUADRANTS_BESIDE_STONES: Record<CardinalDirection, Quadrant[]> = {
  e: ['ne', 'se'],
  n: ['ne', 'nw'],
  s: ['se', 'sw'],
  w: ['nw', 'sw'],
};

const ARMS_CRACKING_TICKS_AFTER_P2_END = 4;
const ARMS_COLLAPSING_TICKS_AFTER_P2_END = 9;
const ARMS_GONE_TICKS_AFTER_P2_END = 12;
const FIRST_QUADRANT_START_TICKS_AFTER_P2_END = 14;
const QUADRANT_COLLAPSE_TICKS_AFTER_QUADRANT_END = 13;
const QUADRANT_GONE_TICKS_AFTER_QUADRANT_END = 18;
const STONES_SPAWN_TICKS_AFTER_P2_END = 9;
const STONES_STANDING_TICKS_AFTER_P2_END = 11;
const STONES_DESPAWN_TICKS_AFTER_QUADRANT_END = 17;
const STONES_GONE_TICKS_AFTER_QUADRANT_END = 20;

// Models that are always loaded with the page. Other models that only appear
// while playing with interpolation active are loaded dynamically.
export const ENTITY_MODELS = [
  ...ARENA_ARM_MODEL_URLS,
  ARENA_BRIDGE_MODEL_URL,
  ARENA_CENTER_MODEL_URL,
  ARENA_LANDING_MODEL_URL,
  ...ALL_QUADRANTS.flatMap((quadrant) => ARENA_SLICE_MODEL_URLS[quadrant]),
  ...ALL_CARDINAL_DIRECTIONS.map(
    (direction) => ARENA_STONES_MODEL_URLS[direction],
  ),
  ...Object.values(CENSER_ACTIVATE_MODEL_URLS),
  ...Object.values(CENSER_INACTIVE_MODEL_URLS),
  ...Object.values(CENSER_MODEL_URLS),
  CRACKS_MODEL_URL,
  DEBRIS_MODEL_URL,
  P1_MAGIC_PROJECTILE.modelUrl,
  P1_RANGED_PROJECTILE.modelUrl,
  P1_SLAM_SPOT_ANIM.modelUrl,
  P1_VINE_DIAGONAL_END_SPOT_ANIM.modelUrl,
  P1_VINE_DIAGONAL_SPOT_ANIM.modelUrl,
  P1_VINE_DIAGONAL_START_SPOT_ANIM.modelUrl,
  P1_VINE_STRAIGHT_END_SPOT_ANIM.modelUrl,
  P1_VINE_STRAIGHT_SPOT_ANIM.modelUrl,
  P1_VINE_STRAIGHT_START_SPOT_ANIM.modelUrl,
  P2_ORANGE_PORTAL_MODEL_URL,
  P2_POOL_SPOT_ANIM.modelUrl,
  P2_PORTAL_PROJECTILE.modelUrl,
  P2_PURPLE_PORTAL_MODEL_URL,
  P2_TELEPORT_DESPAWN_MODEL_URL,
  P2_TELEPORT_MODEL_URL,
  P2_TELEPORT_SPAWN_MODEL_URL,
  P3_INSOLENCE_SPOT_ANIM.modelUrl,
  P3_SLASH_SPOT_ANIM.modelUrl,
  P4_CYCLE_MODEL_URLS.melee.loop,
  P4_CYCLE_MODEL_URLS.ranged.loop,
  VOID_MODEL_URL,
];

type Vine = {
  eventTick: number;
  tiles: Coords[];
  orientation: number;
  pieces: VinePieces;
};

type Censer = {
  position: Coords;
  active: boolean;
  useTick: number | null;
};

type Portal = {
  arm: CardinalDirection;
  index: number;
  purple: boolean;
  colorStartTick: number;
};

type PortalSet = {
  occupiedQuadrants: Set<Quadrant>;
  safeArea: Coords | null;
};

type ActiveObjects = Map<
  string,
  { tile: Coords; firstTick: number; lastTick: number | null }
>;

type P1State = {
  phase: 'p1';
  vines: Vine[];
};

type P2State = {
  phase: 'p2';
  portals: Portal[];
  portalSet: PortalSet | null;
};

type P3State = {
  phase: 'p3';
  remainingQuadrants: Set<Quadrant>;
  quadrantEndTicks: Map<Quadrant, number>;
};

type PhaseState = P1State | P2State | P3State;

type OcellusState = {
  p2EndTick: number | null;
  censers: Map<OcellusCenser, Censer>;
  objects: Record<
    'cracks' | 'debris' | 'pools' | 'teleports' | 'voids',
    ActiveObjects
  >;
  phaseState: PhaseState;
};

type TickContext = {
  state: OcellusState;
  byTick: AnyEntity[][];
  tick: number;
  events: Event[];
  nextEvents: Event[];
  ocellus: EnhancedRoomNpc | null;
  playerState: PlayerStateMap;
  interpolating: boolean;
};

export function entitiesByTick(
  ocellus: EnhancedRoomNpc | null,
  playerState: PlayerStateMap,
  eventsByTick: EventTickMap,
  eventsByType: EventTypeMap,
  recordingStartTick: number,
  totalTicks: number,
  interpolating: boolean,
): AnyEntity[][] {
  const byTick: AnyEntity[][] = Array.from({ length: totalTicks }, () => []);
  const state: OcellusState = {
    p2EndTick: initialP2EndTick(ocellus, eventsByType),
    censers: new Map(),
    objects: {
      cracks: new Map(),
      debris: new Map(),
      pools: new Map(),
      teleports: new Map(),
      voids: new Map(),
    },
    phaseState: initialPhaseState(ocellus, eventsByTick[recordingStartTick]),
  };

  for (let tick = 0; tick < totalTicks; tick++) {
    const ctx: TickContext = {
      state,
      byTick,
      tick,
      events: eventsByTick[tick] ?? [],
      nextEvents: eventsByTick[tick + 1] ?? [],
      ocellus,
      playerState,
      interpolating,
    };

    updatePhaseState(ctx);
    updateObjects(ctx);

    emitStaticObjects(ctx);
    addAttacks(ctx);
    addProjectiles(ctx);

    const { phaseState } = state;
    switch (phaseState.phase) {
      case 'p1':
        addVines(phaseState, ctx);
        break;
      case 'p2':
        addPortals(phaseState, ctx);
        addSafeAreas(phaseState, ctx);
        break;
      case 'p3':
        addVoidBombs(ctx);
        addP4Cycle(ctx);
        break;
      default: {
        const _exhaustive: never = phaseState;
        return _exhaustive;
      }
    }
  }

  return byTick;
}

function emitStaticObjects(ctx: TickContext): void {
  addArena(ctx);
  addCensers(ctx);
  addPools(ctx);
  addTeleports(ctx);
  addVoids(ctx);
  addDebris(ctx);
  addCracks(ctx);
}

function addEntity(
  byTick: AnyEntity[][],
  entity: AnyEntity,
  firstTick: number,
  lastTick: number,
): void {
  const lastStageTick = Math.min(lastTick, byTick.length - 1);
  for (let tick = Math.max(firstTick, 0); tick <= lastStageTick; tick++) {
    byTick[tick].push(entity);
  }
}

function addSpotAnim(
  byTick: AnyEntity[][],
  placement: Placement,
  definition: SpotAnimDefinition,
  startCycle: number,
  height: number,
  orientation: number,
  uniqueId: string,
): void {
  const endCycle = startCycle + definition.cycles - 1;
  addEntity(
    byTick,
    new SpotAnimEntity(
      placement,
      definition,
      startCycle,
      height,
      orientation,
      uniqueId,
    ),
    cycleToTick(startCycle),
    cycleToTick(endCycle),
  );
}

function addArenaModels(
  byTick: AnyEntity[][],
  tick: number,
  modelUrls: string[],
  startCycle: number,
  visibleOnlyWhileInterpolating: boolean,
): void {
  for (const url of modelUrls) {
    addEntity(
      byTick,
      new ObjectEntity(
        ARENA_CENTER_TILE,
        {
          kind: 'model',
          url,
          orientation: 0,
          startCycle,
          loop: false,
          cycleWhileNotInterpolating: visibleOnlyWhileInterpolating
            ? null
            : tick * CYCLES_PER_TICK - startCycle,
        },
        url,
      ),
      tick,
      tick,
    );
  }
}

function coordsToQuadrant(coords: Coords): Quadrant {
  const isNorth = coords.y >= ARENA_CENTER_TILE.y;
  const isEast = coords.x >= ARENA_CENTER_TILE.x;
  if (isNorth) {
    return isEast ? 'ne' : 'nw';
  }
  return isEast ? 'se' : 'sw';
}

function inArena(coords: Coords): boolean {
  const distanceFromCenter =
    Math.abs(coords.x - ARENA_CENTER_TILE.x) +
    Math.abs(coords.y - ARENA_CENTER_TILE.y);
  return distanceFromCenter <= ARENA_RADIUS;
}

function initialP2EndTick(
  ocellus: EnhancedRoomNpc | null,
  eventsByType: EventTypeMap,
): number | null {
  if (ocellus?.spawnNpcId !== NpcId.OCELLUS_P2) {
    return null;
  }

  const phaseEvents =
    (eventsByType[EventType.TFA_OCELLUS_PHASE] as TfaOcellusPhaseEvent[]) ?? [];
  for (const event of phaseEvents) {
    const { phase, quadrantNumber } = event.tfaOcellusPhase;
    if (phase === OcellusPhase.P2_END) {
      return null;
    }
    if (phase === OcellusPhase.P3_QUADRANT_START && quadrantNumber === 1) {
      return event.tick - FIRST_QUADRANT_START_TICKS_AFTER_P2_END;
    }
  }
  return null;
}

function initialPhaseState(
  ocellus: EnhancedRoomNpc | null,
  firstTickEvents: Event[] | undefined,
): PhaseState {
  if (ocellus?.spawnNpcId !== NpcId.OCELLUS_P3) {
    return { phase: 'p1', vines: [] };
  }

  const objectsEvent = firstTickEvents?.find(
    (e) => e.type === EventType.TFA_OCELLUS_OBJECTS,
  );
  const voids = objectsEvent?.tfaOcellusObjects.voids ?? [];
  return {
    phase: 'p3',
    remainingQuadrants:
      voids.length === 0
        ? new Set(ALL_QUADRANTS)
        : new Set(voids.map(coordsToQuadrant)),
    quadrantEndTicks: new Map(),
  };
}

function updatePhaseState(ctx: TickContext): void {
  const { state, tick, events, ocellus } = ctx;
  const phaseEvent = events.find((e) => e.type === EventType.TFA_OCELLUS_PHASE);
  if (phaseEvent === undefined) {
    return;
  }

  const { phase } = phaseEvent.tfaOcellusPhase;
  if (phase === OcellusPhase.P2) {
    const portalSpawnTick = tick - PORTALS_SPAWN_TICKS_BEFORE_P2;
    state.phaseState = {
      phase: 'p2',
      portals: ALL_CARDINAL_DIRECTIONS.flatMap((arm) =>
        Array.from({ length: PORTALS_PER_ARM }, (_, index) => ({
          arm,
          index,
          purple: false,
          colorStartTick: portalSpawnTick,
        })),
      ),
      portalSet: null,
    };
    return;
  }

  if (phase === OcellusPhase.P2_END) {
    state.p2EndTick = tick;
    return;
  }

  const isP3Phase =
    phase === OcellusPhase.P3_QUADRANT_START ||
    phase === OcellusPhase.P3_QUADRANT_END ||
    phase === OcellusPhase.P4;
  if (!isP3Phase) {
    return;
  }

  if (state.phaseState.phase !== 'p3') {
    state.phaseState = {
      phase: 'p3',
      remainingQuadrants: new Set(ALL_QUADRANTS),
      quadrantEndTicks: new Map(),
    };
  }

  if (phase === OcellusPhase.P3_QUADRANT_END) {
    const ocellusPosition = ocellus?.stateByTick[tick]?.position ?? null;
    if (ocellusPosition !== null) {
      const endedQuadrant = coordsToQuadrant(ocellusPosition);
      state.phaseState.remainingQuadrants.delete(endedQuadrant);
      state.phaseState.quadrantEndTicks.set(endedQuadrant, tick);
    }
  }
}

function updateObjects(ctx: TickContext): void {
  const { state, tick, events, nextEvents } = ctx;
  const objectsEvent = events.find(
    (e) => e.type === EventType.TFA_OCELLUS_OBJECTS,
  );
  const nextObjectsEvent = nextEvents.find(
    (e) => e.type === EventType.TFA_OCELLUS_OBJECTS,
  );

  if (objectsEvent !== undefined) {
    const nextCensers = new Map<OcellusCenser, Censer>();
    for (const { censer, position, active } of objectsEvent.tfaOcellusObjects
      .censers) {
      const previousUseTick = state.censers.get(censer)?.useTick ?? null;
      nextCensers.set(censer, {
        position,
        active,
        useTick: active ? previousUseTick : null,
      });
    }
    state.censers = nextCensers;
  }

  for (const [objectType, objects] of Object.entries(state.objects) as [
    keyof OcellusState['objects'],
    ActiveObjects,
  ][]) {
    if (objectsEvent !== undefined) {
      const tiles = new Set<string>();
      for (const tile of objectsEvent.tfaOcellusObjects[objectType]) {
        const key = `${tile.x},${tile.y}`;
        tiles.add(key);
        if (!objects.has(key)) {
          objects.set(key, { tile, firstTick: tick, lastTick: null });
        }
      }
      for (const key of objects.keys()) {
        if (!tiles.has(key)) {
          objects.delete(key);
        }
      }
    }

    if (nextObjectsEvent !== undefined) {
      const nextTiles = new Set(
        nextObjectsEvent.tfaOcellusObjects[objectType].map(
          (tile) => `${tile.x},${tile.y}`,
        ),
      );
      for (const [key, object] of objects) {
        if (!nextTiles.has(key)) {
          object.lastTick = tick;
        }
      }
    }
  }
}

function addArena(ctx: TickContext): void {
  const { state, byTick, tick, ocellus } = ctx;
  addArenaModels(byTick, tick, [ARENA_LANDING_MODEL_URL], 0, false);
  const ocellusSpawnedInP3 = ocellus?.spawnNpcId === NpcId.OCELLUS_P3;
  if (!ocellusSpawnedInP3) {
    addArmsAndCenter(byTick, tick, state.p2EndTick);
  }
  for (const quadrant of ALL_QUADRANTS) {
    addQuadrant(state, byTick, tick, quadrant);
  }
  for (const direction of ALL_CARDINAL_DIRECTIONS) {
    addStones(
      state.phaseState,
      byTick,
      tick,
      direction,
      ocellusSpawnedInP3,
      state.p2EndTick,
    );
  }
}

function addArmsAndCenter(
  byTick: AnyEntity[][],
  tick: number,
  p2EndTick: number | null,
): void {
  if (p2EndTick === null) {
    addArenaModels(
      byTick,
      tick,
      [ARENA_BRIDGE_MODEL_URL, ARENA_CENTER_MODEL_URL, ...ARENA_ARM_MODEL_URLS],
      0,
      false,
    );
    return;
  }

  const crackingStartTick = p2EndTick + ARMS_CRACKING_TICKS_AFTER_P2_END;
  const collapsingStartTick = p2EndTick + ARMS_COLLAPSING_TICKS_AFTER_P2_END;
  const armsGoneTick = p2EndTick + ARMS_GONE_TICKS_AFTER_P2_END;
  if (tick < crackingStartTick) {
    addArenaModels(
      byTick,
      tick,
      [ARENA_BRIDGE_MODEL_URL, ARENA_CENTER_MODEL_URL, ...ARENA_ARM_MODEL_URLS],
      0,
      false,
    );
  } else if (tick < collapsingStartTick) {
    addArenaModels(byTick, tick, [ARENA_CENTER_MODEL_URL], 0, false);
    addArenaModels(
      byTick,
      tick,
      ARENA_CRACKING_ARM_MODEL_URLS,
      crackingStartTick * CYCLES_PER_TICK,
      true,
    );
  } else if (tick < armsGoneTick) {
    addArenaModels(
      byTick,
      tick,
      ARENA_COLLAPSING_ARM_MODEL_URLS,
      collapsingStartTick * CYCLES_PER_TICK,
      true,
    );
  }
}

function addQuadrant(
  state: OcellusState,
  byTick: AnyEntity[][],
  tick: number,
  quadrant: Quadrant,
): void {
  const { phaseState } = state;
  if (
    phaseState.phase !== 'p3' ||
    phaseState.remainingQuadrants.has(quadrant)
  ) {
    addArenaModels(byTick, tick, ARENA_SLICE_MODEL_URLS[quadrant], 0, false);
    return;
  }

  const quadrantEndTick = phaseState.quadrantEndTicks.get(quadrant);
  if (quadrantEndTick === undefined) {
    return;
  }

  const collapseStartTick =
    quadrantEndTick + QUADRANT_COLLAPSE_TICKS_AFTER_QUADRANT_END;
  const quadrantGoneTick =
    quadrantEndTick + QUADRANT_GONE_TICKS_AFTER_QUADRANT_END;
  if (tick < collapseStartTick) {
    addArenaModels(byTick, tick, ARENA_SLICE_MODEL_URLS[quadrant], 0, false);
  } else if (tick < quadrantGoneTick) {
    addArenaModels(
      byTick,
      tick,
      ARENA_COLLAPSE_MODEL_URLS[quadrant],
      collapseStartTick * CYCLES_PER_TICK,
      true,
    );
  }
}

function addStones(
  state: PhaseState,
  byTick: AnyEntity[][],
  tick: number,
  direction: CardinalDirection,
  ocellusSpawnedInP3: boolean,
  p2EndTick: number | null,
): void {
  const adjacentQuadrants = QUADRANTS_BESIDE_STONES[direction];
  const adjacentQuadrantsRemain =
    state.phase !== 'p3' ||
    adjacentQuadrants.every((quadrant) =>
      state.remainingQuadrants.has(quadrant),
    );

  if (adjacentQuadrantsRemain) {
    if (ocellusSpawnedInP3) {
      addArenaModels(
        byTick,
        tick,
        [ARENA_STONES_MODEL_URLS[direction]],
        0,
        false,
      );
      return;
    }

    if (p2EndTick === null) {
      return;
    }

    const spawnStartTick = p2EndTick + STONES_SPAWN_TICKS_AFTER_P2_END;
    const standingStartTick = p2EndTick + STONES_STANDING_TICKS_AFTER_P2_END;
    if (tick < spawnStartTick) {
      return;
    }
    if (tick < standingStartTick) {
      addArenaModels(
        byTick,
        tick,
        [ARENA_STONES_SPAWN_MODEL_URLS[direction]],
        spawnStartTick * CYCLES_PER_TICK,
        true,
      );
    } else {
      addArenaModels(
        byTick,
        tick,
        [ARENA_STONES_MODEL_URLS[direction]],
        0,
        false,
      );
    }
    return;
  }

  const quadrantDestroyedBeforeRecording = adjacentQuadrants.some(
    (quadrant) =>
      !state.remainingQuadrants.has(quadrant) &&
      !state.quadrantEndTicks.has(quadrant),
  );
  if (quadrantDestroyedBeforeRecording) {
    return;
  }

  const firstQuadrantEndTick = Math.min(
    ...adjacentQuadrants.flatMap(
      (quadrant) => state.quadrantEndTicks.get(quadrant) ?? [],
    ),
  );
  const despawnStartTick =
    firstQuadrantEndTick + STONES_DESPAWN_TICKS_AFTER_QUADRANT_END;
  const stonesGoneTick =
    firstQuadrantEndTick + STONES_GONE_TICKS_AFTER_QUADRANT_END;
  if (tick < despawnStartTick) {
    addArenaModels(
      byTick,
      tick,
      [ARENA_STONES_MODEL_URLS[direction]],
      0,
      false,
    );
  } else if (tick < stonesGoneTick) {
    addArenaModels(
      byTick,
      tick,
      [ARENA_STONES_DESPAWN_MODEL_URLS[direction]],
      despawnStartTick * CYCLES_PER_TICK,
      true,
    );
  }
}

function addCensers(ctx: TickContext): void {
  const { state, byTick, tick, events, playerState, interpolating } = ctx;
  for (const event of events) {
    if (event.type !== EventType.TFA_OCELLUS_CENSER) {
      continue;
    }
    const { censer } = event.tfaOcellusCenser;
    const usedCenser = state.censers.get(censer);
    if (usedCenser !== undefined) {
      usedCenser.useTick = tick;
    }
    if (interpolating) {
      addCenserGlow(byTick, tick, censer, playerState);
    }
  }

  for (const [censer, { position, active, useTick }] of state.censers) {
    let url = CENSER_MODEL_URLS[censer];
    let startCycle = 0;
    let loop = true;
    if (!active) {
      url = CENSER_INACTIVE_MODEL_URLS[censer];
    } else if (useTick !== null) {
      url = CENSER_ACTIVATE_MODEL_URLS[censer];
      startCycle = useTick * CYCLES_PER_TICK;
      loop = false;
    }
    addEntity(
      byTick,
      new ObjectEntity(
        position,
        {
          kind: 'model',
          url,
          orientation: 0,
          startCycle,
          loop,
          cycleWhileNotInterpolating: loop
            ? 0
            : tick * CYCLES_PER_TICK - startCycle,
        },
        url,
      ),
      tick,
      tick,
    );
  }
}

function addCenserGlow(
  byTick: AnyEntity[][],
  tick: number,
  censer: OcellusCenser,
  playerState: PlayerStateMap,
): void {
  for (const [username, player] of playerState) {
    const playerTick = player.stateByTick[tick] ?? null;
    if (playerTick === null || playerTick.isDead) {
      continue;
    }
    addSpotAnim(
      byTick,
      { kind: 'entity', id: PlayerEntity.uniqueId(username) },
      CENSER_GLOW_SPOT_ANIMS[censer],
      tick * CYCLES_PER_TICK,
      0,
      0,
      `censer-glow-${tick}-${username}`,
    );
  }
}

function addVines(state: P1State, ctx: TickContext): void {
  const { byTick, tick, events, ocellus, interpolating } = ctx;
  const ocellusState = ocellus?.stateByTick[tick] ?? null;
  if (ocellusState === null) {
    return;
  }

  const vineAttacked = ocellusState.attacks.some(
    (a) => a.attack === NpcAttack.TFA_OCELLUS_P1_VINE,
  );
  if (vineAttacked) {
    const endingVine = state.vines.shift();
    if (endingVine !== undefined) {
      addEndingVine(byTick, tick, endingVine, interpolating);
    }
  }

  const vineEvent = events.find((e) => e.type === EventType.TFA_OCELLUS_VINE);
  if (vineEvent !== undefined) {
    const vine = vineFromEvent(vineEvent, tick);
    if (vine !== null) {
      state.vines.push(vine);
      if (interpolating) {
        addGrowingVine(byTick, tick, vine, interpolating);
      }
    }
  }

  if (!interpolating) {
    for (const vine of state.vines) {
      addGrowingVine(byTick, tick, vine, interpolating);
    }
  }
}

function vineFromEvent(event: TfaOcellusVineEvent, tick: number): Vine | null {
  const layout = VINE_LAYOUT_BY_DIRECTION[event.tfaOcellusVine.direction];
  const farEndTile: Coords = { x: event.xCoord, y: event.yCoord };
  const distanceFromCenter = Math.max(
    Math.abs(farEndTile.x - ARENA_CENTER_TILE.x),
    Math.abs(farEndTile.y - ARENA_CENTER_TILE.y),
  );
  const tileCount = layout.diagonal
    ? DIAGONAL_VINE_TILES_BY_DISTANCE_FROM_CENTER.get(distanceFromCenter)
    : STRAIGHT_VINE_TILES;
  if (tileCount === undefined) {
    return null;
  }

  const tiles = Array.from({ length: tileCount }, (_, tileIndex) => ({
    x: farEndTile.x + tileIndex * layout.stepTowardsOcellus.x,
    y: farEndTile.y + tileIndex * layout.stepTowardsOcellus.y,
  }));
  return {
    eventTick: tick,
    tiles,
    orientation: layout.orientation,
    pieces: layout.diagonal ? DIAGONAL_VINE_PIECES : STRAIGHT_VINE_PIECES,
  };
}

function addGrowingVine(
  byTick: AnyEntity[][],
  tick: number,
  vine: Vine,
  interpolating: boolean,
): void {
  for (const [tileIndex, tile] of vine.tiles.entries()) {
    const piece =
      tileIndex === 0 ? vine.pieces.startPiece : vine.pieces.plainPiece;
    const startCycle = vine.eventTick * CYCLES_PER_TICK + tileIndex;
    const lastCycle = piece.cycles - 1;
    const uniqueId = `p1-vine-${vine.eventTick}-${tileIndex}`;
    addTilePiece(
      byTick,
      tick,
      tile,
      piece,
      startCycle,
      vine.orientation,
      lastCycle,
      uniqueId,
      interpolating,
    );
  }
}

function addEndingVine(
  byTick: AnyEntity[][],
  tick: number,
  vine: Vine,
  interpolating: boolean,
): void {
  for (const [tileIndex, tile] of vine.tiles.entries()) {
    const startCycle = tick * CYCLES_PER_TICK + tileIndex;
    const firstCycle = 0;
    const uniqueId = `p1-vine-end-${vine.eventTick}-${tileIndex}`;
    addTilePiece(
      byTick,
      tick,
      tile,
      vine.pieces.endPiece,
      startCycle,
      vine.orientation,
      firstCycle,
      uniqueId,
      interpolating,
    );
  }
}

function addTilePiece(
  byTick: AnyEntity[][],
  tick: number,
  tile: Coords,
  piece: SpotAnimDefinition,
  startCycle: number,
  orientation: number,
  cycleWhileNotInterpolating: number,
  uniqueId: string,
  interpolating: boolean,
): void {
  if (interpolating) {
    addSpotAnim(
      byTick,
      { kind: 'tile', tile },
      piece,
      startCycle,
      0,
      orientation,
      uniqueId,
    );
    return;
  }

  addEntity(
    byTick,
    new SpotAnimEntity(
      { kind: 'tile', tile },
      piece,
      startCycle,
      0,
      orientation,
      uniqueId,
      cycleWhileNotInterpolating,
    ),
    tick,
    tick,
  );
}

function addAttacks(ctx: TickContext): void {
  const { byTick, tick, events, ocellus, interpolating } = ctx;
  const ocellusState = ocellus?.stateByTick[tick] ?? null;
  if (ocellusState === null) {
    return;
  }

  for (const { attack } of ocellusState.attacks) {
    switch (attack) {
      case NpcAttack.TFA_OCELLUS_P1_SLAM:
        addSlam(
          byTick,
          tick,
          ocellusState.position,
          ocellusState.size,
          interpolating,
        );
        break;
      case NpcAttack.TFA_OCELLUS_P3_SLASH:
      case NpcAttack.TFA_OCELLUS_P3_INSOLENCE:
        addSlash(
          byTick,
          tick,
          events,
          ocellusState.position,
          ocellusState.size,
          interpolating,
        );
        break;
      case NpcAttack.TFA_OCELLUS_P3_UNTETHER_OUT:
        addUntetherFloor(
          byTick,
          tick,
          ocellusState.position,
          ocellusState.size,
          interpolating,
        );
        break;
    }
  }
}

function addSlam(
  byTick: AnyEntity[][],
  tick: number,
  ocellusPosition: Coords,
  ocellusSize: number,
  interpolating: boolean,
): void {
  const innerRingStartCycle = tick * CYCLES_PER_TICK;
  const outerRingStartCycle =
    innerRingStartCycle + SLAM_OUTER_RING_DELAY_CYCLES;
  const outerRingFirstOffset = -2;
  const outerRingLastOffset = ocellusSize + 1;

  for (let dx = outerRingFirstOffset; dx <= outerRingLastOffset; dx++) {
    for (let dy = outerRingFirstOffset; dy <= outerRingLastOffset; dy++) {
      const insideOcellus =
        dx >= 0 && dx < ocellusSize && dy >= 0 && dy < ocellusSize;
      if (insideOcellus) {
        continue;
      }

      const tile = { x: ocellusPosition.x + dx, y: ocellusPosition.y + dy };
      if (!inArena(tile)) {
        continue;
      }

      const inOuterRing =
        dx === outerRingFirstOffset ||
        dx === outerRingLastOffset ||
        dy === outerRingFirstOffset ||
        dy === outerRingLastOffset;
      const startCycle = inOuterRing
        ? outerRingStartCycle
        : innerRingStartCycle;
      const orientation = pseudoRandomQuarterTurns(tile) * 512;
      const firstCycle = 0;
      const uniqueId = `p1-slam-${tick}-${tile.x}-${tile.y}`;
      addTilePiece(
        byTick,
        tick,
        tile,
        P1_SLAM_SPOT_ANIM,
        startCycle,
        orientation,
        firstCycle,
        uniqueId,
        interpolating,
      );
    }
  }
}

function addSlash(
  byTick: AnyEntity[][],
  tick: number,
  events: Event[],
  ocellusPosition: Coords,
  ocellusSize: number,
  interpolating: boolean,
): void {
  const slashEvent = events.find((e) => e.type === EventType.TFA_OCELLUS_SLASH);
  if (slashEvent === undefined) {
    return;
  }

  const { tiles, insolence } = slashEvent.tfaOcellusSlash;
  const definition = insolence ? P3_INSOLENCE_SPOT_ANIM : P3_SLASH_SPOT_ANIM;
  const ocellusCenter = centerOf(ocellusPosition, ocellusSize);

  for (const tile of tiles) {
    const distance = Math.max(
      Math.abs(tile.x - ocellusCenter.x),
      Math.abs(tile.y - ocellusCenter.y),
    );
    const delayTiles = insolence ? distance : distance - 1;
    addTilePiece(
      byTick,
      tick,
      tile,
      definition,
      tick * CYCLES_PER_TICK + delayTiles * SLASH_DELAY_CYCLES_PER_TILE,
      0,
      SLASH_CYCLE_WHILE_NOT_INTERPOLATING,
      `p3-slash-${tick}-${tile.x}-${tile.y}`,
      interpolating,
    );
  }
}

function addUntetherFloor(
  byTick: AnyEntity[][],
  tick: number,
  ocellusPosition: Coords,
  ocellusSize: number,
  interpolating: boolean,
): void {
  const middleTile = centerOf(ocellusPosition, ocellusSize);
  const quadrant = coordsToQuadrant(middleTile);

  if (interpolating) {
    addSpotAnim(
      byTick,
      { kind: 'tile', tile: middleTile },
      P3_UNTETHER_FLOOR_SPOT_ANIM,
      (tick - UNTETHER_FLOOR_START_TICKS_BEFORE_OUT) * CYCLES_PER_TICK,
      0,
      QUADRANT_ORIENTATIONS[quadrant],
      `p3-untether-floor-${tick}`,
    );
    return;
  }

  const { horizontal, vertical } = ARMS_BESIDE_QUADRANTS[quadrant];
  const quadrantEndDistanceFromCenter =
    QUADRANT_START_DISTANCE_FROM_CENTER + QUADRANT_SIZE - 1;
  const quadrantSouthwestTile = {
    x:
      horizontal === 'e'
        ? ARENA_CENTER_TILE.x + QUADRANT_START_DISTANCE_FROM_CENTER
        : ARENA_CENTER_TILE.x - quadrantEndDistanceFromCenter,
    y:
      vertical === 'n'
        ? ARENA_CENTER_TILE.y + QUADRANT_START_DISTANCE_FROM_CENTER
        : ARENA_CENTER_TILE.y - quadrantEndDistanceFromCenter,
  };
  const ocellusRect = {
    ...ocellusPosition,
    width: ocellusSize,
    height: ocellusSize,
  };

  const quadrantTiles: Coords[] = [];
  for (let dx = 0; dx < QUADRANT_SIZE; dx++) {
    for (let dy = 0; dy < QUADRANT_SIZE; dy++) {
      const tile = {
        x: quadrantSouthwestTile.x + dx,
        y: quadrantSouthwestTile.y + dy,
      };
      if (inArena(tile) && !inRect(tile, ocellusRect)) {
        quadrantTiles.push(tile);
      }
    }
  }

  const quadrantDangerTick = tick - UNTETHER_DANGER_TICKS_BEFORE_OUT;
  addEntity(
    byTick,
    new TileSetEntity(
      quadrantTiles,
      DANGER_AREA_COLOR,
      DANGER_AREA_OPACITY,
      `p3-untether-quadrant-${tick}`,
    ),
    quadrantDangerTick,
    quadrantDangerTick,
  );
  addEntity(
    byTick,
    new AreaEntity(
      ocellusPosition,
      {
        x: ocellusPosition.x + ocellusSize,
        y: ocellusPosition.y + ocellusSize,
      },
      DANGER_AREA_COLOR,
      `p3-untether-ocellus-${tick}`,
    ),
    tick,
    tick,
  );
}

function addProjectiles(ctx: TickContext): void {
  const { byTick, tick, ocellus, playerState } = ctx;
  if (ocellus === null) {
    return;
  }

  const attack = ocellus.stateByTick[tick]?.attacks.find(
    (a) =>
      a.attack === NpcAttack.TFA_OCELLUS_P1_MAGE ||
      a.attack === NpcAttack.TFA_OCELLUS_P1_RANGE,
  );
  if (attack === undefined) {
    return;
  }

  const definition =
    attack.attack === NpcAttack.TFA_OCELLUS_P1_MAGE
      ? P1_MAGIC_PROJECTILE
      : P1_RANGED_PROJECTILE;

  const previousState = ocellus.stateByTick[tick - 1] ?? null;
  if (previousState === null) {
    return;
  }

  const center = centerOf(previousState.position, previousState.size);
  const startCycle = tick * CYCLES_PER_TICK + LAUNCH_CYCLE;

  for (const [username, player] of playerState) {
    const playerTick = player.stateByTick[tick] ?? null;
    const previousPlayerTick = player.stateByTick[tick - 1] ?? null;
    if (
      playerTick === null ||
      playerTick.isDead ||
      previousPlayerTick === null
    ) {
      continue;
    }

    const distance = Math.max(
      Math.abs(previousPlayerTick.xCoord - center.x),
      Math.abs(previousPlayerTick.yCoord - center.y),
    );
    const endCycle =
      startCycle +
      (distance <= NEAR_DISTANCE ? NEAR_FLIGHT_CYCLES : FAR_FLIGHT_CYCLES);

    addEntity(
      byTick,
      new ProjectileEntity(
        { kind: 'entity', id: NpcEntity.uniqueId(ocellus.roomId) },
        { kind: 'entity', id: PlayerEntity.uniqueId(username) },
        definition,
        startCycle,
        endCycle,
        `auto-${tick}-${username}`,
      ),
      cycleToTick(startCycle),
      cycleToTick(endCycle),
    );
  }
}

function addPortals(state: P2State, ctx: TickContext): void {
  const { byTick, tick, events, ocellus, playerState } = ctx;
  const { p2EndTick } = ctx.state;
  const portalsFired =
    ocellus?.stateByTick[tick]?.attacks.some(
      (a) => a.attack === NpcAttack.TFA_OCELLUS_P2_PORTALS,
    ) === true;
  if (portalsFired && state.portalSet !== null) {
    addPortalProjectiles(state, byTick, tick);
    for (const portal of state.portals) {
      setPortalColor(portal, false, tick);
    }
    state.portalSet = null;
  }

  const portalsEvent = events.find(
    (e) => e.type === EventType.TFA_OCELLUS_PORTALS,
  );
  if (portalsEvent !== undefined) {
    const { safeArea } = portalsEvent.tfaOcellusPortals;
    const occupiedQuadrants = new Set<Quadrant>();
    for (const player of playerState.values()) {
      const playerTick = player.stateByTick[tick] ?? null;
      if (playerTick === null || playerTick.isDead) {
        continue;
      }
      const onArm =
        playerTick.xCoord === ARENA_CENTER_TILE.x ||
        playerTick.yCoord === ARENA_CENTER_TILE.y;
      if (!onArm) {
        occupiedQuadrants.add(
          coordsToQuadrant({ x: playerTick.xCoord, y: playerTick.yCoord }),
        );
      }
    }

    for (const portal of state.portals) {
      let safeIndex: number | null = null;
      if (safeArea !== null) {
        safeIndex = isHorizontalArm(portal.arm) ? safeArea.x : safeArea.y;
      }
      const besideOccupiedQuadrant = P2_PORTAL_LANES[portal.arm].some((lane) =>
        occupiedQuadrants.has(lane.quadrant),
      );
      setPortalColor(
        portal,
        besideOccupiedQuadrant && portal.index !== safeIndex,
        tick,
      );
    }
    state.portalSet = { occupiedQuadrants, safeArea };
  }

  const portalsGone =
    p2EndTick !== null &&
    tick >= p2EndTick + ARMS_CRACKING_TICKS_AFTER_P2_END - 1;
  if (portalsGone) {
    return;
  }

  const phaseEvent = events.find((e) => e.type === EventType.TFA_OCELLUS_PHASE);
  const firstTick =
    phaseEvent?.tfaOcellusPhase.phase === OcellusPhase.P2
      ? tick - PORTALS_SPAWN_TICKS_BEFORE_P2
      : tick;
  for (const portal of state.portals) {
    addEntity(byTick, portalEntity(portal), firstTick, tick);
  }
}

function isHorizontalArm(arm: CardinalDirection): boolean {
  return arm === 'e' || arm === 'w';
}

function portalLowerTile(arm: CardinalDirection, index: number): Coords {
  const distanceFromCenter = 2 * index + 1;
  switch (arm) {
    case 'e':
      return {
        x: ARENA_CENTER_TILE.x + distanceFromCenter,
        y: ARENA_CENTER_TILE.y,
      };
    case 'n':
      return {
        x: ARENA_CENTER_TILE.x,
        y: ARENA_CENTER_TILE.y + distanceFromCenter,
      };
    case 's':
      return {
        x: ARENA_CENTER_TILE.x,
        y: ARENA_CENTER_TILE.y - distanceFromCenter - 1,
      };
    case 'w':
      return {
        x: ARENA_CENTER_TILE.x - distanceFromCenter - 1,
        y: ARENA_CENTER_TILE.y,
      };
    default: {
      const _exhaustive: never = arm;
      return _exhaustive;
    }
  }
}

function setPortalColor(portal: Portal, purple: boolean, tick: number): void {
  if (portal.purple !== purple) {
    portal.purple = purple;
    portal.colorStartTick = tick;
  }
}

function portalEntity(portal: Portal): ObjectEntity {
  const lowerTile = portalLowerTile(portal.arm, portal.index);
  const horizontalArm = isHorizontalArm(portal.arm);
  const position = horizontalArm
    ? { x: lowerTile.x + 0.5, y: lowerTile.y }
    : { x: lowerTile.x, y: lowerTile.y + 0.5 };
  const url = portal.purple
    ? P2_PURPLE_PORTAL_MODEL_URL
    : P2_ORANGE_PORTAL_MODEL_URL;
  return new ObjectEntity(
    position,
    {
      kind: 'model',
      url,
      orientation: horizontalArm ? 0 : 512,
      startCycle: portal.colorStartTick * CYCLES_PER_TICK,
      loop: true,
      cycleWhileNotInterpolating: 0,
    },
    url,
  );
}

function addPortalProjectiles(
  state: P2State,
  byTick: AnyEntity[][],
  tick: number,
): void {
  if (state.portalSet === null) {
    return;
  }

  const { occupiedQuadrants, safeArea } = state.portalSet;
  const finalSet = safeArea === null;
  const startCycle = tick * CYCLES_PER_TICK;
  const cyclesPerTile = finalSet
    ? FINAL_SET_PORTAL_FLIGHT_CYCLES_PER_TILE
    : PORTAL_FLIGHT_CYCLES_PER_TILE;

  for (const portal of state.portals) {
    if (!portal.purple) {
      continue;
    }

    const lowerTile = portalLowerTile(portal.arm, portal.index);
    const source = { x: lowerTile.x + 0.5, y: lowerTile.y + 0.5 };
    for (const lane of P2_PORTAL_LANES[portal.arm]) {
      if (!occupiedQuadrants.has(lane.quadrant)) {
        continue;
      }

      const reach = lane.reachByPortal[portal.index];
      const signedReach =
        lane.side === 'n' || lane.side === 'e' ? reach : -reach;
      const target = isHorizontalArm(portal.arm)
        ? { x: lowerTile.x, y: ARENA_CENTER_TILE.y + signedReach }
        : { x: ARENA_CENTER_TILE.x + signedReach, y: lowerTile.y };
      const endCycle = startCycle + cyclesPerTile * reach;
      addEntity(
        byTick,
        new ProjectileEntity(
          { kind: 'tile', tile: source },
          { kind: 'tile', tile: target },
          P2_PORTAL_PROJECTILES[lane.side],
          startCycle,
          endCycle,
          `p2-portal-projectile-${tick}-${portal.arm}-${portal.index}-${lane.side}`,
        ),
        cycleToTick(startCycle),
        cycleToTick(endCycle),
      );
    }
  }
}

function addSafeAreas(state: P2State, ctx: TickContext): void {
  const { byTick, tick } = ctx;
  if (state.portalSet === null) {
    return;
  }

  const { occupiedQuadrants, safeArea } = state.portalSet;
  if (safeArea === null) {
    return;
  }

  for (const quadrant of occupiedQuadrants) {
    const arms = ARMS_BESIDE_QUADRANTS[quadrant];
    const southwestCorner = {
      x: portalLowerTile(arms.horizontal, safeArea.x).x,
      y: portalLowerTile(arms.vertical, safeArea.y).y,
    };
    const northeastCorner = {
      x: southwestCorner.x + SAFE_AREA_SIZE,
      y: southwestCorner.y + SAFE_AREA_SIZE,
    };
    addEntity(
      byTick,
      new AreaEntity(
        southwestCorner,
        northeastCorner,
        SAFE_AREA_COLOR,
        `p2-safe-area-${quadrant}`,
      ),
      tick,
      tick,
    );
  }
}

function addPools(ctx: TickContext): void {
  const { state, byTick, tick, interpolating } = ctx;
  for (const { tile, firstTick } of state.objects.pools.values()) {
    if (interpolating && firstTick !== tick) {
      continue;
    }
    addTilePiece(
      byTick,
      tick,
      tile,
      P2_POOL_SPOT_ANIM,
      firstTick * CYCLES_PER_TICK,
      0,
      POOL_CYCLE_WHILE_NOT_INTERPOLATING,
      `p2-pool-${firstTick}-${tile.x}-${tile.y}`,
      interpolating,
    );
  }
}

function addTeleports(ctx: TickContext): void {
  const { state, byTick, tick } = ctx;
  for (const {
    tile,
    firstTick,
    lastTick,
  } of state.objects.teleports.values()) {
    let url = P2_TELEPORT_MODEL_URL;
    let startCycle = (firstTick + 1) * CYCLES_PER_TICK;
    let loop = true;
    if (tick === firstTick) {
      url = P2_TELEPORT_SPAWN_MODEL_URL;
      startCycle = tick * CYCLES_PER_TICK;
      loop = false;
    } else if (tick === lastTick) {
      url = P2_TELEPORT_DESPAWN_MODEL_URL;
      startCycle = tick * CYCLES_PER_TICK;
      loop = false;
    }
    addEntity(
      byTick,
      new ObjectEntity(
        tile,
        {
          kind: 'model',
          url,
          orientation: 0,
          startCycle,
          loop,
          cycleWhileNotInterpolating: 0,
        },
        url,
      ),
      tick,
      tick,
    );
  }
}

function addVoidBombs(ctx: TickContext): void {
  const { byTick, tick, events, playerState } = ctx;
  const voidsEvent = events.find((e) => e.type === EventType.TFA_OCELLUS_VOIDS);
  if (voidsEvent === undefined) {
    return;
  }

  for (const username of voidsEvent.tfaOcellusVoids.targets) {
    const player = playerState.get(username);
    if (player === undefined) {
      continue;
    }

    const placement: Placement = {
      kind: 'entity',
      id: PlayerEntity.uniqueId(username),
    };
    addSpotAnim(
      byTick,
      placement,
      VOID_SPAWN_SPOT_ANIM,
      tick * CYCLES_PER_TICK,
      ORB_HEIGHT,
      0,
      `void-spawn-${tick}-${username}`,
    );

    // Voids fall on the tiles that their targets first stand still on.
    for (let followTick = tick + 1; followTick < byTick.length; followTick++) {
      addSpotAnim(
        byTick,
        placement,
        VOID_ORB_SPOT_ANIM,
        followTick * CYCLES_PER_TICK,
        ORB_HEIGHT,
        0,
        `void-target-orb-${followTick}-${username}`,
      );

      if (followTick - tick < MIN_VOID_FOLLOW_TICKS) {
        continue;
      }
      const current = player.stateByTick[followTick] ?? null;
      const previous = player.stateByTick[followTick - 1] ?? null;
      if (
        current !== null &&
        previous !== null &&
        current.xCoord === previous.xCoord &&
        current.yCoord === previous.yCoord
      ) {
        break;
      }
    }
  }
}

function addP4Cycle(ctx: TickContext): void {
  const { byTick, tick, ocellus, interpolating } = ctx;
  const ocellusState = ocellus?.stateByTick[tick] ?? null;
  if (ocellusState === null) {
    return;
  }
  const { properties } = ocellusState;
  if (
    properties.type !== RoomNpcType.OCELLUS ||
    properties.value.phase !== 'p4'
  ) {
    return;
  }

  const { cycle, startTick } = properties.value;
  const offset = tick - startTick;
  const loopTicks = P4_CYCLE_LOOP_TICKS[cycle];
  if (offset < 0 || offset > loopTicks + P4_CYCLE_END_TICKS) {
    return;
  }

  const urls = P4_CYCLE_MODEL_URLS[cycle];
  let url: string;
  let playStartTick: number;
  if (!interpolating) {
    if (offset > loopTicks) {
      return;
    }
    url = urls.loop;
    playStartTick = tick;
  } else if (offset === 0) {
    url = urls.start;
    playStartTick = startTick;
  } else if (offset <= loopTicks) {
    url = urls.loop;
    playStartTick =
      startTick +
      1 +
      Math.floor((offset - 1) / P4_CYCLE_LOOP_PLAY_TICKS) *
        P4_CYCLE_LOOP_PLAY_TICKS;
  } else {
    url = urls.end;
    playStartTick = startTick + loopTicks + 1;
  }

  const ocellusCenter = centerOf(ocellusState.position, ocellusState.size);
  addEntity(
    byTick,
    new ObjectEntity(
      ocellusCenter,
      {
        kind: 'model',
        url,
        orientation: QUADRANT_ORIENTATIONS[coordsToQuadrant(ocellusCenter)],
        startCycle: playStartTick * CYCLES_PER_TICK,
        loop: false,
        cycleWhileNotInterpolating: (tick - playStartTick) * CYCLES_PER_TICK,
      },
      url,
    ),
    tick,
    tick,
  );
}

function addVoids(ctx: TickContext): void {
  const { state, byTick, tick } = ctx;
  const { voids } = state.objects;
  const landingCycle = tick * CYCLES_PER_TICK;

  for (const { tile, firstTick } of voids.values()) {
    if (firstTick !== tick) {
      continue;
    }

    const key = `${tile.x},${tile.y}`;
    for (let play = ORB_PLAYS; play > 0; play--) {
      const orbCycle = landingCycle - play * VOID_ORB_SPOT_ANIM.cycles;
      addSpotAnim(
        byTick,
        { kind: 'tile', tile },
        VOID_ORB_SPOT_ANIM,
        orbCycle,
        ORB_HEIGHT,
        0,
        `void-orb-${orbCycle}-${key}`,
      );
    }
    addSpotAnim(
      byTick,
      { kind: 'tile', tile },
      VOID_DROP_SPOT_ANIM,
      landingCycle,
      ORB_HEIGHT,
      0,
      `void-drop-${tick}-${key}`,
    );
    addSpotAnim(
      byTick,
      { kind: 'tile', tile },
      VOID_IMPACT_SPOT_ANIM,
      landingCycle,
      0,
      0,
      `void-impact-${tick}-${key}`,
    );
  }

  addObjectModels(voids, byTick, tick, VOID_MODEL_URL, 'Void');
}

function addDebris(ctx: TickContext): void {
  const { state, byTick, tick } = ctx;
  const { debris } = state.objects;

  for (const { tile, firstTick } of debris.values()) {
    if (firstTick !== tick) {
      continue;
    }
    const fallCycle =
      (tick - DEBRIS_FALL_START_TICKS_BEFORE_LISTED) * CYCLES_PER_TICK;
    addSpotAnim(
      byTick,
      { kind: 'tile', tile },
      DEBRIS_FALL_SPOT_ANIM,
      fallCycle,
      0,
      0,
      `debris-fall-${tick}-${tile.x},${tile.y}`,
    );
  }

  addObjectModels(debris, byTick, tick, DEBRIS_MODEL_URL, 'Debris');
}

function addCracks(ctx: TickContext): void {
  const { state, byTick, tick } = ctx;
  addObjectModels(
    state.objects.cracks,
    byTick,
    tick,
    CRACKS_MODEL_URL,
    'Cracks',
  );
}

function addObjectModels(
  objects: ActiveObjects,
  byTick: AnyEntity[][],
  tick: number,
  url: string,
  name: string,
): void {
  for (const { tile, firstTick } of objects.values()) {
    addEntity(
      byTick,
      new ObjectEntity(
        tile,
        {
          kind: 'model',
          url,
          orientation: 0,
          startCycle: firstTick * CYCLES_PER_TICK,
          loop: true,
          cycleWhileNotInterpolating: 0,
        },
        name,
      ),
      tick,
      tick,
    );
  }
}
