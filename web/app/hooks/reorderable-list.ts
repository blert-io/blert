import { useCallback, useEffect, useRef, useState } from 'react';

import { clamp } from '@/utils/math';

import { useDragAutoScroll } from './drag-auto-scroll';

export const DRAG_THRESHOLD_PX = 4;

/**
 * Returns the place taken by the item at `index` while the item at `source`
 * is held over `target`.
 */
export function placeOf(index: number, source: number, target: number): number {
  if (index === source) {
    return target;
  }
  if (source < index && index <= target) {
    return index - 1;
  }
  if (target <= index && index < source) {
    return index + 1;
  }
  return index;
}

/**
 * Stops the click event that follows the current pointer release.
 */
export function swallowNextClick(): void {
  const stop = (e: MouseEvent) => e.stopPropagation();
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(
    () => window.removeEventListener('click', stop, { capture: true }),
    0,
  );
}

type Box = { top: number; bottom: number };

type ListDrag = {
  boxes: Box[];
  dy: number;
  source: number;
  target: number;
};

export type UseReorderableListOptions<K> = {
  /** Ordered list of item keys currently rendered. */
  keys: readonly K[];
  /** Called on drop when the dragged item moved to a new index. */
  onReorder: (key: K, fromIndex: number, toIndex: number) => void;
  /** Disables starting a drag, canceling an active one, when `true`. */
  disabled?: boolean;
  /** Scroll container whose `scrollTop` offsets vertical pointer movement. */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
};

export type ReorderableItemProps = {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  ref: (el: HTMLElement | null) => void;
  style: React.CSSProperties | undefined;
};

export type HandleProps = {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  style: React.CSSProperties;
};

export type UseReorderableListResult<K> = {
  /** Key of the item in an active drag, or `null` if there isn't one. */
  itemBeingDragged: K | null;
  /**
   * `true` right after a drop commits a new order; apply a class that
   * disables `transform` transitions so rows settle without snapping back.
   */
  committed: boolean;
  /** Cancels any active drag and removes window listeners. */
  cancel: () => void;
  /**
   * Returns drag state and handlers for the item at `index` with key `key`,
   * and for its nested handle element.
   */
  getItemProps: (key: K, index: number) => [ReorderableItemProps, HandleProps];
};

/**
 * Hook that manages pointer listeners for reordering a vertically stacked list
 * of elements via drag-and-drop.
 *
 * Returns the current state of the drag operation, and a `getItemProps`
 * function which should be called on each element in the list to receive its
 * dragging state and event handler props.
 *
 * On desktop, items can be dragged from any point within them via the pointer,
 * other than nested buttons.
 * On mobile devices, touch gestures are used to scroll, so dragging must occur
 * from a designated "handle" element instead the item (e.g. a thumb/grip icon).
 * `getItemProps` returns a `HandleProps` object that should be assigned to this
 * element. Without one, dragging on mobile will not work.
 *
 * WARNING: Every element in the list must have the same height.
 */
export function useReorderableList<K>({
  keys,
  onReorder,
  disabled = false,
  scrollContainerRef,
}: UseReorderableListOptions<K>): UseReorderableListResult<K> {
  const [drag, setDrag] = useState<ListDrag | null>(null);
  const [committed, setCommitted] = useState(false);

  const rowRefs = useRef(new Map<K, HTMLElement>());
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useDragAutoScroll(scrollContainerRef, drag !== null);

  const cancel = useCallback(() => {
    dragCleanupRef.current?.();
    dragCleanupRef.current = null;
    setDrag(null);
  }, []);

  useEffect(() => {
    if (disabled) {
      cancel();
    }
  }, [disabled, cancel]);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const startDrag = (
    e: React.PointerEvent<HTMLElement>,
    source: number,
    fromHandle: boolean,
  ) => {
    if (disabled || keys.length < 2) {
      return;
    }
    if (e.pointerType === 'mouse' && (e.button !== 0 || e.ctrlKey)) {
      return;
    }
    if (fromHandle) {
      e.stopPropagation();
      e.preventDefault();
    } else {
      if (e.pointerType !== 'mouse') {
        return;
      }
      const nestedButton = (e.target as HTMLElement).closest('button');
      if (nestedButton !== null && nestedButton !== e.currentTarget) {
        return;
      }
    }

    const order = [...keys];
    const boxes: Box[] = [];
    for (const key of order) {
      const row = rowRefs.current.get(key);
      if (row === undefined) {
        return;
      }
      boxes.push({
        top: row.offsetTop,
        bottom: row.offsetTop + row.offsetHeight,
      });
    }

    const { pointerId, clientY: startY } = e;
    const scrollContainer = scrollContainerRef?.current ?? null;
    const startScrollTop = scrollContainer?.scrollTop ?? 0;
    let pointerY = startY;
    let dragging = false;
    let cancelled = false;
    let target = source;

    dragCleanupRef.current?.();

    const end = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', onKeyDown, true);
      scrollContainer?.removeEventListener('scroll', onScroll);
      dragCleanupRef.current = null;
      setDrag(null);
    };

    const distanceMoved = () => {
      const scrollTop = scrollContainer?.scrollTop ?? 0;
      return pointerY - startY + scrollTop - startScrollTop;
    };

    const updateDrag = () => {
      const dy = clamp(
        distanceMoved(),
        boxes[0].top - boxes[source].top,
        boxes[boxes.length - 1].top - boxes[source].top,
      );
      const center = (boxes[source].top + boxes[source].bottom) / 2 + dy;
      const place = boxes.findIndex((box) => center < box.bottom);
      target = place === -1 ? boxes.length - 1 : place;
      setDrag({ boxes, dy, source, target });
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId || cancelled) {
        return;
      }

      pointerY = moveEvent.clientY;
      if (!dragging) {
        if (Math.abs(distanceMoved()) < DRAG_THRESHOLD_PX) {
          return;
        }
        dragging = true;
        setCommitted(false);
      }

      updateDrag();
    };

    const onScroll = () => {
      if (dragging && !cancelled) {
        updateDrag();
      }
    };

    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) {
        return;
      }
      if (dragging) {
        swallowNextClick();
        if (!cancelled && target !== source) {
          setCommitted(true);
          onReorder(order[source], source, target);
        }
      }
      end();
    };

    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape' || !dragging || cancelled) {
        return;
      }
      keyEvent.stopPropagation();
      cancelled = true;
      setDrag(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', onKeyDown, true);
    scrollContainer?.addEventListener('scroll', onScroll);
    dragCleanupRef.current = end;
  };

  const getItemProps = (
    key: K,
    index: number,
  ): [ReorderableItemProps, HandleProps] => {
    let style: React.CSSProperties | undefined;

    if (drag !== null) {
      const { boxes, dy, source, target } = drag;
      const y =
        index === source
          ? dy
          : boxes[placeOf(index, source, target)].top - boxes[index].top;
      style = { transform: `translateY(${y}px)` };
    }

    return [
      {
        style,
        ref: (el) => {
          if (el !== null) {
            rowRefs.current.set(key, el);
          } else {
            rowRefs.current.delete(key);
          }
        },
        onPointerDown: (e) => startDrag(e, index, false),
      },
      {
        onPointerDown: (e) => startDrag(e, index, true),
        style: { touchAction: 'none' },
      },
    ];
  };

  return {
    itemBeingDragged: drag !== null ? keys[drag.source] : null,
    committed,
    cancel,
    getItemProps,
  };
}
