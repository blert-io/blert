import {
  BCFAction,
  BCFNpcActor,
  BCFResolver,
  BlertChartFormat,
  actorTypeSupportsAction,
} from '@blert/bcf';
import { getNpcDefinition } from '@blert/common';

import { PointerHit } from '@/components/attack-timeline';
import { DRAG_THRESHOLD_PX } from '@/hooks/reorderable-list';
import { clamp } from '@/utils/math';

import { cycleAttack } from './action-registry';
import { actionFillTicks, findOffCooldownTick } from './attack-cycle';
import { CellDelta, validateTranslation } from './bcf-mutator';
import {
  AUTO_SCROLL_MAX_SPEED_PX_PER_S,
  AUTO_SCROLL_ZONE_PX,
} from './constants';
import {
  CellCoord,
  CellRange,
  EditorAction,
  EditorState,
  currentDocument,
  displayWindow,
  hasCells,
  rangeToRegion,
  rowRange,
  tickRange,
} from './editor-state';
import { NpcTemplate, evaluateNpcTemplate, npcTemplate } from './npcs';

export type Keypress = {
  altKey: boolean;
  ctrlKey: boolean;
  key: string;
  metaKey: boolean;
  shiftKey: boolean;
  /**
   * Type of element the key was pressed in.
   * A text field owns every key; any other control owns Enter, Space and Tab.
   */
  target: 'body' | 'control' | 'text';
};

export type CanvasPoint = { x: number; y: number };

/** A primary button press on the chart. */
export type Press = {
  altKey: boolean;
  hit: PointerHit;
  shiftKey: boolean;
};

/** An in-progress fill of an action over a range of cells. */
export type Fill = {
  type: 'fill';
  action: BCFAction;
  dragging: boolean;
  origin: CanvasPoint;
  range: CellRange;
};

/** An in-progress selection of a range of cells. */
export type Marquee = {
  type: 'marquee';
  dragging: boolean;
  origin: CanvasPoint;
  range: CellRange;
};

/** An in-progress move of a range of cells. */
export type Move = {
  type: 'move';
  dragging: boolean;
  origin: CanvasPoint;
  range: CellRange;
  originCell: CellCoord;
  hoveredCell: CellCoord;
};

/** An in-progress pointer drag over the chart. */
export type Drag = Fill | Marquee | Move;

export type InputContext = {
  at: number;
  /** Resolves the document with its derived cell state. */
  derivedResolver: BCFResolver;
  resolver: BCFResolver;
  state: EditorState;
};

export type PressContext = {
  bcf: BlertChartFormat;
  brush: BCFAction | null;
  resolver: BCFResolver;
  selection: CellRange | null;
};

export type NpcTemplateTarget =
  { type: 'new' } | { type: 'existing'; actorId: string };

/** A request to modify the editor's UI rather than the document. */
type ChromeIntent =
  | { type: 'open-menu'; target: MenuTarget }
  | {
      type: 'open-npc-template';
      template: NpcTemplate;
      target: NpcTemplateTarget;
    }
  | { type: 'open-search' }
  | { type: 'reject-move'; range: CellRange; delta: CellDelta }
  | { type: 'reject-slot'; focus: CellCoord; invalid: boolean; slot: number }
  | { type: 'rename-row'; actorId: string }
  | { type: 'set-spec-settings-open'; open: boolean }
  | { type: 'toggle-drawer'; panel: 'actions' | 'rows' }
  | { type: 'zoom'; delta: number };

export type Intent = EditorAction | ChromeIntent;

export type PressIntent =
  | EditorAction
  | { type: 'start-fill'; action: BCFAction; cell: CellCoord }
  | { type: 'start-marquee'; cell: CellCoord }
  | { type: 'start-move'; cell: CellCoord; range: CellRange };

/** What a context menu acts on. */
export type MenuTarget =
  | { type: 'cells'; range: CellRange; actorId: string }
  | { type: 'ticks'; startTick: number; endTick: number }
  | { type: 'chart' }
  | { type: 'toolbar' }
  | { type: 'cell-bar' }
  | { type: 'cell-action'; cell: CellCoord; index: number }
  | { type: 'drawer'; panel: 'actions' | 'rows' }
  | { type: 'row'; actorId: string }
  | { type: 'hotbar' }
  | { type: 'slot'; slot: number }
  | { type: 'palette-action'; action: BCFAction };

export function canPlace(
  resolver: BCFResolver,
  actorId: string,
  action: BCFAction,
): boolean {
  const actor = resolver.getActor(actorId);
  return (
    actor !== undefined && actorTypeSupportsAction(actor.type, action.type)
  );
}

