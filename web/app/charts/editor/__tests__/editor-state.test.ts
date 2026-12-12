import { BCFActor, BlertChartFormat } from '@blert/bcf';

import {
  CellBlock,
  addActor,
  duplicateActor,
  insertTicks,
  placeAction,
  removeActor,
  removeTicks,
  setRowOrder,
} from '../bcf-mutator';
import { MAX_TICKS } from '../constants';
import {
  EditorState,
  currentDocument,
  initialState,
  rangeToRegion,
  reduce,
} from '../editor-state';
import { SpecSettings } from '../spec-energy';

const VERZIK: BCFActor = {
  id: 'verzik',
  type: 'npc',
  name: 'Verzik Vitur',
  npcId: 8370,
};

const P1: BCFActor = { id: 'p1', type: 'player', name: 'Player 1' };
const P2: BCFActor = { id: 'p2', type: 'player', name: 'Player 2' };

const DEFAULT_SPEC_SETTINGS: SpecSettings = {
  startOffset: 0,
  playerOverrides: new Map(),
};

function withHistory(documents: BlertChartFormat[]): EditorState {
  return {
    ...initialState(documents[0]),
    history: documents.map((document) => ({
      document,
      specSettings: DEFAULT_SPEC_SETTINGS,
    })),
    position: documents.length - 1,
  };
}

describe('rangeToRegion', () => {
  it('converts a range to the rows and ticks between its ends', () => {
    const P3: BCFActor = { id: 'p3', type: 'player', name: 'Player 3' };
    const bcf: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2', 'p3'] },
      timeline: { actors: [VERZIK, P1, P2, P3], ticks: [] },
    };

    expect(
      rangeToRegion(bcf, {
        start: { actorId: 'p3', tick: 12 },
        end: { actorId: 'p1', tick: 4 },
      }),
    ).toEqual({ actorIds: ['p1', 'p2', 'p3'], startTick: 4, endTick: 12 });
    expect(
      rangeToRegion(bcf, {
        start: { actorId: 'verzik', tick: 7 },
        end: { actorId: 'verzik', tick: 7 },
      }),
    ).toEqual({ actorIds: ['verzik'], startTick: 7, endTick: 7 });
    expect(
      rangeToRegion(bcf, {
        start: { actorId: 'p1', tick: 2 },
        end: { actorId: 'p4', tick: 5 },
      }),
    ).toEqual({ actorIds: [], startTick: 2, endTick: 5 });
  });
});

describe('initialState', () => {
  it('keeps an existing row order and starts unmodified', () => {
    const bcf: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['p1', 'verzik', 'p2'] },
      timeline: { actors: [P1, VERZIK, P2], ticks: [] },
    };
    const state = initialState(bcf);

    expect(currentDocument(state)).toBe(bcf);
    expect(state.position).toBe(0);
    expect(state.modified).toBe(false);
  });

  it('orders NPCs before players if the document has no row order', () => {
    const state = initialState({
      version: '1.0',
      config: { totalTicks: 30 },
      timeline: { actors: [P1, VERZIK, P2], ticks: [] },
    });

    expect(currentDocument(state).config.rowOrder).toEqual([
      'verzik',
      'p1',
      'p2',
    ]);
    expect(state.history).toHaveLength(1);
    expect(state.modified).toBe(false);
  });
});

describe('undo', () => {
  it('reverts to a previous state', () => {
    const current: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const previous = {
      ...current,
      config: { ...current.config, totalTicks: 25 },
    };
    const state = reduce(withHistory([previous, current]), { type: 'undo' });
    expect(state.position).toBe(0);
    expect(currentDocument(state)).toBe(previous);
    expect(state.modified).toBe(true);
  });

  it('does nothing at the start of history', () => {
    const state = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });
    expect(reduce(state, { type: 'undo' })).toBe(state);
  });

  it('restores focus and selection from an entry if they have not changed since', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    };

    const focus = { actorId: 'p1', tick: 4 };
    let typed: EditorState = {
      ...initialState(chart),
      slots: [scythe, null, null, null, null, null, null, null, null],
      focus,
      focusedBy: 'keyboard',
    };
    typed = reduce(typed, { type: 'place-slot-at-focus', slot: 0, at: 0 });
    typed = reduce(typed, { type: 'place-slot-at-focus', slot: 0, at: 300 });
    expect(reduce(typed, { type: 'undo' })).toEqual({
      ...typed,
      position: 0,
      coalesce: null,
      focus,
    });

    // After manually changing focus, undo no longer restores it.
    const navigated = reduce(typed, { type: 'move-focus', rows: 1, ticks: 0 });
    expect(reduce(navigated, { type: 'undo' })).toEqual({
      ...navigated,
      position: 0,
      coalesce: null,
    });

    const selection = {
      start: { actorId: 'p2', tick: 8 },
      end: { actorId: 'p1', tick: 6 },
    };
    const pasted = reduce(
      {
        ...initialState(chart),
        clipboard: {
          block: {
            cells: [
              { rowOffset: 0, tickOffset: 0, cell: { actions: [scythe] } },
            ],
            rows: 1,
            ticks: 1,
          },
          range: {
            start: { actorId: 'p1', tick: 2 },
            end: { actorId: 'p1', tick: 2 },
          },
        },
        focus: selection.start,
        selection,
      },
      { type: 'paste', anchor: { actorId: 'p1', tick: 6 }, at: 0 },
    );
    expect(reduce(pasted, { type: 'undo' })).toEqual({
      ...pasted,
      position: 0,
      selection,
    });
  });
});

describe('redo', () => {
  it('restores the next state', () => {
    const current: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const previous = {
      ...current,
      config: { ...current.config, totalTicks: 25 },
    };
    const state = reduce(
      { ...withHistory([previous, current]), position: 0 },
      { type: 'redo' },
    );
    expect(state.position).toBe(1);
    expect(currentDocument(state)).toBe(current);
  });

  it('does nothing at the end of history', () => {
    const state = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });
    expect(reduce(state, { type: 'redo' })).toBe(state);
  });

  it('restores focus and selection from the next entry if they have not changed since', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    };
    const placed = placeAction(chart, 'p1', 4, scythe);
    const pasted = placeAction(placed, 'p2', 6, scythe);

    const focus = { actorId: 'p1', tick: 4 };
    const advancedFocus = { actorId: 'p1', tick: 9 };
    const pastedSelection = {
      start: { actorId: 'p2', tick: 6 },
      end: { actorId: 'p2', tick: 6 },
    };
    const undone: EditorState = {
      ...initialState(chart),
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: placed,
          specSettings: DEFAULT_SPEC_SETTINGS,
          focus: { before: focus, after: advancedFocus },
        },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: pasted,
          selection: { before: null, after: pastedSelection },
        },
      ],
      focus,
      focusedBy: 'keyboard',
    };

    const redone = reduce(undone, { type: 'redo' });
    expect(redone).toEqual({
      ...undone,
      position: 1,
      modified: true,
      focus: advancedFocus,
    });
    expect(reduce(redone, { type: 'redo' })).toEqual({
      ...redone,
      position: 2,
      selection: pastedSelection,
    });

    // After manually changing focus, redo no longer restores it.
    const navigated = { ...undone, focus: { actorId: 'p2', tick: 4 } };
    expect(reduce(navigated, { type: 'redo' })).toEqual({
      ...navigated,
      position: 1,
      modified: true,
    });
  });
});

describe('focus', () => {
  it('is clamped to the last tick of the document', () => {
    const current: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 40, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const previous = {
      ...current,
      config: { ...current.config, totalTicks: 30 },
    };
    const state = reduce(
      {
        ...withHistory([previous, current]),
        focus: { actorId: 'p1', tick: 35 },
      },
      { type: 'undo' },
    );
    expect(state.focus).toEqual({ actorId: 'p1', tick: 29 });
  });

  it('is cleared if its target no longer exists', () => {
    const current: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    };
    const previous = removeActor(current, 'p2');
    const state = reduce(
      {
        ...withHistory([previous, current]),
        focus: { actorId: 'p2', tick: 3 },
      },
      { type: 'undo' },
    );
    expect(state.focus).toBeNull();
  });

  it('is not modified if its cell is still valid', () => {
    const current: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 40, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const focus = { actorId: 'p1', tick: 3 };
    const state = reduce(
      {
        ...withHistory([
          { ...current, config: { ...current.config, totalTicks: 30 } },
          current,
        ]),
        focus,
      },
      { type: 'undo' },
    );
    expect(state.focus).toBe(focus);
  });

  it('is clamped into the display window', () => {
    const state = reduce(
      initialState({
        version: '1.0',
        config: { totalTicks: 31, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      { type: 'set-focus', focus: { actorId: 'p1', tick: 0 } },
    );

    expect(state.focus).toEqual({ actorId: 'p1', tick: 1 });
  });
});

describe('selection', () => {
  it('is clamped into the document and cleared if an end leaves the row order', () => {
    const P3: BCFActor = { id: 'p3', type: 'player', name: 'Player 3' };
    const current: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 40, rowOrder: ['verzik', 'p1', 'p2', 'p3'] },
      timeline: { actors: [VERZIK, P1, P2, P3], ticks: [] },
    };
    const toP2 = {
      start: { actorId: 'p1', tick: 3 },
      end: { actorId: 'p2', tick: 35 },
    };
    const toP3 = {
      start: { actorId: 'p1', tick: 3 },
      end: { actorId: 'p3', tick: 12 },
    };

    const shortened = reduce(
      {
        ...withHistory([
          { ...current, config: { ...current.config, totalTicks: 30 } },
          current,
        ]),
        selection: toP2,
      },
      { type: 'undo' },
    );
    expect(shortened.selection).toEqual({
      start: { actorId: 'p1', tick: 3 },
      end: { actorId: 'p2', tick: 29 },
    });

    const withoutP2 = withHistory([removeActor(current, 'p2'), current]);
    expect(
      reduce({ ...withoutP2, selection: toP2 }, { type: 'undo' }).selection,
    ).toBeNull();
    // A removed row between the ends leaves the selection as it is.
    expect(
      reduce({ ...withoutP2, selection: toP3 }, { type: 'undo' }).selection,
    ).toBe(toP3);
  });
});

