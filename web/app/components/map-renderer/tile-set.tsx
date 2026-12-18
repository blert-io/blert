import { Coords } from '@blert/common';
import { Line } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

import { CustomEntity } from './types';

type TileSetEntityData = {
  tiles: Coords[];
  color: string;
  opacity: number;
};

const TILE_SET_HEIGHT = 0.0005;

export class TileSetEntity extends CustomEntity<TileSetEntityData> {
  constructor(
    tiles: Coords[],
    color: string,
    opacity: number,
    uniqueId: string,
  ) {
    super(
      'Tile Set',
      1,
      TileSetEntityRenderer,
      { tiles, color, opacity },
      uniqueId,
    );
  }
}

function TileSetEntityRenderer({
  entity,
}: {
  entity: CustomEntity<TileSetEntityData>;
}) {
  const { tiles, color, opacity } = entity.data;

  const fillGeometry = useMemo(() => {
    const positions: number[] = [];
    for (const { x, y } of tiles) {
      const south = -y;
      const north = -(y + 1);
      positions.push(
        x,
        TILE_SET_HEIGHT,
        south,
        x + 1,
        TILE_SET_HEIGHT,
        south,
        x + 1,
        TILE_SET_HEIGHT,
        north,
        x,
        TILE_SET_HEIGHT,
        south,
        x + 1,
        TILE_SET_HEIGHT,
        north,
        x,
        TILE_SET_HEIGHT,
        north,
      );
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3),
    );
    return geometry;
  }, [tiles]);

  useEffect(() => () => fillGeometry.dispose(), [fillGeometry]);

  const outlineSegments = useMemo(() => {
    const tileKeys = new Set(tiles.map(({ x, y }) => `${x},${y}`));
    const segments: [number, number, number][] = [];
    for (const { x, y } of tiles) {
      const south = -y;
      const north = -(y + 1);
      if (!tileKeys.has(`${x},${y + 1}`)) {
        segments.push(
          [x, TILE_SET_HEIGHT, north],
          [x + 1, TILE_SET_HEIGHT, north],
        );
      }
      if (!tileKeys.has(`${x},${y - 1}`)) {
        segments.push(
          [x, TILE_SET_HEIGHT, south],
          [x + 1, TILE_SET_HEIGHT, south],
        );
      }
      if (!tileKeys.has(`${x + 1},${y}`)) {
        segments.push(
          [x + 1, TILE_SET_HEIGHT, south],
          [x + 1, TILE_SET_HEIGHT, north],
        );
      }
      if (!tileKeys.has(`${x - 1},${y}`)) {
        segments.push([x, TILE_SET_HEIGHT, south], [x, TILE_SET_HEIGHT, north]);
      }
    }
    return segments;
  }, [tiles]);

  return (
    <group>
      <mesh geometry={fillGeometry}>
        <meshBasicMaterial
          color={color}
          transparent
          opacity={opacity}
          depthWrite={false}
        />
      </mesh>
      <Line
        points={outlineSegments}
        segments
        color={color}
        lineWidth={2}
        transparent
        opacity={0.34}
        depthWrite={false}
      />
    </group>
  );
}