/** Returns the cells whose attacks a `fill` would clear. */
export function cellsClearedByFill(
  bcf: BlertChartFormat,
  fill: Fill,
  respectCooldowns: boolean,
): CellCoord[] {
  const { action, range } = fill;
  if (action.type !== 'attack') {
    return [];
  }

  const region = rangeToRegion(bcf, range);
  const actorIds = new Set(region.actorIds);
  const landings = new Set(
    actionFillTicks(action, range.start.tick, range.end.tick, respectCooldowns),
  );

  const cleared: CellCoord[] = [];
  for (const { cells, tick } of bcf.timeline.ticks) {
    if (
      tick < region.startTick ||
      tick > region.endTick ||
      landings.has(tick)
    ) {
      continue;
    }
    for (const { actions, actorId } of cells) {
      if (actorIds.has(actorId) && actions?.some((a) => a.type === 'attack')) {
        cleared.push({ actorId, tick });
      }
    }
  }
  return cleared;
}

/**
 * Returns whether a pointer pressed at `origin` and now at `point` has moved
 * far enough to count as a drag rather than a click.
 */
export function hasPassedDragThreshold(
  origin: CanvasPoint,
  point: CanvasPoint,
): boolean {
  const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
  return distance >= DRAG_THRESHOLD_PX;
}

/**
 * Returns the speed, in pixels per second, at which to scroll a container
 * spanning `top` to `bottom` while dragging with the pointer at `y`. Speeds are
 * negative near the top edge, positive near the bottom edge, faster closer to
 * the edge, and 0 elsewhere.
 */
export function autoScrollSpeed(
  top: number,
  bottom: number,
  y: number,
): number {
  const down = (y - (bottom - AUTO_SCROLL_ZONE_PX)) / AUTO_SCROLL_ZONE_PX;
  if (down > 0) {
    return Math.min(down, 1) * AUTO_SCROLL_MAX_SPEED_PX_PER_S;
  }
  const up = (top + AUTO_SCROLL_ZONE_PX - y) / AUTO_SCROLL_ZONE_PX;
  if (up > 0) {
    return -Math.min(up, 1) * AUTO_SCROLL_MAX_SPEED_PX_PER_S;
  }
  return 0;
}

/**
 * Returns a copy of `drag` with its `end` set to the cell under `hit`.
 * If that cell did not change, or `hit` is not valid, returns `drag`.
 * If `drag` is a fill, it is limited to actor rows of the same type as its
 * start row.
 */
export function extendDrag(
  resolver: BCFResolver,
  drag: Drag,
  hit: PointerHit | null,
): Drag {
  if (hit === null || hit.type === 'row-label') {
    return drag;
  }

  const { start } = drag.range;
  const end = drag.type === 'move' ? drag.hoveredCell : drag.range.end;
  let actorId = hit.type === 'tick-header' ? end.actorId : hit.rowId;
  if (drag.type === 'fill') {
    actorId = clampToActorType(resolver, start.actorId, actorId);
  }
  if (actorId === end.actorId && hit.tick === end.tick) {
    return drag;
  }

  const newEnd = { actorId, tick: hit.tick };
  if (drag.type === 'move') {
    return { ...drag, hoveredCell: newEnd };
  }
  return { ...drag, range: { start, end: newEnd } };
}

