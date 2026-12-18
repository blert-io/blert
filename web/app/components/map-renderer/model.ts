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
  longestClipLengthInCycles: number;
  setCycle: (cycle: number) => void;
} {
  const { scene, animations } = useGLTF(modelUrl);

  const longestClipLengthInCycles = useMemo(() => {
    const longestClipSeconds = Math.max(
      0,
      ...animations.map((clip) => clip.duration),
    );
    return Math.round(longestClipSeconds / SECONDS_PER_CYCLE);
  }, [animations]);

  const model = useMemo(() => {
    const model = SkeletonUtils.clone(scene);
    model.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) {
        object.frustumCulled = false;
      }
    });
    return model;
  }, [scene]);

  const mixer = useMemo(() => {
    const mixer = new THREE.AnimationMixer(model);
    for (const clip of animations) {
      mixer.clipAction(clip).play();
    }
    return mixer;
  }, [model, animations]);

  return {
    model,
    longestClipLengthInCycles,
    setCycle: (cycle) => mixer.setTime(cycle * SECONDS_PER_CYCLE),
  };
}
