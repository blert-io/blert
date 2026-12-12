import {
  BCFAction,
  BCFActor,
  BCFResolver,
  BCFTick,
  BlertChartFormat,
  validate,
} from '@blert/bcf';

import {
  actionFillTicks,
  deriveState,
  findOffCooldownTick,
} from '../attack-cycle';
import { SpecSettings } from '../spec-energy';

const VERZIK: BCFActor = {
  id: 'verzik',
  type: 'npc',
  name: 'Verzik Vitur',
  npcId: 8370,
};

const SCYTHE: BCFAction = {
  type: 'attack',
  attackType: 'SCYTHE',
  weaponId: 22325,
};

const DAWN_SPEC: BCFAction = {
  type: 'attack',
  attackType: 'DAWN_SPEC',
  weaponId: 22516,
  specCost: 35,
};

const VERZIK_AUTO: BCFAction = {
  type: 'npcAttack',
  attackType: 'TOB_VERZIK_P1_AUTO',
};

const SURGE_POTION: BCFAction = {
  type: 'utility',
  utilityType: 'SURGE_POTION',
};

function makeChart(ticks: BCFTick[], totalTicks: number): BlertChartFormat {
  return {
    version: '1.0',
    config: { totalTicks, rowOrder: ['verzik', 'p1'] },
    timeline: {
      actors: [VERZIK, { id: 'p1', type: 'player', name: 'Player 1' }],
      ticks,
    },
  };
}

function expectValid(bcf: BlertChartFormat): void {
  const result = validate(bcf);
  expect(result.valid ? [] : result.errors).toEqual([]);
}

