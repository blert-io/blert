import {
  Dispatch,
  JSX,
  SetStateAction,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { isEditableTarget } from '@/utils/dom';

import styles from './style.module.scss';

export type MenuItem = {
  /** Label to display in the menu, unless `customElement` is provided. */
  label: string;

  /** If set, declares the item as a toggle and indicates its state. */
  checked?: boolean;

  /**
   * Action to perform when the item is selected, overriding the default
   * behavior of calling `onSelection` and closing the menu.
   *
   * Optionally returns a boolean indicating whether the menu should be closed.
   * If not specified, the menu will close as normal.
   *
   * @returns `true` if the menu should close, `false` if it should remain open.
   */
  customAction?: () => boolean | void;

  /**
   * Custom element to render in the menu, overriding the default label and
   * icon.
   */
  customElement?: React.ReactNode;

  /** Icon to display in the menu, overriding the default icon. */
  icon?: string;

  /** Secondary text to display on the right side of the menu item. */
  secondary?: string;

  /** Submenu to display when the item is hovered. */
  subMenu?: MenuItem[];

  /** Value to pass to `onSelection` when the item is selected. */
  value?: string | number;

  /** Whether text within the menu item should wrap. */
  wrap?: boolean;
};

export const MENU_DIVIDER: MenuItem = { label: '' };

type MenuProps = {
  /**
   * Edge of the target to which to attach the menu. If not set, the menu opens
   * a few pixels below the target. Menus automatically switch sides if they
   * cannot fit into the viewport.
   */
  attach?: 'top' | 'bottom';
  /**
   * Default direction in which submenus should cascade, as a hint to the menu
   * renderer. Individual levels still flip to the opposite side if they would
   * overflow.
   * @default 'right'
   */
  cascadeDirection?: 'left' | 'right';
  itemClass?: string;
  items: MenuItem[];
  menuClass?: string;
  onBrowse?: (item: MenuItem | null) => void;
  onClose?: () => void;
  /**
   * In menus positioned via `targetId`, called when the menu is opened or
   * switches sides, with the target edge from which it opened.
   */
  onPlacement?: (edge: 'top' | 'bottom') => void;
  onSelection?: (value: string | number) => void;
  open: boolean;
  position?: { x: number; y: number };
  targetId?: string;
  width?: number | string;
};

type MenuImplProps = MenuProps & {
  parent: HTMLElement | null;
  depth: number;
  activeElements: (number | null)[];
  setActiveElements: Dispatch<SetStateAction<(number | null)[]>>;
  parentFlippedLeft?: boolean;
};

const VIEWPORT_PADDING = 8;
const TARGET_GAP = 5;

function MenuImpl(props: MenuImplProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [positionAdjustment, setPositionAdjustment] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [flippedLeft, setFlippedLeft] = useState(false);

  // Calculate initial position and adjust for viewport bounds after render.
  useLayoutEffect(() => {
    if (!menuRef.current || !props.parent) {
      setPositionAdjustment(null);
      setFlippedLeft(false);
      return;
    }

    const rect = menuRef.current.getBoundingClientRect();
    const parentRect = props.parent.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let adjustX = 0;
    let adjustY = 0;
    let shouldFlipLeft = props.parentFlippedLeft ?? false;

    // Treat overflow symmetrically: if the preferred direction would overflow
    // and the opposite fits, flip. If both fit, or both overflow, keep the
    // preferred direction.
    const wouldOverflowLeft = parentRect.left - rect.width < VIEWPORT_PADDING;
    const wouldOverflowRight = rect.right > vw - VIEWPORT_PADDING;

    if (shouldFlipLeft && wouldOverflowLeft && !wouldOverflowRight) {
      shouldFlipLeft = false;
    } else if (!shouldFlipLeft && wouldOverflowRight && !wouldOverflowLeft) {
      shouldFlipLeft = true;
    }

    if (shouldFlipLeft) {
      adjustX = -(parentRect.width + rect.width);
    }

    if (rect.bottom > vh - VIEWPORT_PADDING) {
      adjustY = vh - VIEWPORT_PADDING - rect.bottom;
    }

    if (rect.top + adjustY < VIEWPORT_PADDING) {
      adjustY = VIEWPORT_PADDING - rect.top;
    }

    setFlippedLeft(shouldFlipLeft);
    if (adjustX !== 0 || adjustY !== 0) {
      setPositionAdjustment({ x: adjustX, y: adjustY });
    } else {
      setPositionAdjustment(null);
    }
  }, [props.parent, props.parentFlippedLeft, props.items]);

  const style: React.CSSProperties = {
    width: props.width,
  };

  if (props.parent) {
    const rect = props.parent.getBoundingClientRect();
    style.top = rect.top - 1 + (positionAdjustment?.y ?? 0);
    style.left = rect.right + (positionAdjustment?.x ?? 0);
    style.zIndex = 1000 + props.depth;
  }

  let className = styles.menu;
  if (!props.parent) {
    className += ` ${styles.rootMenu}`;
    if (props.attach === 'top') {
      className += ` ${styles.attachTop}`;
    } else if (props.attach === 'bottom') {
      className += ` ${styles.attachBottom}`;
    }
  }
  if (props.menuClass) {
    className += ` ${props.menuClass}`;
  }
  if (flippedLeft) {
    className += ` ${styles.flippedLeft}`;
  }

  const hasToggles = props.items.some((item) => item.checked !== undefined);

  return (
    <div
      className={className}
      ref={menuRef}
      style={style}
      data-menu-depth={props.depth}
    >
      {props.items.map((item, i) => {
        let ElementType: keyof JSX.IntrinsicElements;
        let onMouseDown;

        let itemClass;
        if (item === MENU_DIVIDER) {
          itemClass = styles.divider;
        } else {
          itemClass = styles.entry;
          if (props.itemClass) {
            itemClass += ` ${props.itemClass}`;
          }
          if (props.activeElements[props.depth] === i) {
            itemClass += ` ${styles.active}`;
          }
          if (item.wrap) {
            itemClass += ` ${styles.wrap}`;
          }
        }

        const interactive = isInteractive(item);

        if (item.customAction) {
          ElementType = 'button';
          onMouseDown = (e: React.MouseEvent) => {
            e.preventDefault();
            const shouldClose = item.customAction!();
            if (shouldClose === undefined || shouldClose) {
              props.onClose?.();
            }
          };
        } else if (item.value !== undefined) {
          ElementType = 'button';
          onMouseDown = (e: React.MouseEvent) => {
            e.preventDefault();
            props.onSelection?.(item.value!);
            props.onClose?.();
          };
        } else {
          ElementType = 'div';
        }

        if (!interactive) {
          itemClass += ` ${styles.inactive}`;
        }

        let icon;
        let secondary;
        if (item.subMenu) {
          icon = (
            <i
              className={`fas fa-chevron-right ${styles.icon} ${styles.subMenuIcon}`}
            />
          );
        } else {
          if (item.icon) {
            icon = <i className={`${item.icon} ${styles.icon}`} />;
          }
          if (item.secondary) {
            secondary = (
              <span className={styles.secondary}>{item.secondary}</span>
            );
          }
        }

        return (
          <ElementType
            aria-pressed={item.checked}
            className={itemClass}
            key={i}
            onMouseDown={onMouseDown}
            onMouseEnter={() => {
              if (interactive) {
                props.setActiveElements((prev) => {
                  const next = [...prev];
                  next[props.depth] = i;
                  return next;
                });
              }
            }}
            onMouseLeave={() => {
              if (interactive) {
                props.setActiveElements((prev) => {
                  const next = [...prev];
                  next[props.depth] = null;
                  return next;
                });
              }
            }}
          >
            {hasToggles && item !== MENU_DIVIDER && (
              <span className={styles.check}>
                {item.checked && <i className="fas fa-check" />}
              </span>
            )}
            {item.customElement ?? (
              <>
                <span>{item.label}</span>
                {icon}
                {secondary}
              </>
            )}
            {item.subMenu && props.activeElements[props.depth] === i && (
              <MenuImpl
                {...props}
                depth={props.depth + 1}
                items={item.subMenu}
                parent={menuRef.current?.children[i] as HTMLElement}
                parentFlippedLeft={
                  flippedLeft ||
                  (props.depth === 0 && props.cascadeDirection === 'left')
                }
              />
            )}
          </ElementType>
        );
      })}
    </div>
  );
}

function maxMenuDepth(items: MenuItem[]): number {
  let max = items.length === 0 ? 0 : 1;
  for (const item of items) {
    if (item.subMenu) {
      max = Math.max(max, 1 + maxMenuDepth(item.subMenu));
    }
  }
  return max;
}

function currentDepth(active: (number | null)[]): number {
  return active.findLastIndex((el) => el !== null);
}

function currentMenu(items: MenuItem[], active: (number | null)[]): MenuItem[] {
  const depth = currentDepth(active);
  if (depth === -1) {
    return items;
  }

  let menu = items;
  for (let i = 0; i < depth; i++) {
    menu = menu[active[i]!].subMenu!;
  }

  return menu;
}

function createActiveElementsList(items: MenuItem[]): (number | null)[] {
  const depth = maxMenuDepth(items);
  return new Array<number | null>(depth).fill(null);
}

function isInteractive(item: MenuItem): boolean {
  return (
    item.customAction !== undefined ||
    item.value !== undefined ||
    item.subMenu !== undefined
  );
}

/** The element a positioned menu follows, with the menu's offset within it. */
type Anchor = {
  element: Element;
  offsetX: number;
  offsetY: number;
};

/**
 * Returns the topmost element under a point, other than the elements within
 * `exclude`, as an anchor for the point.
 */
function anchorAt(
  position: { x: number; y: number },
  exclude: Element,
): Anchor | null {
  const element = document
    .elementsFromPoint(position.x, position.y)
    .find((el) => !exclude.contains(el));
  if (element === undefined) {
    return null;
  }
  const rect = element.getBoundingClientRect();
  return {
    element,
    offsetX: position.x - rect.left,
    offsetY: position.y - rect.top,
  };
}

/**
 * Returns where a point originally opened over `anchor` is now. Falls back to
 * the original point if there is no anchor or it has left the document.
 */
function anchoredPosition(
  position: { x: number; y: number },
  anchor: Anchor | null,
): { x: number; y: number } {
  if (!anchor?.element.isConnected) {
    return position;
  }
  const rect = anchor.element.getBoundingClientRect();
  return { x: rect.left + anchor.offsetX, y: rect.top + anchor.offsetY };
}

export default function Menu(props: MenuProps) {
  const [ready, setReady] = useState(false);
  const [allowClose, setAllowClose] = useState(false);
  const [placement, setPlacement] = useState<{
    x: number;
    y: number;
    // Edge of the target the menu opened from, if it has a target.
    edge: 'top' | 'bottom' | null;
    // Element under the point the menu opened at, if it has a position.
    anchor: Anchor | null;
    // Track which position/target this placement was calculated for.
    for: string;
  } | null>(null);
  // Bumped when the menu needs to re-measure its target or anchor.
  const [layoutVersion, setLayoutVersion] = useState(0);
  const portalNode = useRef<HTMLElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const { items, open, onBrowse, onSelection, onClose, onPlacement } = props;

  const [activeElements, setActiveElements] = useState<(number | null)[]>(() =>
    createActiveElementsList(items),
  );

  useEffect(() => {
    setActiveElements(createActiveElementsList(items));
  }, [items, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const maxDepth = maxMenuDepth(items);
    const depth = currentDepth(activeElements);

    const onKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowDown': {
          e.preventDefault();

          const next = [...activeElements];
          if (depth === -1) {
            const firstItem = items.findIndex(isInteractive);
            if (firstItem !== -1) {
              next[0] = firstItem;
              onBrowse?.(items[firstItem]);
            } else {
              next[0] = null;
              onBrowse?.(null);
            }
          } else {
            const menu = currentMenu(items, next);
            for (let i = 1; i < menu.length; i++) {
              const index = (next[depth]! + i) % menu.length;
              if (isInteractive(menu[index])) {
                next[depth] = index;
                onBrowse?.(menu[index]);
                break;
              }
            }
          }
          setActiveElements(next);
          break;
        }

        case 'ArrowUp': {
          e.preventDefault();
          const next = [...activeElements];

          if (depth === -1) {
            const lastItem = items.findLastIndex(isInteractive);
            next[0] = lastItem === -1 ? null : lastItem;
            if (lastItem !== -1) {
              next[0] = lastItem;
              onBrowse?.(items[lastItem]);
            } else {
              next[0] = null;
              onBrowse?.(null);
            }
          } else {
            const menu = currentMenu(items, next);
            for (let i = 1; i < menu.length; i++) {
              const index = (next[depth]! - i + menu.length) % menu.length;
              if (isInteractive(menu[index])) {
                next[depth] = index;
                onBrowse?.(menu[index]);
                break;
              }
            }
          }
          setActiveElements(next);
          break;
        }

        case 'ArrowRight': {
          if (maxDepth < 2) {
            return;
          }

          e.preventDefault();

          if (depth !== -1) {
            const next = [...activeElements];
            const menu = currentMenu(items, next);
            if (menu[next[depth]!].subMenu) {
              next[depth + 1] = 0;
              onBrowse?.(menu[next[depth]!].subMenu![0]);
            }
            setActiveElements(next);
          }
          break;
        }

        case 'ArrowLeft': {
          if (maxDepth < 2) {
            return;
          }

          e.preventDefault();
          if (depth < 1) {
            return;
          }

          const next = [...activeElements];
          next[depth] = null;
          onBrowse?.(null);
          setActiveElements(next);
          break;
        }

        case 'Enter': {
          if (currentDepth(activeElements) === -1) {
            return;
          }

          e.preventDefault();

          const menu = currentMenu(items, activeElements);
          const item = menu[activeElements[currentDepth(activeElements)]!];
          let shouldClose = true;
          if (item.customAction) {
            const result = item.customAction();
            shouldClose = result === undefined || result;
          } else if (item.value !== undefined) {
            onSelection?.(item.value);
          }
          if (shouldClose) {
            setActiveElements(createActiveElementsList(items));
            onClose?.();
          }
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeElements, items, open, onBrowse, onSelection, onClose]);

  useEffect(() => {
    if (!open || items.length === 0) {
      return;
    }

    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') {
        return;
      }

      // Don't close anything other than the menu, but let inputs handle the
      // key themselves.
      if (!isEditableTarget(e.target)) {
        e.stopPropagation();
      }
      onClose?.();
    };

    window.addEventListener('keydown', onEscape, { capture: true });
    return () =>
      window.removeEventListener('keydown', onEscape, { capture: true });
  }, [items, open, onClose]);

  useEffect(() => {
    const root = document.getElementById('portal-root');
    const menuPortal = document.createElement('div');
    menuPortal.classList.add('menu-portal');
    root?.appendChild(menuPortal);
    portalNode.current = menuPortal;
    setReady(true);

    return () => {
      if (portalNode.current !== null) {
        root?.removeChild(portalNode.current);
        portalNode.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
      }
      setAllowClose(false);
      return;
    }

    setAllowClose(false);
    closeTimeoutRef.current = setTimeout(() => {
      setAllowClose(true);
    }, 100);

    return () => {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
      }
    };
  }, [open]);

  useEffect(() => {
    if (onClose) {
      const closeMenu = (e: MouseEvent) => {
        if (
          allowClose &&
          wrapperRef.current !== null &&
          !wrapperRef.current.contains(e.target as Node)
        ) {
          onClose();
        }
      };

      window.addEventListener('click', closeMenu);
      return () => {
        window.removeEventListener('click', closeMenu);
      };
    }
  }, [onClose, allowClose]);

  const menuTarget = props.position
    ? `position:${props.position.x},${props.position.y}`
    : `targetId:${props.targetId}`;

  // The menu is positioned from its target or anchor's rect at render, so
  // re-render it when anything scrolls or the viewport resizes.
  useEffect(() => {
    if (!open) {
      return;
    }

    let frame: number | null = null;
    const remeasure = () => {
      frame ??= requestAnimationFrame(() => {
        frame = null;
        setLayoutVersion((version) => version + 1);
      });
    };

    // Scroll events don't bubble, so capture them to see every container.
    window.addEventListener('scroll', remeasure, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', remeasure);
    return () => {
      window.removeEventListener('scroll', remeasure, { capture: true });
      window.removeEventListener('resize', remeasure);
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    };
  }, [open]);

  // Place the root menu on the side of its target where it fits, and adjust
  // its position if it still overflows the viewport.
  useLayoutEffect(() => {
    if (!props.open) {
      setPlacement(null);
      return;
    }

    if (!wrapperRef.current || !ready) {
      return;
    }

    const menuElement = wrapperRef.current.firstElementChild;
    if (!menuElement) {
      return;
    }

    const menuRect = menuElement.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let rawLeft: number;
    let rawTop: number;
    let edge: 'top' | 'bottom' | null = null;
    let anchor: Anchor | null = null;

    if (props.position) {
      anchor =
        placement?.for === menuTarget
          ? placement.anchor
          : anchorAt(props.position, wrapperRef.current);
      const point = anchoredPosition(props.position, anchor);
      rawLeft = point.x;
      rawTop = point.y;
    } else if (props.targetId) {
      const target = document.getElementById(props.targetId);
      if (target === null) {
        return;
      }
      const targetRect = target.getBoundingClientRect();
      const gap = props.attach === undefined ? TARGET_GAP : 0;
      const topAbove = targetRect.top - gap - menuRect.height;
      const topBelow = targetRect.bottom + gap;
      const fitsAbove = topAbove >= VIEWPORT_PADDING;
      const fitsBelow = topBelow + menuRect.height <= vh - VIEWPORT_PADDING;

      // Stay on the side the menu opened on while it fits there, so it doesn't
      // jump between sides as its items change.
      const preferred =
        placement?.for === menuTarget && placement.edge !== null
          ? placement.edge
          : (props.attach ?? 'bottom');

      // Like submenus, only switch sides if the other side fits.
      edge = preferred;
      if (preferred === 'bottom' && !fitsBelow && fitsAbove) {
        edge = 'top';
      } else if (preferred === 'top' && !fitsAbove && fitsBelow) {
        edge = 'bottom';
      }

      rawLeft = targetRect.left;
      rawTop = edge === 'top' ? topAbove : topBelow;
    } else {
      return;
    }

    let adjustX = 0;
    let adjustY = 0;

    const rawRight = rawLeft + menuRect.width;
    const rawBottom = rawTop + menuRect.height;

    if (rawRight > vw - VIEWPORT_PADDING) {
      adjustX = vw - VIEWPORT_PADDING - rawRight;
    }

    if (rawLeft + adjustX < VIEWPORT_PADDING) {
      adjustX = VIEWPORT_PADDING - rawLeft;
    }

    if (rawBottom > vh - VIEWPORT_PADDING) {
      adjustY = vh - VIEWPORT_PADDING - rawBottom;
    }

    if (rawTop + adjustY < VIEWPORT_PADDING) {
      adjustY = VIEWPORT_PADDING - rawTop;
    }

    const opened = placement?.for !== menuTarget;
    if (
      opened ||
      placement.edge !== edge ||
      placement.x !== adjustX ||
      placement.y !== adjustY
    ) {
      setPlacement({ x: adjustX, y: adjustY, edge, anchor, for: menuTarget });
    }
    if (edge !== null && (opened || placement.edge !== edge)) {
      onPlacement?.(edge);
    }
  }, [
    ready,
    layoutVersion,
    menuTarget,
    placement,
    onPlacement,
    props.open,
    props.position,
    props.attach,
    props.targetId,
    props.items,
  ]);

  if (
    portalNode.current === null ||
    !ready ||
    !props.open ||
    props.items.length === 0
  ) {
    return null;
  }

  const current = placement?.for === menuTarget ? placement : null;
  const adjustX = current?.x ?? 0;
  const adjustY = current?.y ?? 0;

  const style: React.CSSProperties = {};
  let edge: 'top' | 'bottom' | null = null;

  if (props.position) {
    const point = anchoredPosition(props.position, current?.anchor ?? null);
    style.top = point.y + adjustY;
    style.left = point.x + adjustX;
  } else if (props.targetId) {
    const target = document.getElementById(props.targetId);
    if (!target) {
      console.error(`Menu target ${props.targetId} not found`);
      return null;
    }

    const rect = target.getBoundingClientRect();
    style.left = rect.left + adjustX;

    if (!props.width) {
      style.width = rect.width;
    }

    edge = current?.edge ?? props.attach ?? 'bottom';
    const gap = props.attach === undefined ? TARGET_GAP : 0;

    // Anchor a menu above its target by its bottom edge so that it stays
    // against the target as its height changes.
    if (edge === 'top') {
      style.bottom =
        document.documentElement.clientHeight - rect.top + gap - adjustY;
    } else {
      style.top = rect.bottom + gap + adjustY;
    }
  } else {
    console.error('Menu requires either a position or a targetId');
    return null;
  }

  return createPortal(
    <div className={styles.menuWrapper} ref={wrapperRef} style={style}>
      <MenuImpl
        {...props}
        attach={props.attach === undefined ? undefined : (edge ?? props.attach)}
        activeElements={activeElements}
        setActiveElements={setActiveElements}
        depth={0}
        parent={null}
        width={props.width ?? style.width}
      />
    </div>,
    portalNode.current,
  );
}
