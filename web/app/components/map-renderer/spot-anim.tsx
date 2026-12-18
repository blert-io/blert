import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';

import { osrsToThreePosition } from './animation';
import {
  Placement,
  placementPosition,
  useEntityPositions,
} from './entity-position-context';
import { LOCAL_UNITS_PER_TILE, useModelClip } from './model';
import RenderBoundary from './render-boundary';
import {
  isInterpolating,
  replayCycle,
  useReplayContext,
} from './replay-context';
import { CustomEntity } from './types';

export type SpotAnimDefinition = {
  modelUrl: string;
  cycles: number;
};

type SpotAnimEntityData = {
  placement: Placement;
  definition: SpotAnimDefinition;
  startCycle: number;
  height: number;
  orientation: number;
  cycleWhileNotInterpolating: number | null;
};

export class SpotAnimEntity extends CustomEntity<SpotAnimEntityData> {
  constructor(
    placement: Placement,
    definition: SpotAnimDefinition,
    startCycle: number,
    height: number,
    orientation: number,
    uniqueId: string,
    cycleWhileNotInterpolating: number | null = null,
  ) {
    super(
      'Effect',
      1,
      SpotAnimEntityRenderer,
      {
        placement,
        definition,
        startCycle,
        height,
        orientation,
        cycleWhileNotInterpolating,
      },
      uniqueId,
    );
  }
}

function SpotAnimEntityRenderer({
  entity,
}: {
  entity: CustomEntity<SpotAnimEntityData>;
}) {
  return (
    <RenderBoundary fallback={null}>
      <SpotAnimModel entity={entity} />
    </RenderBoundary>
  );
}

function SpotAnimModel({
  entity,
}: {
  entity: CustomEntity<SpotAnimEntityData>;
}) {
  const {
    placement,
    definition,
    startCycle,
    height,
    orientation,
    cycleWhileNotInterpolating,
  } = entity.data;
  const replay = useReplayContext();
  const { positions } = useEntityPositions();
  const { model, setCycle } = useModelClip(definition.modelUrl);
  const groupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const group = groupRef.current;
    if (group === null) {
      return;
    }

    const position = placementPosition(placement, positions);
    if (position === undefined) {
      group.visible = false;
      return;
    }
    group.position.set(
      ...osrsToThreePosition(position, height / LOCAL_UNITS_PER_TILE),
    );

    if (!isInterpolating(replay)) {
      if (cycleWhileNotInterpolating === null) {
        group.visible = false;
        return;
      }
      setCycle(cycleWhileNotInterpolating);
      group.visible = true;
      return;
    }

    const cycle = replayCycle(replay) - startCycle;
    if (cycle < 0 || cycle >= definition.cycles) {
      group.visible = false;
      return;
    }

    setCycle(cycle);
    group.visible = true;
  });

  return (
    <group
      ref={groupRef}
      rotation={[0, -(orientation * Math.PI) / 1024, 0]}
      visible={false}
    >
      <primitive object={model} />
    </group>
  );
}