describe('deriveState', () => {
  it('marks trailing ticks as off cooldown', () => {
    const bcf = makeChart(
      [{ tick: 0, cells: [{ actorId: 'p1', actions: [SCYTHE] }] }],
      8,
    );
    const specSettings: SpecSettings = {
      startOffset: 0,
      playerOverrides: new Map(),
    };

    expect(deriveState(bcf, specSettings)).toEqual({
      cooldownConflicts: [],
      specOverdrafts: [],
    });
    expectValid(bcf);
    expect(bcf.timeline.ticks).toEqual([
      {
        tick: 0,
        cells: [
          { actorId: 'p1', actions: [SCYTHE], state: { specEnergy: 100 } },
        ],
      },
      { tick: 5, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
      { tick: 6, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
      { tick: 7, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
    ]);
  });

  it('marks every tick of an idle player as off cooldown', () => {
    const bcf = makeChart(
      [{ tick: 3, cells: [{ actorId: 'verzik', actions: [VERZIK_AUTO] }] }],
      4,
    );
    const specSettings: SpecSettings = {
      startOffset: 0,
      playerOverrides: new Map(),
    };

    deriveState(bcf, specSettings);

    expectValid(bcf);
    expect(bcf.timeline.ticks).toEqual([
      {
        tick: 0,
        cells: [
          { actorId: 'p1', state: { offCooldown: true, specEnergy: 100 } },
        ],
      },
      { tick: 1, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
      { tick: 2, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
      {
        tick: 3,
        cells: [
          { actorId: 'verzik', actions: [VERZIK_AUTO] },
          { actorId: 'p1', state: { offCooldown: true } },
        ],
      },
    ]);
  });

  it('reports an attack placed during a cooldown', () => {
    const bcf = makeChart(
      [
        { tick: 0, cells: [{ actorId: 'p1', actions: [SCYTHE] }] },
        { tick: 2, cells: [{ actorId: 'p1', actions: [DAWN_SPEC] }] },
      ],
      8,
    );
    const specSettings: SpecSettings = {
      startOffset: 0,
      playerOverrides: new Map(),
    };

    expect(deriveState(bcf, specSettings)).toEqual({
      cooldownConflicts: [{ actorId: 'p1', tick: 2, offCooldownTick: 5 }],
      specOverdrafts: [],
    });
    expect(bcf.timeline.ticks).toEqual([
      {
        tick: 0,
        cells: [
          { actorId: 'p1', actions: [SCYTHE], state: { specEnergy: 100 } },
        ],
      },
      {
        tick: 2,
        cells: [
          { actorId: 'p1', actions: [DAWN_SPEC], state: { specEnergy: 65 } },
        ],
      },
      { tick: 6, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
      { tick: 7, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
    ]);
  });

  it('ignores non-attack actions', () => {
    const bcf = makeChart(
      [
        { tick: 0, cells: [{ actorId: 'p1', actions: [DAWN_SPEC] }] },
        { tick: 1, cells: [{ actorId: 'p1', actions: [SURGE_POTION] }] },
      ],
      6,
    );
    const specSettings: SpecSettings = {
      startOffset: 0,
      playerOverrides: new Map(),
    };

    expect(deriveState(bcf, specSettings)).toEqual({
      cooldownConflicts: [],
      specOverdrafts: [],
    });
    expect(bcf.timeline.ticks).toEqual([
      {
        tick: 0,
        cells: [
          { actorId: 'p1', actions: [DAWN_SPEC], state: { specEnergy: 65 } },
        ],
      },
      {
        tick: 1,
        cells: [
          {
            actorId: 'p1',
            actions: [SURGE_POTION],
            state: { specEnergy: 90 },
          },
        ],
      },
      { tick: 4, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
      { tick: 5, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
    ]);
  });

  it('adds cooldown state to a cell that already exists', () => {
    const bcf = makeChart(
      [
        { tick: 0, cells: [{ actorId: 'p1', actions: [DAWN_SPEC] }] },
        { tick: 5, cells: [{ actorId: 'p1', actions: [SURGE_POTION] }] },
      ],
      6,
    );
    const specSettings: SpecSettings = {
      startOffset: 0,
      playerOverrides: new Map(),
    };

    deriveState(bcf, specSettings);

    expectValid(bcf);
    expect(bcf.timeline.ticks).toEqual([
      {
        tick: 0,
        cells: [
          { actorId: 'p1', actions: [DAWN_SPEC], state: { specEnergy: 65 } },
        ],
      },
      { tick: 4, cells: [{ actorId: 'p1', state: { offCooldown: true } }] },
      {
        tick: 5,
        cells: [
          {
            actorId: 'p1',
            actions: [SURGE_POTION],
            state: { offCooldown: true, specEnergy: 90 },
          },
        ],
      },
    ]);
  });
});

describe('findOffCooldownTick', () => {
  it("steps through a player's off-cooldown ticks to either end of the chart", () => {
    const bcf = makeChart(
      [
        { tick: 0, cells: [{ actorId: 'p1', actions: [SCYTHE] }] },
        { tick: 6, cells: [{ actorId: 'p1', actions: [SCYTHE] }] },
      ],
      14,
    );
    deriveState(bcf, { startOffset: 0, playerOverrides: new Map() });
    const resolver = new BCFResolver(bcf);

    const forward = [0, 5, 11, 13].map((tick) =>
      findOffCooldownTick(resolver, 'p1', tick, 'forward'),
    );
    expect(forward).toEqual([5, 11, 12, null]);
    const backward = [13, 11, 5].map((tick) =>
      findOffCooldownTick(resolver, 'p1', tick, 'backward'),
    );
    expect(backward).toEqual([12, 5, null]);
    expect(findOffCooldownTick(resolver, 'verzik', 0, 'forward')).toBeNull();
  });
});

describe('actionFillTicks', () => {
  it('spaces attacks by cooldowns and fills anything else on every tick', () => {
    expect(actionFillTicks(SCYTHE, 3, 14, true)).toEqual([3, 8, 13]);
    expect(actionFillTicks(SCYTHE, 14, 3, true)).toEqual([14, 9, 4]);
    expect(actionFillTicks(SCYTHE, 7, 7, true)).toEqual([7]);
    expect(actionFillTicks(SCYTHE, 3, 6, false)).toEqual([3, 4, 5, 6]);
    expect(actionFillTicks(SURGE_POTION, 5, 3, true)).toEqual([5, 4, 3]);
  });
});
