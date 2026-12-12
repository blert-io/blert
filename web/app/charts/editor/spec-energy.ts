import { BCFAction } from '@blert/bcf';
import { attackDefinitionsById } from '@blert/common';

import { bcfToPlayerAttack } from '@/components/attack-timeline';

const MAX_SPEC = 100;
const PREACH_SPEC_COST = 25;
const SURGE_SPEC_BOOST = 25;
const REGEN_SPEC_BOOST = 10;

const REGEN_CYCLE_TICKS = 50;
const LB_REGEN_CYCLE_TICKS = 25;

/** Returns the special attack energy cost of `attackType`, if it is a spec. */
export function specCost(attackType: string): number | undefined {
  return attackDefinitionsById.get(bcfToPlayerAttack(attackType))?.specCost;
}

export type PlayerSpecSettings = {
  /** Absolute tick before the start offset. */
  preachTick: number | null;
  lightbearer: boolean;
};

export type SpecSettings = {
  /** Absolute tick of chart tick 0. */
  startOffset: number;
  /** Non-default starting settings for players. */
  playerOverrides: ReadonlyMap<string, PlayerSpecSettings>;
};

export const DEFAULT_PLAYER_SETTINGS: PlayerSpecSettings = {
  preachTick: null,
  lightbearer: false,
};

function startOffsetValid(startOffset: number): boolean {
  return Number.isInteger(startOffset) && startOffset >= 0;
}

function preachTickValid(
  preachTick: number | null,
  startOffset: number,
): boolean {
  return (
    preachTick === null ||
    (Number.isInteger(preachTick) &&
      preachTick >= 0 &&
      preachTick < startOffset)
  );
}

export function specSettingsValid(settings: SpecSettings): boolean {
  const { playerOverrides, startOffset } = settings;
  return (
    startOffsetValid(startOffset) &&
    playerOverrides
      .values()
      .every(({ preachTick }) => preachTickValid(preachTick, startOffset))
  );
}

/** A special attack was placed without the player having sufficient energy. */
export type SpecOverdraft = {
  actorId: string;
  tick: number;
  currentEnergy: number;
  specCost: number;
};

/** Tracks a player's special attack energy. */
export class SpecEnergy {
  private currentEnergy: number;
  private regenAnchor: number | null;
  private readonly preachTick: number | null;
  private readonly regenCycleTicks: number;

  /** Throws if the player's settings are invalid. */
  public constructor(
    private readonly actorId: string,
    settings: SpecSettings,
  ) {
    const { startOffset } = settings;
    if (!startOffsetValid(startOffset)) {
      throw new Error(`Invalid start offset: ${startOffset}`);
    }

    const player =
      settings.playerOverrides.get(actorId) ?? DEFAULT_PLAYER_SETTINGS;
    this.regenCycleTicks = player.lightbearer
      ? LB_REGEN_CYCLE_TICKS
      : REGEN_CYCLE_TICKS;

    const { preachTick } = player;
    if (!preachTickValid(preachTick, startOffset)) {
      throw new Error(
        `Invalid preach tick ${preachTick} for start offset ${startOffset}`,
      );
    }

    this.currentEnergy = MAX_SPEC;
    this.regenAnchor = null;
    this.preachTick = preachTick === null ? null : preachTick - startOffset;
  }

  public get energy(): number {
    return this.currentEnergy;
  }

  /** Runs a single tick of the spec simulation. */
  public advance(tick: number, actions: BCFAction[]): SpecOverdraft | null {
    if (tick === this.preachTick) {
      this.currentEnergy -= PREACH_SPEC_COST;
      this.regenAnchor = tick;
    }

    if (
      this.regenAnchor !== null &&
      tick > this.regenAnchor &&
      (tick - this.regenAnchor) % this.regenCycleTicks === 0
    ) {
      this.addEnergy(REGEN_SPEC_BOOST);
    }

    const surged = actions.some(
      (action) =>
        action.type === 'utility' && action.utilityType === 'SURGE_POTION',
    );
    if (surged) {
      this.addEnergy(SURGE_SPEC_BOOST);
    }

    if (this.currentEnergy === MAX_SPEC) {
      this.regenAnchor = null;
    }

    const attack = actions.find((action) => action.type === 'attack');
    const cost =
      attack !== undefined
        ? (attack.specCost ?? specCost(attack.attackType))
        : undefined;
    if (cost === undefined) {
      return null;
    }

    if (cost > this.currentEnergy) {
      const overdraft = {
        actorId: this.actorId,
        tick,
        currentEnergy: this.currentEnergy,
        specCost: cost,
      };
      return overdraft;
    }

    this.currentEnergy -= cost;
    this.regenAnchor ??= tick;
    return null;
  }

  private addEnergy(amount: number) {
    this.currentEnergy = Math.min(this.currentEnergy + amount, MAX_SPEC);
  }
}
