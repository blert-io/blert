import { NpcId } from '@blert/common';

import { NpcTemplate, evaluateNpcTemplate } from '../npcs';

describe('evaluateNpcTemplate', () => {
  it('generates a cycle of actions', () => {
    const p1Auto = {
      type: 'npcAttack' as const,
      attackType: 'TOB_VERZIK_P1_AUTO',
    };
    const template: NpcTemplate = {
      npcId: NpcId.VERZIK_P1_REGULAR,
      label: 'Verzik P1',
      params: [],
      cycle: {
        startTick: 19,
        actions: [{ action: p1Auto, relativeTick: 0 }],
      },
    };

    expect(evaluateNpcTemplate(template, {}, 51)).toEqual({
      rows: 1,
      ticks: 51,
      cells: [{ rowOffset: 0, tickOffset: 19, cell: { actions: [p1Auto] } }],
    });
  });

  it('repeats a cycle to the end of the chart', () => {
    const p1Auto = {
      type: 'npcAttack' as const,
      attackType: 'TOB_VERZIK_P1_AUTO',
    };
    const template: NpcTemplate = {
      npcId: NpcId.VERZIK_P1_REGULAR,
      label: 'Verzik P1',
      params: [],
      cycle: {
        startTick: 19,
        actions: [{ action: p1Auto, relativeTick: 0 }],
        repeat: 14,
      },
    };

    expect(evaluateNpcTemplate(template, {}, 51)).toEqual({
      rows: 1,
      ticks: 51,
      cells: [
        { rowOffset: 0, tickOffset: 19, cell: { actions: [p1Auto] } },
        { rowOffset: 0, tickOffset: 33, cell: { actions: [p1Auto] } },
        { rowOffset: 0, tickOffset: 47, cell: { actions: [p1Auto] } },
      ],
    });
  });

  it('can read startTick from a provided parameter', () => {
    const bloatDown = {
      type: 'npcPhase' as const,
      phaseType: 'TOB_BLOAT_DOWN',
    };
    const bloatStomp = {
      type: 'npcAttack' as const,
      attackType: 'TOB_BLOAT_STOMP',
    };
    const bloatUp = { type: 'npcPhase' as const, phaseType: 'TOB_BLOAT_UP' };
    const template: NpcTemplate = {
      npcId: NpcId.BLOAT_REGULAR,
      label: 'Bloat',
      params: [{ name: 'downTick', label: 'Down tick' }],
      cycle: {
        startTick: 'downTick',
        actions: [
          { action: bloatDown, relativeTick: 0 },
          { action: bloatStomp, relativeTick: 28 },
          { action: bloatUp, relativeTick: 32 },
        ],
      },
    };

    expect(evaluateNpcTemplate(template, { downTick: 39 }, 100)).toEqual({
      rows: 1,
      ticks: 100,
      cells: [
        { rowOffset: 0, tickOffset: 39, cell: { actions: [bloatDown] } },
        { rowOffset: 0, tickOffset: 67, cell: { actions: [bloatStomp] } },
        { rowOffset: 0, tickOffset: 71, cell: { actions: [bloatUp] } },
      ],
    });
  });

  it('ignores actions out of tick range', () => {
    const bloatDown = {
      type: 'npcPhase' as const,
      phaseType: 'TOB_BLOAT_DOWN',
    };
    const bloatUp = { type: 'npcPhase' as const, phaseType: 'TOB_BLOAT_UP' };
    const template: NpcTemplate = {
      npcId: NpcId.BLOAT_REGULAR,
      label: 'Bloat',
      params: [{ name: 'downTick', label: 'Down tick' }],
      cycle: {
        startTick: 'downTick',
        actions: [
          { action: bloatDown, relativeTick: 0 },
          { action: bloatUp, relativeTick: 32 },
        ],
      },
    };

    expect(evaluateNpcTemplate(template, { downTick: -10 }, 60)).toEqual({
      rows: 1,
      ticks: 60,
      cells: [{ rowOffset: 0, tickOffset: 22, cell: { actions: [bloatUp] } }],
    });
    expect(evaluateNpcTemplate(template, { downTick: 40 }, 60)).toEqual({
      rows: 1,
      ticks: 60,
      cells: [{ rowOffset: 0, tickOffset: 40, cell: { actions: [bloatDown] } }],
    });
  });

  it('fails if a parameter is not provided', () => {
    const bloatDown = {
      type: 'npcPhase' as const,
      phaseType: 'TOB_BLOAT_DOWN',
    };
    const template: NpcTemplate = {
      npcId: NpcId.BLOAT_REGULAR,
      label: 'Bloat',
      params: [{ name: 'downTick', label: 'Down tick' }],
      cycle: {
        startTick: 'downTick',
        actions: [{ action: bloatDown, relativeTick: 0 }],
      },
    };

    expect(() => evaluateNpcTemplate(template, {}, 100)).toThrow(
      'No value for parameter: downTick',
    );
  });
});
