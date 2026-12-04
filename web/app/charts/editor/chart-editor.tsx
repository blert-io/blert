'use client';

import { BCFResolver, BlertChartFormat } from '@blert/bcf';
import {
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

import Button from '@/components/button';
import { clamp } from '@/utils/math';

import { deriveState } from './attack-cycle';
import {
  clearCells,
  removeAction,
  removeCell,
  renameActor,
  setRowOrder,
} from './bcf-mutator';
import { CellBar } from './cell-bar';
import { ChartCanvas, ChartCanvasHandle, Rejection } from './chart-canvas';
import { FIRST_TICK, MIN_CELL_SIZE, MAX_CELL_SIZE } from './constants';
import { ContextMenu } from './context-menu';
import { DismissButton } from './dismiss-button';
import {
  currentDocument,
  displayWindow,
  rangeToRegion,
  unusedPlayerName,
} from './editor-state';
import { Hotbar } from './hotbar';
import {
  InputContext,
  Intent,
  Keypress,
  MenuTarget,
  keyIntents,
} from './input';
import { Palette } from './palette';
import { RowsPanel } from './rows-panel';
import { Toolbar } from './toolbar';
import { useChartEditor } from './use-chart-editor';

import styles from './chart-editor.module.scss';

const DEFAULT_CELL_SIZE = 30;

const DEFAULT_CHART: BlertChartFormat = {
  version: '1.0',
  name: 'Untitled chart',
  config: { totalTicks: 51, rowOrder: ['verzik', 'p1'] },
  timeline: {
    actors: [
      { type: 'npc', id: 'verzik', npcId: 8370, name: 'Verzik Vitur' },
      { type: 'player', id: 'p1', name: 'Player 1' },
    ],
    ticks: [],
  },
};

function keyTarget(target: EventTarget | null): Keypress['target'] {
  if (
    (target instanceof HTMLInputElement && target.type !== 'checkbox') ||
    target instanceof HTMLTextAreaElement
  ) {
    return 'text';
  }
  return target === document.body ? 'body' : 'control';
}

type Drawer = { open: boolean; panel: 'actions' | 'rows' };

export function ChartEditor() {
  const editor = useChartEditor(DEFAULT_CHART);
  const { dispatch, state, update } = editor;
  const [drawer, setDrawer] = useState<Drawer>({
    open: true,
    panel: 'actions',
  });
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{
    at: number;
    target: MenuTarget;
    position: { x: number; y: number };
  } | null>(null);
  const [cellSize, rawSetCellSize] = useState(DEFAULT_CELL_SIZE);

  const setCellSize = useCallback((size: SetStateAction<number>) => {
    rawSetCellSize((previous) =>
      clamp(
        typeof size === 'function' ? size(previous) : size,
        MIN_CELL_SIZE,
        MAX_CELL_SIZE,
      ),
    );
  }, []);

  const toggleDrawer = useCallback((panel: Drawer['panel']) => {
    setDrawer((current) =>
      current.open && current.panel === panel
        ? { ...current, open: false }
        : { open: true, panel },
    );
  }, []);

  const bcf = currentDocument(state);
  const resolver = useMemo(() => new BCFResolver(bcf), [bcf]);

  // Derived state is local to the renderer and not used in edits.
  const { conflicts, derivedDocument, derivedResolver } = useMemo(() => {
    const derivedDocument = structuredClone(bcf);
    derivedDocument.config.startTick = FIRST_TICK;
    const conflicts = deriveState(derivedDocument);
    return {
      conflicts,
      derivedDocument,
      derivedResolver: new BCFResolver(derivedDocument),
    };
  }, [bcf]);
  const { activeSlot, brush, focus, respectCooldowns, slots, slotsLoaded } =
    state;

  const canvasRef = useRef<ChartCanvasHandle | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [rejection, setRejection] = useState<Rejection | null>(null);

  const openMenu = useCallback(
    (target: MenuTarget, position: { x: number; y: number }) =>
      setMenu({ at: Date.now(), target, position }),
    [],
  );

  const runIntents = useCallback(
    (intents: Intent[], at: number) => {
      for (const intent of intents) {
        switch (intent.type) {
          case 'clear-cells': {
            const { range } = intent;
            update((doc) => clearCells(doc, rangeToRegion(doc, range)));
            break;
          }

          case 'open-menu':
            if (canvasRef.current !== null) {
              openMenu(intent.target, canvasRef.current.menuPosition());
            }
            break;

          case 'open-search':
            flushSync(() => setDrawer({ open: true, panel: 'actions' }));
            searchRef.current?.focus({ preventScroll: true });
            break;

          case 'reject-move':
            setRejection({
              type: 'move',
              at,
              range: intent.range,
              delta: intent.delta,
            });
            break;

          case 'reject-slot': {
            const { focus, invalid, slot } = intent;
            setRejection({ type: 'slot', at, focus, invalid, slot });
            break;
          }

          case 'remove-cell': {
            const { actorId, tick } = intent.cell;
            update((doc) => removeCell(doc, actorId, tick));
            break;
          }

          case 'rename-row':
            setDrawer({ open: true, panel: 'rows' });
            setRenaming(intent.actorId);
            break;

          case 'toggle-drawer':
            toggleDrawer(intent.panel);
            break;

          case 'zoom': {
            const { delta } = intent;
            setCellSize((size) => size + delta);
            break;
          }

          default:
            dispatch(intent);
        }
      }
    },
    [dispatch, openMenu, setCellSize, toggleDrawer, update],
  );

  const openMenuAt = useCallback(
    (target: MenuTarget, e: React.MouseEvent) => {
      const isTextField =
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement &&
          e.target.type !== 'checkbox' &&
          e.target.type !== 'range');
      if (e.defaultPrevented || isTextField) {
        return;
      }
      e.preventDefault();
      openMenu(target, { x: e.clientX, y: e.clientY });
    },
    [openMenu],
  );

  const removeFocusedAction = useCallback(
    (index: number) => {
      if (focus !== null) {
        update((doc) => removeAction(doc, focus.actorId, focus.tick, index));
      }
    },
    [focus, update],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (menu !== null) {
        if (e.key === 'Escape') {
          setMenu(null);
        }
        return;
      }

      const context: InputContext = {
        at: Date.now(),
        derivedResolver,
        resolver,
        state,
      };
      const target = keyTarget(e.target);
      const intents = keyIntents(context, {
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        key: e.key,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        target,
      });
      const altArrow =
        e.altKey && e.key.startsWith('Arrow') && target !== 'text';
      if (intents.length > 0 || altArrow) {
        e.preventDefault();
      }
      runIntents(intents, context.at);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [derivedResolver, menu, resolver, runIntents, state]);

  const focusActor = (actorId: string) => {
    const tick = focus?.tick ?? displayWindow(bcf)[0];
    dispatch({ type: 'set-focus', focus: { actorId, tick } });
  };

  return (
    <div className={styles.editor}>
      <div
        className={styles.toolbar}
        onContextMenu={(e) => openMenuAt({ type: 'toolbar' }, e)}
      >
        <Toolbar
          editor={editor}
          cellSize={cellSize}
          onCellSizeChange={setCellSize}
        >
          <Button
            aria-pressed={drawer.open && drawer.panel === 'rows'}
            icon
            onClick={() => toggleDrawer('rows')}
            toolbar
            tooltip="Rows (R)"
          >
            <i className="fa-solid fa-users" />
            <span className="sr-only">Rows</span>
          </Button>
          <Button
            aria-pressed={drawer.open && drawer.panel === 'actions'}
            icon
            onClick={() => toggleDrawer('actions')}
            toolbar
            tooltip="Actions (A)"
          >
            <i className="fa-solid fa-table-cells" />
            <span className="sr-only">Actions</span>
          </Button>
        </Toolbar>
      </div>
      <div
        className={styles.cellBar}
        onContextMenu={(e) =>
          openMenuAt(
            focus === null
              ? { type: 'cell-bar' }
              : {
                  type: 'cells',
                  range: { start: focus, end: focus },
                  actorId: focus.actorId,
                },
            e,
          )
        }
      >
        <CellBar
          conflicts={conflicts}
          focus={focus}
          onActionContextMenu={(index, e) => {
            if (focus !== null) {
              openMenuAt({ type: 'cell-action', cell: focus, index }, e);
            }
          }}
          onRemoveAction={removeFocusedAction}
          resolver={resolver}
        />
      </div>
      <ChartCanvas
        cellSize={cellSize}
        chart={derivedDocument}
        conflicts={conflicts}
        editor={editor}
        onOpenMenu={openMenu}
        ref={canvasRef}
        rejection={rejection}
      />
      <aside
        className={
          drawer.open ? `${styles.drawer} ${styles.open}` : styles.drawer
        }
        inert={!drawer.open}
        onContextMenu={(e) =>
          openMenuAt({ type: 'drawer', panel: drawer.panel }, e)
        }
      >
        <div className={styles.drawerHeader}>
          <span className={styles.drawerTitle}>
            {drawer.panel === 'rows' ? 'Rows' : 'Actions'}
          </span>
          <DismissButton
            label="Close"
            onClick={() =>
              setDrawer((current) => ({ ...current, open: false }))
            }
          />
        </div>
        {drawer.panel === 'rows' ? (
          <RowsPanel
            bcf={bcf}
            focusedActorId={focus?.actorId ?? null}
            onAddPlayer={() =>
              dispatch({
                type: 'add-actor',
                actor: { type: 'player', name: unusedPlayerName(bcf) },
                at: Date.now(),
              })
            }
            onDuplicateActor={(actor) =>
              dispatch({
                type: 'duplicate-actor',
                actorId: actor.id,
                at: Date.now(),
              })
            }
            onFocusActor={focusActor}
            onRemoveActor={(actorId) =>
              dispatch({ type: 'remove-actor', actorId, at: Date.now() })
            }
            onRenameActor={(actorId, name) => {
              setRenaming(null);
              update((doc) => renameActor(doc, actorId, name));
            }}
            onRenamingChange={setRenaming}
            onReorderRows={(rowOrder) =>
              update((doc) => setRowOrder(doc, rowOrder))
            }
            onRowContextMenu={(actorId, e) => {
              focusActor(actorId);
              openMenuAt({ type: 'row', actorId }, e);
            }}
            renamingActorId={renaming}
          />
        ) : (
          <Palette
            brush={brush}
            onActionContextMenu={(action, e) =>
              openMenuAt({ type: 'palette-action', action }, e)
            }
            onAddToHotbar={(action) =>
              dispatch({ type: 'add-to-hotbar', action })
            }
            onSelect={(action) =>
              dispatch({ type: 'set-brush', brush: action })
            }
            searchRef={searchRef}
          />
        )}
      </aside>
      <div
        className={styles.hotbar}
        onContextMenu={(e) => openMenuAt({ type: 'hotbar' }, e)}
      >
        <Hotbar
          activeSlot={activeSlot}
          brush={brush}
          disabled={!slotsLoaded}
          onClearBrush={() => dispatch({ type: 'set-brush', brush: null })}
          onRespectCooldownsChange={(respectCooldowns) =>
            dispatch({ type: 'set-respect-cooldowns', respectCooldowns })
          }
          onSelectSlot={(slot) => {
            if (slots[slot] === null && brush !== null) {
              dispatch({ type: 'set-slot', slot, action: brush });
            }
            dispatch({ type: 'select-slot', slot });
          }}
          onSetSlot={(slot, action) =>
            dispatch({ type: 'set-slot', slot, action })
          }
          onSlotContextMenu={(slot, e) => openMenuAt({ type: 'slot', slot }, e)}
          onSwapSlots={(from, to) => dispatch({ type: 'swap-slots', from, to })}
          pulse={
            rejection?.type === 'slot' && !rejection.invalid ? rejection : null
          }
          respectCooldowns={respectCooldowns}
          slots={slots}
        />
      </div>
      {menu !== null && (
        <ContextMenu
          key={menu.at}
          onClose={() => setMenu(null)}
          onRun={runIntents}
          position={menu.position}
          state={state}
          target={menu.target}
        />
      )}
    </div>
  );
}
