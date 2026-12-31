import {
  Coords,
  EventType,
  NpcAttack,
  TfaEzekielLightningPattern,
} from '@blert/common';

import {
  AnyEntity,
  CYCLES_PER_TICK,
  cycleToTick,
  ObjectEntity,
  SpotAnimDefinition,
  SpotAnimEntity,
} from '@/components/map-renderer';
import { EnhancedRoomNpc, EventTickMap } from '@/utils/boss-room-state';
import { centerOf, coordsEqual } from '@/utils/coords';
import { hash } from '@/utils/math';
import { getModelUrl } from '@/utils/model';

export const ANIMATED_SWORD_MODEL_URL = getModelUrl(
  'tfa/ezekiel/animated-sword.glb',
);
export const ANIMATED_SWORD_POSE_ANIMATION = 14707;

const BLAST_SPAWN_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ezekiel/blast-spawn.glb'),
  cycles: 60,
};

const BLAST_MARKER_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ezekiel/blast-marker.glb'),
  cycles: 30,
};

const BLAST_EXPLOSION_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ezekiel/blast-explosion.glb'),
  cycles: 145,
};

const BLAST_SPOT_ANIMS = [
  { name: 'spawn', definition: BLAST_SPAWN_SPOT_ANIM, startCycle: -26 },
  { name: 'marker', definition: BLAST_MARKER_SPOT_ANIM, startCycle: 4 },
  { name: 'explosion', definition: BLAST_EXPLOSION_SPOT_ANIM, startCycle: 34 },
];
const BLAST_TICKS = 7;
const BLAST_INNER_RING_DISTANCE = 2;
const BLAST_CYCLES_BETWEEN_RINGS = 2;
const BLAST_CYCLE_IN_TICK_WHILE_NOT_INTERPOLATING = 15;

const MELEE_DUST_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ezekiel/melee-dust.glb'),
  cycles: 60,
};
const MELEE_DUST_START_CYCLE = 6;
const MELEE_DUST_CYCLE_WHILE_NOT_INTERPOLATING = 39;

const ARENA_CENTER_TILE: Coords = { x: 4063, y: 5535 };

