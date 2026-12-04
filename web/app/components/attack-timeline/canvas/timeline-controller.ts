import { BCFResolver } from '@blert/bcf';

import { clamp } from '@/utils/math';

import { TimelineDisplay } from '../display-utils';
import {
  ActionEvaluator,
  CELL_GAP,
  StateProvider,
  TICK_HEIGHT,
} from '../types';

import {
  hitTest,
  HitTestResult,
  nearestCell,
  NearestCellHit,
  RowLabelHit,
  rowIdAt,
} from './hit-test';
import { ImageCache } from './image-cache';
import { buildTimelinePalette, TimelinePalette } from './palette';
import { drawTimeline, TimelineDrawData, TileLayout } from './renderer';
import { TimelineHover, TimelineLayout } from './types';

export type TileInfo = {
  startTick: number;
  tickCount: number;
  logicalWidth: number;
  endsVisualRow: boolean;
};

type CanvasHit = HitTestResult | NearestCellHit;

export type PointerHit = CanvasHit | RowLabelHit;

/**
 * Receives pointer events over the timeline with the resolved `PointerHit`
 * under the pointer on each.
 *
 * From a press until its release, moves and the release still arrive after
 * the pointer leaves the element it pressed, with the nearest cell whenever
 * nothing is under the pointer. If the timeline scrolls under the pointer in
 * that time, the last move event is delivered again.
 */
export type InteractionHandler = {
  onPointerDown?: (hit: PointerHit | null, event: PointerEvent) => void;
  onPointerMove?: (hit: PointerHit | null, event: PointerEvent) => void;
  onPointerUp?: (hit: PointerHit | null, event: PointerEvent) => void;
  onContextMenu?: (hit: PointerHit | null, event: MouseEvent) => void;
  /**
   * Callback invoked on each `hit` target change returning the CSS cursor value
   * to display over it. `undefined` uses the default cursor.
   */
  cursor?: (hit: PointerHit | null) => string | undefined;
};

export type ControllerData = {
  resolver: BCFResolver;
  display: TimelineDisplay;
  actionEvaluator?: ActionEvaluator;
  stateProvider?: StateProvider;
  letterMode: boolean;
  showInventoryTags: boolean;
  customRowContent: Map<string, Set<number>>;
  onTickSelect?: (tick: number) => void;
  interactionHandler?: InteractionHandler;
  tooltipId: string;
};

export type ControllerLayout = {
  tiles: TileInfo[];
  cellSize: number;
  rowOrder: string[];
};

type ResolvedHit =
  | { hit: CanvasHit | null; tileIndex: number; canvas: HTMLCanvasElement }
  | { hit: RowLabelHit; legend: HTMLElement };

/** Returns the distance from `value` to `[min, max]`, or 0 within it. */
function distanceToRange(value: number, min: number, max: number): number {
  return Math.max(min - value, 0, value - max);
}

/** Returns the part of the viewport that `element` can be seen in. */
function clipAreaOf(element: Element): DOMRect {
  let left = 0;
  let top = 0;
  let right = window.innerWidth;
  let bottom = window.innerHeight;
  for (let el = element.parentElement; el !== null; el = el.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(el);
    if (overflowX === 'visible' && overflowY === 'visible') {
      continue;
    }
    const rect = el.getBoundingClientRect();
    left = Math.max(left, rect.left);
    top = Math.max(top, rect.top);
    right = Math.min(right, rect.right);
    bottom = Math.min(bottom, rect.bottom);
  }
  return new DOMRect(left, top, right - left, bottom - top);
}

function isSameHover(hover: TimelineHover, hit: HitTestResult): boolean {
  if (hover.type !== hit.type || hover.tick !== hit.tick) {
    return false;
  }
  return (
    hover.type !== 'cell' || hit.type !== 'cell' || hover.rowId === hit.rowId
  );
}

/**
 * Imperative controller for the canvas timeline.
 *
 * Owns canvas drawing, image loading, DPR tracking, mouse interaction,
 * and rAF scheduling.
 */