/** Returns the actions `keypress` applies given some state, in order. */
export function keyIntents(
  context: InputContext,
  keypress: Keypress,
): Intent[] {
  const { altKey, ctrlKey, key, metaKey, shiftKey, target } = keypress;
  if (target === 'text') {
    return [];
  }
  if ((key === 'Enter' || key === ' ' || key === 'Tab') && target !== 'body') {
    return [];
  }

  const { at, derivedResolver, resolver, state } = context;
  const { activeSlot, brush, focus, focusedBy, selection, slots } = state;
  const bcf = currentDocument(state);
  const modifier = ctrlKey || metaKey;
  const selectedRange =
    selection ?? (focus !== null ? { start: focus, end: focus } : null);

  const focusRowEdge = (edge: 'end' | 'start'): Intent[] => {
    if (focus === null) {
      return [];
    }
    const [first, last] = displayWindow(bcf);
    const tick = edge === 'start' ? first : last;
    return [{ type: 'move-focus', rows: 0, ticks: tick - focus.tick }];
  };

  switch (key) {
    case 'z':
    case 'Z':
      return modifier ? [{ type: shiftKey ? 'redo' : 'undo' }] : [];

    case 'y':
      return modifier ? [{ type: 'redo' }] : [];

    case '-':
    case '=':
    case '+':
      return modifier ? [{ type: 'zoom', delta: key === '-' ? -2 : 2 }] : [];

    case 'ArrowUp':
    case 'ArrowDown':
    case 'ArrowLeft':
    case 'ArrowRight': {
      if (
        metaKey &&
        !ctrlKey &&
        !altKey &&
        (key === 'ArrowLeft' || key === 'ArrowRight')
      ) {
        return focusRowEdge(key === 'ArrowLeft' ? 'start' : 'end');
      }
      if (modifier) {
        return [];
      }
      const rows = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
      const ticks = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
      if (!altKey) {
        return shiftKey
          ? [{ type: 'extend-selection', rows, ticks }]
          : [{ type: 'move-focus', rows, ticks }];
      }
      if (shiftKey || selectedRange === null || !hasCells(bcf, selectedRange)) {
        return [];
      }

      const delta = clampDelta(bcf, selectedRange, { rows, ticks });
      const region = rangeToRegion(bcf, selectedRange);
      const atEdge = delta.rows === 0 && delta.ticks === 0;
      if (atEdge || !validateTranslation(bcf, region, delta).valid) {
        return [
          {
            type: 'reject-move',
            range: selectedRange,
            delta: { rows, ticks },
          },
        ];
      }
      return [
        {
          type: 'move-cells',
          range: selectedRange,
          ...delta,
          focusedBy: 'keyboard',
          coalesce: 'nudge',
          at,
        },
      ];
    }

    case 'Home':
    case 'End':
      if (modifier || altKey) {
        return [];
      }
      return focusRowEdge(key === 'Home' ? 'start' : 'end');

    case 'Enter':
      // Switches focus to keyboard mode on the same cell.
      if (focus === null || modifier || altKey || focusedBy !== 'pointer') {
        return [];
      }
      return [{ type: 'move-focus', rows: 0, ticks: 0 }];

    case 'Tab': {
      if (focus === null || modifier || altKey) {
        return [];
      }
      const target = findOffCooldownTick(
        derivedResolver,
        focus.actorId,
        focus.tick,
        shiftKey ? 'backward' : 'forward',
      );
      const [first, last] = displayWindow(bcf);
      const visible = target !== null && target >= first && target <= last;
      return [
        {
          type: 'move-focus',
          rows: 0,
          ticks: visible ? target - focus.tick : 0,
        },
      ];
    }

    case 'F2':
      if (focus === null || modifier || altKey) {
        return [];
      }
      return [{ type: 'rename-row', actorId: focus.actorId }];

    case 'F10':
      if (!shiftKey) {
        return [];
      }
    // fallthrough
    case 'ContextMenu':
      if (modifier || altKey || target !== 'body') {
        return [];
      }
      if (selectedRange !== null) {
        return [
          {
            type: 'open-menu',
            target: {
              type: 'cells',
              range: selectedRange,
              actorId: focus?.actorId ?? selectedRange.start.actorId,
            },
          },
        ];
      }
      return [{ type: 'open-menu', target: { type: 'chart' } }];

    case 'Delete':
    case 'Backspace': {
      if (selectedRange === null) {
        return [];
      }
      const clear: Intent[] = hasCells(bcf, selectedRange)
        ? [{ type: 'clear-cells', range: selectedRange, at }]
        : [];
      if (key === 'Delete' || selection !== null) {
        return clear;
      }
      return [...clear, { type: 'move-focus', rows: 0, ticks: -1 }];
    }

    case 'a':
    case 'A': {
      if (altKey) {
        return [];
      }
      if (!modifier) {
        return [{ type: 'toggle-drawer', panel: 'actions' }];
      }
      const rowOrder = bcf.config.rowOrder ?? [];
      if (rowOrder.length === 0) {
        return [];
      }
      const [first, last] = displayWindow(bcf);
      return [
        { type: 'set-selection', selection: tickRange(bcf, first, last) },
      ];
    }

    case 'c':
    case 'C':
    case 'x':
    case 'X': {
      if (!modifier || altKey || selectedRange === null) {
        return [];
      }
      const copy: Intent = { type: 'copy', range: selectedRange };
      if ((key === 'x' || key === 'X') && hasCells(bcf, selectedRange)) {
        return [copy, { type: 'clear-cells', range: selectedRange, at }];
      }
      return [copy];
    }

    case 'v':
    case 'V': {
      const { clipboard } = state;
      if (!modifier || altKey || clipboard === null || selectedRange === null) {
        return [];
      }
      const { actorIds, startTick } = rangeToRegion(bcf, selectedRange);
      if (actorIds.length === 0) {
        return [];
      }
      const anchor = { actorId: actorIds[0], tick: startTick };
      return [{ type: 'paste', anchor, at }];
    }

    case 'r':
    case 'R':
      if (modifier || altKey) {
        return [];
      }
      return [{ type: 'toggle-drawer', panel: 'rows' }];

    case 's':
    case 'S': {
      if (modifier || brush === null) {
        return [];
      }
      const next = cycleAttack(brush, shiftKey ? -1 : 1);
      return next === null ? [] : [{ type: 'set-brush', brush: next }];
    }

    case '/':
      return modifier ? [] : [{ type: 'open-search' }];

    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
    case '7':
    case '8':
    case '9': {
      if (modifier || altKey) {
        return [];
      }
      const slot = Number(key) - 1;
      if (focus === null || focusedBy !== 'keyboard') {
        return [{ type: 'select-slot', slot }];
      }
      const action = slots[slot];
      if (action !== null && canPlace(resolver, focus.actorId, action)) {
        return [{ type: 'place-slot-at-focus', slot, at }];
      }
      return [{ type: 'reject-slot', focus, invalid: action !== null, slot }];
    }

    case 'Escape':
      if (brush !== null || activeSlot !== null) {
        return [{ type: 'set-brush', brush: null }];
      }
      if (selection !== null) {
        return [{ type: 'set-selection', selection: null }];
      }
      return focus === null ? [] : [{ type: 'set-focus', focus: null }];
  }

  return [];
}