describe('update', () => {
  it('pushes the updated document to history and marks state as modified', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      name: 'Untitled chart',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const initial = initialState(chart);

    expect(
      reduce(initial, { type: 'rename-chart', name: 'Verzik P1', at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: { ...chart, name: 'Verzik P1' },
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
      ],
      position: 1,
      coalesce: { key: 'rename-chart', position: 1, at: 0 },
      modified: true,
    });
  });

  it('truncates any future entries', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      name: 'Untitled chart',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const withUndo = {
      ...withHistory([chart, { ...chart, name: 'Verzik P1' }]),
      position: 0,
    };

    expect(
      reduce(withUndo, { type: 'rename-chart', name: 'Verzik P2', at: 0 }),
    ).toEqual({
      ...withUndo,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: { ...chart, name: 'Verzik P2' },
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
      ],
      position: 1,
      coalesce: { key: 'rename-chart', position: 1, at: 0 },
      modified: true,
    });
  });

  it('collapses consecutive updates sharing a key into one entry', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      name: 'Untitled chart',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    let state = initialState(chart);
    state = reduce(state, { type: 'rename-chart', name: 'V', at: 0 });
    state = reduce(state, { type: 'rename-chart', name: 'Ve', at: 100 });
    state = reduce(state, { type: 'rename-chart', name: 'Ver', at: 200 });

    expect(state).toEqual({
      ...initialState(chart),
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: { ...chart, name: 'Ver' },
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
      ],
      position: 1,
      coalesce: { key: 'rename-chart', position: 1, at: 200 },
      modified: true,
    });
    expect(reduce(state, { type: 'undo' })).toEqual({
      ...state,
      position: 0,
      coalesce: null,
    });
  });

  it('separates updates with distinct keys', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      name: 'Untitled chart',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    let state: EditorState = {
      ...initialState(chart),
      slots: [scythe, null, null, null, null, null, null, null, null],
      focus: { actorId: 'p1', tick: 1 },
      focusedBy: 'keyboard',
    };
    state = reduce(state, { type: 'rename-chart', name: 'V', at: 0 });
    state = reduce(state, { type: 'place-slot-at-focus', slot: 0, at: 100 });
    state = reduce(state, { type: 'rename-chart', name: 'Ve', at: 200 });
    state = reduce(state, {
      type: 'insert-ticks',
      atTick: 30,
      count: 1,
      at: 300,
    });
    state = reduce(state, { type: 'rename-chart', name: 'Ver', at: 400 });

    expect(state.history.map((entry) => entry.document.name)).toEqual([
      'Untitled chart',
      'V',
      'V',
      'Ve',
      'Ve',
      'Ver',
    ]);
  });

  it('stops coalescing after an undo', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      name: 'Untitled chart',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    let state = initialState(chart);
    state = reduce(state, { type: 'rename-chart', name: 'V', at: 0 });
    state = reduce(state, { type: 'rename-chart', name: 'Ve', at: 100 });
    expect(state.coalesce).not.toBeNull();

    state = reduce(state, { type: 'undo' });
    expect(state.coalesce).toBeNull();

    state = reduce(state, { type: 'rename-chart', name: 'X', at: 200 });
    expect(state.history.map((entry) => entry.document.name)).toEqual([
      'Untitled chart',
      'X',
    ]);
  });
});

describe('rename-chart', () => {
  const chart: BlertChartFormat = {
    version: '1.0',
    name: 'Untitled chart',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
    timeline: { actors: [VERZIK, P1], ticks: [] },
  };

  it("changes only the chart's name", () => {
    const initial = initialState(chart);

    expect(
      reduce(initial, { type: 'rename-chart', name: 'Verzik P1', at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: { ...chart, name: 'Verzik P1' },
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
      ],
      position: 1,
      coalesce: { key: 'rename-chart', position: 1, at: 0 },
      modified: true,
    });
  });

  it("removes the chart's name when set to null", () => {
    const initial = initialState(chart);

    expect(
      reduce(initial, { type: 'rename-chart', name: null, at: 0 }),
    ).toStrictEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: {
            version: '1.0',
            config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
            timeline: { actors: [VERZIK, P1], ticks: [] },
          },
        },
      ],
      position: 1,
      coalesce: { key: 'rename-chart', position: 1, at: 0 },
      modified: true,
    });
  });
});

describe('add-actor', () => {
  const P3: BCFActor = { id: 'p3', type: 'player', name: 'Player 3' };
  const chart: BlertChartFormat = {
    version: '1.0',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p3'] },
    timeline: { actors: [VERZIK, P1, P3], ticks: [] },
  };

  it('adds actors under the lowest unused ID for their type and focuses each new row', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p3', tick: 7 },
      selection: {
        start: { actorId: 'p1', tick: 5 },
        end: { actorId: 'p3', tick: 7 },
      },
    };
    const bloat = { type: 'npc' as const, name: 'Bloat', npcId: 8359 };
    const down = { type: 'npcPhase' as const, phaseType: 'TOB_BLOAT_DOWN' };
    const stomp = { type: 'npcAttack' as const, attackType: 'TOB_BLOAT_STOMP' };
    const bloatCells: CellBlock = {
      rows: 1,
      ticks: 30,
      cells: [
        { rowOffset: 0, tickOffset: 1, cell: { actions: [down] } },
        { rowOffset: 0, tickOffset: 29, cell: { actions: [stomp] } },
      ],
    };

    let state = reduce(initial, {
      type: 'add-actor',
      actor: { type: 'player', name: 'Player 2' },
      at: 0,
    });
    state = reduce(state, {
      type: 'add-actor',
      actor: bloat,
      cells: bloatCells,
      at: 300,
    });

    const p2: BCFActor = { id: 'p2', type: 'player', name: 'Player 2' };
    const withPlayer = addActor(chart, p2);
    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: withPlayer,
          focus: { before: initial.focus, after: { actorId: 'p2', tick: 7 } },
          selection: { before: initial.selection, after: null },
        },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: {
            version: '1.0',
            config: {
              totalTicks: 30,
              rowOrder: ['verzik', 'npc1', 'p1', 'p3', 'p2'],
            },
            timeline: {
              actors: [VERZIK, P1, P3, p2, { ...bloat, id: 'npc1' }],
              ticks: [
                { tick: 1, cells: [{ actorId: 'npc1', actions: [down] }] },
                { tick: 29, cells: [{ actorId: 'npc1', actions: [stomp] }] },
              ],
            },
          },
          focus: {
            before: { actorId: 'p2', tick: 7 },
            after: { actorId: 'npc1', tick: 7 },
          },
          selection: { before: null, after: null },
        },
      ],
      position: 2,
      modified: true,
      focus: { actorId: 'npc1', tick: 7 },
      selection: null,
    });

    const undone = reduce(reduce(state, { type: 'undo' }), { type: 'undo' });
    expect(undone).toEqual({
      ...state,
      position: 0,
      focus: initial.focus,
      selection: initial.selection,
    });

    expect(
      reduce(state, {
        type: 'add-actor',
        actor: bloat,
        cells: { ...bloatCells, rows: 2 },
        at: 600,
      }),
    ).toBe(state);
  });

  it('focuses the first displayed tick of the new row if nothing was focused', () => {
    const initial = initialState(chart);
    const player = { type: 'player' as const, name: 'Player 2' };

    expect(
      reduce(initial, { type: 'add-actor', actor: player, at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: addActor(chart, { ...player, id: 'p2' }),
          focus: { before: null, after: { actorId: 'p2', tick: 1 } },
          selection: { before: null, after: null },
        },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p2', tick: 1 },
    });
  });

  it('does not add a player if the party is full', () => {
    const playerIds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    const initial = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', ...playerIds] },
      timeline: {
        actors: [
          VERZIK,
          ...playerIds.map((id, i): BCFActor => ({
            id,
            type: 'player',
            name: `Player ${i + 1}`,
          })),
        ],
        ticks: [],
      },
    });

    expect(
      reduce(initial, {
        type: 'add-actor',
        actor: { type: 'player', name: 'Player 9' },
        at: 0,
      }),
    ).toBe(initial);
  });
});

