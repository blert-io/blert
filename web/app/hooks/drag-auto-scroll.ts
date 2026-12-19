import { RefObject, useEffect } from 'react';

const AUTO_SCROLL_ZONE_PX = 40;
const AUTO_SCROLL_MAX_SPEED_PX_PER_S = 960;

/**
 * Returns the speed, in pixels per second, at which to scroll a container
 * spanning `top` to `bottom` while dragging with the pointer at `y`.
 *
 * Speeds are negative near the top, positive near the bottom, get faster
 * closer to the edge, and zero in the middle.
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
 * Scrolls `container` while `dragging` is active and the pointer is near
 * its top or bottom edge.
 */
export function useDragAutoScroll(
  container: RefObject<HTMLElement | null> | undefined,
  dragging: boolean,
): void {
  useEffect(() => {
    const element = container?.current ?? null;
    if (!dragging || element === null) {
      return;
    }

    let pointerY: number | null = null;
    const onPointerMove = (e: PointerEvent) => {
      pointerY = e.clientY;
    };

    let frame = 0;
    let last: number | null = null;
    let distance = 0;
    const scroll = (now: number) => {
      const { bottom, top } = element.getBoundingClientRect();
      const speed =
        pointerY === null ? 0 : autoScrollSpeed(top, bottom, pointerY);
      if (last !== null) {
        distance += (speed * (now - last)) / 1000;
      }
      last = now;
      const pixels = Math.trunc(distance);
      distance -= pixels;
      element.scrollTop += pixels;
      frame = requestAnimationFrame(scroll);
    };

    window.addEventListener('pointermove', onPointerMove);
    frame = requestAnimationFrame(scroll);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      cancelAnimationFrame(frame);
    };
  }, [container, dragging]);
}
