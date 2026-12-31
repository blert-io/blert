'use client';

import {
  AncientCurse,
  Coords,
  Prayer,
  PrayerBook,
  PrayerSet,
} from '@blert/common';
import { Billboard, Html, Plane, Text, useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import {
  CSSProperties,
  Ref,
  useRef,
  useMemo,
  useEffect,
  useState,
} from 'react';
import * as THREE from 'three';
// @ts-expect-error - troika-three-text has no type declarations
import { Text as TroikaText } from 'troika-three-text';

import {
  updateInterpolation,
  osrsToThreePosition,
  calculateFanOutOffset,
  threeToOsrsPosition,
} from './animation';
import { useEntityPositions } from './entity-position-context';
import HealthBar from './health-bar';
import { useModelClip } from './model';
import {
  cycleToTick,
  interpolatesFromPreviousTick,
  isInterpolating,
  replayCycle,
  useReplayContext,
} from './replay-context';
import RenderBoundary from './render-boundary';
import { cellAt, SheetSprite, showCell, useSheetTexture } from './sprite-sheet';
import {
  EntityType,
  InteractiveEntityProps,
  InterpolationState,
  NpcAppearance,
  NpcEntity,
  NpcSpotAnim,
} from './types';

export type NpcComponentProps = InteractiveEntityProps<NpcEntity>;

type ModelAppearance = Extract<NpcAppearance, { kind: 'model' }>;

const OVERHEAD_TEXT_STYLE: CSSProperties = {
  color: '#ffff00',
  fontFamily: 'var(--font-runescape)',
  fontWeight: 700,
  fontSize: 16,
  lineHeight: 1,
  textShadow: '1px 1px 0 #000000',
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  userSelect: 'none',
};

const OVERHEAD_TEXT_TICKS = 3;

export function overheadTextByTick(
  lines: { tick: number; text: string }[],
  totalTicks: number,
): (string | null)[] {
  const byTick: (string | null)[] = Array.from(
    { length: totalTicks },
    () => null,
  );
  for (const { tick, text } of lines.toSorted((a, b) => a.tick - b.tick)) {
    const end = Math.min(tick + OVERHEAD_TEXT_TICKS, totalTicks);
    for (let t = Math.max(tick, 0); t < end; t++) {
      byTick[t] = text;
    }
  }
  return byTick;
}

const vertexShader = `
  uniform vec2 u_uvOffset;
  uniform vec2 u_uvScale;
  varying vec2 vUv;
  void main() {
    vUv = u_uvOffset + uv * u_uvScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform sampler2D u_texture;
  uniform vec4 u_outlineColor;
  uniform float u_outlineThickness;
  uniform vec2 u_textureResolution;
  uniform vec2 u_uvOffset;
  uniform vec2 u_uvScale;
  varying vec2 vUv;
  uniform bool u_isDimmed;
  uniform float u_dimOpacity;

  void main() {
    vec4 originalColor = texture2D(u_texture, vUv);

    if (u_isDimmed) {
      float luminance = dot(originalColor.rgb, vec3(0.299, 0.587, 0.114));
      vec3 grayscale = vec3(luminance);
      float desaturation = 0.85;
      vec3 desaturated = mix(grayscale, originalColor.rgb, desaturation);
      gl_FragColor = vec4(desaturated, originalColor.a * u_dimOpacity);
      return;
    }

    if (originalColor.a > 0.5) {
      gl_FragColor = originalColor;
      return;
    }

    vec2 texelSize = 1.0 / u_textureResolution;
    float maxAlpha = 0.0;

    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        if (x == 0 && y == 0 || abs(x) == abs(y)) continue;
        vec2 offset = vec2(float(x), float(y)) * texelSize * u_outlineThickness;
        vec2 sampleUv = clamp(vUv + offset, u_uvOffset, u_uvOffset + u_uvScale);
        maxAlpha = max(maxAlpha, texture2D(u_texture, sampleUv).a);
      }
    }

    if (maxAlpha > 0.5) {
      gl_FragColor = u_outlineColor;
    } else {
      discard;
    }
  }
`;

const SELECTED_COLOR = new THREE.Color('#5865f2');
const HOVERED_COLOR = new THREE.Color('#f59e0b');
const BORDER_COLOR = new THREE.Color('#c3c7c9');
const SHIELD_BAR_COLORS = { fill: '#00d2ac', empty: '#002620' };
const DIMMED_OPACITY = 0.5;

function NpcFallback({ width, height }: { width: number; height: number }) {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(({ clock }) => {
    if (matRef.current) {
      const pulse = 0.45 + 0.1 * Math.sin(clock.getElapsedTime() * 2.0);
      matRef.current.opacity = pulse;
    }
  });

  return (
    <group>
      <mesh scale={[width, height, 1]}>
        <planeGeometry args={[1, 1, 8, 8]} />
        <meshBasicMaterial
          ref={matRef}
          color="#5865f2"
          transparent
          opacity={0.5}
        />
      </mesh>
      <Text
        position={[0, height * 0.6, 0.01]}
        fontSize={height * 0.5}
        color="#fff"
        anchorX="center"
        anchorY="middle"
        font="/fonts/runescape.ttf"
        outlineWidth={0.04}
        outlineColor="#000"
        maxWidth={width * 0.95}
      >
        ?
      </Text>
    </group>
  );
}

function NpcSpriteMesh({
  spriteWidth,
  spriteHeight,
  restingHeight,
  isSelected,
  isHovered,
  isDimmed,
  npcEntity,
  setAspect,
}: {
  spriteWidth: number;
  spriteHeight: number;
  restingHeight: number;
  isSelected: boolean;
  isHovered: boolean;
  isDimmed: boolean;
  npcEntity: NpcEntity;
  setAspect: (n: number) => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);

  const { appearance } = npcEntity.options;
  const sprite = appearance?.kind === 'sprite' ? appearance : undefined;
  const spriteTexture = useTexture(
    sprite?.sheet.url ?? npcEntity.imageUrl,
    (texture) => {
      texture.minFilter = THREE.NearestFilter;
      texture.magFilter = THREE.NearestFilter;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      if (sprite === undefined) {
        const image = texture.image as { width: number; height: number };
        setAspect(image.width / image.height);
      }
    },
  );

  const outlineMaterial = useMemo(() => {
    const outlineColor = SELECTED_COLOR;
    const image = spriteTexture.image as { width: number; height: number };
    return new THREE.ShaderMaterial({
      uniforms: {
        u_texture: { value: spriteTexture },
        u_textureResolution: {
          value: new THREE.Vector2(image.width, image.height),
        },
        u_outlineColor: {
          value: new THREE.Vector4(
            outlineColor.r,
            outlineColor.g,
            outlineColor.b,
            1.0,
          ),
        },
        u_outlineThickness: { value: 0.0 },
        u_isDimmed: { value: false },
        u_dimOpacity: { value: DIMMED_OPACITY },
        u_uvOffset: { value: new THREE.Vector2(0, 0) },
        u_uvScale: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      side: THREE.DoubleSide,
    });
  }, [spriteTexture]);

  const sheet = sprite?.sheet;
  const meshWidth = sheet?.cellWidth ?? spriteWidth;
  const meshHeight = sheet?.cellHeight ?? spriteHeight;
  const meshOffset: [number, number] =
    sheet === undefined
      ? [0, 0]
      : [
          (0.5 - sheet.anchorX) * sheet.cellWidth,
          (sheet.anchorY - 0.5) * sheet.cellHeight - restingHeight,
        ];

  useEffect(() => {
    const uvOffset = outlineMaterial.uniforms.u_uvOffset.value as THREE.Vector2;
    const uvScale = outlineMaterial.uniforms.u_uvScale.value as THREE.Vector2;
    if (sheet === undefined) {
      uvOffset.set(0, 0);
      uvScale.set(1, 1);
      return;
    }
    uvScale.set(1 / sheet.columns, 1 / sheet.rows);
  }, [outlineMaterial, sheet]);

  const { config, playing, currentTick, replayTime } = useReplayContext();
  const screenUp = useRef(new THREE.Vector3());
  useFrame(({ camera }) => {
    if (sprite === undefined) {
      return;
    }

    const { sheet, turn } = sprite;
    let orientation = sprite.orientation;
    if (playing && config.interpolationEnabled && turn !== undefined) {
      const progress = replayTime.current / config.tickDuration - currentTick;
      orientation = turn(Math.min(Math.max(progress, 0), 1));
    }

    const up = screenUp.current.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const viewerOrientation = (Math.atan2(up.x, -up.z) * 1024) / Math.PI;
    const relative = (((orientation - viewerOrientation) % 2048) + 2048) % 2048;
    const cells = sheet.columns * sheet.rows;
    const cell = Math.round((relative * cells) / 2048) % cells;

    const uvOffset = outlineMaterial.uniforms.u_uvOffset.value as THREE.Vector2;
    uvOffset.set(
      (cell % sheet.columns) / sheet.columns,
      1 - (Math.floor(cell / sheet.columns) + 1) / sheet.rows,
    );
  });

  useEffect(() => {
    outlineMaterial.uniforms.u_outlineThickness.value =
      isSelected || isHovered ? 8.0 : 0.0;
    outlineMaterial.uniforms.u_isDimmed.value = isDimmed;

    if (isSelected) {
      outlineMaterial.uniforms.u_outlineColor.value = new THREE.Vector4(
        SELECTED_COLOR.r,
        SELECTED_COLOR.g,
        SELECTED_COLOR.b,
        1.0,
      );
    } else if (isHovered) {
      outlineMaterial.uniforms.u_outlineColor.value = new THREE.Vector4(
        HOVERED_COLOR.r,
        HOVERED_COLOR.g,
        HOVERED_COLOR.b,
        1.0,
      );
    }
  }, [outlineMaterial, isSelected, isHovered, isDimmed]);

  return (
    <mesh
      ref={meshRef}
      position={[meshOffset[0], meshOffset[1], 0]}
      scale={[meshWidth, meshHeight, 1]}
      material={outlineMaterial}
    >
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

function dimModel(model: THREE.Object3D): () => void {
  const originalMaterials = new Map<THREE.Mesh, THREE.Material>();
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) {
      return;
    }
    const mesh = object as THREE.Mesh;
    const material = mesh.material as THREE.Material;
    const dimmedMaterial = material.clone();
    dimmedMaterial.transparent = true;
    dimmedMaterial.opacity *= DIMMED_OPACITY;
    dimmedMaterial.alphaTest *= DIMMED_OPACITY;
    originalMaterials.set(mesh, material);
    mesh.material = dimmedMaterial;
  });

  return () => {
    for (const [mesh, material] of originalMaterials) {
      (mesh.material as THREE.Material).dispose();
      mesh.material = material;
    }
  };
}

function NpcModel({
  appearance,
  isDimmed,
}: {
  appearance: ModelAppearance;
  isDimmed: boolean;
}) {
  const { url, poseAnimation, animation } = appearance;
  const replay = useReplayContext();
  const { model, clipLengthsInCycles, setCycle } = useModelClip(url);

  const poseClipName = `seq${poseAnimation.id}`;
  if (!clipLengthsInCycles.has(poseClipName)) {
    throw new Error(`Model ${url} has no clip ${poseClipName}`);
  }

  useFrame(() => {
    const cycle = replayCycle(replay);
    const interpolating = isInterpolating(replay);

    if (animation !== undefined) {
      const clipName = `seq${animation.id}`;
      const clipLength = clipLengthsInCycles.get(clipName) ?? 0;
      const cyclesSinceStart = cycle - animation.startCycle;
      if (cyclesSinceStart >= 0 && cyclesSinceStart < clipLength) {
        setCycle(
          interpolating
            ? cyclesSinceStart
            : animation.cycleWhileNotInterpolating,
          clipName,
        );
        return;
      }
    }

    setCycle(
      interpolating ? cycle : poseAnimation.cycleWhileNotInterpolating,
      poseClipName,
    );
  });

  useEffect(() => (isDimmed ? dimModel(model) : undefined), [model, isDimmed]);

  return <primitive object={model} />;
}

function PrayerSprite({ prayers }: { prayers: PrayerSet }) {
  const spriteTexture = useTexture(overheadPrayerSprite(prayers), (texture) => {
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
  });

  const spriteMaterial = useMemo(() => {
    const image = spriteTexture.image as { width: number; height: number };
    return new THREE.ShaderMaterial({
      uniforms: {
        u_texture: { value: spriteTexture },
        u_textureResolution: {
          value: new THREE.Vector2(image.width, image.height),
        },
        u_outlineColor: { value: new THREE.Vector4(0, 0, 0, 0) },
        u_outlineThickness: { value: 0.0 },
        u_isDimmed: { value: false },
        u_dimOpacity: { value: 0.5 },
        u_uvOffset: { value: new THREE.Vector2(0, 0) },
        u_uvScale: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      side: THREE.DoubleSide,
    });
  }, [spriteTexture]);

  const spriteImage = spriteTexture.image as { width: number; height: number };
  const spriteWidth = 0.5;
  const spriteHeight = spriteWidth / (spriteImage.width / spriteImage.height);

  return (
    <mesh scale={[spriteWidth, spriteHeight, 1]} material={spriteMaterial}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

const CURSE_SPRITES: [AncientCurse, string][] = [
  [AncientCurse.WRATH, 'wrath'],
  [AncientCurse.SOUL_SPLIT, 'soul-split'],
  [AncientCurse.DEFLECT_MELEE, 'deflect-melee'],
  [AncientCurse.DEFLECT_RANGED, 'deflect-ranged'],
  [AncientCurse.DEFLECT_MAGIC, 'deflect-magic'],
];

function overheadPrayerSprite(prayers: PrayerSet): string {
  const book = prayers.getBook();
  switch (book) {
    case PrayerBook.NORMAL: {
      const parts = [];
      if (prayers.has(Prayer.PROTECT_FROM_MISSILES)) {
        parts.push('ranged');
      }
      if (prayers.has(Prayer.PROTECT_FROM_MAGIC)) {
        parts.push('magic');
      }
      if (prayers.has(Prayer.PROTECT_FROM_MELEE)) {
        parts.push('melee');
      }

      if (parts.length === 0) {
        return '/images/huh.png';
      }

      return `/images/prayers/overhead-${parts.join('-')}.png`;
    }

    case PrayerBook.CURSES: {
      const curses = CURSE_SPRITES.filter(([curse]) => prayers.hasCurse(curse));
      if (curses.length !== 1) {
        return '/images/huh.png';
      }

      return `/images/prayers/overhead-${curses[0][1]}.png`;
    }
  }

  const _exhaustive: never = book;
  return '/images/huh.png';
}

function SpotAnimSprite({
  spotAnim,
  imageBottom,
}: {
  spotAnim: NpcSpotAnim;
  imageBottom: number;
}) {
  const { animation, startCycle, scale } = spotAnim;
  const replay = useReplayContext();
  const texture = useSheetTexture(animation.sheet);

  const meshRef = useRef<THREE.Mesh>(null);

  useFrame(() => {
    const mesh = meshRef.current;
    if (mesh === null) {
      return;
    }

    const cell = isInterpolating(replay)
      ? cellAt(animation.frames, replayCycle(replay) - startCycle)
      : animation.staticFramesByTick[
          replay.currentTick - cycleToTick(startCycle)
        ];
    if (cell === undefined) {
      mesh.visible = false;
      return;
    }

    showCell(texture, animation.sheet, cell);
    mesh.visible = true;
  });

  return (
    <group position={[0, imageBottom + animation.height, 0.01]}>
      <SheetSprite
        ref={meshRef}
        sheet={animation.sheet}
        texture={texture}
        scale={scale}
        visible={false}
      />
    </group>
  );
}

function NpcBorder({
  ref,
  npcEntity,
  isSelected,
  isHovered,
}: {
  ref: Ref<THREE.Mesh>;
  npcEntity: NpcEntity;
  isSelected: boolean;
  isHovered: boolean;
}) {
  const { size, options } = npcEntity;
  const hasModel = options.appearance?.kind === 'model';

  const borderMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        thickness: { value: 0.01 },
        planeSize: { value: size },
        borderWidth: { value: 0.05 },
        borderColor: { value: new THREE.Vector4(0, 0, 0, 0) },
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
  }, [size]);

  useEffect(() => {
    let color = BORDER_COLOR;
    let opacity = 0.5;
    if (hasModel && isSelected) {
      color = SELECTED_COLOR;
      opacity = 1;
    } else if (hasModel && isHovered) {
      color = HOVERED_COLOR;
      opacity = 1;
    }
    borderMaterial.uniforms.borderColor.value = new THREE.Vector4(
      color.r,
      color.g,
      color.b,
      opacity,
    );
  }, [borderMaterial, hasModel, isSelected, isHovered]);

  return (
    <mesh
      ref={ref}
      scale={size}
      material={borderMaterial}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

export default function Npc({
  entity,
  onClicked,
  isSelected = false,
  isHovered = false,
  isDimmed = false,
  fanOutIndex,
  stackSize,
}: NpcComponentProps) {
  const groupRef = useRef<THREE.Group>(null);
  const borderMeshRef = useRef<THREE.Mesh>(null);

  const interpolationStateRef = useRef<InterpolationState | null>(null);
  const currentPositionRef = useRef<Coords | null>(null);
  const debugTextRef = useRef<TroikaText>(null);
  const [aspect, setAspect] = useState(1);
  const { updateEntityPosition } = useEntityPositions();
  const replay = useReplayContext();
  const { config, mapDefinition } = replay;

  const npcEntity = entity;
  const healthBar = npcEntity.shield ?? npcEntity.hitpoints;

  const maxSize = entity.size * 0.9;
  const finalScale = Math.min(maxSize, maxSize / aspect);

  const spriteWidth = finalScale * aspect;
  const spriteHeight = finalScale;
  const restingHeight = spriteHeight / 2 - 0.1;

  const { appearance } = npcEntity.options;

  useFrame((state) => {
    if (!groupRef.current) {
      return;
    }

    const currentTime = state.clock.getElapsedTime() * 1000;
    const interpolate = interpolatesFromPreviousTick(replay);

    const {
      position: basePosition,
      interpolationState: newInterpolationState,
    } = updateInterpolation(
      entity,
      interpolationStateRef.current,
      config,
      interpolate,
      currentTime,
      mapDefinition.terrain,
    );

    interpolationStateRef.current = newInterpolationState;
    currentPositionRef.current = basePosition;

    const sizeOffset = (entity.size - 1) / 2;
    const adjustedPosition = {
      x: basePosition.x + sizeOffset,
      y: basePosition.y + sizeOffset,
    };

    if (isInterpolating(replay) && npcEntity.options.customInterpolation) {
      const { from, to, fromHeight, toHeight, ease } =
        npcEntity.options.customInterpolation;
      let easedProgress = 1;
      if (interpolate) {
        const elapsed = currentTime - interpolationStateRef.current.startTime;
        const progress = Math.min(elapsed / config.tickDuration, 1);
        easedProgress = ease ? ease(progress) : progress;
      }

      const start = new THREE.Vector3(
        ...osrsToThreePosition(
          { x: from.x + sizeOffset, y: from.y + sizeOffset },
          fromHeight ?? restingHeight,
        ),
      );
      const end = new THREE.Vector3(
        ...osrsToThreePosition(
          { x: to.x + sizeOffset, y: to.y + sizeOffset },
          toHeight ?? restingHeight,
        ),
      );
      groupRef.current.position.lerpVectors(start, end, easedProgress);
    } else {
      let finalPosition = adjustedPosition;

      if (fanOutIndex !== undefined && stackSize > 1) {
        const offset = calculateFanOutOffset(
          fanOutIndex,
          stackSize,
          entity.size,
        );
        finalPosition = {
          x: adjustedPosition.x + offset.x,
          y: adjustedPosition.y + offset.y,
        };
      }

      const threePosition = osrsToThreePosition(finalPosition, restingHeight);
      if (fanOutIndex !== undefined) {
        const targetPosition = new THREE.Vector3(...threePosition);
        groupRef.current.position.lerp(targetPosition, 0.1);
      } else {
        groupRef.current.position.set(...threePosition);
      }
    }

    updateEntityPosition(
      entity.getUniqueId(),
      threeToOsrsPosition(groupRef.current.position.toArray()),
    );

    if (borderMeshRef.current) {
      const borderPosition = osrsToThreePosition(adjustedPosition, -0.002);
      borderMeshRef.current.position.set(...borderPosition);
    }

    if (config.debug && debugTextRef.current) {
      (debugTextRef.current as { text: string }).text =
        `Render: ${groupRef.current.position.x.toFixed(2)}, ${(-groupRef.current.position.z).toFixed(2)}`;
    }
  });

  if (entity.type !== EntityType.NPC) {
    console.warn('NPC component received non-NPC entity:', entity);
    return null;
  }

  const handleClick = () => {
    if (!isDimmed && entity.interactive && onClicked) {
      onClicked(entity);
    }
  };

  const textColor = isSelected
    ? SELECTED_COLOR.clone()
    : isHovered
      ? HOVERED_COLOR.clone()
      : new THREE.Color('#ffffff');

  const image = (
    <Billboard>
      <RenderBoundary
        fallback={<NpcFallback width={spriteWidth} height={spriteHeight} />}
      >
        <NpcSpriteMesh
          spriteWidth={spriteWidth}
          spriteHeight={spriteHeight}
          restingHeight={restingHeight}
          isSelected={isSelected}
          isHovered={isHovered}
          isDimmed={isDimmed}
          npcEntity={npcEntity}
          setAspect={setAspect}
        />
      </RenderBoundary>
    </Billboard>
  );

  return (
    <>
      <NpcBorder
        ref={borderMeshRef}
        npcEntity={npcEntity}
        isSelected={isSelected}
        isHovered={isHovered}
      />
      <group ref={groupRef}>
        <group
          onClick={handleClick}
          userData={{ entityId: entity.getUniqueId() }}
        >
          {appearance?.kind === 'model' ? (
            <RenderBoundary fallback={image}>
              <group position={[0, -restingHeight, 0]}>
                <NpcModel appearance={appearance} isDimmed={isDimmed} />
              </group>
              <Billboard>
                <Plane args={[spriteWidth, spriteHeight]} visible={false} />
              </Billboard>
            </RenderBoundary>
          ) : (
            image
          )}
        </group>

        <Billboard>
          {npcEntity.spotAnims.map((spotAnim) => (
            <RenderBoundary
              key={`${spotAnim.animation.sheet.url}-${spotAnim.startCycle}`}
              fallback={null}
            >
              <SpotAnimSprite
                spotAnim={spotAnim}
                imageBottom={-spriteHeight / 2}
              />
            </RenderBoundary>
          ))}

          {!isDimmed && (
            <>
              <Text
                position={[0, 1.5 + (entity.size - 1) * 0.5, 0]}
                fontSize={0.5}
                color={textColor}
                anchorX="center"
                anchorY="middle"
                font="/fonts/runescape.ttf"
                outlineWidth={0.03}
                outlineColor="#000000"
                maxWidth={5}
              >
                {entity.name}
              </Text>

              {npcEntity.label && (
                <Text
                  position={[0, 0, 0.01]}
                  fontSize={0.4}
                  color="#ffffff"
                  anchorX="center"
                  anchorY="middle"
                  font="/fonts/runescape.ttf"
                  outlineWidth={0.03}
                  outlineColor="#000000"
                >
                  {npcEntity.label}
                </Text>
              )}

              {npcEntity.overheadText !== null && (
                <Html
                  position={[0, 2.5 + (entity.size - 1) * 0.5, 0]}
                  center
                  style={OVERHEAD_TEXT_STYLE}
                >
                  {npcEntity.overheadText}
                </Html>
              )}

              {!npcEntity.prayers.isEmpty() && (
                <group position={[0, 2.0 + (entity.size - 1) * 0.5, 0]}>
                  <RenderBoundary fallback={null}>
                    <PrayerSprite prayers={npcEntity.prayers} />
                  </RenderBoundary>
                </group>
              )}

              {healthBar && healthBar.current.getBase() > 0 && (
                <group position={[0, (entity.size - 1) * 0.5, 0]}>
                  <HealthBar
                    hitpoints={healthBar.current}
                    previousHitpoints={healthBar.previous}
                    width={2 * entity.size}
                    colors={
                      npcEntity.shield !== null ? SHIELD_BAR_COLORS : undefined
                    }
                    showFull
                  />
                </group>
              )}
            </>
          )}

          {config.debug && (
            <group>
              <Plane
                args={[3, 1.25]}
                position={[0, 2.5 + (entity.size - 1) * 0.5, 0]}
              >
                <meshBasicMaterial color="#000000" transparent opacity={0.8} />
              </Plane>

              <Text
                position={[0, 2.8 + (entity.size - 1) * 0.5, 0.001]}
                fontSize={0.18}
                color="#ffffff"
                anchorX="center"
                anchorY="middle"
                font="/fonts/runescape.ttf"
                outlineWidth={0.02}
                outlineColor="#000000"
              >
                {`Tick: ${entity.position.x}, ${entity.position.y}`}
              </Text>

              <Text
                ref={debugTextRef}
                position={[0, 2.6 + (entity.size - 1) * 0.5, 0.001]}
                fontSize={0.18}
                color="#22c55e"
                anchorX="center"
                anchorY="middle"
                font="/fonts/runescape.ttf"
                outlineWidth={0.02}
                outlineColor="#000000"
              >
                Render:
              </Text>

              <Text
                position={[0, 2.4 + (entity.size - 1) * 0.5, 0.001]}
                fontSize={0.16}
                color="#64748b"
                anchorX="center"
                anchorY="middle"
                font="/fonts/runescape.ttf"
                outlineWidth={0.02}
                outlineColor="#000000"
              >
                {`Previous: ${entity.previousPosition?.x ?? 'N/A'}, ${entity.previousPosition?.y ?? 'N/A'}`}
              </Text>

              <Text
                position={[0, 2.15 + (entity.size - 1) * 0.5, 0.001]}
                fontSize={0.18}
                color="#94a3b8"
                anchorX="center"
                anchorY="middle"
                font="/fonts/runescape.ttf"
                outlineWidth={0.02}
                outlineColor="#000000"
              >
                {`ID: ${npcEntity.id || 'N/A'}, RoomID: ${npcEntity.roomId || 'N/A'}`}
              </Text>
              <Text
                position={[0, 1.95 + (entity.size - 1) * 0.5, 0.001]}
                fontSize={0.14}
                color={textColor}
                anchorX="center"
                anchorY="middle"
                font="/fonts/runescape.ttf"
                outlineWidth={0.02}
                outlineColor="#000000"
              >
                {isSelected ? 'SELECTED' : isHovered ? 'HOVERED' : 'IDLE'}
              </Text>
            </group>
          )}
        </Billboard>
      </group>
    </>
  );
}