describe('duplicate-actor', () => {
  const chart: BlertChartFormat = {
    version: '1.0',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
    timeline: { actors: [VERZIK, P1, P2], ticks: [] },
  };

  it('copies actors and spec settings into the lowest unused ID for their type', () => {
    const specSettings: SpecSettings = {
      startOffset: 80,
      playerOverrides: new Map([['p1', { preachTick: 10, lightbearer: true }]]),
    };
    const initial: EditorState = {
      ...initialState(chart),
      history: [{ document: chart, specSettings }],
      focus: { actorId: 'p1', tick: 4 },
    };

    let state = reduce(initial, {
      type: 'duplicate-actor',
      actorId: 'p1',
      at: 0,
    });
    state = reduce(state, {
      type: 'duplicate-actor',
      actorId: 'verzik',
      at: 300,
    });

    const withPlayerCopy = duplicateActor(chart, 'p1', 'p3', 'Player 1 (copy)');
    const copiedSettings: SpecSettings = {
      startOffset: 80,
      playerOverrides: new Map([
        ['p1', { preachTick: 10, lightbearer: true }],
        ['p3', { preachTick: 10, lightbearer: true }],
      ]),
    };
    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings },
        { document: withPlayerCopy, specSettings: copiedSettings },
        {
          specSettings: copiedSettings,
          document: duplicateActor(
            withPlayerCopy,
            'verzik',
            'npc1',
            'Verzik Vitur (copy)',
          ),
        },
      ],
      position: 2,
      modified: true,
    });
  });

  it('does not duplicate an unknown actor or a player in a full party', () => {
    const initial = initialState(chart);
    expect(
      reduce(initial, { type: 'duplicate-actor', actorId: 'p4', at: 0 }),
    ).toBe(initial);

    const playerIds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    const full = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', ...playerIds] },
      timeline: {
        actors: [
          VERZIK,
          ...playerIds.map((id, i): BCFActor => ({
            id,
            type: 'player',
            name: `Player ${i + 1}`,
          })),
        ],
        ticks: [],
      },
    });
    expect(
      reduce(full, { type: 'duplicate-actor', actorId: 'p1', at: 0 }),
    ).toBe(full);
  });
});

describe('remove-actor', () => {
  const chart: BlertChartFormat = {
    version: '1.0',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
    timeline: { actors: [VERZIK, P1, P2], ticks: [] },
  };

  it('removes a row and its settings and moves focus to the row that takes its place', () => {
    const specSettings: SpecSettings = {
      startOffset: 80,
      playerOverrides: new Map([
        ['p1', { preachTick: 10, lightbearer: true }],
        ['p2', { preachTick: 19, lightbearer: false }],
      ]),
    };
    const initial: EditorState = {
      ...initialState(chart),
      history: [{ document: chart, specSettings }],
      focus: { actorId: 'p1', tick: 6 },
      selection: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p2', tick: 8 },
      },
    };

    let state = reduce(initial, {
      type: 'remove-actor',
      actorId: 'p1',
      at: 0,
    });
    state = reduce(state, { type: 'remove-actor', actorId: 'p2', at: 300 });

    const withoutP1 = removeActor(chart, 'p1');
    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings },
        {
          specSettings: {
            startOffset: 80,
            playerOverrides: new Map([
              ['p2', { preachTick: 19, lightbearer: false }],
            ]),
          },
          document: withoutP1,
          focus: { before: initial.focus, after: { actorId: 'p2', tick: 6 } },
        },
        {
          specSettings: { startOffset: 80, playerOverrides: new Map() },
          document: removeActor(withoutP1, 'p2'),
          focus: {
            before: { actorId: 'p2', tick: 6 },
            after: { actorId: 'verzik', tick: 6 },
          },
        },
      ],
      position: 2,
      modified: true,
      focus: { actorId: 'verzik', tick: 6 },
      selection: null,
    });

    const undone = reduce(reduce(state, { type: 'undo' }), { type: 'undo' });
    expect(undone).toEqual({ ...state, position: 0, focus: initial.focus });
  });

  it('leaves focus and selection on other rows alone', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'verzik', tick: 6 },
      selection: {
        start: { actorId: 'verzik', tick: 4 },
        end: { actorId: 'p1', tick: 8 },
      },
    };

    expect(
      reduce(initial, { type: 'remove-actor', actorId: 'p2', at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: removeActor(chart, 'p2'),
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
      ],
      position: 1,
      modified: true,
    });
  });

  it('does not remove the last remaining or an unknown actor', () => {
    const singleActor = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['p1'] },
      timeline: { actors: [P1], ticks: [] },
    });
    expect(
      reduce(singleActor, { type: 'remove-actor', actorId: 'p1', at: 0 }),
    ).toBe(singleActor);

    const initial = initialState(chart);
    expect(
      reduce(initial, { type: 'remove-actor', actorId: 'p4', at: 0 }),
    ).toBe(initial);
  });
});

describe('replace-actor', () => {
  const p1Auto = {
    type: 'npcAttack' as const,
    attackType: 'TOB_VERZIK_P1_AUTO',
  };
  const bloatDown = { type: 'npcPhase' as const, phaseType: 'TOB_BLOAT_DOWN' };
  const bloat = { type: 'npc' as const, name: 'Bloat', npcId: 8359 };
  const bloatCells: CellBlock = {
    rows: 1,
    ticks: 30,
    cells: [{ rowOffset: 0, tickOffset: 12, cell: { actions: [bloatDown] } }],
  };
  const chart: BlertChartFormat = {
    version: '1.0',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
    timeline: {
      actors: [VERZIK, P1],
      ticks: [{ tick: 19, cells: [{ actorId: 'verzik', actions: [p1Auto] }] }],
    },
  };

  it('replaces an actor in place', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'verzik', tick: 19 },
      selection: {
        start: { actorId: 'verzik', tick: 19 },
        end: { actorId: 'p1', tick: 20 },
      },
    };

    const state = reduce(initial, {
      type: 'replace-actor',
      actorId: 'verzik',
      actor: bloat,
      cells: bloatCells,
      at: 0,
    });

    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: {
            version: '1.0',
            config: { totalTicks: 30, rowOrder: ['npc1', 'p1'] },
            timeline: {
              actors: [P1, { ...bloat, id: 'npc1' }],
              ticks: [
                {
                  tick: 12,
                  cells: [{ actorId: 'npc1', actions: [bloatDown] }],
                },
              ],
            },
          },
          focus: {
            before: initial.focus,
            after: { actorId: 'npc1', tick: 19 },
          },
          selection: { before: initial.selection, after: null },
        },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'npc1', tick: 19 },
      selection: null,
    });
    expect(reduce(state, { type: 'undo' })).toEqual({
      ...state,
      position: 0,
      focus: initial.focus,
      selection: initial.selection,
    });

    const alone = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik'] },
      timeline: { actors: [VERZIK], ticks: [] },
    });
    expect(
      currentDocument(
        reduce(alone, {
          type: 'replace-actor',
          actorId: 'verzik',
          actor: bloat,
          at: 0,
        }),
      ),
    ).toEqual({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['npc1'] },
      timeline: { actors: [{ ...bloat, id: 'npc1' }], ticks: [] },
    });
  });

  it('ignores a nonexistent actor or cell block of multiple rows', () => {
    const initial = initialState(chart);
    expect(
      reduce(initial, {
        type: 'replace-actor',
        actorId: 'p4',
        actor: bloat,
        at: 0,
      }),
    ).toBe(initial);
    expect(
      reduce(initial, {
        type: 'replace-actor',
        actorId: 'verzik',
        actor: bloat,
        cells: { ...bloatCells, rows: 2 },
        at: 0,
      }),
    ).toBe(initial);
  });

  it('does not replace an NPC with a player if the party is full', () => {
    const playerIds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    const full = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', ...playerIds] },
      timeline: {
        actors: [
          VERZIK,
          ...playerIds.map((id, i): BCFActor => ({
            id,
            type: 'player',
            name: `Player ${i + 1}`,
          })),
        ],
        ticks: [],
      },
    });
    expect(
      reduce(full, {
        type: 'replace-actor',
        actorId: 'verzik',
        actor: { type: 'player', name: 'Player 9' },
        at: 0,
      }),
    ).toBe(full);
  });
});

