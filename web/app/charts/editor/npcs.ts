import { BCFAction, BCFNpcAttackAction, BCFNpcPhaseAction } from '@blert/bcf';
import { NpcId } from '@blert/common';

import { CellBlock } from './bcf-mutator';

type ParamOrLiteral = string | number;

type NpcCycle = {
  startTick: ParamOrLiteral;
  actions: {
    action: BCFNpcAttackAction | BCFNpcPhaseAction;
    relativeTick: number;
  }[];
  repeat?: number;
};

type Param = {
  name: string;
  label: string;
  default?: number;
};

export type NpcTemplate = {
  npcId: NpcId;
  label: string;
  params: Param[];
  cycle: NpcCycle;
};

export const VERZIK_P1: NpcTemplate = {
  npcId: NpcId.VERZIK_P1_REGULAR,
  label: 'Verzik P1',
  params: [],
  cycle: {
    startTick: 19,
    actions: [
      {
        action: { type: 'npcAttack', attackType: 'TOB_VERZIK_P1_AUTO' },
        relativeTick: 0,
      },
    ],
    repeat: 14,
  },
};

export const TEMPLATES: NpcTemplate[] = [
  VERZIK_P1,
  {
    npcId: NpcId.MAIDEN_REGULAR,
    label: 'Maiden',
    params: [],
    cycle: {
      startTick: 9,
      actions: [
        {
          action: { type: 'npcAttack', attackType: 'TOB_MAIDEN_AUTO' },
          relativeTick: 0,
        },
      ],
      repeat: 10,
    },
  },
  {
    npcId: NpcId.BLOAT_REGULAR,
    label: 'Bloat',
    params: [{ name: 'downTick', label: 'Down tick', default: 39 }],
    cycle: {
      startTick: 'downTick',
      actions: [
        {
          action: { type: 'npcPhase', phaseType: 'TOB_BLOAT_DOWN' },
          relativeTick: 0,
        },
        {
          action: { type: 'npcAttack', attackType: 'TOB_BLOAT_STOMP' },
          relativeTick: 29,
        },
        {
          action: { type: 'npcPhase', phaseType: 'TOB_BLOAT_UP' },
          relativeTick: 33,
        },
      ],
    },
  },
];

/** Returns the template of the NPC with `npcId` if one exists. */
export function npcTemplate(npcId: NpcId): NpcTemplate | null {
  return TEMPLATES.find((template) => template.npcId === npcId) ?? null;
}

/**
 * Creates the actions produced by an NPC template.
 *
 * @param template The template to evaluate.
 * @param params Parameters provided for the template.
 * @param totalTicks Length of the chart.
 * @returns The actions as a block of cells from tick 0 to `totalTicks`.
 * @throws Error if `params` has no value for a parameter the template uses.
 */
export function evaluateNpcTemplate(
  template: NpcTemplate,
  params: Record<string, number>,
  totalTicks: number,
): CellBlock {
  const { cycle } = template;
  const actionsByTick = new Map<number, BCFAction[]>();
  let start = paramValue(cycle.startTick, params);
  while (start < totalTicks) {
    for (const { action, relativeTick } of cycle.actions) {
      const tick = start + relativeTick;
      if (tick >= 0 && tick < totalTicks) {
        actionsByTick.set(tick, [...(actionsByTick.get(tick) ?? []), action]);
      }
    }
    if (cycle.repeat === undefined) {
      break;
    }
    start += cycle.repeat;
  }

  const cells = Array.from(actionsByTick, ([tick, actions]) => ({
    rowOffset: 0,
    tickOffset: tick,
    cell: { actions },
  }));
  return { cells, rows: 1, ticks: totalTicks };
}

function paramValue(
  value: ParamOrLiteral,
  params: Record<string, number>,
): number {
  if (typeof value === 'number') {
    return value;
  }
  if (!(value in params)) {
    throw new Error(`No value for parameter: ${value}`);
  }
  return params[value];
}
