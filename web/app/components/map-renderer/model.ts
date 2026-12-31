import { useGLTF } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';

import { TICK_MS } from '@/utils/tick';

import { CYCLES_PER_TICK } from './replay-context';

export const LOCAL_UNITS_PER_TILE = 128;

const SECONDS_PER_CYCLE = TICK_MS / CYCLES_PER_TICK / 1000;

export function useModelClip(modelUrl: string): {
  model: THREE.Object3D;
  clipLengthsInCycles: ReadonlyMap<string, number>;
  longestClipLengthInCycles: number;
  setCycle: (cycle: number, clipName?: string) => void;
} {
  const { scene, animations } = useGLTF(modelUrl);

  const clipLengthsInCycles = useMemo(
    () =>
      new Map(
        animations.map((clip) => [
          clip.name,
          Math.round(clip.duration / SECONDS_PER_CYCLE),
        ]),
      ),
    [animations],
  );

  const model = useMemo(() => {
    const model = SkeletonUtils.clone(scene);
    model.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) {
        object.frustumCulled = false;
      }
    });
    return model;
  }, [scene]);

  const { mixer, actions } = useMemo(() => {
    const mixer = new THREE.AnimationMixer(model);
    const actions = animations.map((clip) => mixer.clipAction(clip).play());
    return { mixer, actions };
  }, [model, animations]);

  return {
    model,
    clipLengthsInCycles,
    longestClipLengthInCycles: Math.max(0, ...clipLengthsInCycles.values()),
    setCycle: (cycle, clipName) => {
      for (const action of actions) {
        action.enabled =
          clipName === undefined || action.getClip().name === clipName;
      }
      mixer.setTime(cycle * SECONDS_PER_CYCLE);
    },
  };
}