describe('rename-actor', () => {
  it("changes only the actor's name", () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: {
        actors: [VERZIK, P1],
        ticks: [
          {
            tick: 4,
            cells: [
              {
                actorId: 'p1',
                actions: [
                  { type: 'attack', attackType: 'SCYTHE', weaponId: 22325 },
                ],
              },
            ],
          },
        ],
      },
    };
    const initial = initialState(chart);

    expect(
      reduce(initial, {
        type: 'rename-actor',
        actorId: 'p1',
        name: 'Mage',
        at: 0,
      }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: {
            ...chart,
            timeline: {
              ...chart.timeline,
              actors: [VERZIK, { ...P1, name: 'Mage' }],
            },
          },
        },
      ],
      position: 1,
      modified: true,
    });
  });
});

describe('move-row', () => {
  const chart: BlertChartFormat = {
    version: '1.0',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
    timeline: { actors: [VERZIK, P1, P2], ticks: [] },
  };

  it('moves the row through the row order', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p2', tick: 5 },
    };

    let state = reduce(initial, {
      type: 'move-row',
      actorId: 'p2',
      rows: -1,
      at: 0,
    });
    state = reduce(state, {
      type: 'move-row',
      actorId: 'p2',
      rows: -1,
      at: 300,
    });

    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: setRowOrder(chart, ['verzik', 'p2', 'p1']),
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
        {
          document: setRowOrder(chart, ['p2', 'verzik', 'p1']),
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
      ],
      position: 2,
      modified: true,
    });
  });

  it('does nothing for an unknown actor or a move past either end', () => {
    const initial = initialState(chart);
    const move = (actorId: string, rows: number) =>
      reduce(initial, { type: 'move-row', actorId, rows, at: 0 });

    expect(move('p4', 1)).toBe(initial);
    expect(move('verzik', -1)).toBe(initial);
    expect(move('p2', 1)).toBe(initial);
    expect(move('p1', 0)).toBe(initial);
  });
});

describe('reset-row-order', () => {
  it('reverts the document to its default row order', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['p2', 'verzik', 'p1'] },
      timeline: { actors: [P1, VERZIK, P2], ticks: [] },
    };
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p2', tick: 5 },
    };

    const state = reduce(initial, { type: 'reset-row-order', at: 0 });
    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          document: setRowOrder(chart, ['verzik', 'p1', 'p2']),
          specSettings: DEFAULT_SPEC_SETTINGS,
        },
      ],
      position: 1,
      modified: true,
    });
  });

  it('does nothing if the rows are in the default order', () => {
    const initial = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    });

    expect(reduce(initial, { type: 'reset-row-order', at: 0 })).toBe(initial);
  });
});

describe('set-start-offset', () => {
  it('changes only the start offset', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    };
    const specSettings: SpecSettings = {
      startOffset: 80,
      playerOverrides: new Map([['p1', { preachTick: 10, lightbearer: true }]]),
    };
    const initial: EditorState = {
      ...initialState(chart),
      history: [{ document: chart, specSettings }],
      focus: { actorId: 'p1', tick: 4 },
    };

    const state = reduce(initial, {
      type: 'set-start-offset',
      startOffset: 60,
      at: 0,
    });
    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings },
        { document: chart, specSettings: { ...specSettings, startOffset: 60 } },
      ],
      position: 1,
      modified: true,
    });
    expect(reduce(state, { type: 'undo' })).toEqual({ ...state, position: 0 });
  });

  it('does nothing for an invalid offset', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const specSettings: SpecSettings = {
      startOffset: 80,
      playerOverrides: new Map([['p1', { preachTick: 10, lightbearer: true }]]),
    };
    const initial: EditorState = {
      ...initialState(chart),
      history: [{ document: chart, specSettings }],
    };
    const set = (startOffset: number) =>
      reduce(initial, { type: 'set-start-offset', startOffset, at: 0 });

    expect(set(-1)).toBe(initial);
    expect(set(60.5)).toBe(initial);
    expect(set(10)).toBe(initial);
    expect(set(0)).toBe(initial);
  });
});

describe('set-player-spec-settings', () => {
  it("changes only one player's settings", () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    };
    const specSettings: SpecSettings = {
      startOffset: 80,
      playerOverrides: new Map([['p1', { preachTick: 10, lightbearer: true }]]),
    };
    const initial: EditorState = {
      ...initialState(chart),
      history: [{ document: chart, specSettings }],
      focus: { actorId: 'p1', tick: 4 },
    };

    let state = reduce(initial, {
      type: 'set-player-spec-settings',
      actorId: 'p2',
      settings: { preachTick: 19, lightbearer: false },
      at: 0,
    });
    state = reduce(state, {
      type: 'set-player-spec-settings',
      actorId: 'p1',
      settings: { preachTick: null, lightbearer: true },
      at: 300,
    });

    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings },
        {
          document: chart,
          specSettings: {
            startOffset: 80,
            playerOverrides: new Map([
              ['p1', { preachTick: 10, lightbearer: true }],
              ['p2', { preachTick: 19, lightbearer: false }],
            ]),
          },
        },
        {
          document: chart,
          specSettings: {
            startOffset: 80,
            playerOverrides: new Map([
              ['p1', { preachTick: null, lightbearer: true }],
              ['p2', { preachTick: 19, lightbearer: false }],
            ]),
          },
        },
      ],
      position: 2,
      modified: true,
    });
    expect(reduce(state, { type: 'undo' })).toEqual({ ...state, position: 1 });
  });

  it('does nothing for an NPC, an unknown actor or an invalid preach tick', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const specSettings: SpecSettings = {
      startOffset: 80,
      playerOverrides: new Map(),
    };
    const initial: EditorState = {
      ...initialState(chart),
      history: [{ document: chart, specSettings }],
    };
    const set = (actorId: string, preachTick: number) =>
      reduce(initial, {
        type: 'set-player-spec-settings',
        actorId,
        settings: { preachTick, lightbearer: true },
        at: 0,
      });

    expect(set('verzik', 10)).toBe(initial);
    expect(set('p4', 10)).toBe(initial);
    expect(set('p1', 80)).toBe(initial);
    expect(set('p1', -1)).toBe(initial);
    expect(set('p1', 10.5)).toBe(initial);
  });
});

describe('insert-ticks', () => {
  const scythe = {
    type: 'attack' as const,
    attackType: 'SCYTHE',
    weaponId: 22325,
  };
  const chart = placeAction(
    {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    },
    'p2',
    10,
    scythe,
  );

  it('moves focus and selection at or after the insertion by the inserted count', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p2', tick: 10 },
      selection: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p2', tick: 10 },
      },
    };

    const inserted = reduce(initial, {
      type: 'insert-ticks',
      atTick: 8,
      count: 2,
      at: 0,
    });
    const shiftedSelection = {
      start: { actorId: 'p1', tick: 4 },
      end: { actorId: 'p2', tick: 12 },
    };
    expect(inserted).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: insertTicks(chart, 8, 2),
          focus: { before: initial.focus, after: { actorId: 'p2', tick: 12 } },
          selection: { before: initial.selection, after: shiftedSelection },
        },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p2', tick: 12 },
      selection: shiftedSelection,
    });
    expect(reduce(inserted, { type: 'undo' })).toEqual({
      ...inserted,
      position: 0,
      focus: initial.focus,
      selection: initial.selection,
    });
  });

  it('does nothing if the inserted ticks are empty or out of bounds', () => {
    const initial = initialState(chart);
    const insert = (atTick: number, count: number) =>
      reduce(initial, { type: 'insert-ticks', atTick, count, at: 0 });

    expect(insert(8, 0)).toBe(initial);
    expect(insert(0, 2)).toBe(initial);
    expect(insert(31, 2)).toBe(initial);
    expect(insert(8, MAX_TICKS)).toBe(initial);
  });
});

