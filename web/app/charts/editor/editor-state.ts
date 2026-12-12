import {
  BCFAction,
  BCFActor,
  BCFNpcActor,
  BCFPlayerActor,
  BlertChartFormat,
  actorTypeSupportsAction,
} from '@blert/bcf';

import { clamp } from '@/utils/math';

import { actionFillTicks, attackCooldown } from './attack-cycle';
import {
  CellBlock,
  CellRegion,
  addActor,
  clearActions,
  clearCells,
  copyCells,
  duplicateActor,
  insertTicks,
  pasteCells,
  placeAction,
  placeActions,
  removeAction,
  removeActor,
  removeTicks,
  renameActor,
  setRowOrder,
  translateCells,
  updateMeta,
  validateTranslation,
} from './bcf-mutator';
import { FIRST_TICK, HOTBAR_SLOTS, MAX_PLAYERS, MAX_TICKS } from './constants';
import {
  PlayerSpecSettings,
  SpecSettings,
  specSettingsValid,
} from './spec-energy';

export type CellCoord = { actorId: string; tick: number };

/**
 * A rectangular block of cells selected by a user action.
 * `start` and `end` represent how the selection was made, and can be in any
 * geometric direction.
 */
export type CellRange = { start: CellCoord; end: CellCoord };

/** Actions bound to the hotbar slots. */
export type HotbarSlots = (BCFAction | null)[];

/** A value before and after an edit. */
type Change<T> = { before: T; after: T };

type HistoryEntry = {
  document: BlertChartFormat;
  specSettings: SpecSettings;
  // The focus and/or selection moved directly by the edit.
  focus?: Change<CellCoord | null>;
  selection?: Change<CellRange | null>;
};

export type EditorState = {
  history: HistoryEntry[];
  position: number;
  /**
   * Marks the head history entry as combinable with consecutive updates
   * sharing the same key, so they undo together.
   * Only valid while `position` matches the entry.
   */
  coalesce: { key: string; position: number; at: number } | null;

  modified: boolean;
  focus: CellCoord | null;
  /** How the focus last moved. */
  focusedBy: 'keyboard' | 'pointer';
  selection: CellRange | null;
  /** The cells last copied or cut. */
  clipboard: { block: CellBlock; range: CellRange } | null;
  brush: BCFAction | null;
  slots: HotbarSlots;
  /** Whether the saved hotbar slots have replaced the initial empty ones. */
  slotsLoaded: boolean;
  activeSlot: number | null;
  respectCooldowns: boolean;
};

/** Internal actions for modifying the document. */
type DocumentUpdate = {
  type: 'update';
  mutate: (bcf: BlertChartFormat) => BlertChartFormat;
  specSettings?: SpecSettings;
  /**
   * When set, consecutive updates with the same key collapse into one
   * history entry. Any other modification, or a period without updates,
   * ends the run.
   */
  coalesce?: string;
  /** Where to move focus after the update. */
  focus?: CellCoord | null;
  /** Where to move selection after the update. */
  selection?: CellRange | null;
  at: number;
};

