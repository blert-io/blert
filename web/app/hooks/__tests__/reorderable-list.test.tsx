/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';

import {
  placeOf,
  swallowNextClick,
  useReorderableList,
} from '../reorderable-list';

function createPointerEvent(
  type: string,
  props: {
    pointerId: number;
    pointerType: string;
    button?: number;
    ctrlKey?: boolean;
    clientX?: number;
    clientY: number;
  },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: props.button ?? 0,
    ctrlKey: props.ctrlKey ?? false,
    clientX: props.clientX ?? 20,
    clientY: props.clientY,
  });
  Object.defineProperty(event, 'pointerId', { value: props.pointerId });
  Object.defineProperty(event, 'pointerType', { value: props.pointerType });
  return event;
}

function mockRowBoxes(items: HTMLElement[], step = 40, height = 36) {
  items.forEach((item, index) => {
    Object.defineProperty(item, 'offsetTop', {
      configurable: true,
      value: index * step,
    });
    Object.defineProperty(item, 'offsetHeight', {
      configurable: true,
      value: height,
    });
  });
}

describe('placeOf', () => {
  it('computes displaced positions when dragging down', () => {
    expect(placeOf(0, 0, 2)).toBe(2);
    expect(placeOf(1, 0, 2)).toBe(0);
    expect(placeOf(2, 0, 2)).toBe(1);
    expect(placeOf(3, 0, 2)).toBe(3);
  });

  it('computes displaced positions when dragging up', () => {
    expect(placeOf(0, 2, 0)).toBe(1);
    expect(placeOf(1, 2, 0)).toBe(2);
    expect(placeOf(2, 2, 0)).toBe(0);
    expect(placeOf(3, 2, 0)).toBe(3);
  });
});