/** Returns how far `move` moves its cells, limited to the display window. */
export function deltaOfMove(bcf: BlertChartFormat, move: Move): CellDelta {
  const rowOrder = bcf.config.rowOrder ?? [];
  const { hoveredCell, originCell, range } = move;
  return clampDelta(bcf, range, {
    rows:
      rowOrder.indexOf(hoveredCell.actorId) -
      rowOrder.indexOf(originCell.actorId),
    ticks: hoveredCell.tick - originCell.tick,
  });
}

/** Returns the actions that `press` applies given some state, in order. */
export function pressIntents(
  context: PressContext,
  press: Press,
): PressIntent[] {
  const { bcf, brush, resolver, selection } = context;
  const { altKey, hit, shiftKey } = press;

  if (hit.type === 'tick-header') {
    if (shiftKey && selection !== null) {
      const extended = tickRange(bcf, selection.start.tick, hit.tick);
      return [{ type: 'set-selection', selection: extended }];
    }
    const ticks = tickRange(bcf, hit.tick, hit.tick);
    return [
      { type: 'set-focus', focus: ticks.start },
      { type: 'set-selection', selection: ticks },
    ];
  }

  if (hit.type === 'row-label') {
    if (shiftKey && selection !== null) {
      const extended = rowRange(bcf, selection.start.actorId, hit.rowId);
      return [{ type: 'set-selection', selection: extended }];
    }
    const focus = { actorId: hit.rowId, tick: hit.rowStartTick };
    return [
      { type: 'set-focus', focus },
      { type: 'set-selection', selection: rowRange(bcf, hit.rowId, hit.rowId) },
    ];
  }

  const cell = { actorId: hit.rowId, tick: hit.tick };
  const inSelection =
    selection !== null &&
    hasCells(bcf, selection) &&
    rangeContains(bcf, selection, cell);

  if (hit.type === 'nearest-cell') {
    return inSelection && !altKey && !shiftKey && brush === null
      ? [{ type: 'start-move', cell, range: selection }]
      : [];
  }

  if (altKey) {
    const actions = resolver.getCell(cell.actorId, cell.tick)?.actions ?? [];
    const picked = actions.find((a) => a.type === 'attack') ?? actions[0];
    return picked === undefined ? [] : [{ type: 'set-brush', brush: picked }];
  }

  if (brush !== null) {
    return canPlace(resolver, cell.actorId, brush)
      ? [{ type: 'start-fill', action: brush, cell }]
      : [];
  }

  if (!shiftKey) {
    if (inSelection) {
      return [{ type: 'start-move', cell, range: selection }];
    }
    if (resolver.getCell(cell.actorId, cell.tick) !== undefined) {
      return [
        { type: 'set-focus', focus: cell },
        { type: 'start-move', cell, range: { start: cell, end: cell } },
      ];
    }
  }
  return [
    { type: 'set-focus', focus: cell },
    { type: 'start-marquee', cell },
  ];
}