describe('remove-ticks', () => {
  const scythe = {
    type: 'attack' as const,
    attackType: 'SCYTHE',
    weaponId: 22325,
  };
  const chart = placeAction(
    {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    },
    'p2',
    10,
    scythe,
  );

  it('moves focus and selection after the removed span back', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p2', tick: 10 },
      selection: {
        start: { actorId: 'p1', tick: 9 },
        end: { actorId: 'p2', tick: 12 },
      },
    };

    const removed = reduce(initial, {
      type: 'remove-ticks',
      fromTick: 6,
      count: 3,
      at: 0,
    });
    const shiftedSelection = {
      start: { actorId: 'p1', tick: 6 },
      end: { actorId: 'p2', tick: 9 },
    };
    expect(removed).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: removeTicks(chart, 6, 3),
          focus: { before: initial.focus, after: { actorId: 'p2', tick: 7 } },
          selection: { before: initial.selection, after: shiftedSelection },
        },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p2', tick: 7 },
      selection: shiftedSelection,
    });
    expect(reduce(removed, { type: 'undo' })).toEqual({
      ...removed,
      position: 0,
      focus: initial.focus,
      selection: initial.selection,
    });
  });

  it('moves focus inside the removed span to the tick after it', () => {
    const insideSpan = {
      ...initialState(chart),
      focus: { actorId: 'p1', tick: 7 },
    };
    expect(
      reduce(insideSpan, {
        type: 'remove-ticks',
        fromTick: 6,
        count: 3,
        at: 0,
      }),
    ).toEqual({
      ...insideSpan,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: removeTicks(chart, 6, 3),
          focus: {
            before: insideSpan.focus,
            after: { actorId: 'p1', tick: 6 },
          },
          selection: { before: null, after: null },
        },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p1', tick: 6 },
    });

    const insideEndSpan = {
      ...initialState(chart),
      focus: { actorId: 'p1', tick: 28 },
    };
    expect(
      reduce(insideEndSpan, {
        type: 'remove-ticks',
        fromTick: 27,
        count: 3,
        at: 0,
      }),
    ).toEqual({
      ...insideEndSpan,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: removeTicks(chart, 27, 3),
          focus: {
            before: insideEndSpan.focus,
            after: { actorId: 'p1', tick: 26 },
          },
          selection: { before: null, after: null },
        },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p1', tick: 26 },
    });
  });

  it('keeps the part of a selection outside the removed span', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p1', tick: 5 },
      selection: {
        start: { actorId: 'p1', tick: 5 },
        end: { actorId: 'p2', tick: 7 },
      },
    };
    expect(
      reduce(initial, { type: 'remove-ticks', fromTick: 6, count: 3, at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: removeTicks(chart, 6, 3),
          focus: { before: initial.focus, after: initial.focus },
          selection: {
            before: initial.selection,
            after: {
              start: { actorId: 'p1', tick: 5 },
              end: { actorId: 'p2', tick: 5 },
            },
          },
        },
      ],
      position: 1,
      modified: true,
      selection: {
        start: { actorId: 'p1', tick: 5 },
        end: { actorId: 'p2', tick: 5 },
      },
    });

    const reversed = {
      ...initialState(chart),
      selection: {
        start: { actorId: 'p2', tick: 12 },
        end: { actorId: 'p1', tick: 7 },
      },
    };
    expect(
      reduce(reversed, { type: 'remove-ticks', fromTick: 6, count: 3, at: 0 }),
    ).toEqual({
      ...reversed,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: removeTicks(chart, 6, 3),
          focus: { before: null, after: null },
          selection: {
            before: reversed.selection,
            after: {
              start: { actorId: 'p2', tick: 9 },
              end: { actorId: 'p1', tick: 6 },
            },
          },
        },
      ],
      position: 1,
      modified: true,
      selection: {
        start: { actorId: 'p2', tick: 9 },
        end: { actorId: 'p1', tick: 6 },
      },
    });
  });

  it('clears a selection inside the removed span', () => {
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p1', tick: 6 },
      selection: {
        start: { actorId: 'p1', tick: 6 },
        end: { actorId: 'p2', tick: 8 },
      },
    };

    expect(
      reduce(initial, { type: 'remove-ticks', fromTick: 6, count: 3, at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: removeTicks(chart, 6, 3),
          focus: { before: initial.focus, after: initial.focus },
          selection: { before: initial.selection, after: null },
        },
      ],
      position: 1,
      modified: true,
      selection: null,
    });
  });

  it('does nothing if the removed ticks are empty or out of bounds', () => {
    const initial = initialState(chart);
    const remove = (fromTick: number, count: number) =>
      reduce(initial, { type: 'remove-ticks', fromTick, count, at: 0 });

    expect(remove(6, 0)).toBe(initial);
    expect(remove(0, 3)).toBe(initial);
    expect(remove(28, 3)).toBe(initial);
    expect(remove(1, 29)).toBe(initial);
  });
});

describe('set-focus', () => {
  it('focuses the given cell and clears any selection', () => {
    const hocus = { actorId: 'p1', tick: 4 };
    const initial = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      focus: { actorId: 'verzik', tick: 9 },
      focusedBy: 'keyboard' as const,
      selection: {
        start: { actorId: 'verzik', tick: 9 },
        end: { actorId: 'p1', tick: 12 },
      },
    };

    const state = reduce(initial, { type: 'set-focus', focus: hocus });
    expect(state).toEqual({
      ...initial,
      focus: hocus,
      focusedBy: 'pointer',
      selection: null,
    });
  });

  it('clears focus on null', () => {
    const state = reduce(
      {
        ...initialState({
          version: '1.0',
          config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
          timeline: { actors: [VERZIK, P1], ticks: [] },
        }),
        focus: { actorId: 'verzik', tick: 7 },
      },
      { type: 'set-focus', focus: null },
    );

    expect(state.focus).toBeNull();
    expect(state.modified).toBe(false);
  });
});

describe('move-focus', () => {
  it('moves focus by rows in order', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['p1', 'verzik'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      focus: { actorId: 'p1', tick: 3 },
    };

    const down = reduce(state, { type: 'move-focus', rows: 1, ticks: 0 });
    expect(down.focus).toEqual({ actorId: 'verzik', tick: 3 });

    const up = reduce(down, { type: 'move-focus', rows: -2, ticks: 0 });
    expect(up.focus).toEqual({ actorId: 'p1', tick: 3 });
  });

  it('moves focus by ticks and clears any selection', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      focus: { actorId: 'p1', tick: 3 },
      focusedBy: 'pointer' as const,
      selection: {
        start: { actorId: 'p1', tick: 3 },
        end: { actorId: 'p1', tick: 7 },
      },
    };

    let next = reduce(state, { type: 'move-focus', rows: 0, ticks: 5 });
    expect(next).toEqual({
      ...state,
      focus: { actorId: 'p1', tick: 8 },
      focusedBy: 'keyboard',
      selection: null,
    });
    next = reduce(next, { type: 'move-focus', rows: 0, ticks: -6 });
    expect(next).toEqual({
      ...state,
      focus: { actorId: 'p1', tick: 2 },
      focusedBy: 'keyboard',
      selection: null,
    });
  });

  it('clamps focus between first and last rows', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['p1', 'verzik', 'p2'] },
        timeline: { actors: [VERZIK, P1, P2], ticks: [] },
      }),
      focus: { actorId: 'verzik', tick: 1 },
    };

    const top = reduce(state, { type: 'move-focus', rows: -5, ticks: 0 });
    expect(top.focus).toEqual({ actorId: 'p1', tick: 1 });

    const bottom = reduce(state, { type: 'move-focus', rows: 5, ticks: 0 });
    expect(bottom.focus).toEqual({ actorId: 'p2', tick: 1 });
  });

  it('clamps focus between the first and last ticks', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      focus: { actorId: 'p1', tick: 1 },
    };

    const start = reduce(state, { type: 'move-focus', rows: 0, ticks: -50 });
    expect(start).toEqual({ ...state, focusedBy: 'keyboard' });

    const end = reduce(state, { type: 'move-focus', rows: 0, ticks: 50 });
    expect(end.focus).toEqual({ actorId: 'p1', tick: 29 });
  });

  it('focuses the first displayed cell if nothing is focused', () => {
    const state = initialState({
      version: '1.0',
      config: { totalTicks: 31, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });
    const next = reduce(state, { type: 'move-focus', rows: 1, ticks: 5 });
    expect(next.focus).toEqual({ actorId: 'verzik', tick: 1 });
  });
});

describe('set-selection', () => {
  it('sets or clears the selection', () => {
    const initial = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });
    const selection = {
      start: { actorId: 'p1', tick: 4 },
      end: { actorId: 'p1', tick: 4 },
    };

    const selected = reduce(initial, { type: 'set-selection', selection });
    expect(selected).toEqual({ ...initial, selection });
    expect(
      reduce(selected, { type: 'set-selection', selection: null }),
    ).toEqual(initial);
  });
});