export type EditorAction =
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'rename-chart'; name: string | null; at: number }
  | {
      type: 'add-actor';
      actor: Omit<BCFPlayerActor, 'id'> | Omit<BCFNpcActor, 'id'>;
      /** totalTicks x 1 region with which to populate the row. */
      cells?: CellBlock;
      at: number;
    }
  | { type: 'duplicate-actor'; actorId: string; at: number }
  | { type: 'remove-actor'; actorId: string; at: number }
  | {
      type: 'replace-actor';
      actorId: string;
      actor: Omit<BCFPlayerActor, 'id'> | Omit<BCFNpcActor, 'id'>;
      /** totalTicks x 1 region with which to populate the row. */
      cells?: CellBlock;
      at: number;
    }
  | { type: 'rename-actor'; actorId: string; name: string; at: number }
  | { type: 'move-row'; actorId: string; rows: number; at: number }
  | { type: 'reset-row-order'; at: number }
  | { type: 'set-start-offset'; startOffset: number; at: number }
  | {
      type: 'set-player-spec-settings';
      actorId: string;
      settings: PlayerSpecSettings;
      at: number;
    }
  | { type: 'insert-ticks'; atTick: number; count: number; at: number }
  | { type: 'remove-ticks'; fromTick: number; count: number; at: number }
  | { type: 'set-focus'; focus: CellCoord | null }
  | { type: 'move-focus'; rows: number; ticks: number }
  | { type: 'set-selection'; selection: CellRange | null }
  | { type: 'extend-selection'; rows: number; ticks: number }
  | { type: 'copy'; range: CellRange }
  | { type: 'paste'; anchor: CellCoord; at: number }
  | { type: 'paste-cells'; anchor: CellCoord; cells: CellBlock; at: number }
  | { type: 'clear-cells'; range: CellRange; at: number }
  | { type: 'remove-action'; cell: CellCoord; index: number; at: number }
  | {
      type: 'move-cells';
      range: CellRange;
      rows: number;
      ticks: number;
      focusedBy: EditorState['focusedBy'];
      coalesce?: string;
      at: number;
    }
  | { type: 'fill'; action: BCFAction; range: CellRange; at: number }
  | { type: 'place-slot-at-focus'; slot: number; at: number }
  | { type: 'set-brush'; brush: BCFAction | null }
  | { type: 'set-respect-cooldowns'; respectCooldowns: boolean }
  | { type: 'add-to-hotbar'; action: BCFAction }
  | { type: 'select-slot'; slot: number }
  | { type: 'set-slot'; slot: number; action: BCFAction | null }
  | { type: 'set-slots'; slots: HotbarSlots }
  | { type: 'swap-slots'; from: number; to: number };

/** Maximum temporal gap between coalescing edits to combine them. */
const COALESCE_WINDOW_MS = 2500;

export function currentDocument(state: EditorState): BlertChartFormat {
  return state.history[state.position].document;
}

export function currentSpecSettings(state: EditorState): SpecSettings {
  return state.history[state.position].specSettings;
}

/** Returns the first and last ticks the editor displays, inclusive. */
export function displayWindow(bcf: BlertChartFormat): [number, number] {
  return [FIRST_TICK, bcf.config.totalTicks - 1];
}

/**
 * Converts a selection range to a region in a BCF document.
 * Returns an empty region if the range extends beyond the bounds of `bcf`.
 */
export function rangeToRegion(
  bcf: BlertChartFormat,
  range: CellRange,
): CellRegion {
  const { end, start } = range;
  const rowOrder = bcf.config.rowOrder ?? [];
  const startRow = rowOrder.indexOf(start.actorId);
  const endRow = rowOrder.indexOf(end.actorId);
  const startTick = Math.min(start.tick, end.tick);
  const endTick = Math.max(start.tick, end.tick);

  if (startRow === -1 || endRow === -1) {
    return { actorIds: [], startTick, endTick };
  }
  return {
    actorIds: rowOrder.slice(
      Math.min(startRow, endRow),
      Math.max(startRow, endRow) + 1,
    ),
    startTick,
    endTick,
  };
}

/**
 * Returns a range over every cell of the rows between `startActorId` and
 * `endActorId`.
 */
export function rowRange(
  bcf: BlertChartFormat,
  startActorId: string,
  endActorId: string,
): CellRange {
  const [firstTick, lastTick] = displayWindow(bcf);
  return {
    start: { actorId: startActorId, tick: firstTick },
    end: { actorId: endActorId, tick: lastTick },
  };
}

/**
 * Returns a range over every row's cells between `startTick` and `endTick`.
 */
export function tickRange(
  bcf: BlertChartFormat,
  startTick: number,
  endTick: number,
): CellRange {
  const rowOrder = bcf.config.rowOrder ?? [];
  return {
    start: { actorId: rowOrder[0], tick: startTick },
    end: { actorId: rowOrder[rowOrder.length - 1], tick: endTick },
  };
}

export function hasCells(bcf: BlertChartFormat, range: CellRange): boolean {
  const { actorIds, endTick, startTick } = rangeToRegion(bcf, range);
  const actors = new Set(actorIds);
  return bcf.timeline.ticks.some(
    ({ cells, tick }) =>
      tick >= startTick &&
      tick <= endTick &&
      cells.some((cell) => actors.has(cell.actorId)),
  );
}

