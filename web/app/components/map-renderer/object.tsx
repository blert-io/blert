'use client';

import { Billboard, useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, useMemo, useState } from 'react';
import * as THREE from 'three';

import { osrsToThreePosition } from './animation';
import { useModelClip } from './model';
import RenderBoundary from './render-boundary';
import {
  isInterpolating,
  replayCycle,
  useReplayContext,
} from './replay-context';
import { EntityType, ObjectEntity } from './types';

export interface ObjectComponentProps {
  /** Entity data for the ground object */
  entity: ObjectEntity;
}

const DEFAULT_BORDER_COLOR = new THREE.Color('#c3c7c9');

function ObjectFallback({
  size,
  rotation,
}: {
  size: number;
  rotation?: [number, number, number];
}) {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  return (
    <mesh rotation={rotation} scale={[size, size, 1]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        ref={matRef}
        color="#888888"
        transparent
        opacity={0.5}
      />
    </mesh>
  );
}

function ObjectSpriteMesh({
  url,
  layFlat,
  size,
}: {
  url: string;
  layFlat: boolean;
  size: number;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [aspect, setAspect] = useState(1);

  const spriteTexture = useTexture(url, (texture) => {
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    const image = texture.image as { width: number; height: number };
    setAspect(image.width / image.height);
  });

  return (
    <mesh
      ref={meshRef}
      rotation={[layFlat ? -Math.PI / 2 : 0, 0, 0]}
      scale={[size * aspect, size, 1]}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={spriteTexture}
        transparent
        side={THREE.DoubleSide}
        opacity={0.9}
      />
    </mesh>
  );
}

function ObjectModel({
  url,
  startCycle,
  loop,
  cycleWhileNotInterpolating,
}: {
  url: string;
  startCycle: number;
  loop: boolean;
  cycleWhileNotInterpolating: number | null;
}) {
  const replay = useReplayContext();
  const { model, longestClipLengthInCycles, setCycle } = useModelClip(url);

  useFrame(() => {
    const cycle = isInterpolating(replay)
      ? replayCycle(replay) - startCycle
      : cycleWhileNotInterpolating;
    if (cycle === null) {
      return;
    }

    const cyclesSinceStart = Math.max(cycle, 0);
    if (loop) {
      setCycle(cyclesSinceStart);
    } else {
      const lastFrameCycle = longestClipLengthInCycles - 1;
      setCycle(Math.min(cyclesSinceStart, lastFrameCycle));
    }
  });

  return <primitive object={model} />;
}

export default function Object({ entity }: ObjectComponentProps) {
  const replay = useReplayContext();
  const groupRef = useRef<THREE.Group>(null);
  const borderMeshRef = useRef<THREE.Mesh>(null);

  const borderColor = useMemo(() => {
    return entity.borderColor
      ? new THREE.Color(entity.borderColor)
      : DEFAULT_BORDER_COLOR;
  }, [entity.borderColor]);

  const borderMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        thickness: { value: 0.01 },
        planeSize: { value: entity.size },
        borderWidth: { value: 0.05 },
        borderColor: {
          value: new THREE.Vector4(
            borderColor.r,
            borderColor.g,
            borderColor.b,
            0.3,
          ),
        },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float thickness;
        uniform float planeSize;
        uniform float borderWidth;
        uniform vec4 borderColor;
        varying vec2 vUv;
        void main() {
          float thicknessUv = borderWidth / planeSize;
          float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          if (edge < thicknessUv) {
            gl_FragColor = borderColor;
          } else {
            discard;
          }
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }, [entity.size, borderColor]);

  if (entity.type !== EntityType.OBJECT) {
    console.warn('Object component received non-object entity:', entity);
    return null;
  }

  const sizeOffset = (entity.size - 1) / 2;
  const adjustedPosition = {
    x: entity.position.x + sizeOffset,
    y: entity.position.y + sizeOffset,
  };

  const borderPosition = osrsToThreePosition(adjustedPosition, 0.0005);

  const { appearance } = entity;
  let objectGroup;
  switch (appearance.kind) {
    case 'image':
      if (appearance.layFlat) {
        objectGroup = (
          <group
            ref={groupRef}
            position={osrsToThreePosition(adjustedPosition, 0.001)}
          >
            <RenderBoundary
              fallback={
                <ObjectFallback
                  size={entity.size * 0.9}
                  rotation={[-Math.PI / 2, 0, 0]}
                />
              }
            >
              <ObjectSpriteMesh
                url={appearance.url}
                layFlat
                size={entity.size * 0.9}
              />
            </RenderBoundary>
          </group>
        );
      } else {
        objectGroup = (
          <Billboard
            ref={groupRef}
            position={osrsToThreePosition(
              adjustedPosition,
              entity.size / 2 - 0.25,
            )}
          >
            <RenderBoundary
              fallback={<ObjectFallback size={entity.size * 0.9} />}
            >
              <ObjectSpriteMesh
                url={appearance.url}
                layFlat={false}
                size={entity.size * 0.9}
              />
            </RenderBoundary>
          </Billboard>
        );
      }
      break;

    case 'model':
      if (
        appearance.cycleWhileNotInterpolating === null &&
        !isInterpolating(replay)
      ) {
        objectGroup = null;
        break;
      }
      objectGroup = (
        <group
          ref={groupRef}
          position={osrsToThreePosition(adjustedPosition, 0)}
          rotation={[0, -(appearance.orientation * Math.PI) / 1024, 0]}
        >
          <RenderBoundary
            fallback={
              <ObjectFallback
                size={entity.size * 0.9}
                rotation={[-Math.PI / 2, 0, 0]}
              />
            }
          >
            <ObjectModel
              url={appearance.url}
              startCycle={appearance.startCycle}
              loop={appearance.loop}
              cycleWhileNotInterpolating={appearance.cycleWhileNotInterpolating}
            />
          </RenderBoundary>
        </group>
      );
      break;

    default: {
      const _exhaustive: never = appearance;
      return _exhaustive;
    }
  }

  return (
    <>
      {entity.borderColor && (
        <mesh
          ref={borderMeshRef}
          position={borderPosition}
          scale={entity.size}
          material={borderMaterial}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[1, 1]} />
        </mesh>
      )}
      {objectGroup}
    </>
  );
}
