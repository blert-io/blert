import { Npc, NpcAttack, RoomNpcType } from '@blert/common';

import {
  CYCLES_PER_TICK,
  cycleToTick,
  PlayerEntity,
  ProjectileDefinition,
  ProjectileEntity,
  projectilePlaysOnTick,
  SpriteAnimationEntity,
  spriteAnimationPlaysOnTick,
  spriteFrames,
  SpriteSheet,
  SpriteSheetAnimation,
} from '@/components/map-renderer';
import {
  EnhancedRoomNpc,
  PlayerStateMap,
  RoomNpcMap,
} from '@/utils/boss-room-state';
import { centerOf } from '@/utils/coords';
import { getModelUrl } from '@/utils/model';

const BINDER_SPAWN_SHEET: SpriteSheet = {
  url: '/images/objects/moia-binder-spawn.webp',
  columns: 5,
  rows: 5,
  cellWidth: 0.9844,
  cellHeight: 1.6484,
  anchorX: 0.5,
  anchorY: 0.8294,
};

const BINDER_SPAWN: SpriteSheetAnimation = {
  sheet: BINDER_SPAWN_SHEET,
  frames: spriteFrames(0, 25, 3),
  staticFramesByTick: [],
  layFlat: false,
  height: 0,
};

const MOIA_RANGED: ProjectileDefinition = {
  modelUrl: getModelUrl('tfa/moia/ranged.glb'),
  startHeight: 340,
  endHeight: 95,
  slope: 135,
  startDistance: 20,
};
const RANGED_LAUNCH_CYCLE = 10;
const RANGED_FLIGHT_CYCLES = 20;

const MOIA_MAGIC: ProjectileDefinition = {
  modelUrl: getModelUrl('tfa/moia/magic.glb'),
  startHeight: 340,
  endHeight: 95,
  slope: 150,
  startDistance: 100,
};
const MAGIC_LAUNCH_CYCLE = 15;
const MAGIC_FLIGHT_CYCLES = 165;
const ENRAGED_MAGIC_FLIGHT_CYCLES = 195;

const MOIA_INFECTION: ProjectileDefinition = {
  modelUrl: getModelUrl('tfa/moia/infection.glb'),
  startHeight: 255,
  endHeight: 124,
  slope: 127,
  startDistance: 0,
};
const INFECTION_LAUNCH_CYCLE = 20;
const INFECTION_FLIGHT_CYCLES = 100;

export const ENTITY_TEXTURES = [BINDER_SPAWN_SHEET.url];

export const ENTITY_MODELS = [
  MOIA_INFECTION.modelUrl,
  MOIA_MAGIC.modelUrl,
  MOIA_RANGED.modelUrl,
];

type Volley = {
  definition: ProjectileDefinition;
  startCycle: number;
  endCycle: number;
};

export function projectilesByTick(
  moia: EnhancedRoomNpc,
  playerState: PlayerStateMap,
  totalTicks: number,
): ProjectileEntity[][] {
  const byTick: ProjectileEntity[][] = Array.from(
    { length: totalTicks },
    () => [],
  );

  for (let tick = 0; tick < totalTicks; tick++) {
    const state = moia.stateByTick[tick] ?? null;
    if (state === null) {
      continue;
    }

    const attackCycle = tick * CYCLES_PER_TICK;
    const projectiles: ProjectileEntity[] = [];

    for (const attack of state.attacks) {
      let volley: Volley | null = null;
      if (attack.attack === NpcAttack.TFA_MOIA_RANGE) {
        const startCycle = attackCycle + RANGED_LAUNCH_CYCLE;
        volley = {
          definition: MOIA_RANGED,
          startCycle,
          endCycle: startCycle + RANGED_FLIGHT_CYCLES,
        };
      } else if (attack.attack === NpcAttack.TFA_MOIA_MAGE) {
        const enraged =
          state.properties.type === RoomNpcType.MOIA &&
          state.properties.value.enraged;
        const startCycle = attackCycle + MAGIC_LAUNCH_CYCLE;
        volley = {
          definition: MOIA_MAGIC,
          startCycle,
          endCycle:
            startCycle +
            (enraged ? ENRAGED_MAGIC_FLIGHT_CYCLES : MAGIC_FLIGHT_CYCLES),
        };
      }

      if (volley !== null) {
        for (const [username, player] of playerState) {
          const playerTick = player.stateByTick[tick] ?? null;
          if (playerTick === null || playerTick.isDead) {
            continue;
          }
          projectiles.push(
            new ProjectileEntity(
              { kind: 'tile', tile: centerOf(state.position, state.size) },
              { kind: 'entity', id: PlayerEntity.uniqueId(username) },
              volley.definition,
              volley.startCycle,
              volley.endCycle,
              `volley-${tick}-${username}`,
            ),
          );
        }
      }

      if (
        attack.attack === NpcAttack.TFA_MOIA_INFECTION &&
        attack.target !== undefined
      ) {
        const startCycle = attackCycle + INFECTION_LAUNCH_CYCLE;
        projectiles.push(
          new ProjectileEntity(
            { kind: 'tile', tile: centerOf(state.position, state.size) },
            { kind: 'entity', id: PlayerEntity.uniqueId(attack.target) },
            MOIA_INFECTION,
            startCycle,
            startCycle + INFECTION_FLIGHT_CYCLES,
            `infection-${tick}`,
          ),
        );
      }
    }

    for (const projectile of projectiles) {
      const { startCycle, endCycle } = projectile.data;
      for (
        let playTick = cycleToTick(startCycle);
        playTick < totalTicks &&
        projectilePlaysOnTick(playTick, startCycle, endCycle);
        playTick++
      ) {
        byTick[playTick].push(projectile);
      }
    }
  }

  return byTick;
}

export function binderSpawnsByTick(
  npcState: RoomNpcMap,
  totalTicks: number,
): SpriteAnimationEntity[][] {
  const byTick: SpriteAnimationEntity[][] = Array.from(
    { length: totalTicks },
    () => [],
  );

  for (const npc of npcState.values()) {
    if (!Npc.isUndeadBinder(npc.spawnNpcId)) {
      continue;
    }
    const startCycle = npc.spawnTick * CYCLES_PER_TICK;
    const spawn = new SpriteAnimationEntity(
      npc.spawnPoint,
      BINDER_SPAWN,
      startCycle,
      `binder-spawn-${npc.roomId}`,
    );
    for (
      let tick = npc.spawnTick;
      tick < totalTicks &&
      spriteAnimationPlaysOnTick(tick, startCycle, BINDER_SPAWN);
      tick++
    ) {
      byTick[tick].push(spawn);
    }
  }

  return byTick;
}