describe('swallowNextClick', () => {
  it('stops only the next click', () => {
    const onClick = jest.fn();
    render(<button onClick={onClick}>Target</button>);
    const button = screen.getByRole('button', { name: 'Target' });

    swallowNextClick();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('useReorderableList', () => {
  function Harness({
    initialItems = ['a', 'b', 'c'],
    disabled = false,
    onReorderSpy = jest.fn(),
  }: {
    initialItems?: string[];
    disabled?: boolean;
    onReorderSpy?: jest.Mock;
  }) {
    const [items, setItems] = useState(initialItems);
    const scrollRef = useRef<HTMLDivElement>(null);

    const { itemBeingDragged, committed, getItemProps } = useReorderableList({
      keys: items,
      disabled,
      scrollContainerRef: scrollRef,
      onReorder: (key, from, to) => {
        onReorderSpy(key, from, to);
        setItems((prev) => {
          const next = [...prev];
          const [moved] = next.splice(from, 1);
          next.splice(to, 0, moved);
          return next;
        });
      },
    });

    return (
      <div
        ref={scrollRef}
        data-testid="list"
        data-dragging={String(itemBeingDragged !== null)}
        data-committed={String(committed)}
      >
        {items.map((id, index) => {
          const [itemProps, handleProps] = getItemProps(id, index);
          return (
            <div
              key={id}
              data-item={id}
              data-held={String(itemBeingDragged === id)}
              {...itemProps}
            >
              <span data-handle={id} {...handleProps}>
                grip
              </span>
              <span>{id}</span>
              <button type="button" data-action={id}>
                action
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  function getOrder(): string[] {
    return Array.from(document.querySelectorAll('[data-item]')).map(
      (el) => el.getAttribute('data-item') ?? '',
    );
  }

  it('reorders items on mouse drag with live transforms and committed flag', () => {
    const onReorderSpy = jest.fn();
    render(<Harness onReorderSpy={onReorderSpy} />);

    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[data-item]'),
    );
    mockRowBoxes(items);

    fireEvent(
      items[0],
      createPointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 98,
      }),
    );

    expect(screen.getByTestId('list')).toHaveAttribute('data-dragging', 'true');
    expect(items[0]).toHaveAttribute('data-held', 'true');
    expect(items[0].style.transform).toBe('translateY(80px)');
    expect(items[1].style.transform).toBe('translateY(-40px)');
    expect(items[2].style.transform).toBe('translateY(-40px)');

    fireEvent(
      window,
      createPointerEvent('pointerup', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 98,
      }),
    );

    expect(onReorderSpy).toHaveBeenCalledWith('a', 0, 2);
    expect(getOrder()).toEqual(['b', 'c', 'a']);
    expect(screen.getByTestId('list')).toHaveAttribute(
      'data-committed',
      'true',
    );
    expect(screen.getByTestId('list')).toHaveAttribute(
      'data-dragging',
      'false',
    );
  });

  it('compensates for scroll container scrollTop changes mid-drag', () => {
    render(<Harness />);
    const list = screen.getByTestId('list');
    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[data-item]'),
    );
    mockRowBoxes(items);

    Object.defineProperty(list, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 0,
    });

    fireEvent(
      items[0],
      createPointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 18,
      }),
    );

    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 28,
      }),
    );
    expect(items[0].style.transform).toBe('translateY(10px)');

    // Pointer stays still while container scrolls down by 70px.
    (list as { scrollTop: number }).scrollTop = 70;
    fireEvent.scroll(list);

    expect(items[0].style.transform).toBe('translateY(80px)');
    fireEvent(
      window,
      createPointerEvent('pointerup', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 28,
      }),
    );
    expect(getOrder()).toEqual(['b', 'c', 'a']);
  });

  it('ignores nested button presses and touch drags outside the handle', () => {
    render(<Harness />);
    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[data-item]'),
    );
    mockRowBoxes(items);

    const actionButton =
      document.querySelector<HTMLElement>('[data-action="a"]')!;
    fireEvent(
      actionButton,
      createPointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 98,
      }),
    );
    expect(screen.getByTestId('list')).toHaveAttribute(
      'data-dragging',
      'false',
    );

    fireEvent(
      items[0],
      createPointerEvent('pointerdown', {
        pointerId: 2,
        pointerType: 'touch',
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 2,
        pointerType: 'touch',
        clientY: 98,
      }),
    );
    expect(screen.getByTestId('list')).toHaveAttribute(
      'data-dragging',
      'false',
    );

    // Touch press on a drag handle does drag.
    const handle = document.querySelector<HTMLElement>('[data-handle="a"]')!;
    fireEvent(
      handle,
      createPointerEvent('pointerdown', {
        pointerId: 3,
        pointerType: 'touch',
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 3,
        pointerType: 'touch',
        clientY: 98,
      }),
    );
    expect(screen.getByTestId('list')).toHaveAttribute('data-dragging', 'true');
    fireEvent(
      window,
      createPointerEvent('pointerup', {
        pointerId: 3,
        pointerType: 'touch',
        clientY: 98,
      }),
    );
    expect(getOrder()).toEqual(['b', 'c', 'a']);
  });

  it('cancels an active drag on Esc without committing and stops propagation', () => {
    const windowEscape = jest.fn();
    window.addEventListener('keydown', windowEscape);

    render(<Harness />);
    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[data-item]'),
    );
    mockRowBoxes(items);

    fireEvent(
      items[0],
      createPointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 98,
      }),
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent(
      window,
      createPointerEvent('pointerup', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 98,
      }),
    );

    expect(getOrder()).toEqual(['a', 'b', 'c']);
    expect(windowEscape).not.toHaveBeenCalled();

    window.removeEventListener('keydown', windowEscape);
  });

  it('does not start dragging when disabled', () => {
    render(<Harness disabled />);
    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[data-item]'),
    );
    mockRowBoxes(items);

    fireEvent(
      items[0],
      createPointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'mouse',
        clientY: 98,
      }),
    );
    expect(screen.getByTestId('list')).toHaveAttribute(
      'data-dragging',
      'false',
    );
  });
});