describe('extend-selection', () => {
  it('creates a selection from a focused cell', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 31, rowOrder: ['verzik', 'p1', 'p2'] },
        timeline: { actors: [VERZIK, P1, P2], ticks: [] },
      }),
      focus: { actorId: 'verzik', tick: 4 },
    };

    expect(
      reduce(state, { type: 'extend-selection', rows: 1, ticks: 2 }),
    ).toEqual({
      ...state,
      focusedBy: 'keyboard',
      selection: {
        start: { actorId: 'verzik', tick: 4 },
        end: { actorId: 'p1', tick: 6 },
      },
    });
  });

  it('extends an existing selection', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 31, rowOrder: ['verzik', 'p1', 'p2'] },
        timeline: { actors: [VERZIK, P1, P2], ticks: [] },
      }),
      focus: { actorId: 'verzik', tick: 4 },
      selection: {
        start: { actorId: 'verzik', tick: 4 },
        end: { actorId: 'p1', tick: 6 },
      },
    };

    expect(
      reduce(state, { type: 'extend-selection', rows: 1, ticks: 1 }),
    ).toEqual({
      ...state,
      focusedBy: 'keyboard',
      selection: {
        start: { actorId: 'verzik', tick: 4 },
        end: { actorId: 'p2', tick: 7 },
      },
    });
  });

  it('clamps the selection to the displayed cell range', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 31, rowOrder: ['verzik', 'p1', 'p2'] },
        timeline: { actors: [VERZIK, P1, P2], ticks: [] },
      }),
      focus: { actorId: 'verzik', tick: 4 },
      selection: {
        start: { actorId: 'verzik', tick: 4 },
        end: { actorId: 'p1', tick: 6 },
      },
    };

    expect(
      reduce(state, { type: 'extend-selection', rows: 5, ticks: -50 }),
    ).toEqual({
      ...state,
      focusedBy: 'keyboard',
      selection: {
        start: { actorId: 'verzik', tick: 4 },
        end: { actorId: 'p2', tick: 1 },
      },
    });
  });

  it('does nothing if nothing is focused or the range is empty', () => {
    const state = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 31, rowOrder: ['verzik', 'p1', 'p2'] },
        timeline: { actors: [VERZIK, P1, P2], ticks: [] },
      }),
      focus: { actorId: 'verzik', tick: 4 },
    };

    expect(reduce(state, { type: 'extend-selection', rows: 0, ticks: 0 })).toBe(
      state,
    );

    const state2 = { ...state, focus: null };
    expect(
      reduce(state2, { type: 'extend-selection', rows: 2, ticks: 1 }),
    ).toEqual(state2);
  });
});

describe('copy', () => {
  it('stores the region in the clipboard without changing history', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    let chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    };
    chart = placeAction(chart, 'p1', 4, scythe);
    chart = placeAction(chart, 'p2', 5, scythe);
    const initial = initialState(chart);

    const range = {
      start: { actorId: 'p2', tick: 5 },
      end: { actorId: 'p1', tick: 4 },
    };
    expect(reduce(initial, { type: 'copy', range })).toEqual({
      ...initial,
      clipboard: {
        block: {
          cells: [
            { rowOffset: 0, tickOffset: 0, cell: { actions: [scythe] } },
            { rowOffset: 1, tickOffset: 1, cell: { actions: [scythe] } },
          ],
          rows: 2,
          ticks: 2,
        },
        range,
      },
    });
  });
});

describe('paste', () => {
  it('pastes the clipboard as one step and selects the pasted cells', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: { actors: [VERZIK, P1, P2], ticks: [] },
    };
    const initial = initialState(chart);
    const anchor = { actorId: 'p1', tick: 10 };
    expect(reduce(initial, { type: 'paste', anchor, at: 0 })).toBe(initial);

    const copied = {
      ...initial,
      clipboard: {
        block: {
          cells: [
            { rowOffset: 0, tickOffset: 0, cell: { actions: [scythe] } },
            { rowOffset: 1, tickOffset: 1, cell: { actions: [scythe] } },
          ],
          rows: 2,
          ticks: 2,
        },
        range: {
          start: { actorId: 'p1', tick: 4 },
          end: { actorId: 'p2', tick: 5 },
        },
      },
    };

    const pasted = reduce(copied, { type: 'paste', anchor, at: 0 });
    let expected = placeAction(chart, 'p1', 10, scythe);
    expected = placeAction(expected, 'p2', 11, scythe);
    const pastedSelection = {
      start: anchor,
      end: { actorId: 'p2', tick: 11 },
    };
    expect(pasted).toEqual({
      ...copied,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: expected,
          selection: { before: null, after: pastedSelection },
        },
      ],
      position: 1,
      modified: true,
      focus: anchor,
      focusedBy: 'keyboard',
      selection: pastedSelection,
    });

    const edge = { actorId: 'p2', tick: 29 };
    const clipped = reduce(pasted, { type: 'paste', anchor: edge, at: 0 });
    expect(clipped).toEqual({
      ...pasted,
      history: [
        ...pasted.history,
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: placeAction(expected, 'p2', 29, scythe),
          selection: {
            before: pastedSelection,
            after: { start: edge, end: edge },
          },
        },
      ],
      position: 2,
      focus: edge,
      selection: { start: edge, end: edge },
    });
    expect(currentDocument(reduce(clipped, { type: 'undo' }))).toBe(
      currentDocument(pasted),
    );
  });
});

describe('paste-cells', () => {
  it('replaces the region starting at the anchor with the provided block', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const p1Auto = {
      type: 'npcAttack' as const,
      attackType: 'TOB_VERZIK_P1_AUTO',
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: {
        actors: [VERZIK, P1],
        ticks: [
          {
            tick: 5,
            cells: [
              { actorId: 'verzik', actions: [p1Auto] },
              { actorId: 'p1', actions: [scythe] },
            ],
          },
          { tick: 12, cells: [{ actorId: 'verzik', actions: [p1Auto] }] },
        ],
      },
    };
    const initial = initialState(chart);
    const cells: CellBlock = {
      rows: 1,
      ticks: 30,
      cells: [{ rowOffset: 0, tickOffset: 19, cell: { actions: [p1Auto] } }],
    };

    expect(
      reduce(initial, {
        type: 'paste-cells',
        anchor: { actorId: 'verzik', tick: 0 },
        cells,
        at: 0,
      }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: {
            version: '1.0',
            config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
            timeline: {
              actors: [VERZIK, P1],
              ticks: [
                { tick: 5, cells: [{ actorId: 'p1', actions: [scythe] }] },
                { tick: 19, cells: [{ actorId: 'verzik', actions: [p1Auto] }] },
              ],
            },
          },
        },
      ],
      position: 1,
      modified: true,
    });
  });
});

describe('clear-cells', () => {
  const scythe = {
    type: 'attack' as const,
    attackType: 'SCYTHE',
    weaponId: 22325,
  };
  const chart: BlertChartFormat = {
    version: '1.0',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
    timeline: { actors: [VERZIK, P1, P2], ticks: [] },
  };

  it('clears the cells in a range as one step', () => {
    const remaining = placeAction(chart, 'p2', 9, scythe);
    let filled = placeAction(remaining, 'p1', 4, scythe);
    filled = placeAction(filled, 'p2', 5, scythe);
    const initial = initialState(filled);

    const range = {
      start: { actorId: 'p2', tick: 5 },
      end: { actorId: 'p1', tick: 4 },
    };
    expect(reduce(initial, { type: 'clear-cells', range, at: 0 })).toEqual({
      ...initial,
      history: [
        { document: filled, specSettings: DEFAULT_SPEC_SETTINGS },
        { document: remaining, specSettings: DEFAULT_SPEC_SETTINGS },
      ],
      position: 1,
      modified: true,
    });
  });

  it('does nothing to a range without cells', () => {
    const initial = initialState(placeAction(chart, 'p1', 4, scythe));
    const range = {
      start: { actorId: 'p1', tick: 6 },
      end: { actorId: 'p2', tick: 8 },
    };
    expect(reduce(initial, { type: 'clear-cells', range, at: 0 })).toBe(
      initial,
    );
  });
});

describe('remove-action', () => {
  it('removes a single action from a cell, keeping its other actions', () => {
    const vengeance = { type: 'spell' as const, spellType: 'VENGEANCE' };
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const scytheOnly = placeAction(chart, 'p1', 4, scythe);
    const vengeanceAndScythe = placeAction(
      placeAction(chart, 'p1', 4, vengeance),
      'p1',
      4,
      scythe,
    );
    const initial = initialState(vengeanceAndScythe);

    const cell = { actorId: 'p1', tick: 4 };
    expect(
      reduce(initial, { type: 'remove-action', cell, index: 0, at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: vengeanceAndScythe, specSettings: DEFAULT_SPEC_SETTINGS },
        { document: scytheOnly, specSettings: DEFAULT_SPEC_SETTINGS },
      ],
      position: 1,
      modified: true,
    });
  });
});