export class TimelineController {
  private canvases: HTMLCanvasElement[] = [];
  private legend: HTMLElement | null = null;
  private data: ControllerData | null = null;
  private layout: ControllerLayout | null = null;
  private palette: TimelinePalette = buildTimelinePalette();

  private imageCache: ImageCache;
  private dpr = 1;
  private dprMql: MediaQueryList | null = null;
  private themeObserver: MutationObserver | null = null;

  private hover: [HitTestResult, number] | null = null;
  private cursor = 'default';
  private lastPointerEvent: PointerEvent | null = null;
  private tooltipAnchors: [HTMLDivElement, HTMLDivElement] | null = null;
  private activeAnchorIndex = 0;

  private dirtyTiles = new Set<number>();
  private tilesWithPendingImages = new Set<number>();
  private rafId = 0;

  constructor() {
    this.imageCache = new ImageCache(() => {
      for (const i of this.tilesWithPendingImages) {
        this.markDirty(i);
      }
    });
  }

  /**
   * Sets the canvas elements managed by this controller.
   * @param canvases List of canvas tiles.
   */
  setCanvases(canvases: HTMLCanvasElement[]): void {
    for (const canvas of this.canvases) {
      this.removeListeners(canvas);
    }

    this.canvases = canvases;

    for (const canvas of this.canvases) {
      this.addListeners(canvas);
    }
    document.addEventListener('scroll', this.onScroll, true);

    this.observeTheme();
    this.syncDpr();
    this.resizeCanvases();
    this.drawAllSync();
  }

  /**
   * Sets the element containing the row labels, which receive pointer events
   * along with the canvases. Each label must be level with its row on the
   * canvases.
   */
  setLegend(legend: HTMLElement | null): void {
    if (this.legend !== null) {
      this.removeListeners(this.legend);
    }
    this.legend = legend;
    if (this.legend !== null) {
      this.addListeners(this.legend);
    }
  }

  /**
   * Redraws the timeline with new data and layout.
   * @param data Timeline data.
   * @param layout Timeline layout.
   */
  update(data: ControllerData, layout: ControllerLayout): void {
    const resolverChanged = this.data?.resolver !== data.resolver;
    const handlerChanged =
      this.data?.interactionHandler !== data.interactionHandler;
    this.data = data;
    this.layout = layout;

    if (resolverChanged) {
      this.imageCache.preloadForTimeline(data.resolver);
    }

    if (handlerChanged && this.hover !== null) {
      const [hit, tileIndex] = this.hover;
      this.cursor = this.cursorFor(hit);
      this.canvases[tileIndex].style.cursor = this.cursor;
    }

    this.resizeCanvases();
    this.drawAllSync();
  }

  /** Cleans up event listeners and cancels pending work. */
  destroy(): void {
    for (const canvas of this.canvases) {
      this.removeListeners(canvas);
    }
    this.canvases = [];
    this.setLegend(null);
    document.removeEventListener('scroll', this.onScroll, true);
    if (this.tooltipAnchors !== null) {
      for (const anchor of this.tooltipAnchors) {
        anchor.remove();
      }
      this.tooltipAnchors = null;
    }

    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    if (this.dprMql !== null) {
      this.dprMql.removeEventListener('change', this.onDprChange);
      this.dprMql = null;
    }

    if (this.themeObserver !== null) {
      this.themeObserver.disconnect();
      this.themeObserver = null;
    }

    this.lastPointerEvent = null;
  }

  private syncDpr(): void {
    const newDpr = window.devicePixelRatio;
    if (newDpr !== this.dpr) {
      this.dpr = newDpr;
      this.resizeCanvases();
    }
    this.listenForDprChange();
  }

  private listenForDprChange(): void {
    if (this.dprMql !== null) {
      this.dprMql.removeEventListener('change', this.onDprChange);
    }
    this.dprMql = window.matchMedia(`(resolution: ${this.dpr}dppx)`);
    this.dprMql.addEventListener('change', this.onDprChange);
  }

  private onDprChange = (): void => {
    this.dpr = window.devicePixelRatio;
    this.resizeCanvases();
    this.listenForDprChange();
    this.drawAllSync();
  };

