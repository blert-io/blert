import { BCFAction, BlertChartFormat } from '@blert/bcf';

import { deriveState } from '../attack-cycle';
import { SpecEnergy, SpecOverdraft } from '../spec-energy';

import trio113 from './goldens/trio-113-p1.bcf.json';
import trio3Horn3Ring from './goldens/trio-3-horn-3-ring.bcf.json';

function stripState(chart: BlertChartFormat): BlertChartFormat {
  const stripped = structuredClone(chart);
  for (const entry of stripped.timeline.ticks) {
    entry.cells = entry.cells.filter((cell) => cell.actions !== undefined);
    for (const cell of entry.cells) {
      delete cell.state;
    }
  }
  return stripped;
}

describe('deriveState', () => {
  it("derives the 113 chart's spec energy from its actions", () => {
    const golden = trio113 as BlertChartFormat;
    const chart = stripState(golden);

    const warnings = deriveState(chart, {
      startOffset: 0,
      playerOverrides: new Map([
        ['p1', { preachTick: null, lightbearer: true }],
        ['p2', { preachTick: null, lightbearer: true }],
      ]),
    });

    expect(warnings).toEqual({ cooldownConflicts: [], specOverdrafts: [] });
    expect(chart).toEqual(golden);
  });

  it("derives the 3 horn 3 ring chart's spec energy from its actions and preaches", () => {
    const golden = trio3Horn3Ring as BlertChartFormat;
    const chart = stripState(golden);

    const warnings = deriveState(chart, {
      startOffset: 80,
      playerOverrides: new Map([
        ['p1', { preachTick: 10, lightbearer: true }],
        ['p2', { preachTick: 19, lightbearer: true }],
        ['p3', { preachTick: 28, lightbearer: true }],
      ]),
    });

    expect(warnings).toEqual({ cooldownConflicts: [], specOverdrafts: [] });
    expect(chart).toEqual(golden);
  });

  it('outputs a spec overdraft if a player specs without sufficient energy', () => {
    const zcbSpec = {
      type: 'attack' as const,
      attackType: 'ZCB_SPEC',
      weaponId: 26374,
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 8, rowOrder: ['p1'] },
      timeline: {
        actors: [{ id: 'p1', type: 'player', name: 'Player 1' }],
        ticks: [
          { tick: 1, cells: [{ actorId: 'p1', actions: [zcbSpec] }] },
          { tick: 6, cells: [{ actorId: 'p1', actions: [zcbSpec] }] },
        ],
      },
    };

    const warnings = deriveState(chart, {
      startOffset: 0,
      playerOverrides: new Map(),
    });

    expect(warnings).toEqual({
      cooldownConflicts: [],
      specOverdrafts: [
        { actorId: 'p1', tick: 6, currentEnergy: 25, specCost: 75 },
      ],
    });
    expect(chart.timeline.ticks).toEqual([
      {
        tick: 0,
        cells: [
          { actorId: 'p1', state: { offCooldown: true, specEnergy: 100 } },
        ],
      },
      {
        tick: 1,
        cells: [
          { actorId: 'p1', actions: [zcbSpec], state: { specEnergy: 25 } },
        ],
      },
      { tick: 6, cells: [{ actorId: 'p1', actions: [zcbSpec] }] },
    ]);
  });
});

describe('SpecEnergy', () => {
  type SpecEnergyHistory = {
    energyChanges: [tick: number, energy: number][];
    overdrafts: SpecOverdraft[];
  };

  function runSpecEnergy(
    specEnergy: SpecEnergy,
    actionsByTick: Map<number, BCFAction[]>,
    totalTicks: number,
  ): SpecEnergyHistory {
    const history: SpecEnergyHistory = { energyChanges: [], overdrafts: [] };
    for (let tick = 0; tick < totalTicks; tick++) {
      const previousEnergy = specEnergy.energy;
      const overdraft = specEnergy.advance(tick, actionsByTick.get(tick) ?? []);
      if (overdraft !== null) {
        history.overdrafts.push(overdraft);
      }
      if (specEnergy.energy !== previousEnergy) {
        history.energyChanges.push([tick, specEnergy.energy]);
      }
    }
    return history;
  }

  it('starts a new regen cycle at the first spec after energy returns to 100', () => {
    const ddsSpec: BCFAction = {
      type: 'attack',
      attackType: 'DDS_SPEC',
      weaponId: 5698,
    };
    const surge: BCFAction = { type: 'utility', utilityType: 'SURGE_POTION' };
    const settings = {
      startOffset: 0,
      playerOverrides: new Map([
        ['p2', { preachTick: null, lightbearer: true }],
      ]),
    };

    const surged = runSpecEnergy(
      new SpecEnergy('p1', settings),
      new Map([
        [1, [ddsSpec]],
        [10, [surge]],
        [30, [ddsSpec]],
      ]),
      106,
    );
    const regenerated = runSpecEnergy(
      new SpecEnergy('p2', settings),
      new Map([
        [1, [ddsSpec]],
        [80, [ddsSpec]],
      ]),
      106,
    );

    expect(surged).toEqual({
      energyChanges: [
        [1, 75],
        [10, 100],
        [30, 75],
        [80, 85],
      ],
      overdrafts: [],
    });
    expect(regenerated).toEqual({
      energyChanges: [
        [1, 75],
        [26, 85],
        [51, 95],
        [76, 100],
        [80, 75],
        [105, 85],
      ],
      overdrafts: [],
    });
  });

  it('throws for an invalid start offset or preach tick', () => {
    expect(
      () =>
        new SpecEnergy('p1', { startOffset: -1, playerOverrides: new Map() }),
    ).toThrow('Invalid start offset: -1');
    expect(
      () =>
        new SpecEnergy('p1', { startOffset: 1.5, playerOverrides: new Map() }),
    ).toThrow('Invalid start offset: 1.5');
    expect(
      () =>
        new SpecEnergy('p1', {
          startOffset: 80,
          playerOverrides: new Map([
            ['p1', { preachTick: 80, lightbearer: false }],
          ]),
        }),
    ).toThrow('Invalid preach tick 80 for start offset 80');
  });
});