const ARENA_SWORDS = [
  {
    centerTile: { x: 4060, y: 5532 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-6.glb'),
  },
  {
    centerTile: { x: 4060, y: 5535 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-5.glb'),
  },
  {
    centerTile: { x: 4060, y: 5538 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-1.glb'),
  },
  {
    centerTile: { x: 4063, y: 5532 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-7.glb'),
  },
  {
    centerTile: { x: 4063, y: 5538 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-2.glb'),
  },
  {
    centerTile: { x: 4066, y: 5532 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-1.glb'),
  },
  {
    centerTile: { x: 4066, y: 5535 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-4.glb'),
  },
  {
    centerTile: { x: 4066, y: 5538 },
    modelUrl: getModelUrl('tfa/ezekiel/sword-fence-drop-3.glb'),
  },
];

type EnrageSword = {
  name: string;
  strike: NpcAttack;
  tilesForward: number;
  tilesLeft: number;
  impactColumnsByRow: number[][];
  dropSpotAnim: SpotAnimDefinition;
  idleModelUrl: string;
  warningSpotAnim: SpotAnimDefinition;
};

const ENRAGE_SWORDS: EnrageSword[] = [
  {
    name: 'left',
    strike: NpcAttack.TFA_EZEKIEL_STRIKE_LEFT,
    tilesForward: 0,
    tilesLeft: 1,
    impactColumnsByRow: [
      [-1, 0, 1],
      [-1, 0],
      [-1, 0],
    ],
    dropSpotAnim: {
      modelUrl: getModelUrl('tfa/ezekiel/finale-sword-left-drop.glb'),
      cycles: 60,
    },
    idleModelUrl: getModelUrl('tfa/ezekiel/finale-sword-left-idle.glb'),
    warningSpotAnim: {
      modelUrl: getModelUrl('tfa/ezekiel/finale-sword-left-warning.glb'),
      cycles: 25,
    },
  },
  {
    name: 'middle',
    strike: NpcAttack.TFA_EZEKIEL_STRIKE_MIDDLE,
    tilesForward: 1,
    tilesLeft: 0,
    impactColumnsByRow: [
      [-1, 0, 1],
      [-1, 0, 1],
    ],
    dropSpotAnim: {
      modelUrl: getModelUrl('tfa/ezekiel/finale-sword-middle-drop.glb'),
      cycles: 60,
    },
    idleModelUrl: getModelUrl('tfa/ezekiel/finale-sword-middle-idle.glb'),
    warningSpotAnim: {
      modelUrl: getModelUrl('tfa/ezekiel/finale-sword-middle-warning.glb'),
      cycles: 20,
    },
  },
  {
    name: 'right',
    strike: NpcAttack.TFA_EZEKIEL_STRIKE_RIGHT,
    tilesForward: 0,
    tilesLeft: -1,
    impactColumnsByRow: [
      [-1, 0, 1],
      [0, 1],
      [0, 1],
    ],
    dropSpotAnim: {
      modelUrl: getModelUrl('tfa/ezekiel/finale-sword-right-drop.glb'),
      cycles: 60,
    },
    idleModelUrl: getModelUrl('tfa/ezekiel/finale-sword-right-idle.glb'),
    warningSpotAnim: {
      modelUrl: getModelUrl('tfa/ezekiel/finale-sword-right-warning.glb'),
      cycles: 25,
    },
  },
];

const IMPACT_MEDIUM_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ezekiel/finale-impact-medium.glb'),
  cycles: 30,
};

const IMPACT_SMALL_SPOT_ANIM: SpotAnimDefinition = {
  modelUrl: getModelUrl('tfa/ezekiel/finale-impact-small.glb'),
  cycles: 30,
};

const ARENA_SWORD_CYCLE_WHILE_NOT_INTERPOLATING = 41;
const ARENA_SWORD_DROP_TICKS_AFTER_ENRAGE = 7;
const ENRAGE_SWORD_DROP_TICKS_AFTER_ENRAGE = 9;
const ENRAGE_SWORD_DESPAWN_TICKS_BEFORE_EZEKIEL = 9;
const STRIKES_BY_LIGHTNING_PATTERN: Record<
  TfaEzekielLightningPattern,
  NpcAttack[]
> = {
  [TfaEzekielLightningPattern.UNKNOWN]: [],
  [TfaEzekielLightningPattern.LEFT_MIDDLE_RIGHT]: [
    NpcAttack.TFA_EZEKIEL_STRIKE_LEFT,
    NpcAttack.TFA_EZEKIEL_STRIKE_MIDDLE,
    NpcAttack.TFA_EZEKIEL_STRIKE_RIGHT,
  ],
  [TfaEzekielLightningPattern.MIDDLE_LEFT_RIGHT]: [
    NpcAttack.TFA_EZEKIEL_STRIKE_MIDDLE,
    NpcAttack.TFA_EZEKIEL_STRIKE_LEFT,
    NpcAttack.TFA_EZEKIEL_STRIKE_RIGHT,
  ],
  [TfaEzekielLightningPattern.MIDDLE_RIGHT_LEFT]: [
    NpcAttack.TFA_EZEKIEL_STRIKE_MIDDLE,
    NpcAttack.TFA_EZEKIEL_STRIKE_RIGHT,
    NpcAttack.TFA_EZEKIEL_STRIKE_LEFT,
  ],
  [TfaEzekielLightningPattern.RIGHT_MIDDLE_LEFT]: [
    NpcAttack.TFA_EZEKIEL_STRIKE_RIGHT,
    NpcAttack.TFA_EZEKIEL_STRIKE_MIDDLE,
    NpcAttack.TFA_EZEKIEL_STRIKE_LEFT,
  ],
};
const STRIKE_IMPACT_START_CYCLE = 4;
const STRIKE_IMPACT_CYCLES_BETWEEN_ROWS = 2;
const STRIKE_IMPACT_FIRST_ROW_TILES_FORWARD = 2;
const STRIKE_CYCLE_WHILE_NOT_INTERPOLATING = 15;

export const ENTITY_MODELS = [
  ANIMATED_SWORD_MODEL_URL,
  BLAST_EXPLOSION_SPOT_ANIM.modelUrl,
  BLAST_MARKER_SPOT_ANIM.modelUrl,
  BLAST_SPAWN_SPOT_ANIM.modelUrl,
  IMPACT_MEDIUM_SPOT_ANIM.modelUrl,
  IMPACT_SMALL_SPOT_ANIM.modelUrl,
  MELEE_DUST_SPOT_ANIM.modelUrl,
  ...ENRAGE_SWORDS.flatMap(
    ({ dropSpotAnim, idleModelUrl, warningSpotAnim }) => [
      dropSpotAnim.modelUrl,
      idleModelUrl,
      warningSpotAnim.modelUrl,
    ],
  ),
  ...ARENA_SWORDS.map(({ modelUrl }) => modelUrl),
];

export function entitiesByTick(
  ezekiel: EnhancedRoomNpc | null,
  eventsByTick: EventTickMap,
  totalTicks: number,
): AnyEntity[][] {
  const byTick: AnyEntity[][] = Array.from({ length: totalTicks }, () => []);
  const strikeWarnings: StrikeWarning[] = [];
  let blastEndTick = 0;
  let enrageTick: number | null = null;

  for (let tick = 0; tick < totalTicks; tick++) {
    const ezekielState = ezekiel?.stateByTick[tick] ?? null;
    if (ezekielState === null) {
      continue;
    }
    const center = centerOf(ezekielState.position, ezekielState.size);

    for (const event of eventsByTick[tick] ?? []) {
      if (event.type === EventType.TFA_EZEKIEL_ENRAGE) {
        enrageTick = tick;
      } else if (event.type === EventType.TFA_EZEKIEL_DUST) {
        addMeleeDust(byTick, tick, event.tfaEzekielDust.tiles);
      } else if (
        event.type === EventType.TFA_EZEKIEL_BLAST &&
        tick >= blastEndTick
      ) {
        addBlast(byTick, tick, center, event.tfaEzekielBlast.tiles);
        blastEndTick = tick + BLAST_TICKS;
      } else if (event.type === EventType.TFA_EZEKIEL_LIGHTNING) {
        const strikes =
          STRIKES_BY_LIGHTNING_PATTERN[event.tfaEzekielLightning.pattern];
        strikeWarnings.push(
          ...strikes.map((strike, i) => ({ tick: tick + i, strike })),
        );
      }
    }

    const strikeSword = ENRAGE_SWORDS.find(({ strike }) =>
      ezekielState.attacks.some(({ attack }) => attack === strike),
    );
    if (strikeSword !== undefined) {
      addStrikeImpacts(byTick, tick, center, strikeSword);
    }
  }

  if (ezekiel !== null && enrageTick !== null) {
    addSwords(byTick, ezekiel, enrageTick, strikeWarnings);
  }

  return byTick;
}

type StrikeWarning = { tick: number; strike: NpcAttack };

function addSwords(
  byTick: AnyEntity[][],
  ezekiel: EnhancedRoomNpc,
  enrageTick: number,
  strikeWarnings: StrikeWarning[],
): void {
  const ezekielLastTick = ezekiel.stateByTick.findLastIndex(
    (state) => state !== null,
  );
  const ezekielState = ezekiel.stateByTick[ezekielLastTick] ?? null;
  if (ezekielState === null) {
    return;
  }

  const center = centerOf(ezekielState.position, ezekielState.size);
  const ezekielLastAliveTick = ezekiel.stateByTick.findLastIndex(
    (state) => state !== null && state.hitpoints.getCurrent() > 0,
  );
  const ezekielDied = ezekielState.hitpoints.getCurrent() === 0;
  const lastTick = ezekielDied
    ? Math.max(
        ezekielLastTick - ENRAGE_SWORD_DESPAWN_TICKS_BEFORE_EZEKIEL,
        ezekielLastAliveTick + 1,
      )
    : ezekielLastTick;

  addArenaSwords(byTick, center, enrageTick, lastTick);
  for (const sword of ENRAGE_SWORDS) {
    addEnrageSword(byTick, center, sword, enrageTick, strikeWarnings, lastTick);
  }
}

function addArenaSwords(
  byTick: AnyEntity[][],
  ezekielCenter: Coords,
  enrageTick: number,
  lastTick: number,
): void {
  const dropTick = enrageTick + ARENA_SWORD_DROP_TICKS_AFTER_ENRAGE;

  for (const { centerTile, modelUrl } of ARENA_SWORDS) {
    if (coordsEqual(centerTile, ezekielCenter)) {
      continue;
    }
    for (let tick = dropTick; tick <= lastTick; tick++) {
      byTick[tick].push(
        new ObjectEntity(
          centerTile,
          {
            kind: 'model',
            url: modelUrl,
            orientation: 0,
            startCycle: dropTick * CYCLES_PER_TICK,
            loop: false,
            cycleWhileNotInterpolating:
              ARENA_SWORD_CYCLE_WHILE_NOT_INTERPOLATING,
          },
          modelUrl,
        ),
      );
    }
  }
}

function addEnrageSword(
  byTick: AnyEntity[][],
  ezekielCenter: Coords,
  sword: EnrageSword,
  enrageTick: number,
  strikeWarnings: StrikeWarning[],
  lastTick: number,
): void {
  const { name, dropSpotAnim, idleModelUrl, warningSpotAnim } = sword;
  const tile = tileFromEzekiel(
    ezekielCenter,
    sword.tilesForward,
    sword.tilesLeft,
  );
  const radiansFromSouth = Math.atan2(
    ezekielCenter.x - ARENA_CENTER_TILE.x,
    ezekielCenter.y - ARENA_CENTER_TILE.y,
  );
  const orientation = (radiansFromSouth * 1024) / Math.PI;

  const dropTick = enrageTick + ENRAGE_SWORD_DROP_TICKS_AFTER_ENRAGE;
  const warningTicks = strikeWarnings
    .filter(({ tick, strike }) => strike !== sword.strike && tick <= lastTick)
    .map(({ tick }) => tick);
  const spotAnims = [
    {
      definition: dropSpotAnim,
      startCycle: dropTick * CYCLES_PER_TICK,
      cycleWhileNotInterpolating: dropSpotAnim.cycles - 1,
    },
    ...warningTicks.map((tick) => ({
      definition: warningSpotAnim,
      startCycle: tick * CYCLES_PER_TICK,
      cycleWhileNotInterpolating: STRIKE_CYCLE_WHILE_NOT_INTERPOLATING,
    })),
  ];
  const endCycle = (lastTick + 1) * CYCLES_PER_TICK;

  for (const [i, spotAnim] of spotAnims.entries()) {
    const { definition, startCycle, cycleWhileNotInterpolating } = spotAnim;
    const idleStartCycle = startCycle + definition.cycles;
    const idleEndCycle = spotAnims[i + 1]?.startCycle ?? endCycle;
    addSpotAnim(
      byTick,
      tile,
      definition,
      startCycle,
      orientation,
      `enrage-sword-${name}-${startCycle}`,
      cycleWhileNotInterpolating,
    );
    addSpotAnim(
      byTick,
      tile,
      { modelUrl: idleModelUrl, cycles: idleEndCycle - idleStartCycle },
      idleStartCycle,
      orientation,
      `enrage-sword-${name}-${idleStartCycle}`,
      0,
    );
  }
}

function addStrikeImpacts(
  byTick: AnyEntity[][],
  strikeTick: number,
  ezekielCenter: Coords,
  sword: EnrageSword,
): void {
  for (const [row, columns] of sword.impactColumnsByRow.entries()) {
    const rowStartCycle =
      STRIKE_IMPACT_START_CYCLE + row * STRIKE_IMPACT_CYCLES_BETWEEN_ROWS;

    for (const column of columns) {
      const tile = tileFromEzekiel(
        ezekielCenter,
        STRIKE_IMPACT_FIRST_ROW_TILES_FORWARD + row,
        column,
      );
      const isMedium =
        hash(strikeTick + tile.x * 78.233 + tile.y * 37.719) < 0.5;
      addSpotAnim(
        byTick,
        tile,
        isMedium ? IMPACT_MEDIUM_SPOT_ANIM : IMPACT_SMALL_SPOT_ANIM,
        strikeTick * CYCLES_PER_TICK + rowStartCycle,
        0,
        `strike-impact-${strikeTick}-${tile.x}-${tile.y}`,
        STRIKE_CYCLE_WHILE_NOT_INTERPOLATING - rowStartCycle,
      );
    }
  }
}

function tileFromEzekiel(
  ezekielCenter: Coords,
  tilesForward: number,
  tilesLeft: number,
): Coords {
  const forwardX = Math.sign(ARENA_CENTER_TILE.x - ezekielCenter.x);
  const forwardY = Math.sign(ARENA_CENTER_TILE.y - ezekielCenter.y);
  return {
    x: ezekielCenter.x + forwardX * tilesForward - forwardY * tilesLeft,
    y: ezekielCenter.y + forwardY * tilesForward + forwardX * tilesLeft,
  };
}

function addSpotAnim(
  byTick: AnyEntity[][],
  tile: Coords,
  definition: SpotAnimDefinition,
  startCycle: number,
  orientation: number,
  uniqueId: string,
  cycleWhileNotInterpolating: number,
): void {
  const endCycle = startCycle + definition.cycles;
  const firstTick = Math.max(cycleToTick(startCycle - 1), 0);
  const lastTick = Math.min(cycleToTick(endCycle - 1), byTick.length - 1);

  for (let tick = firstTick; tick <= lastTick; tick++) {
    const middleCycle = (tick + 0.5) * CYCLES_PER_TICK;
    const visibleWhileNotInterpolating =
      middleCycle >= startCycle && middleCycle < endCycle;
    byTick[tick].push(
      new SpotAnimEntity(
        { kind: 'tile', tile },
        definition,
        startCycle,
        0,
        orientation,
        uniqueId,
        visibleWhileNotInterpolating ? cycleWhileNotInterpolating : null,
      ),
    );
  }
}

function addMeleeDust(
  byTick: AnyEntity[][],
  meleeTick: number,
  tiles: Coords[],
): void {
  for (const tile of tiles) {
    addSpotAnim(
      byTick,
      tile,
      MELEE_DUST_SPOT_ANIM,
      meleeTick * CYCLES_PER_TICK + MELEE_DUST_START_CYCLE,
      0,
      `melee-dust-${meleeTick}-${tile.x}-${tile.y}`,
      MELEE_DUST_CYCLE_WHILE_NOT_INTERPOLATING,
    );
  }
}

function cycleIfPlaying(
  definition: SpotAnimDefinition,
  cycle: number,
): number | null {
  return cycle >= 0 && cycle < definition.cycles ? cycle : null;
}

function addBlast(
  byTick: AnyEntity[][],
  blastTick: number,
  center: Coords,
  tiles: Coords[],
): void {
  const blastCycle = blastTick * CYCLES_PER_TICK;
  const firstTick = Math.max(blastTick - 1, 0);
  const lastTick = Math.min(blastTick + BLAST_TICKS, byTick.length) - 1;

  for (const tile of tiles) {
    const distance = Math.max(
      Math.abs(tile.x - center.x),
      Math.abs(tile.y - center.y),
    );
    const ringDelay =
      (distance - BLAST_INNER_RING_DISTANCE) * BLAST_CYCLES_BETWEEN_RINGS;

    for (const { name, definition, startCycle } of BLAST_SPOT_ANIMS) {
      const tileStartCycle = blastCycle + startCycle + ringDelay;

      for (let tick = firstTick; tick <= lastTick; tick++) {
        const cycleWhileNotInterpolating =
          (Math.max(tick, blastTick) - blastTick) * CYCLES_PER_TICK +
          BLAST_CYCLE_IN_TICK_WHILE_NOT_INTERPOLATING -
          startCycle;
        byTick[tick].push(
          new SpotAnimEntity(
            { kind: 'tile', tile },
            definition,
            tileStartCycle,
            0,
            0,
            `blast-${name}-${blastTick}-${tile.x}-${tile.y}`,
            cycleIfPlaying(definition, cycleWhileNotInterpolating),
          ),
        );
      }
    }
  }
}
