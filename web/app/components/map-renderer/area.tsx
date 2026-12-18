import { Coords } from '@blert/common';
import { Line } from '@react-three/drei';

import { CustomEntity } from './types';

type AreaEntityData = {
  from: Coords;
  to: Coords;
  color: string;
};

const AREA_HEIGHT = 0.0005;

export class AreaEntity extends CustomEntity<AreaEntityData> {
  constructor(from: Coords, to: Coords, color: string, uniqueId: string) {
    super('Area', 1, AreaEntityRenderer, { from, to, color }, uniqueId);
  }
}

function AreaEntityRenderer({
  entity,
}: {
  entity: CustomEntity<AreaEntityData>;
}) {
  const { from, to, color } = entity.data;
  const outline: [number, number, number][] = [
    [from.x, AREA_HEIGHT, -from.y],
    [to.x, AREA_HEIGHT, -from.y],
    [to.x, AREA_HEIGHT, -to.y],
    [from.x, AREA_HEIGHT, -to.y],
    [from.x, AREA_HEIGHT, -from.y],
  ];

  return (
    <group>
      <mesh
        position={[(from.x + to.x) / 2, AREA_HEIGHT, -(from.y + to.y) / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry
          args={[Math.abs(to.x - from.x), Math.abs(to.y - from.y)]}
        />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.11}
          depthWrite={false}
        />
      </mesh>
      <Line
        points={outline}
        color={color}
        lineWidth={2}
        transparent
        opacity={0.34}
        depthWrite={false}
      />
    </group>
  );
}
