'use client';

import { Coords } from '@blert/common';
import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useRef,
} from 'react';

export type EntityPositions = Map<string, Coords>;

export type Placement =
  { kind: 'tile'; tile: Coords } | { kind: 'entity'; id: string };

export function placementPosition(
  placement: Placement,
  positions: EntityPositions,
): Coords | undefined {
  return placement.kind === 'tile'
    ? placement.tile
    : positions.get(placement.id);
}

export type EntityPositionContextType = {
  positions: EntityPositions;
  updateEntityPosition: (entityId: string, pos: Coords) => void;
};

export const EntityPositionContext = createContext<EntityPositionContextType>({
  positions: new Map(),
  updateEntityPosition: () => {
    // Default noop implementation
  },
});

export const useEntityPositions = () => {
  return useContext(EntityPositionContext);
};

type EntityPositionProviderProps = {
  children: ReactNode;
};

export function EntityPositionProvider({
  children,
}: EntityPositionProviderProps) {
  const entityPositionsRef = useRef<EntityPositions>(new Map());

  const updateEntityPosition = useCallback((entityId: string, pos: Coords) => {
    entityPositionsRef.current.set(entityId, pos);
  }, []);

  const contextValue = {
    positions: entityPositionsRef.current,
    updateEntityPosition,
  };

  return (
    <EntityPositionContext.Provider value={contextValue}>
      {children}
    </EntityPositionContext.Provider>
  );
}