  private resizeCanvases(): void {
    if (this.layout === null) {
      return;
    }

    const { tiles, cellSize, rowOrder } = this.layout;
    const canvasHeight =
      TICK_HEIGHT + rowOrder.length * (cellSize + CELL_GAP) + 10;

    for (let i = 0; i < tiles.length; i++) {
      const canvas = this.canvases[i];
      if (canvas === undefined) {
        continue;
      }

      const tile = tiles[i];
      const physicalWidth = Math.round(tile.logicalWidth * this.dpr);
      const physicalHeight = Math.round(canvasHeight * this.dpr);

      if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
        canvas.width = physicalWidth;
        canvas.height = physicalHeight;
        canvas.style.width = `${tile.logicalWidth}px`;
        canvas.style.height = `${canvasHeight}px`;
      }
    }
  }

  /**
   * Rebuilds the palette and redraws when the document's `data-theme` changes,
   * so the timeline updates immediately on a theme switch.
   */
  private observeTheme(): void {
    if (
      this.themeObserver !== null ||
      typeof MutationObserver === 'undefined'
    ) {
      return;
    }
    this.themeObserver = new MutationObserver(() => {
      this.palette = buildTimelinePalette();
      this.drawAllSync();
    });
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
  }

  private drawAllSync(): void {
    if (this.layout === null) {
      return;
    }
    for (let i = 0; i < this.layout.tiles.length; i++) {
      this.drawTile(i);
    }
  }

  private drawTile(tileIndex: number): void {
    const canvas = this.canvases[tileIndex];
    if (canvas === undefined || this.data === null || this.layout === null) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      return;
    }

    const tile = this.layout.tiles[tileIndex];
    if (tile === undefined) {
      return;
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const drawData: TimelineDrawData = {
      resolver: this.data.resolver,
      display: this.data.display,
      actionEvaluator: this.data.actionEvaluator,
      stateProvider: this.data.stateProvider,
      imageCache: this.imageCache,
      palette: this.palette,
      letterMode: this.data.letterMode,
      showInventoryTags: this.data.showInventoryTags,
      customRowContent: this.data.customRowContent,
      hover:
        this.hover !== null && this.hover[1] === tileIndex
          ? this.hover[0]
          : null,
    };

    const tileLayout: TileLayout = {
      cellSize: this.layout.cellSize,
      startTick: tile.startTick,
      tickCount: tile.tickCount,
      rowOrder: this.layout.rowOrder,
    };

    const drawn = drawTimeline(ctx, drawData, tileLayout);
    if (drawn) {
      this.tilesWithPendingImages.delete(tileIndex);
    } else {
      this.tilesWithPendingImages.add(tileIndex);
    }
  }

  /** Marks a tile as needing a redraw. */
  private markDirty(tileIndex: number): void {
    this.dirtyTiles.add(tileIndex);
    if (this.rafId === 0) {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        const toRedraw = new Set(this.dirtyTiles);
        this.dirtyTiles.clear();
        for (const i of toRedraw) {
          this.drawTile(i);
        }
      });
    }
  }

  private createAnchorElement(): HTMLDivElement {
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.pointerEvents = 'none';
    el.style.left = '-9999px';
    el.style.top = '-9999px';
    return el;
  }

  private ensureAnchors(row: HTMLElement): void {
    if (this.tooltipAnchors === null) {
      this.tooltipAnchors = [
        this.createAnchorElement(),
        this.createAnchorElement(),
      ];
      row.appendChild(this.tooltipAnchors[0]);
      row.appendChild(this.tooltipAnchors[1]);
    } else {
      // Re-parent if the row changed.
      for (const anchor of this.tooltipAnchors) {
        if (anchor.parentElement !== row) {
          row.appendChild(anchor);
        }
      }
    }
  }

  private showTooltipAnchor(
    tileIndex: number,
    cellX: number,
    cellY: number,
    tick: number,
    rowId: string,
    tooltipType: string,
  ): void {
    if (this.data === null) {
      return;
    }

    const canvas = this.canvases[tileIndex];
    const row = canvas?.parentElement;
    if (canvas === undefined || row === null) {
      return;
    }

    this.ensureAnchors(row);
    const anchors = this.tooltipAnchors!;

    const cellSize = this.layout?.cellSize ?? 0;

    // Hack: react-tooltip won't re-read data attributes from the same anchor
    // element, so alternate between two anchor divs.
    const prevAnchor = anchors[this.activeAnchorIndex];
    prevAnchor.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    prevAnchor.style.left = '-9999px';
    prevAnchor.style.top = '-9999px';

    this.activeAnchorIndex = this.activeAnchorIndex === 0 ? 1 : 0;
    const anchor = anchors[this.activeAnchorIndex];

    anchor.style.left = `${canvas.offsetLeft + cellX}px`;
    anchor.style.top = `${canvas.offsetTop + cellY}px`;
    anchor.style.width = `${cellSize}px`;
    anchor.style.height = `${cellSize}px`;
    anchor.dataset.tooltipId = this.data.tooltipId;
    anchor.dataset.tooltipType = tooltipType;
    anchor.dataset.tooltipTick = String(tick);

    if (tooltipType === 'actor') {
      anchor.dataset.tooltipActorId = rowId;
      delete anchor.dataset.tooltipRowId;
    } else {
      anchor.dataset.tooltipRowId = rowId;
      delete anchor.dataset.tooltipActorId;
    }

    anchor.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  }

  private hideTooltipAnchor(): void {
    if (this.tooltipAnchors === null) {
      return;
    }
    for (const anchor of this.tooltipAnchors) {
      anchor.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      anchor.style.left = '-9999px';
      anchor.style.top = '-9999px';
    }
  }

  private addListeners(element: HTMLElement): void {
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerleave', this.onPointerLeave);
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('contextmenu', this.onContextMenu);
    element.addEventListener('click', this.onClick);
  }

  private removeListeners(element: HTMLElement): void {
    element.removeEventListener('pointermove', this.onPointerMove);
    element.removeEventListener('pointerleave', this.onPointerLeave);
    element.removeEventListener('pointerdown', this.onPointerDown);
    element.removeEventListener('pointerup', this.onPointerUp);
    element.removeEventListener('contextmenu', this.onContextMenu);
    element.removeEventListener('click', this.onClick);
  }

  private tileIndexForCanvas(canvas: EventTarget): number {
    return this.canvases.indexOf(canvas as HTMLCanvasElement);
  }

  private tileLayout(tileIndex: number): TimelineLayout | null {
    if (this.layout === null) {
      return null;
    }
    const tile = this.layout.tiles[tileIndex];
    if (tile === undefined) {
      return null;
    }
    return {
      cellSize: this.layout.cellSize,
      cellGap: CELL_GAP,
      tickHeight: TICK_HEIGHT,
      startTick: tile.startTick,
      tickCount: tile.tickCount,
      rowOrder: this.layout.rowOrder,
    };
  }

  private resolvePointer(e: PointerEvent): ResolvedHit | null {
    const element = e.currentTarget as HTMLElement;
    if (element.hasPointerCapture(e.pointerId)) {
      return this.resolveCapturedPointer(e.clientX, e.clientY);
    }
    return this.resolveEvent(e);
  }

  /** Resolves the hit under an event on a canvas or the legend. */
  private resolveEvent(e: MouseEvent): ResolvedHit | null {
    if (e.currentTarget instanceof HTMLCanvasElement) {
      return this.resolveHit(e.currentTarget, e.clientX, e.clientY);
    }
    return this.resolveRowLabel(e.clientX, e.clientY);
  }

  private resolveRowLabel(
    clientX: number,
    clientY: number,
  ): ResolvedHit | null {
    const legend = this.legend;
    if (legend === null) {
      return null;
    }
    const legendRect = legend.getBoundingClientRect();
    if (clientX < legendRect.left || clientX >= legendRect.right) {
      return null;
    }

    for (const [tileIndex, canvas] of this.canvases.entries()) {
      const rect = canvas.getBoundingClientRect();
      if (clientY < rect.top || clientY >= rect.bottom) {
        continue;
      }
      const layout = this.tileLayout(tileIndex);
      if (layout === null) {
        return null;
      }
      const rowId = rowIdAt(clientY - rect.top, layout);
      if (rowId === null) {
        return null;
      }
      const rowStartTick = layout.startTick;
      return { hit: { type: 'row-label', rowId, rowStartTick }, legend };
    }
    return null;
  }

  private resolveCapturedPointer(
    clientX: number,
    clientY: number,
  ): ResolvedHit | null {
    const resolved = this.resolveHitAtPoint(clientX, clientY);
    if (resolved !== null && resolved.hit !== null) {
      return resolved;
    }
    return this.resolveNearestCell(clientX, clientY);
  }

  private onPointerMove = (e: PointerEvent): void => {
    this.lastPointerEvent = e;
    const resolved = this.resolvePointer(e);
    this.updateHover(resolved);
    this.data?.interactionHandler?.onPointerMove?.(resolved?.hit ?? null, e);
  };

  private updateHover(resolved: ResolvedHit | null): void {
    if (resolved === null) {
      this.clearHover();
    } else if ('legend' in resolved) {
      this.clearHover();
      resolved.legend.style.cursor = this.cursorFor(resolved.hit);
    } else {
      this.handleHitTest(resolved.hit, resolved.tileIndex, resolved.canvas);
    }
  }

  private handleHitTest(
    result: CanvasHit | null,
    tileIndex: number,
    canvas: HTMLCanvasElement,
  ): void {
    const prev = this.hover;

    if (result === null || result.type === 'nearest-cell') {
      this.clearHover();
      this.cursor = this.cursorFor(result);
      canvas.style.cursor = this.cursor;
      return;
    }

    if (prev !== null) {
      const [prevHover, prevTile] = prev;
      if (isSameHover(prevHover, result)) {
        return;
      }
      if (prevTile !== tileIndex) {
        this.markDirty(prevTile);
      }
    }

    this.hover = [result, tileIndex];
    this.markDirty(tileIndex);

    if (result.type === 'cell') {
      const actor = this.data?.resolver.getActor(result.rowId);
      const tooltipType = actor !== undefined ? 'actor' : 'custom';
      this.showTooltipAnchor(
        tileIndex,
        result.cellX,
        result.cellY,
        result.tick,
        result.rowId,
        tooltipType,
      );
    } else {
      this.hideTooltipAnchor();
    }

    this.cursor = this.cursorFor(result);
    canvas.style.cursor = this.cursor;
  }

  private cursorFor(hit: PointerHit | null): string {
    const cursor = this.data?.interactionHandler?.cursor?.(hit);
    if (cursor !== undefined) {
      return cursor;
    }
    if (hit?.type === 'tick-header' && this.data?.onTickSelect !== undefined) {
      return 'pointer';
    }
    return 'default';
  }

  private clearHover(): void {
    const prev = this.hover;
    if (prev === null) {
      return;
    }
    this.hover = null;
    this.markDirty(prev[1]);
    this.hideTooltipAnchor();
    this.cursor = this.cursorFor(null);
  }

  private onPointerLeave = (e: PointerEvent): void => {
    this.lastPointerEvent = null;
    this.clearHover();
    this.data?.interactionHandler?.onPointerMove?.(null, e);
  };

  private onPointerDown = (e: PointerEvent): void => {
    const handler = this.data?.interactionHandler;
    if (handler === undefined) {
      return;
    }
    const hit = this.resolveEvent(e)?.hit ?? null;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    handler.onPointerDown?.(hit, e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const handler = this.data?.interactionHandler;
    if (handler === undefined) {
      return;
    }
    handler.onPointerUp?.(this.resolvePointer(e)?.hit ?? null, e);
  };

  private onContextMenu = (e: MouseEvent): void => {
    const handler = this.data?.interactionHandler;
    if (handler === undefined) {
      return;
    }
    handler.onContextMenu?.(this.resolveEvent(e)?.hit ?? null, e);
  };

  private resolveHit(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
  ): ResolvedHit | null {
    const tileIndex = this.tileIndexForCanvas(canvas);
    const tile = this.layout?.tiles[tileIndex];
    const layout = this.tileLayout(tileIndex);
    if (tile === undefined || layout === null) {
      return null;
    }

    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const hit = hitTest(x, y, layout);
    if (hit !== null) {
      return { hit, tileIndex, canvas };
    }

    const { cellGap, cellSize, rowOrder, tickHeight } = layout;
    const gridRight = tile.endsVisualRow
      ? tile.logicalWidth - cellGap
      : tile.logicalWidth;
    const gridBottom =
      tickHeight + rowOrder.length * (cellSize + cellGap) - cellGap;
    const inGrid = x >= 0 && x < gridRight && y >= tickHeight && y < gridBottom;
    return {
      hit: inGrid ? nearestCell(x, y, layout) : null,
      tileIndex,
      canvas,
    };
  }

  /** Resolves the hit on whichever tile or row label is under a point. */
  private resolveHitAtPoint(
    clientX: number,
    clientY: number,
  ): ResolvedHit | null {
    const el = document.elementFromPoint(clientX, clientY);
    if (el instanceof HTMLCanvasElement && this.canvases.includes(el)) {
      return this.resolveHit(el, clientX, clientY);
    }
    return this.resolveRowLabel(clientX, clientY);
  }

  /**
   * Resolves the visible cell nearest to a point, preferring the wrapped line
   * of tiles level with the point over any line above or below it.
   */
  private resolveNearestCell(
    clientX: number,
    clientY: number,
  ): ResolvedHit | null {
    const first = this.canvases.at(0);
    if (first === undefined) {
      return null;
    }
    const area = clipAreaOf(first);
    const x = clamp(clientX, area.left, area.right - 1);
    const y = clamp(clientY, area.top, area.bottom - 1);

    let nearest: {
      canvas: HTMLCanvasElement;
      rect: DOMRect;
      dx: number;
      dy: number;
    } | null = null;
    for (const canvas of this.canvases) {
      const rect = canvas.getBoundingClientRect();
      if (
        rect.right <= area.left ||
        rect.left >= area.right ||
        rect.bottom <= area.top ||
        rect.top >= area.bottom
      ) {
        continue;
      }
      const dx = distanceToRange(x, rect.left, rect.right);
      const dy = distanceToRange(y, rect.top, rect.bottom);
      if (
        nearest === null ||
        dy < nearest.dy ||
        (dy === nearest.dy && dx < nearest.dx)
      ) {
        nearest = { canvas, rect, dx, dy };
      }
    }
    if (nearest === null) {
      return null;
    }

    const { canvas, rect } = nearest;
    const tileIndex = this.tileIndexForCanvas(canvas);
    const layout = this.tileLayout(tileIndex);
    if (layout === null) {
      return null;
    }
    const hit = nearestCell(x - rect.left, y - rect.top, layout);
    return hit === null ? null : { hit, tileIndex, canvas };
  }

  private onScroll = (): void => {
    const e = this.lastPointerEvent;
    if (e === null) {
      return;
    }

    const { clientX, clientY } = e;
    const pointerCaptured = (e.target as Element).hasPointerCapture(
      e.pointerId,
    );
    const resolved = pointerCaptured
      ? this.resolveCapturedPointer(clientX, clientY)
      : this.resolveHitAtPoint(clientX, clientY);
    this.updateHover(resolved);
    if (pointerCaptured) {
      this.data?.interactionHandler?.onPointerMove?.(resolved?.hit ?? null, e);
    }
  };

  private onClick = (e: MouseEvent): void => {
    if (this.data?.onTickSelect === undefined) {
      return;
    }

    const tileIndex = this.tileIndexForCanvas(e.currentTarget!);
    if (tileIndex === -1) {
      return;
    }

    const layout = this.tileLayout(tileIndex);
    if (layout === null) {
      return;
    }

    const result = hitTest(e.offsetX, e.offsetY, layout);
    if (result !== null && result.type === 'tick-header') {
      this.data.onTickSelect(result.tick);
    }
  };
}