describe('move-cells', () => {
  const scythe = {
    type: 'attack' as const,
    attackType: 'SCYTHE',
    weaponId: 22325,
  };
  const empty: BlertChartFormat = {
    version: '1.0',
    config: { totalTicks: 30, rowOrder: ['verzik', 'p1', 'p2'] },
    timeline: { actors: [VERZIK, P1, P2], ticks: [] },
  };

  it('moves selection and focus with the cells and undoes coalesced moves together', () => {
    const chart = placeAction(empty, 'p1', 4, scythe);
    const selection = {
      start: { actorId: 'p1', tick: 4 },
      end: { actorId: 'p1', tick: 5 },
    };
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p1', tick: 4 },
      focusedBy: 'pointer' as const,
      selection,
    };

    const down = reduce(initial, {
      type: 'move-cells',
      range: selection,
      rows: 1,
      ticks: 0,
      focusedBy: 'keyboard',
      coalesce: 'nudge',
      at: 0,
    });
    const right = reduce(down, {
      type: 'move-cells',
      range: {
        start: { actorId: 'p2', tick: 4 },
        end: { actorId: 'p2', tick: 5 },
      },
      rows: 0,
      ticks: 1,
      focusedBy: 'keyboard',
      coalesce: 'nudge',
      at: 300,
    });

    const destinationSelection = {
      start: { actorId: 'p2', tick: 5 },
      end: { actorId: 'p2', tick: 6 },
    };
    expect(right).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: placeAction(empty, 'p2', 5, scythe),
          focus: {
            before: { actorId: 'p1', tick: 4 },
            after: { actorId: 'p2', tick: 5 },
          },
          selection: { before: selection, after: destinationSelection },
        },
      ],
      position: 1,
      coalesce: { key: 'nudge', position: 1, at: 300 },
      modified: true,
      focus: { actorId: 'p2', tick: 5 },
      focusedBy: 'keyboard',
      selection: destinationSelection,
    });
    expect(reduce(right, { type: 'undo' })).toEqual({
      ...right,
      position: 0,
      coalesce: null,
      focus: { actorId: 'p1', tick: 4 },
      selection,
    });
  });

  it('moves and restores focus without a selection', () => {
    const chart = placeAction(empty, 'p1', 4, scythe);
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p1', tick: 4 },
      focusedBy: 'keyboard' as const,
    };

    const moved = reduce(initial, {
      type: 'move-cells',
      range: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p1', tick: 4 },
      },
      rows: 1,
      ticks: 3,
      focusedBy: 'pointer',
      at: 0,
    });
    expect(moved).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: placeAction(empty, 'p2', 7, scythe),
          focus: {
            before: { actorId: 'p1', tick: 4 },
            after: { actorId: 'p2', tick: 7 },
          },
          selection: { before: null, after: null },
        },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p2', tick: 7 },
      focusedBy: 'pointer',
    });
    expect(reduce(moved, { type: 'undo' })).toEqual({
      ...moved,
      position: 0,
      focus: { actorId: 'p1', tick: 4 },
    });
  });

  it('does nothing if any cell cannot move to its destination', () => {
    const chart = placeAction(empty, 'p1', 4, scythe);
    const initial = {
      ...initialState(chart),
      focus: { actorId: 'p1', tick: 4 },
    };
    const range = {
      start: { actorId: 'p1', tick: 4 },
      end: { actorId: 'p1', tick: 4 },
    };

    const move = (rows: number, ticks: number) =>
      reduce(initial, {
        type: 'move-cells',
        range,
        rows,
        ticks,
        focusedBy: 'keyboard',
        at: 0,
      });
    expect(move(-1, 0)).toBe(initial);
    expect(move(0, 26)).toBe(initial);
  });
});

describe('fill', () => {
  const bgsSpec = {
    type: 'attack' as const,
    attackType: 'BGS_SPEC',
    weaponId: 11804,
  };
  const vengeance = { type: 'spell' as const, spellType: 'VENGEANCE' };
  const verzikAuto = {
    type: 'npcAttack' as const,
    attackType: 'TOB_VERZIK_P1_AUTO',
  };

  it('fills every row in its range with an attack, clearing existing attacks', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const clawScratch = {
      type: 'attack' as const,
      attackType: 'CLAW_SCRATCH',
      weaponId: 13652,
    };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 31, rowOrder: ['verzik', 'p1', 'p2'] },
      timeline: {
        actors: [VERZIK, P1, P2],
        ticks: [
          {
            tick: 4,
            cells: [{ actorId: 'p1', actions: [vengeance, bgsSpec] }],
          },
          { tick: 5, cells: [{ actorId: 'verzik', actions: [verzikAuto] }] },
          { tick: 7, cells: [{ actorId: 'p2', actions: [clawScratch] }] },
          { tick: 14, cells: [{ actorId: 'p2', actions: [bgsSpec] }] },
        ],
      },
    };
    const initial: EditorState = {
      ...initialState(chart),
      focusedBy: 'keyboard',
    };
    const range = {
      start: { actorId: 'p1', tick: 2 },
      end: { actorId: 'p2', tick: 12 },
    };

    const filled: BlertChartFormat = {
      ...chart,
      timeline: {
        ...chart.timeline,
        ticks: [
          {
            tick: 2,
            cells: [
              { actorId: 'p1', actions: [scythe] },
              { actorId: 'p2', actions: [scythe] },
            ],
          },
          { tick: 4, cells: [{ actorId: 'p1', actions: [vengeance] }] },
          { tick: 5, cells: [{ actorId: 'verzik', actions: [verzikAuto] }] },
          {
            tick: 7,
            cells: [
              { actorId: 'p1', actions: [scythe] },
              { actorId: 'p2', actions: [scythe] },
            ],
          },
          {
            tick: 12,
            cells: [
              { actorId: 'p1', actions: [scythe] },
              { actorId: 'p2', actions: [scythe] },
            ],
          },
          { tick: 14, cells: [{ actorId: 'p2', actions: [bgsSpec] }] },
        ],
      },
    };
    expect(
      reduce(initial, { type: 'fill', action: scythe, range, at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        { document: filled, specSettings: DEFAULT_SPEC_SETTINGS },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p2', tick: 12 },
      focusedBy: 'pointer',
    });
  });

  it('fills other action types without clearing existing ones', () => {
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 31, rowOrder: ['verzik', 'p1'] },
      timeline: {
        actors: [VERZIK, P1],
        ticks: [
          {
            tick: 4,
            cells: [{ actorId: 'p1', actions: [vengeance, bgsSpec] }],
          },
          { tick: 5, cells: [{ actorId: 'verzik', actions: [verzikAuto] }] },
        ],
      },
    };
    const initial: EditorState = {
      ...initialState(chart),
      selection: {
        start: { actorId: 'verzik', tick: 1 },
        end: { actorId: 'p1', tick: 3 },
      },
    };
    const range = {
      start: { actorId: 'p1', tick: 4 },
      end: { actorId: 'p1', tick: 5 },
    };

    const filled: BlertChartFormat = {
      ...chart,
      timeline: {
        ...chart.timeline,
        ticks: [
          {
            tick: 4,
            cells: [{ actorId: 'p1', actions: [bgsSpec, vengeance] }],
          },
          {
            tick: 5,
            cells: [
              { actorId: 'verzik', actions: [verzikAuto] },
              { actorId: 'p1', actions: [vengeance] },
            ],
          },
        ],
      },
    };
    expect(
      reduce(initial, { type: 'fill', action: vengeance, range, at: 0 }),
    ).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        { document: filled, specSettings: DEFAULT_SPEC_SETTINGS },
      ],
      position: 1,
      modified: true,
      focus: { actorId: 'p1', tick: 5 },
      selection: null,
    });
  });
});

describe('place-slot-at-focus', () => {
  it('sets the focused cell and advances', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const veng = { type: 'spell' as const, spellType: 'VENGEANCE' };
    const chart: BlertChartFormat = {
      version: '1.0',
      config: { totalTicks: 24, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    };
    const initial = {
      ...initialState(chart),
      slots: [scythe, bgs, veng, null, null, null, null, null, null],
      focus: { actorId: 'p1', tick: 4 },
      focusedBy: 'keyboard' as const,
      selection: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p1', tick: 6 },
      },
    };

    let state: EditorState = initial;
    for (const [i, slot] of [2, 0, 1, 0, 0].entries()) {
      state = reduce(state, { type: 'place-slot-at-focus', slot, at: i * 300 });
    }

    let expected = placeAction(chart, 'p1', 4, veng);
    expected = placeAction(expected, 'p1', 4, scythe);
    expected = placeAction(expected, 'p1', 9, bgs);
    expected = placeAction(expected, 'p1', 15, scythe);
    expected = placeAction(expected, 'p1', 20, scythe);
    expect(state).toEqual({
      ...initial,
      history: [
        { document: chart, specSettings: DEFAULT_SPEC_SETTINGS },
        {
          specSettings: DEFAULT_SPEC_SETTINGS,
          document: expected,
          focus: {
            before: { actorId: 'p1', tick: 4 },
            after: { actorId: 'p1', tick: 23 },
          },
        },
      ],
      position: 1,
      coalesce: { key: 'place', position: 1, at: 1200 },
      modified: true,
      focus: { actorId: 'p1', tick: 23 },
      selection: null,
    });
    expect(currentDocument(reduce(state, { type: 'undo' }))).toBe(chart);
  });

  it('does nothing if the selected slot is incompatible with the focused cell', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const verzikFocus = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [scythe, null, null, null, null, null, null, null, null],
      focus: { actorId: 'verzik', tick: 4 },
      focusedBy: 'keyboard' as const,
    };
    const p1Focus = { ...verzikFocus, focus: { actorId: 'p1', tick: 4 } };
    const noFocus = { ...verzikFocus, focus: null };

    expect(
      reduce(verzikFocus, { type: 'place-slot-at-focus', slot: 0, at: 0 }),
    ).toBe(verzikFocus);
    expect(
      reduce(p1Focus, { type: 'place-slot-at-focus', slot: 1, at: 0 }),
    ).toBe(p1Focus);
    expect(
      reduce(noFocus, { type: 'place-slot-at-focus', slot: 0, at: 0 }),
    ).toBe(noFocus);
  });
});

