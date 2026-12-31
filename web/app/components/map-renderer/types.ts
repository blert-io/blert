import { Coords, getNpcDefinition, PrayerSet, SkillLevel } from '@blert/common';

import { npcImageUrl } from '@/utils/url';
import { Terrain } from './path';
import type { SpriteSheetAnimation } from './sprite-sheet';

export type MapDefinition = {
  baseX: number;
  baseY: number;
  width: number;
  height: number;
  plane?: number;
  faceSouth?: boolean;
  initialCameraPosition?: Coords;
  initialZoom?: number;
  terrain?: Terrain;
  hideOsrsMapTiles?: boolean;
};

export const enum EntityType {
  PLAYER,
  NPC,
  OBJECT,
  CUSTOM,
}

/**
 * Represents the current interpolation state for an entity
 */
export interface InterpolationState {
  from: Coords;
  to: Coords;
  /** The waypoints to animate along during the current tick */
  waypoints: Coords[];
  /** Timestamp when the current tick animation started */
  startTime: number;
  /** Duration of the current tick animation in milliseconds */
  tickDuration: number;
}

/**
 * Configuration for entity interpolation
 */
export interface ReplayConfig {
  /** Whether interpolation is enabled */
  interpolationEnabled: boolean;
  /** Duration of a single game tick in milliseconds */
  tickDuration: number;
  /** Whether debug mode is enabled */
  debug: boolean;
}

/**
 * Actor interaction state
 */
export interface ActorInteractionState {
  /** ID of the currently selected actor */
  selectedActorId: string | null;
  /** ID of the currently hovered actor */
  hoveredActorId: string | null;
}

/**
 * An `Entity` represents anything which is renderable on a game map.
 * Examples include in-game characters or objects, or additional display
 * information such as a highlighted tile.
 */
export interface Entity {
  /** Type of entity being rendered. */
  readonly type: EntityType;

  /** Entity's size in tiles. */
  readonly size: number;

  /** User-facing name of the entity. */
  readonly name: string;

  /** Whether or not the entity can be interacted with on the map. */
  readonly interactive: boolean;

  /** Returns a unique identifier for the entity. */
  getUniqueId(): string;
}

/** An `Entity` which can be interacted with on the map. */
export interface InteractiveEntity extends Entity {
  readonly interactive: true;

  /** Current position of the entity. */
  readonly position: Coords;
}

type HitpointsState = {
  current: SkillLevel;
  previous?: SkillLevel;
};

export class PlayerEntity implements InteractiveEntity {
  /**
   * Returns the entity ID of the player with the given username.
   *
   * @param username The username of the player.
   * @returns The entity ID of the player.
   */
  public static uniqueId(username: string): string {
    return `${EntityType.PLAYER}-${username}`;
  }

  type: EntityType = EntityType.PLAYER;
  size: number = 1;
  readonly interactive = true;
  hitpoints: HitpointsState | null;
  readonly maxSpeed: number = 2;

  public constructor(
    public readonly position: Coords,
    public readonly name: string,
    public readonly orb: number,
    hitpoints?: Partial<HitpointsState> | SkillLevel,
    public readonly previousPosition?: Coords,
  ) {
    if (hitpoints instanceof SkillLevel) {
      this.hitpoints = {
        current: hitpoints,
        previous: hitpoints,
      };
    } else if (hitpoints?.current !== undefined) {
      this.hitpoints = hitpoints as HitpointsState;
    } else {
      this.hitpoints = null;
    }
  }

  public getUniqueId(): string {
    return PlayerEntity.uniqueId(this.name);
  }
}

export type SpriteSheet = {
  url: string;
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  anchorX: number;
  anchorY: number;
};

export type NpcAppearance =
  | {
      /**
       * Draws a cell of a sprite sheet in place of the NPC's image, with the
       * sheet's anchor on the NPC's center. The sheet's cells must be views
       * spaced evenly around the NPC, starting with cell 0 facing the camera,
       * and the cell drawn is the one matching `orientation` as seen from the
       * camera. While interpolating, `turn` replaces `orientation`, giving the
       * orientation at each point of the tick from its progress (0 to 1).
       */
      kind: 'sprite';
      sheet: SpriteSheet;
      orientation: number;
      turn?: (progress: number) => number;
    }
  | {
      /**
       * Draws a 3D model on the ground in place of the NPC's image. The model
       * must have a clip named `seq<id>` for each animation it is given.
       * When interpolating, `poseAnimation` loops with replay time, and
       * `animation` replaces it from `startCycle` until it finishes.
       */
      kind: 'model';
      url: string;
      poseAnimation: { id: number; cycleWhileNotInterpolating: number };
      animation?: {
        id: number;
        startCycle: number;
        cycleWhileNotInterpolating: number;
      };
    };