/** Returns a unique name for a new player. */
export function unusedPlayerName(bcf: BlertChartFormat): string {
  const names = new Set(bcf.timeline.actors.map((a) => a.name));
  let n = 1;
  while (names.has(`Player ${n}`)) {
    n++;
  }
  return `Player ${n}`;
}

export function partyFull(bcf: BlertChartFormat): boolean {
  const players = bcf.timeline.actors.filter((a) => a.type === 'player');
  return players.length >= MAX_PLAYERS;
}

/** Returns a copy of `actor` to add to `bcf`, with a unique actor ID. */
function actorCopy(bcf: BlertChartFormat, actor: BCFActor): BCFActor {
  return {
    ...actor,
    id: unusedActorId(bcf, actor.type),
    name: `${actor.name} (copy)`,
  };
}

export function initialState(bcf: BlertChartFormat): EditorState {
  const document =
    bcf.config.rowOrder === undefined
      ? setRowOrder(bcf, defaultRowOrder(bcf.timeline.actors))
      : bcf;

  return {
    history: [
      {
        document,
        specSettings: { startOffset: 0, playerOverrides: new Map() },
      },
    ],
    position: 0,
    coalesce: null,
    modified: false,
    focus: null,
    focusedBy: 'pointer',
    selection: null,
    clipboard: null,
    brush: null,
    slots: new Array<BCFAction | null>(HOTBAR_SLOTS).fill(null),
    slotsLoaded: false,
    activeSlot: null,
    respectCooldowns: true,
  };
}

export function reduce(state: EditorState, action: EditorAction): EditorState {
  return normalize(apply(state, action));
}

/** Clamps focus and selection to within the current document. */
function normalize(state: EditorState): EditorState {
  const bcf = currentDocument(state);
  const focus = normalizeFocus(bcf, state.focus);
  const selection = normalizeSelection(bcf, state.selection);
  if (focus === state.focus && selection === state.selection) {
    return state;
  }
  return { ...state, focus, selection };
}

function normalizeFocus(
  bcf: BlertChartFormat,
  focus: CellCoord | null,
): CellCoord | null {
  if (
    focus === null ||
    !bcf.timeline.actors.some((a) => a.id === focus.actorId)
  ) {
    return null;
  }
  return clampToWindow(bcf, focus);
}

/** Drops a selection with an end outside the row order. */
function normalizeSelection(
  bcf: BlertChartFormat,
  selection: CellRange | null,
): CellRange | null {
  if (selection === null) {
    return null;
  }

  const rowOrder = bcf.config.rowOrder ?? [];
  if (
    !rowOrder.includes(selection.start.actorId) ||
    !rowOrder.includes(selection.end.actorId)
  ) {
    return null;
  }

  const start = clampToWindow(bcf, selection.start);
  const end = clampToWindow(bcf, selection.end);
  return start === selection.start && end === selection.end
    ? selection
    : { start, end };
}

function clampToWindow(bcf: BlertChartFormat, cell: CellCoord): CellCoord {
  const [first, last] = displayWindow(bcf);
  const tick = clamp(cell.tick, first, last);
  return tick === cell.tick ? cell : { actorId: cell.actorId, tick };
}

/**
 * Returns `cell` moved by `delta`, clamped to the bounds of `bcf`.
 */
function offsetCell(
  bcf: BlertChartFormat,
  cell: CellCoord,
  delta: { rows: number; ticks: number },
): CellCoord {
  const rowOrder = bcf.config.rowOrder ?? [];
  const row = rowOrder.indexOf(cell.actorId);
  if (row === -1) {
    return cell;
  }

  const [first, last] = displayWindow(bcf);
  const nextRow = clamp(row + delta.rows, 0, rowOrder.length - 1);
  const tick = clamp(cell.tick + delta.ticks, first, last);
  return nextRow === row && tick === cell.tick
    ? cell
    : { actorId: rowOrder[nextRow], tick };
}

/**
 * Sets the focus and selection changed by the edit that created `entry` to
 * their values on one side of the edit, provided they still have their values
 * from the other side.
 */