describe('set-brush', () => {
  it('sets the brush to the given action and clears other active state', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const selected = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, null, null, null, null],
      activeSlot: 2,
      brush: scythe,
      selection: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p1', tick: 8 },
      },
    };

    const state = reduce(selected, { type: 'set-brush', brush: bgs });
    expect(state).toEqual({
      ...selected,
      brush: bgs,
      activeSlot: null,
      selection: null,
    });
  });

  it('clears the existing brush on null', () => {
    const withBrush = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      brush: { type: 'attack' as const, attackType: 'SCYTHE' },
      selection: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p1', tick: 8 },
      },
    };

    let state = reduce(withBrush, { type: 'set-brush', brush: null });
    expect(state).toEqual({ ...withBrush, brush: null });
    state = reduce(state, { type: 'set-brush', brush: null });
    expect(state.brush).toBeNull();
  });
});

describe('set-respect-cooldowns', () => {
  it('sets whether fills respect cooldowns', () => {
    const start = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });

    const off = reduce(start, {
      type: 'set-respect-cooldowns',
      respectCooldowns: false,
    });
    expect(off).toEqual({ ...start, respectCooldowns: false });
    const on = reduce(off, {
      type: 'set-respect-cooldowns',
      respectCooldowns: true,
    });
    expect(on).toEqual(start);
  });
});

describe('add-to-hotbar', () => {
  it('binds the action to the active slot', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const selected = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, null, null, null, null],
      slotsLoaded: true,
      activeSlot: 2,
      brush: scythe,
    };

    const state = reduce(selected, { type: 'add-to-hotbar', action: bgs });
    expect(state).toEqual({
      ...selected,
      slots: [null, null, bgs, null, null, null, null, null, null],
      brush: bgs,
    });
  });

  it('binds the action to the first empty slot if no slot is active', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const initial = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [scythe, null, null, null, null, null, null, null, null],
      slotsLoaded: true,
      brush: scythe,
    };

    const state = reduce(initial, { type: 'add-to-hotbar', action: bgs });
    expect(state).toEqual({
      ...initial,
      slots: [scythe, bgs, null, null, null, null, null, null, null],
    });
  });

  it('does nothing if every slot is bound and none is active', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const full = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: new Array(9).fill(scythe),
      slotsLoaded: true,
    };

    const state = reduce(full, { type: 'add-to-hotbar', action: bgs });
    expect(state).toBe(full);
  });

  it('does nothing if slots are not loaded', () => {
    const initial = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });

    const state = reduce(initial, {
      type: 'add-to-hotbar',
      action: { type: 'attack', attackType: 'SCYTHE', weaponId: 22325 },
    });
    expect(state).toBe(initial);
  });
});

describe('select-slot', () => {
  it("sets the brush to the slot's action", () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const initial = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, null, null, null, null],
      selection: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p1', tick: 8 },
      },
    };

    const state = reduce(initial, { type: 'select-slot', slot: 2 });
    expect(state).toEqual({
      ...initial,
      activeSlot: 2,
      brush: scythe,
      selection: null,
    });
  });

  it('clears the brush if the slot is empty', () => {
    const initial = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      brush: { type: 'attack' as const, attackType: 'SCYTHE' },
      selection: {
        start: { actorId: 'p1', tick: 4 },
        end: { actorId: 'p1', tick: 8 },
      },
    };

    const state = reduce(initial, { type: 'select-slot', slot: 4 });
    expect(state).toEqual({ ...initial, activeSlot: 4, brush: null });
  });
});

describe('set-slot', () => {
  it('binds the action to the slot', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const initial = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slotsLoaded: true,
    };

    const state = reduce(initial, {
      type: 'set-slot',
      slot: 2,
      action: scythe,
    });
    expect(state).toEqual({
      ...initial,
      slots: [null, null, scythe, null, null, null, null, null, null],
    });
  });

  it('updates the brush if the slot is active', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const selected = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, null, null, null, null],
      slotsLoaded: true,
      activeSlot: 2,
      brush: scythe,
    };

    const state = reduce(selected, { type: 'set-slot', slot: 2, action: bgs });
    expect(state).toEqual({
      ...selected,
      slots: [null, null, bgs, null, null, null, null, null, null],
      brush: bgs,
    });
  });

  it('does nothing if slots are not loaded', () => {
    const initial = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });

    const state = reduce(initial, {
      type: 'set-slot',
      slot: 2,
      action: { type: 'attack', attackType: 'SCYTHE', weaponId: 22325 },
    });
    expect(state).toBe(initial);
  });
});

describe('set-slots', () => {
  it('replaces every slot', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const initial = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, null, null, null, null],
    };
    const slots = [bgs, null, null, null, scythe, null, null, null, null];

    const state = reduce(initial, { type: 'set-slots', slots });
    expect(state).toEqual({ ...initial, slots, slotsLoaded: true });
    expect(state.slots).toBe(slots);
  });

  it('updates the brush if a slot is active', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const selected = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, null, null, null, null],
      activeSlot: 2,
      brush: scythe,
    };
    const slots = [null, null, bgs, null, null, null, null, null, null];

    const state = reduce(selected, { type: 'set-slots', slots });
    expect(state).toEqual({
      ...selected,
      slots,
      slotsLoaded: true,
      brush: bgs,
    });
  });

  it('fits slots to the hotbar size', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const initial = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });

    let state = reduce(initial, { type: 'set-slots', slots: [scythe] });
    expect(state).toEqual({
      ...initial,
      slots: [scythe, null, null, null, null, null, null, null, null],
      slotsLoaded: true,
    });

    state = reduce(initial, {
      type: 'set-slots',
      slots: [null, null, null, null, null, null, null, null, scythe, bgs],
    });
    expect(state).toEqual({
      ...initial,
      slots: [null, null, null, null, null, null, null, null, scythe],
      slotsLoaded: true,
    });
  });
});

describe('swap-slots', () => {
  it('swaps actions between the two slots', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const initial = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, bgs, null, null, null],
      slotsLoaded: true,
    };

    const state = reduce(initial, { type: 'swap-slots', from: 2, to: 5 });
    expect(state).toEqual({
      ...initial,
      slots: [null, null, bgs, null, null, scythe, null, null, null],
    });
  });

  it('moves an active source slot with its action', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const selected = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, null, null, null, null],
      slotsLoaded: true,
      activeSlot: 2,
      brush: scythe,
    };

    const state = reduce(selected, { type: 'swap-slots', from: 2, to: 7 });
    expect(state).toEqual({
      ...selected,
      slots: [null, null, null, null, null, null, null, scythe, null],
      activeSlot: 7,
    });
  });

  it('moves an active target slot with its action', () => {
    const scythe = {
      type: 'attack' as const,
      attackType: 'SCYTHE',
      weaponId: 22325,
    };
    const bgs = {
      type: 'attack' as const,
      attackType: 'BGS_SPEC',
      weaponId: 11804,
    };
    const selected = {
      ...initialState({
        version: '1.0',
        config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
        timeline: { actors: [VERZIK, P1], ticks: [] },
      }),
      slots: [null, null, scythe, null, null, bgs, null, null, null],
      slotsLoaded: true,
      activeSlot: 2,
      brush: scythe,
    };

    const state = reduce(selected, { type: 'swap-slots', from: 5, to: 2 });
    expect(state).toEqual({
      ...selected,
      slots: [null, null, bgs, null, null, scythe, null, null, null],
      activeSlot: 5,
    });
  });

  it('does nothing if slots are not loaded', () => {
    const initial = initialState({
      version: '1.0',
      config: { totalTicks: 30, rowOrder: ['verzik', 'p1'] },
      timeline: { actors: [VERZIK, P1], ticks: [] },
    });

    const state = reduce(initial, { type: 'swap-slots', from: 2, to: 5 });
    expect(state).toBe(initial);
  });
});
