import { Coords } from '@blert/common';

import { hash } from './math';

type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function coordsEqual(a: Coords, b: Coords): boolean {
  return a.x === b.x && a.y === b.y;
}

export function inRect(coords: Coords, rect: Rect): boolean {
  return (
    coords.x >= rect.x &&
    coords.x < rect.x + rect.width &&
    coords.y >= rect.y &&
    coords.y < rect.y + rect.height
  );
}

export function centerOf(position: Coords, size: number): Coords {
  const offset = Math.floor(size / 2);
  return { x: position.x + offset, y: position.y + offset };
}

export function pseudoRandomQuarterTurns(coords: Coords): number {
  return Math.floor(hash(coords.x * 78.233 + coords.y * 37.719) * 4);
}
