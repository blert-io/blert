import { Coords, PrayerSet, SkillLevel } from '@blert/common';
import {
  createInterpolationState,
  osrsToThreePosition,
  updateInterpolation,
} from '../animation';
import { NpcEntity, PlayerEntity, ReplayConfig } from '../types';

let mockTime = 0;

describe('Animation System', () => {
  const createTestPlayer = (
    position: Coords,
    previousPosition?: Coords,
  ): PlayerEntity =>
    new PlayerEntity(position, 'TestPlayer', 0, undefined, previousPosition);

  const createTestConfig = (
    overrides?: Partial<ReplayConfig>,
  ): ReplayConfig => ({
    interpolationEnabled: true,
    tickDuration: 600,
    debug: false,
    ...overrides,
  });

  beforeEach(() => {
    mockTime = 0;
  });

  describe('createInterpolationState', () => {
    it('should create initial state for stationary entity', () => {
      const player = createTestPlayer({ x: 5, y: 5 });
      const config = createTestConfig();

      const state = createInterpolationState(player, config, mockTime);

      expect(state.waypoints).toEqual([{ x: 5, y: 5 }]);
      expect(state.startTime).toBe(mockTime);
      expect(state.tickDuration).toBe(600);
    });

    it('should create state with waypoints for moving entity', () => {
      const player = createTestPlayer({ x: 1, y: 1 }, { x: 0, y: 0 });
      const config = createTestConfig();

      const state = createInterpolationState(player, config, mockTime);

      expect(state.waypoints).toEqual([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]);
      expect(state.startTime).toBe(mockTime);
    });
  });

  describe('updateInterpolation', () => {
    it('stands on the current tile when not interpolating', () => {
      const player = createTestPlayer({ x: 1, y: 0 }, { x: 0, y: 0 });
      const config = createTestConfig();

      const result = updateInterpolation(player, null, config, false, mockTime);

      expect(result).toEqual({
        position: { x: 1, y: 0 },
        interpolationState: {
          from: { x: 0, y: 0 },
          to: { x: 1, y: 0 },
          waypoints: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
          ],
          startTime: 0,
          tickDuration: 600,
        },
      });
    });

    it('should interpolate position during movement', () => {
      const player = createTestPlayer({ x: 2, y: 0 }, { x: 0, y: 0 });
      const config = createTestConfig();

      const initialResult = updateInterpolation(
        player,
        null,
        config,
        true,
        mockTime,
      );
      expect(initialResult.position).toEqual({ x: 0, y: 0 });

      mockTime = 300;
      const midResult = updateInterpolation(
        player,
        initialResult.interpolationState,
        config,
        true,
        mockTime,
      );
      expect(midResult.position).toEqual({ x: 1, y: 0 });

      mockTime = 600;
      const endResult = updateInterpolation(
        player,
        midResult.interpolationState,
        config,
        true,
        mockTime,
      );
      expect(endResult.position).toEqual({ x: 2, y: 0 });
    });

    it('should handle complex multi-waypoint movement', () => {
      const player = createTestPlayer({ x: 2, y: 2 }, { x: 0, y: 0 });
      const config = createTestConfig();

      const initialResult = updateInterpolation(
        player,
        null,
        config,
        true,
        mockTime,
      );

      mockTime = 300;
      const midResult = updateInterpolation(
        player,
        initialResult.interpolationState,
        config,
        true,
        mockTime,
      );
      expect(midResult.position).toEqual({ x: 1, y: 1 });

      mockTime = 600;
      const endResult = updateInterpolation(
        player,
        midResult.interpolationState,
        config,
        true,
        mockTime,
      );
      expect(endResult.position).toEqual({ x: 2, y: 2 });
    });

    it('shows the current tile for the whole tick of a teleport', () => {
      const guardian = new NpcEntity(
        { x: 4130, y: 5593 },
        16659,
        44854,
        SkillLevel.fromRaw(0),
        PrayerSet.fromRaw(0),
        { x: 4125, y: 5597 },
      );
      const config = createTestConfig();

      const initialResult = updateInterpolation(
        guardian,
        null,
        config,
        true,
        0,
      );
      const midResult = updateInterpolation(
        guardian,
        initialResult.interpolationState,
        config,
        true,
        300,
      );

      const expected = {
        position: { x: 4130, y: 5593 },
        interpolationState: {
          from: { x: 4125, y: 5597 },
          to: { x: 4130, y: 5593 },
          waypoints: [{ x: 4130, y: 5593 }],
          startTime: 0,
          tickDuration: 600,
        },
      };
      expect([initialResult, midResult]).toEqual([expected, expected]);
    });
  });

  describe('osrsToThreePosition', () => {
    it('should convert OSRS coordinates to Three.js position', () => {
      const coords: Coords = { x: 5, y: 10 };
      const result = osrsToThreePosition(coords, 0.5);

      expect(result).toEqual([5.5, 0.5, -10.5]);
    });

    it('should use default y offset when not provided', () => {
      const coords: Coords = { x: 3, y: 7 };
      const result = osrsToThreePosition(coords);

      expect(result).toEqual([3.5, 0.5, -7.5]);
    });
  });
});