type NpcOptions = {
  appearance?: NpcAppearance;

  /**
   * Overrides the default interpolation for the NPC over the course of tick,
   * which paths it in 2D space from `previousPosition` to `position`.
   *
   * Allows for special effects like having an NPC pop up or drop into the map.
   *
   * `from` and `to` are the NPC's southwest tiles, and `fromHeight` and
   * `toHeight` the heights of its center above the ground, in tiles. An omitted
   * height is the one the NPC's center normally sits at.
   *
   * Warning: if `from` does not start where the NPC stood on the previous tick,
   * it will result in a visual jump when the tick begins.
   */
  customInterpolation?: {
    from: Coords;
    to: Coords;
    fromHeight?: number;
    toHeight?: number;
    /** Easing function to use for the interpolation. Defaults to linear. */
    ease?: (t: number) => number;
  };
};

export type NpcSpotAnim = {
  animation: SpriteSheetAnimation;
  startCycle: number;
  scale: number;
};

export class NpcEntity implements InteractiveEntity {
  /**
   * Returns the entity ID of the NPC with the given room ID.
   *
   * @param roomId The room ID of the NPC.
   * @returns The entity ID of the NPC.
   */
  public static uniqueId(roomId: number): string {
    return `${EntityType.NPC}-${roomId}`;
  }

  type: EntityType = EntityType.NPC;
  readonly interactive = true;
  readonly name: string;
  readonly size: number;
  imageUrl: string;
  readonly maxSpeed: number;
  hitpoints: HitpointsState | null;
  shield: HitpointsState | null = null;
  dimmed: boolean = false;
  label?: string;
  overheadText: string | null = null;
  spotAnims: NpcSpotAnim[] = [];

  public constructor(
    public readonly position: Coords,
    public readonly id: number,
    public readonly roomId: number,
    hitpoints: HitpointsState | SkillLevel,
    public readonly prayers: PrayerSet,
    public readonly previousPosition: Coords | undefined = undefined,
    public readonly options: NpcOptions = {},
  ) {
    const npcDef = getNpcDefinition(this.id);
    if (npcDef !== null) {
      this.name = npcDef.fullName;
      this.size = npcDef.size;

      this.imageUrl = npcImageUrl(id);
      this.maxSpeed = npcDef.maxSpeed ?? 1;
    } else {
      this.name = `Unknown NPC ${this.id}`;
      this.size = 1;
      this.imageUrl = '/images/huh.png';
      this.maxSpeed = 1;
    }

    if (hitpoints instanceof SkillLevel) {
      this.hitpoints = {
        current: hitpoints,
        previous: hitpoints,
      };
    } else {
      this.hitpoints = hitpoints ?? null;
    }
  }

  public getUniqueId(): string {
    return NpcEntity.uniqueId(this.roomId);
  }
}

export type ObjectAppearance =
  | { kind: 'image'; url: string; layFlat: boolean }
  | {
      kind: 'model';
      url: string;
      orientation: number;
      startCycle: number;
      loop: boolean;
      cycleWhileNotInterpolating: number | null;
    };

export class ObjectEntity implements Entity {
  type: EntityType = EntityType.OBJECT;
  readonly interactive = false;
  readonly name: string;
  readonly size: number;
  readonly appearance: ObjectAppearance;
  readonly borderColor?: string;

  public constructor(
    public readonly position: Coords,
    appearance: ObjectAppearance,
    name: string = 'Object',
    size: number = 1,
    borderColor?: string,
  ) {
    this.name = name;
    this.size = size;
    this.appearance = appearance;
    this.borderColor = borderColor;
  }

  public getUniqueId(): string {
    return `${this.type}-${this.name}-${this.position.x}-${this.position.y}`;
  }
}

/**
 * A generic entity that provides its own rendering logic.
 * @template T The type of data to pass to the renderer.
 */
export class CustomEntity<T = any> implements Entity {
  readonly type: EntityType = EntityType.CUSTOM;
  readonly interactive = false;

  readonly renderer: React.ComponentType<{ entity: CustomEntity<T> }>;
  readonly data: T;

  readonly uniqueId: string;

  public constructor(
    public readonly name: string,
    public readonly size: number,
    renderer: React.ComponentType<{ entity: CustomEntity<T> }>,
    data: T,
    uniqueId: string,
  ) {
    this.renderer = renderer;
    this.data = data;
    this.uniqueId = uniqueId;
  }

  public getUniqueId(): string {
    return this.uniqueId;
  }
}

/**
 * Utility type for all animated entity types.
 */
export type AnyEntity = PlayerEntity | NpcEntity | ObjectEntity | CustomEntity;

export interface InteractiveEntityProps<T extends InteractiveEntity> {
  /** Entity data. */
  entity: T;

  /** Callback when the entity is clicked. */
  onClicked?: (entity: T) => void;

  /** Whether this entity is currently selected. */
  isSelected?: boolean;

  /** Whether this entity is currently hovered. */
  isHovered?: boolean;

  /** If fanning out, the index of this entity in its stack. */
  fanOutIndex?: number;

  /** Size of the stack this entity is in. */
  stackSize: number;

  /** Whether this entity is dimmed. */
  isDimmed?: boolean;
}