/** Returns the target of a context menu opened on the canvas at `hit`. */
export function hitToMenuTarget(
  bcf: BlertChartFormat,
  selection: CellRange | null,
  hit: PointerHit | null,
): MenuTarget {
  if (hit === null) {
    return { type: 'chart' };
  }

  if (hit.type === 'tick-header') {
    const region = selection === null ? null : rangeToRegion(bcf, selection);
    if (
      region !== null &&
      hit.tick >= region.startTick &&
      hit.tick <= region.endTick
    ) {
      return {
        type: 'ticks',
        startTick: region.startTick,
        endTick: region.endTick,
      };
    }
    return { type: 'ticks', startTick: hit.tick, endTick: hit.tick };
  }

  if (hit.type === 'row-label') {
    return { type: 'row', actorId: hit.rowId };
  }

  const cell = { actorId: hit.rowId, tick: hit.tick };
  if (selection !== null && rangeContains(bcf, selection, cell)) {
    return { type: 'cells', range: selection, actorId: cell.actorId };
  }
  if (hit.type === 'nearest-cell') {
    return { type: 'chart' };
  }
  return {
    type: 'cells',
    range: { start: cell, end: cell },
    actorId: cell.actorId,
  };
}

/** Returns the action that applies `template` to `target`. */
export function npcTemplateAction(
  bcf: BlertChartFormat,
  template: NpcTemplate,
  target: NpcTemplateTarget,
  params: Record<string, number>,
  at: number,
): EditorAction {
  const cells = evaluateNpcTemplate(template, params, bcf.config.totalTicks);
  const actor: Omit<BCFNpcActor, 'id'> = {
    type: 'npc',
    npcId: template.npcId,
    name: getNpcDefinition(template.npcId)?.shortName ?? template.label,
  };
  if (target.type === 'new') {
    return { type: 'add-actor', actor, cells, at };
  }

  const existing = bcf.timeline.actors.find((a) => a.id === target.actorId);
  if (existing?.type === 'npc' && npcTemplate(existing.npcId) === template) {
    return {
      type: 'paste-cells',
      anchor: { actorId: target.actorId, tick: 0 },
      cells,
      at,
    };
  }
  return { type: 'replace-actor', actorId: target.actorId, actor, cells, at };
}

/** Returns the editor intents required to apply `template` to `target`. */
export function npcTemplateIntents(
  bcf: BlertChartFormat,
  template: NpcTemplate,
  target: NpcTemplateTarget,
  at: number,
): Intent[] {
  if (template.params.length > 0) {
    // User needs to enter params.
    return [{ type: 'open-npc-template', template, target }];
  }
  return [npcTemplateAction(bcf, template, target, {}, at)];
}

/**
 * Returns `delta` limited so that moving `range` by it stays within the
 * display window of `bcf`
 */
function clampDelta(
  bcf: BlertChartFormat,
  range: CellRange,
  delta: CellDelta,
): CellDelta {
  const rowOrder = bcf.config.rowOrder ?? [];
  const { actorIds, endTick, startTick } = rangeToRegion(bcf, range);
  const firstRow = rowOrder.indexOf(actorIds[0]);
  const lastRow = firstRow + actorIds.length - 1;
  const [firstTick, lastTick] = displayWindow(bcf);
  return {
    rows: clamp(delta.rows, -firstRow, rowOrder.length - 1 - lastRow),
    ticks: clamp(delta.ticks, firstTick - startTick, lastTick - endTick),
  };
}

/**
 * Returns the row nearest to or including `toId` reachable from the row of
 * `fromId` without crossing a row of another actor type.
 */
function clampToActorType(
  resolver: BCFResolver,
  fromId: string,
  toId: string,
): string {
  const rowOrder = resolver.getRowOrder() ?? [];
  const from = rowOrder.indexOf(fromId);
  const to = rowOrder.indexOf(toId);
  if (from === -1 || to === -1) {
    return fromId;
  }

  const type = resolver.getActor(fromId)?.type;
  const direction = Math.sign(to - from);
  let row = from;
  while (
    row !== to &&
    resolver.getActor(rowOrder[row + direction])?.type === type
  ) {
    row += direction;
  }
  return rowOrder[row];
}

function rangeContains(
  bcf: BlertChartFormat,
  range: CellRange,
  cell: CellCoord,
): boolean {
  const { actorIds, endTick, startTick } = rangeToRegion(bcf, range);
  return (
    actorIds.includes(cell.actorId) &&
    cell.tick >= startTick &&
    cell.tick <= endTick
  );
}
