'use client';

import { BCFResolver } from '@blert/bcf';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import HorizontalScrollable from '@/components/horizontal-scrollable';

import { BcfTooltip, BCF_TOOLTIP_ID } from './bcf-tooltip';
import { CanvasTimeline } from './canvas/canvas-timeline';
import { InteractionHandler } from './canvas/timeline-controller';
import { defaultRowOrder, TimelineDisplay } from './display-utils';
import { OverlayContext } from './overlay';
import {
  ActionEvaluator,
  CELL_GAP,
  CustomRow,
  DEFAULT_SCROLL_MIN_COLUMNS,
  DEFAULT_SCROLL_VISIBLE_COLUMNS,
  INDICATOR_INITIAL_Y,
  INDICATOR_LEFT_ADJUST,
  INDICATOR_ROW_EXTRA,
  LEGEND_WIDTH,
  LEGEND_WIDTH_RESERVED,
  LEGEND_WIDTH_SMALL,
  LEGEND_WIDTH_SMALL_RESERVED,
  RenderContext,
  ROW_MARGIN,
  SCROLLABLE_PADDING_LEFT,
  SCROLLABLE_PADDING_TOP,
  StateProvider,
  TICK_HEIGHT,
} from './types';

import styles from './bcf-renderer.module.scss';

export type BcfRendererProps = {
  resolver: BCFResolver;
  display: TimelineDisplay;
  cellSize: number;
  wrapWidth?: number;
  smallLegend?: boolean;
  letterMode?: boolean;
  showInventoryTags?: boolean;
  actionEvaluator?: ActionEvaluator;
  stateProvider?: StateProvider;

  /** Custom rows rendered between NPC and player rows. */
  customRows?: CustomRow[];

  /** Actor to highlight in the legend. */
  selectedActorId?: string;

  /** Callback for when an actor is selected. */
  onActorSelect?: (actorId: string) => void;

  /** Current tick for playback indicator. If set, shows active column. */
  currentTick?: number;

  /** Callback for when a tick is selected. */
  onTickSelect?: (tick: number) => void;

  /** Receives pointer events over the timeline's cells and tick headers. */
  interactionHandler?: InteractionHandler;

  /** Minimum columns before auto-scroll activates. Default: 15. */
  scrollMinColumns?: number;

  /** Columns kept visible to the left when auto-scrolling. Default: 10. */
  scrollVisibleColumns?: number;

  /**
   * Tooltip ID for external tooltip handling. If not provided, a default
   * tooltip is rendered with BCF spec only data.
   */
  tooltipId?: string;

  /**
   * Whether the timeline is auto-following a live challenge. When true, the
   * timeline detects manual horizontal scrolling and pauses auto-follow.
   */
  liveFollowing?: boolean;

  /**
   * Overlays to place over the timeline's cells.
   * Must be `CellOverlay` elements.
   */
  children?: React.ReactNode;
};