function restoreFocusAndSelection(
  state: EditorState,
  entry: HistoryEntry,
  restoreTo: 'after' | 'before',
): EditorState {
  const currentSide = restoreTo === 'after' ? 'before' : 'after';
  const { focus: focusChange, selection: selectionChange } = entry;
  if (
    (focusChange !== undefined &&
      !cellCoordsEqual(state.focus, focusChange[currentSide])) ||
    (selectionChange !== undefined &&
      !cellRangesEqual(state.selection, selectionChange[currentSide]))
  ) {
    return state;
  }
  return {
    ...state,
    focus: focusChange === undefined ? state.focus : focusChange[restoreTo],
    selection:
      selectionChange === undefined
        ? state.selection
        : selectionChange[restoreTo],
  };
}

function cellCoordsEqual(
  first: CellCoord | null,
  second: CellCoord | null,
): boolean {
  if (first === null || second === null) {
    return first === second;
  }
  return first.actorId === second.actorId && first.tick === second.tick;
}

function cellRangesEqual(
  first: CellRange | null,
  second: CellRange | null,
): boolean {
  if (first === null || second === null) {
    return first === second;
  }
  return (
    cellCoordsEqual(first.start, second.start) &&
    cellCoordsEqual(first.end, second.end)
  );
}

function apply(
  state: EditorState,
  action: EditorAction | DocumentUpdate,
): EditorState {
  switch (action.type) {
    case 'update': {
      const updated = action.mutate(currentDocument(state));
      const key = action.coalesce ?? null;
      const coalescing =
        key !== null &&
        state.position === state.history.length - 1 &&
        state.coalesce?.key === key &&
        state.coalesce.position === state.position &&
        action.at - state.coalesce.at <= COALESCE_WINDOW_MS;

      // Coalescing replaces the current entry, keeping the focus and selection
      // from before the run's first edit.
      const replacedEntry = coalescing ? state.history[state.position] : null;
      const updatedEntry: HistoryEntry = {
        ...replacedEntry,
        document: updated,
        specSettings: action.specSettings ?? currentSpecSettings(state),
      };
      if (action.focus !== undefined) {
        updatedEntry.focus = {
          before:
            replacedEntry?.focus === undefined
              ? state.focus
              : replacedEntry.focus.before,
          after: action.focus,
        };
      }
      if (action.selection !== undefined) {
        updatedEntry.selection = {
          before:
            replacedEntry?.selection === undefined
              ? state.selection
              : replacedEntry.selection.before,
          after: action.selection,
        };
      }

      const position = coalescing ? state.position : state.position + 1;
      return {
        ...state,
        history: [...state.history.slice(0, position), updatedEntry],
        position,
        coalesce: key === null ? null : { key, position, at: action.at },
        modified: true,
        focus: action.focus === undefined ? state.focus : action.focus,
        selection:
          action.selection === undefined ? state.selection : action.selection,
      };
    }

    case 'undo': {
      if (state.position === 0) {
        return state;
      }
      const undoneEntry = state.history[state.position];
      return restoreFocusAndSelection(
        {
          ...state,
          position: state.position - 1,
          coalesce: null,
          modified: true,
        },
        undoneEntry,
        'before',
      );
    }

    case 'redo': {
      if (state.position === state.history.length - 1) {
        return state;
      }
      const redoneEntry = state.history[state.position + 1];
      return restoreFocusAndSelection(
        {
          ...state,
          position: state.position + 1,
          coalesce: null,
          modified: true,
        },
        redoneEntry,
        'after',
      );
    }

    case 'rename-chart':
      return apply(state, {
        type: 'update',
        mutate: (bcf) => updateMeta(bcf, { name: action.name }),
        coalesce: 'rename-chart',
        at: action.at,
      });

    case 'add-actor': {
      const bcf = currentDocument(state);
      if (
        (action.cells !== undefined && action.cells.rows !== 1) ||
        (action.actor.type === 'player' && partyFull(bcf))
      ) {
        return state;
      }

      const actor: BCFActor = {
        ...action.actor,
        id: unusedActorId(bcf, action.actor.type),
      };

      // NPC rows go above player rows.
      const rowOrder = bcf.config.rowOrder ?? [];
      const position =
        actor.type === 'npc'
          ? rowOrder.findLastIndex(
              (actorId) =>
                bcf.timeline.actors.find((a) => a.id === actorId)?.type ===
                'npc',
            ) + 1
          : undefined;

      return apply(state, {
        type: 'update',
        mutate: (bcf) => {
          const added = addActor(bcf, actor, position);
          return action.cells === undefined
            ? added
            : pasteCells(added, { actorId: actor.id, tick: 0 }, action.cells);
        },
        focus: {
          actorId: actor.id,
          tick: state.focus?.tick ?? displayWindow(bcf)[0],
        },
        selection: null,
        at: action.at,
      });
    }

    case 'duplicate-actor': {
      const bcf = currentDocument(state);
      const actor = bcf.timeline.actors.find((a) => a.id === action.actorId);
      if (actor === undefined || (actor.type === 'player' && partyFull(bcf))) {
        return state;
      }

      const copy = actorCopy(bcf, actor);
      const specSettings = currentSpecSettings(state);
      const playerOverrides = new Map(specSettings.playerOverrides);
      const settings = playerOverrides.get(actor.id);
      if (settings !== undefined) {
        playerOverrides.set(copy.id, settings);
      }
      return apply(state, {
        type: 'update',
        mutate: (bcf) => duplicateActor(bcf, actor.id, copy.id, copy.name),
        specSettings: { ...specSettings, playerOverrides },
        at: action.at,
      });
    }

    case 'remove-actor': {
      const rowOrder = currentDocument(state).config.rowOrder ?? [];
      const row = rowOrder.indexOf(action.actorId);
      if (row === -1 || rowOrder.length === 1) {
        return state;
      }

      const remainingRows = rowOrder.toSpliced(row, 1);
      const replacementFocus =
        state.focus?.actorId === action.actorId
          ? {
              actorId: remainingRows[Math.min(row, remainingRows.length - 1)],
              tick: state.focus.tick,
            }
          : undefined;

      const specSettings = currentSpecSettings(state);
      const playerOverrides = new Map(specSettings.playerOverrides);
      playerOverrides.delete(action.actorId);
      return apply(state, {
        type: 'update',
        mutate: (bcf) => removeActor(bcf, action.actorId),
        specSettings: { ...specSettings, playerOverrides },
        focus: replacementFocus,
        at: action.at,
      });
    }

    case 'replace-actor': {
      if (action.cells !== undefined && action.cells.rows !== 1) {
        return state;
      }

      const bcf = currentDocument(state);
      const row = (bcf.config.rowOrder ?? []).indexOf(action.actorId);
      const replaced = bcf.timeline.actors.find((a) => a.id === action.actorId);
      const addsPlayer =
        action.actor.type === 'player' && replaced?.type !== 'player';
      if (row === -1 || (addsPlayer && partyFull(bcf))) {
        return state;
      }

      const actor: BCFActor = {
        ...action.actor,
        id: unusedActorId(bcf, action.actor.type),
      };
      const specSettings = currentSpecSettings(state);
      const playerOverrides = new Map(specSettings.playerOverrides);
      playerOverrides.delete(action.actorId);
      return apply(state, {
        type: 'update',
        mutate: (bcf) => {
          // Add first since the last actor can't be removed.
          let next = addActor(bcf, actor, row);
          if (action.cells !== undefined) {
            next = pasteCells(
              next,
              { actorId: actor.id, tick: 0 },
              action.cells,
            );
          }
          return removeActor(next, action.actorId);
        },
        specSettings: { ...specSettings, playerOverrides },
        focus:
          state.focus?.actorId === action.actorId
            ? { actorId: actor.id, tick: state.focus.tick }
            : undefined,
        selection: null,
        at: action.at,
      });
    }

    case 'rename-actor': {
      return apply(state, {
        type: 'update',
        mutate: (bcf) => renameActor(bcf, action.actorId, action.name),
        at: action.at,
      });
    }

    case 'move-row': {
      const rowOrder = currentDocument(state).config.rowOrder ?? [];
      const row = rowOrder.indexOf(action.actorId);
      const destination = row + action.rows;
      if (
        row === -1 ||
        destination === row ||
        destination < 0 ||
        destination >= rowOrder.length
      ) {
        return state;
      }

      const reordered = rowOrder
        .toSpliced(row, 1)
        .toSpliced(destination, 0, action.actorId);
      return apply(state, {
        type: 'update',
        mutate: (bcf) => setRowOrder(bcf, reordered),
        at: action.at,
      });
    }

    case 'reset-row-order': {
      const { config, timeline } = currentDocument(state);
      const rowOrder = config.rowOrder ?? [];
      const reordered = defaultRowOrder(timeline.actors);
      if (rowOrder.every((actorId, i) => actorId === reordered[i])) {
        return state;
      }
      return apply(state, {
        type: 'update',
        mutate: (bcf) => setRowOrder(bcf, reordered),
        at: action.at,
      });
    }

    case 'set-start-offset': {
      const specSettings = {
        ...currentSpecSettings(state),
        startOffset: action.startOffset,
      };
      if (!specSettingsValid(specSettings)) {
        return state;
      }
      return apply(state, {
        type: 'update',
        mutate: (bcf) => bcf,
        specSettings,
        at: action.at,
      });
    }

    case 'set-player-spec-settings': {
      const actor = currentDocument(state).timeline.actors.find(
        (a) => a.id === action.actorId,
      );
      const playerOverrides = new Map(
        currentSpecSettings(state).playerOverrides,
      );
      playerOverrides.set(action.actorId, action.settings);
      const specSettings = { ...currentSpecSettings(state), playerOverrides };
      if (actor?.type !== 'player' || !specSettingsValid(specSettings)) {
        return state;
      }
      return apply(state, {
        type: 'update',
        mutate: (bcf) => bcf,
        specSettings,
        at: action.at,
      });
    }

    case 'insert-ticks': {
      const { atTick, count } = action;
      const [first, last] = displayWindow(currentDocument(state));
      if (
        count <= 0 ||
        atTick < first ||
        atTick > last + 1 ||
        last - first + 1 + count > MAX_TICKS
      ) {
        return state;
      }

      const followInsertion = (cell: CellCoord): CellCoord =>
        cell.tick >= atTick
          ? { actorId: cell.actorId, tick: cell.tick + count }
          : cell;

      const { focus, selection } = state;
      return apply(state, {
        type: 'update',
        mutate: (bcf) => insertTicks(bcf, atTick, count),
        focus: focus === null ? null : followInsertion(focus),
        selection:
          selection === null
            ? null
            : {
                start: followInsertion(selection.start),
                end: followInsertion(selection.end),
              },
        at: action.at,
      });
    }

    case 'remove-ticks': {
      const { fromTick, count } = action;
      const [first, last] = displayWindow(currentDocument(state));
      const firstTickAfterSpan = fromTick + count;
      if (
        count <= 0 ||
        fromTick < first ||
        firstTickAfterSpan > last + 1 ||
        count > last - first
      ) {
        return state;
      }

      // Returns where `cell` ends up after the removal. A cell inside the
      // removed region moves to the nearest surviving tick in `direction`.
      const followRemoval = (
        cell: CellCoord,
        direction: 'backward' | 'forward',
      ): CellCoord => {
        if (cell.tick < fromTick) {
          return cell;
        }
        if (cell.tick >= firstTickAfterSpan) {
          return { actorId: cell.actorId, tick: cell.tick - count };
        }
        const tick =
          direction === 'forward'
            ? Math.min(fromTick, last - count)
            : fromTick - 1;
        return { actorId: cell.actorId, tick };
      };

      const { focus, selection } = state;
      const isSelectionRemoved =
        selection !== null &&
        Math.min(selection.start.tick, selection.end.tick) >= fromTick &&
        Math.max(selection.start.tick, selection.end.tick) < firstTickAfterSpan;
      return apply(state, {
        type: 'update',
        mutate: (bcf) => removeTicks(bcf, fromTick, count),
        focus: focus === null ? null : followRemoval(focus, 'forward'),
        selection:
          selection === null || isSelectionRemoved
            ? null
            : {
                start: followRemoval(
                  selection.start,
                  selection.start.tick <= selection.end.tick
                    ? 'forward'
                    : 'backward',
                ),
                end: followRemoval(
                  selection.end,
                  selection.start.tick <= selection.end.tick
                    ? 'backward'
                    : 'forward',
                ),
              },
        at: action.at,
      });
    }

    case 'set-focus':
      return {
        ...state,
        focus: action.focus,
        focusedBy: 'pointer',
        selection: null,
      };

    case 'move-focus': {
      const bcf = currentDocument(state);
      const rowOrder = bcf.config.rowOrder ?? [];

      if (state.focus === null) {
        if (rowOrder.length === 0) {
          return state;
        }
        const [first] = displayWindow(bcf);
        return {
          ...state,
          focus: { actorId: rowOrder[0], tick: first },
          focusedBy: 'keyboard',
          selection: null,
        };
      }

      const focus = offsetCell(bcf, state.focus, action);
      return { ...state, focus, focusedBy: 'keyboard', selection: null };
    }

    case 'set-selection':
      return { ...state, selection: action.selection };

    case 'extend-selection': {
      const { focus, selection } = state;
      const range =
        selection ?? (focus === null ? null : { start: focus, end: focus });
      if (range === null) {
        return state;
      }

      const end = offsetCell(currentDocument(state), range.end, action);
      if (end === range.end) {
        return state;
      }
      return {
        ...state,
        focusedBy: 'keyboard',
        selection: { start: range.start, end },
      };
    }

    case 'copy': {
      const bcf = currentDocument(state);
      const block = copyCells(bcf, rangeToRegion(bcf, action.range));
      return { ...state, clipboard: { block, range: action.range } };
    }

    case 'paste': {
      const { clipboard } = state;
      if (clipboard === null) {
        return state;
      }

      const end = offsetCell(currentDocument(state), action.anchor, {
        rows: clipboard.block.rows - 1,
        ticks: clipboard.block.ticks - 1,
      });
      const pasted = apply(state, {
        type: 'update',
        mutate: (bcf) => pasteCells(bcf, action.anchor, clipboard.block),
        selection: { start: action.anchor, end },
        at: action.at,
      });
      return { ...pasted, focus: action.anchor, focusedBy: 'keyboard' };
    }

    case 'paste-cells':
      return apply(state, {
        type: 'update',
        mutate: (bcf) => pasteCells(bcf, action.anchor, action.cells),
        at: action.at,
      });

    case 'clear-cells': {
      const { range } = action;
      if (!hasCells(currentDocument(state), range)) {
        return state;
      }
      return apply(state, {
        type: 'update',
        mutate: (bcf) => clearCells(bcf, rangeToRegion(bcf, range)),
        at: action.at,
      });
    }

    case 'remove-action': {
      return apply(state, {
        type: 'update',
        mutate: (bcf) =>
          removeAction(
            bcf,
            action.cell.actorId,
            action.cell.tick,
            action.index,
          ),
        at: action.at,
      });
    }

    case 'move-cells': {
      const bcf = currentDocument(state);
      const region = rangeToRegion(bcf, action.range);
      if (!validateTranslation(bcf, region, action).valid) {
        return state;
      }

      const { focus, selection } = state;
      const destinationFocus =
        focus === null ? null : offsetCell(bcf, focus, action);
      const destinationSelection =
        selection !== null
          ? {
              start: offsetCell(bcf, selection.start, action),
              end: offsetCell(bcf, selection.end, action),
            }
          : null;
      const translate = (document: BlertChartFormat) =>
        translateCells(document, region, action);

      const translated = apply(state, {
        type: 'update',
        mutate: translate,
        coalesce: action.coalesce,
        focus: destinationFocus,
        selection: destinationSelection,
        at: action.at,
      });
      return { ...translated, focusedBy: action.focusedBy };
    }

    case 'fill': {
      const { range } = action;
      const ticks = actionFillTicks(
        action.action,
        range.start.tick,
        range.end.tick,
        state.respectCooldowns,
      );
      const filled = apply(state, {
        type: 'update',
        mutate: (bcf) => {
          // Filling with an attack replaces every attack in the range.
          const region = rangeToRegion(bcf, range);
          let next =
            action.action.type === 'attack'
              ? clearActions(bcf, region, 'attack')
              : bcf;
          for (const actorId of region.actorIds) {
            next = placeActions(next, actorId, ticks, action.action);
          }
          return next;
        },
        at: action.at,
      });
      return {
        ...filled,
        focus: { actorId: range.end.actorId, tick: ticks[ticks.length - 1] },
        focusedBy: 'pointer',
        selection: null,
      };
    }

    case 'place-slot-at-focus': {
      const { focus } = state;
      const bound = state.slots[action.slot] ?? null;
      if (focus === null || bound === null) {
        return state;
      }

      const actor = currentDocument(state).timeline.actors.find(
        (a) => a.id === focus.actorId,
      );
      if (
        actor === undefined ||
        !actorTypeSupportsAction(actor.type, bound.type)
      ) {
        return state;
      }

      const advancedFocus =
        bound.type === 'attack'
          ? offsetCell(currentDocument(state), focus, {
              rows: 0,
              ticks: attackCooldown(bound.attackType),
            })
          : undefined;
      return apply(
        { ...state, selection: null },
        {
          type: 'update',
          mutate: (bcf) => placeAction(bcf, focus.actorId, focus.tick, bound),
          coalesce: 'place',
          focus: advancedFocus,
          at: action.at,
        },
      );
    }

    case 'set-brush':
      return {
        ...state,
        brush: action.brush,
        activeSlot: null,
        selection: action.brush === null ? state.selection : null,
      };

    case 'set-respect-cooldowns':
      return { ...state, respectCooldowns: action.respectCooldowns };

    case 'add-to-hotbar': {
      const slot = state.activeSlot ?? state.slots.indexOf(null);
      if (slot === -1) {
        return state;
      }
      return apply(state, { type: 'set-slot', slot, action: action.action });
    }

    case 'select-slot': {
      const brush = state.slots[action.slot] ?? null;
      return {
        ...state,
        activeSlot: action.slot,
        brush,
        selection: brush === null ? state.selection : null,
      };
    }

    case 'set-slot': {
      if (!state.slotsLoaded) {
        return state;
      }
      const slots = state.slots.with(action.slot, action.action);
      if (state.activeSlot === action.slot) {
        return { ...state, slots, brush: action.action };
      }
      return { ...state, slots };
    }

    case 'set-slots': {
      const slots =
        action.slots.length === HOTBAR_SLOTS
          ? action.slots
          : Array.from(
              { length: HOTBAR_SLOTS },
              (_, i) => action.slots[i] ?? null,
            );
      if (state.activeSlot === null) {
        return { ...state, slots, slotsLoaded: true };
      }
      const brush = slots[state.activeSlot];
      return { ...state, slots, slotsLoaded: true, brush };
    }

    case 'swap-slots': {
      if (!state.slotsLoaded) {
        return state;
      }
      const { from, to } = action;
      const slots = state.slots
        .with(from, state.slots[to])
        .with(to, state.slots[from]);

      let activeSlot = state.activeSlot;
      if (activeSlot === from) {
        activeSlot = to;
      } else if (activeSlot === to) {
        activeSlot = from;
      }
      return { ...state, slots, activeSlot };
    }
  }
}

/** Returns a unique ID for a new actor of `type` in `bcf`. */
function unusedActorId(bcf: BlertChartFormat, type: BCFActor['type']): string {
  const prefix = type === 'player' ? 'p' : 'npc';
  return `${prefix}${unusedIdNumber(bcf, prefix)}`;
}

/** Returns the lowest N for which `bcf` has no actor with ID `${prefix}N`. */
function unusedIdNumber(bcf: BlertChartFormat, prefix: string): number {
  const ids = new Set(bcf.timeline.actors.map((a) => a.id));
  let n = 1;
  while (ids.has(`${prefix}${n}`)) {
    n++;
  }
  return n;
}

function defaultRowOrder(actors: BCFActor[]): string[] {
  const order: string[] = [];
  for (const actor of actors) {
    if (actor.type === 'npc') {
      order.push(actor.id);
    }
  }
  for (const actor of actors) {
    if (actor.type === 'player') {
      order.push(actor.id);
    }
  }
  return order;
}