export function BcfRenderer({
  resolver,
  display,
  cellSize,
  wrapWidth,
  smallLegend = false,
  letterMode = false,
  showInventoryTags = false,
  actionEvaluator,
  stateProvider,
  customRows: customRowsProp,
  selectedActorId,
  currentTick,
  scrollMinColumns = DEFAULT_SCROLL_MIN_COLUMNS,
  scrollVisibleColumns = DEFAULT_SCROLL_VISIBLE_COLUMNS,
  tooltipId,
  interactionHandler,
  onActorSelect,
  onTickSelect,
  liveFollowing = false,
  children,
}: BcfRendererProps) {
  const customRowsMap = useMemo(() => {
    const map = new Map<string, CustomRow>();
    customRowsProp?.forEach((row, i) => map.set(`custom:${i}`, row));
    return map;
  }, [customRowsProp]);

  const rowOrder = useMemo(() => {
    const baseOrder = resolver.getRowOrder() ?? defaultRowOrder(resolver);
    if (customRowsMap.size === 0) {
      return baseOrder;
    }

    // Insert custom rows before the first player.
    const customIds = Array.from(customRowsMap.keys());
    const firstPlayerIndex = baseOrder.findIndex(
      (id) => resolver.getActor(id)?.type === 'player',
    );

    if (firstPlayerIndex === -1) {
      return [...baseOrder, ...customIds];
    }

    return [
      ...baseOrder.slice(0, firstPlayerIndex),
      ...customIds,
      ...baseOrder.slice(firstPlayerIndex),
    ];
  }, [resolver, customRowsMap]);

  const scrollableRef = useRef<HTMLDivElement | null>(null);
  const [legend, setLegend] = useState<HTMLDivElement | null>(null);
  const liveScrollTargetRef = useRef<number | null>(null);
  const [scrolledAwayFromLive, setScrolledAwayFromLive] = useState(false);

  const totalColumnWidth = cellSize + CELL_GAP;
  const shouldScroll = wrapWidth === undefined;

  let ticksPerRow = resolver.totalTicks;
  let numRows = 1;

  if (wrapWidth !== undefined) {
    const legendReserved = smallLegend
      ? LEGEND_WIDTH_SMALL_RESERVED
      : LEGEND_WIDTH_RESERVED;
    const timelineWidth = wrapWidth - legendReserved - 10;
    ticksPerRow = Math.max(
      1,
      Math.floor(timelineWidth / (cellSize + CELL_GAP)),
    );
    numRows = Math.ceil(resolver.displayTicks / ticksPerRow);
  }

  const maxTick = resolver.totalTicks - 1;

  const computeScrollTarget = useCallback(
    (tick: number) => {
      const el = scrollableRef.current;
      if (el === null) {
        return null;
      }
      const tickOffset = tick - resolver.startTick;
      const scrollThreshold = scrollMinColumns * totalColumnWidth;
      const scrollOffset = scrollVisibleColumns * totalColumnWidth + cellSize;
      if (tickOffset * totalColumnWidth < scrollThreshold) {
        return 0;
      }
      if (tick === maxTick) {
        return el.scrollWidth - el.clientWidth;
      }
      return tickOffset * totalColumnWidth - scrollOffset;
    },
    [
      resolver.startTick,
      scrollMinColumns,
      scrollVisibleColumns,
      totalColumnWidth,
      cellSize,
      maxTick,
    ],
  );

  // Auto-scroll to current tick when playing.
  useEffect(() => {
    if (!shouldScroll || currentTick === undefined) {
      liveScrollTargetRef.current = null;
      return;
    }

    const el = scrollableRef.current;
    if (el === null) {
      liveScrollTargetRef.current = null;
      return;
    }

    const target = computeScrollTarget(currentTick);
    if (target === null) {
      liveScrollTargetRef.current = null;
      return;
    }

    liveScrollTargetRef.current = target;
    if (liveFollowing && scrolledAwayFromLive) {
      return;
    }
    el.scrollLeft = target;
  }, [
    shouldScroll,
    currentTick,
    liveFollowing,
    scrolledAwayFromLive,
    computeScrollTarget,
  ]);

  // Detect whether the user has moved away from the current live scroll
  // target and pause auto-follow until they scroll back near it.
  useEffect(() => {
    if (!liveFollowing || !shouldScroll) {
      return;
    }
    const el = scrollableRef.current;
    if (el === null) {
      return;
    }

    const handleScroll = () => {
      const liveTarget = liveScrollTargetRef.current;
      if (liveTarget === null) {
        return;
      }

      const nearLiveTarget =
        Math.abs(el.scrollLeft - liveTarget) <= totalColumnWidth * 2;
      setScrolledAwayFromLive(!nearLiveTarget);
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [liveFollowing, shouldScroll, totalColumnWidth]);

  useEffect(() => {
    if (!liveFollowing) {
      setScrolledAwayFromLive(false);
    }
  }, [liveFollowing]);

  const handleReturnToLive = useCallback(() => {
    const el = scrollableRef.current;
    if (el === null || currentTick === undefined) {
      return;
    }
    setScrolledAwayFromLive(false);
    const target = computeScrollTarget(currentTick);
    if (target === null) {
      return;
    }
    liveScrollTargetRef.current = target;
    el.scrollLeft = target;
  }, [currentTick, computeScrollTarget]);

  const legendElements = rowOrder.map((actorId) => {
    const actor = resolver.getActor(actorId);
    if (actor !== undefined) {
      const isSelected = actorId === selectedActorId;
      let className = `${styles.legendParticipant} ${styles[actor.type]}`;
      if (isSelected) {
        className += ` ${styles.selected}`;
      }

      if (onActorSelect !== undefined) {
        return (
          <button
            key={actorId}
            className={className}
            onClick={() => onActorSelect(actorId)}
          >
            <span className={styles.legendName}>
              {smallLegend ? actor.name[0] : actor.name}
            </span>
          </button>
        );
      }

      return (
        <div key={actorId} className={className}>
          <span className={styles.legendName}>
            {smallLegend ? actor.name[0] : actor.name}
          </span>
        </div>
      );
    }
    const customRow = customRowsMap.get(actorId);
    if (customRow !== undefined) {
      return (
        <div
          key={actorId}
          className={`${styles.legendParticipant} ${styles.custom}`}
        >
          <span className={styles.legendName}>
            {smallLegend ? customRow.name[0] : customRow.name}
          </span>
        </div>
      );
    }

    return null;
  });

  const effectiveTooltipId = tooltipId ?? BCF_TOOLTIP_ID;

  const renderContext = useMemo(
    () => ({
      cellSize,
      letterMode,
      showInventoryTags,
      tooltipId: effectiveTooltipId,
      display,
      customRows: customRowsMap,
      stateProvider,
    }),
    [
      cellSize,
      letterMode,
      showInventoryTags,
      effectiveTooltipId,
      display,
      customRowsMap,
      stateProvider,
    ],
  );

  // Calculate active column indicator position.
  let indicatorStyle: React.CSSProperties | undefined;
  if (currentTick !== undefined && resolver.totalTicks > 0) {
    const tickOffset = currentTick - resolver.startTick;
    const row = Math.floor(tickOffset / ticksPerRow);
    const tickOnRow = tickOffset % ticksPerRow;

    // Total indicator height covers tick header + cells + top extension.
    const cellsHeight = rowOrder.length * (cellSize + CELL_GAP);
    const indicatorHeight =
      TICK_HEIGHT +
      cellsHeight +
      (SCROLLABLE_PADDING_TOP - INDICATOR_INITIAL_Y);

    const x =
      totalColumnWidth * tickOnRow +
      SCROLLABLE_PADDING_LEFT -
      INDICATOR_LEFT_ADJUST;
    const y =
      INDICATOR_INITIAL_Y +
      row * (cellsHeight + INDICATOR_INITIAL_Y + INDICATOR_ROW_EXTRA);

    indicatorStyle = {
      transform: `translate(${x}px, ${y}px)`,
      height: indicatorHeight,
      width: totalColumnWidth + 1,
    };
  }

  return (
    <RenderContext.Provider value={renderContext}>
      <div
        className={styles.bcfRenderer}
        style={
          {
            '--cell-size': `${cellSize}px`,
            '--bcf-scrollable-padding-top': `${SCROLLABLE_PADDING_TOP}px`,
            '--bcf-scrollable-padding-left': `${SCROLLABLE_PADDING_LEFT}px`,
            '--bcf-tick-height': `${TICK_HEIGHT}px`,
            '--bcf-cell-gap': `${CELL_GAP}px`,
            '--bcf-row-margin': `${ROW_MARGIN}px`,
          } as React.CSSProperties
        }
      >
        <div
          className={styles.legend}
          ref={setLegend}
          style={{ width: smallLegend ? LEGEND_WIDTH_SMALL : LEGEND_WIDTH }}
        >
          {Array.from({ length: numRows }).map((_, i) => (
            <div className={styles.legendRow} key={i}>
              {legendElements}
            </div>
          ))}
        </div>
        <HorizontalScrollable
          className={
            shouldScroll
              ? styles.scrollable
              : `${styles.scrollable} ${styles.wrapped}`
          }
          customRef={scrollableRef}
          disable={!shouldScroll}
        >
          {indicatorStyle && (
            <div
              style={indicatorStyle}
              className={styles.columnActiveIndicator}
            />
          )}
          <OverlayContext.Provider value={children ?? null}>
            <CanvasTimeline
              resolver={resolver}
              display={display}
              rowOrder={rowOrder}
              numRows={numRows}
              ticksPerRow={ticksPerRow}
              cellSize={cellSize}
              actionEvaluator={actionEvaluator}
              stateProvider={stateProvider}
              customRows={customRowsMap}
              letterMode={letterMode}
              showInventoryTags={showInventoryTags}
              tooltipId={effectiveTooltipId}
              interactionHandler={interactionHandler}
              onTickSelect={onTickSelect}
              legend={legend}
            />
          </OverlayContext.Provider>
        </HorizontalScrollable>
        {liveFollowing && scrolledAwayFromLive && (
          <button
            type="button"
            className={styles.returnToLiveButton}
            onClick={handleReturnToLive}
          >
            <span className={styles.returnToLiveDot} />
            LIVE
            <i className="fa-solid fa-arrow-right" />
          </button>
        )}
        {tooltipId === undefined && (
          <BcfTooltip resolver={resolver} onActorSelect={onActorSelect} />
        )}
      </div>
    </RenderContext.Provider>
  );
}
