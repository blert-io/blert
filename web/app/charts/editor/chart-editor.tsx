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
import { CellBar } from './cell-bar';
import { ChartCanvas, ChartCanvasHandle, Rejection } from './chart-canvas';
import { FIRST_TICK, MIN_CELL_SIZE, MAX_CELL_SIZE } from './constants';
import { ContextMenu } from './context-menu';
import { DismissButton } from './dismiss-button';
import { EditorControls, EditorControlsContext } from './editor-controls';
import {
  currentDocument,
  currentSpecSettings,
  displayWindow,
  unusedPlayerName,
} from './editor-state';
import { Hotbar } from './hotbar';
import {
  InputContext,
  Intent,
  Keypress,
  MenuTarget,
  NpcTemplateTarget,
  keyIntents,
  npcTemplateAction,
} from './input';
import { NpcTemplate, VERZIK_P1, evaluateNpcTemplate } from './npcs';
import { Palette } from './palette';
import { RowsPanel } from './rows-panel';
import { Toolbar } from './toolbar';
import { useChartEditor } from './use-chart-editor';

import styles from './chart-editor.module.scss';

const DEFAULT_CELL_SIZE = 30;

const DEFAULT_CHART: BlertChartFormat = {
  version: '1.0',
  name: 'Untitled chart',
  config: { totalTicks: 51, rowOrder: ['npc1', 'p1'] },
  timeline: {
    actors: [
      { type: 'npc', id: 'npc1', npcId: 8370, name: 'Verzik' },
      { type: 'player', id: 'p1', name: 'Player 1' },
    ],
    ticks: evaluateNpcTemplate(VERZIK_P1, {}, 51).cells.map(
      ({ tickOffset, cell }) => ({
        tick: tickOffset,
        cells: [{ actorId: 'npc1', ...cell }],
      }),
    ),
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

type Drawer = {
  open: boolean;
  panel: 'actions' | 'rows';
  specSettingsOpen: boolean;
};

export function ChartEditor() {
  const editor = useChartEditor(DEFAULT_CHART);
  const { dispatch, state } = editor;
  const [drawer, setDrawer] = useState<Drawer>({
    open: true,
    panel: 'actions',
    specSettingsOpen: true,
  });
  const [renaming, setRenaming] = useState<string | null>(null);
  const [shortcutsEnabled, enableShortcuts] = useState(true);
  const [npcTemplateForm, setNpcTemplateForm] = useState<{
    at: number;
    template: NpcTemplate;
    target: NpcTemplateTarget;
  } | null>(null);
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
        : { ...current, open: true, panel },
    );
  }, []);

  const bcf = currentDocument(state);
  const specSettings = currentSpecSettings(state);
  const resolver = useMemo(() => new BCFResolver(bcf), [bcf]);

  // Derived state is local to the renderer and not used in edits.
  const { derivedDocument, derivedResolver, warnings } = useMemo(() => {
    const derivedDocument = structuredClone(bcf);
    derivedDocument.config.startTick = FIRST_TICK;
    const warnings = deriveState(derivedDocument, specSettings);
    return {
      derivedDocument,
      derivedResolver: new BCFResolver(derivedDocument),
      warnings,
    };
  }, [bcf, specSettings]);
  const { activeSlot, brush, focus, respectCooldowns, slots, slotsLoaded } =
    state;

  const canvasRef = useRef<ChartCanvasHandle | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [rejection, setRejection] = useState<Rejection | null>(null);

  const runIntents = useCallback(
    (intents: Intent[]) => {
      const at = Date.now();
      for (const intent of intents) {
        switch (intent.type) {
          case 'open-menu':
            if (canvasRef.current !== null) {
              setMenu({
                at,
                target: intent.target,
                position: canvasRef.current.menuPosition(),
              });
            }
            break;

          case 'open-npc-template':
            setDrawer((current) => ({ ...current, open: true, panel: 'rows' }));
            setNpcTemplateForm({
              at,
              template: intent.template,
              target: intent.target,
            });
            break;

          case 'open-search':
            flushSync(() =>
              setDrawer((current) => ({
                ...current,
                open: true,
                panel: 'actions',
              })),
            );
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

          case 'rename-row':
            setDrawer((current) => ({ ...current, open: true, panel: 'rows' }));
            setRenaming(intent.actorId);
            break;

          case 'set-spec-settings-open':
            setDrawer((current) =>
              intent.open
                ? { open: true, panel: 'rows', specSettingsOpen: true }
                : { ...current, specSettingsOpen: false },
            );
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
    [dispatch, setCellSize, toggleDrawer],
  );

  const openMenu = useCallback(
    (target: MenuTarget, e: MouseEvent | React.MouseEvent) => {
      const isTextField =
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement &&
          e.target.type !== 'checkbox' &&
          e.target.type !== 'range');
      if (e.defaultPrevented || isTextField) {
        return;
      }
      e.preventDefault();
      setMenu({
        at: Date.now(),
        target,
        position: { x: e.clientX, y: e.clientY },
      });
    },
    [],
  );

  const controls = useMemo<EditorControls>(
    () => ({ enableShortcuts, openMenu, runIntents }),
    [openMenu, runIntents],
  );

  const removeFocusedAction = useCallback(
    (index: number) => {
      if (focus !== null) {
        dispatch({ type: 'remove-action', cell: focus, index, at: Date.now() });
      }
    },
    [dispatch, focus],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shortcutsEnabled) {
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
      runIntents(intents);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [derivedResolver, resolver, runIntents, shortcutsEnabled, state]);

  useEffect(() => {
    const target = npcTemplateForm?.target;
    if (
      target?.type === 'existing' &&
      !bcf.timeline.actors.some((actor) => actor.id === target.actorId)
    ) {
      setNpcTemplateForm(null);
    }
  }, [bcf, npcTemplateForm]);

  const focusActor = (actorId: string) => {
    const tick = focus?.tick ?? displayWindow(bcf)[0];
    dispatch({ type: 'set-focus', focus: { actorId, tick } });
  };

  return (
    <EditorControlsContext.Provider value={controls}>
      <div className={styles.editor}>
        <div
          className={styles.toolbar}
          onContextMenu={(e) => openMenu({ type: 'toolbar' }, e)}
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
            openMenu(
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
            focus={focus}
            onRemoveAction={removeFocusedAction}
            resolver={derivedResolver}
            warnings={warnings}
          />
        </div>
        <ChartCanvas
          cellSize={cellSize}
          chart={derivedDocument}
          editor={editor}
          ref={canvasRef}
          rejection={rejection}
          warnings={warnings}
        />
        <aside
          className={
            drawer.open ? `${styles.drawer} ${styles.open}` : styles.drawer
          }
          inert={!drawer.open}
          onContextMenu={(e) =>
            openMenu({ type: 'drawer', panel: drawer.panel }, e)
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
              npcTemplateForm={npcTemplateForm}
              onAddPlayer={() =>
                dispatch({
                  type: 'add-actor',
                  actor: { type: 'player', name: unusedPlayerName(bcf) },
                  at: Date.now(),
                })
              }
              onApplyNpcTemplate={(template, target, params) => {
                setNpcTemplateForm(null);
                dispatch(
                  npcTemplateAction(bcf, template, target, params, Date.now()),
                );
              }}
              onCloseNpcTemplateForm={() => setNpcTemplateForm(null)}
              onDuplicateActor={(actor) =>
                dispatch({
                  type: 'duplicate-actor',
                  actorId: actor.id,
                  at: Date.now(),
                })
              }
              onFocusActor={focusActor}
              onMoveRow={(actorId, rows) =>
                dispatch({ type: 'move-row', actorId, rows, at: Date.now() })
              }
              onRemoveActor={(actorId) =>
                dispatch({ type: 'remove-actor', actorId, at: Date.now() })
              }
              onRenameActor={(actorId, name) => {
                setRenaming(null);
                dispatch({
                  type: 'rename-actor',
                  actorId,
                  name,
                  at: Date.now(),
                });
              }}
              onRenamingChange={setRenaming}
              renamingActorId={renaming}
              specSettings={specSettings}
              specSettingsOpen={drawer.specSettingsOpen}
            />
          ) : (
            <Palette
              brush={brush}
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
          onContextMenu={(e) => openMenu({ type: 'hotbar' }, e)}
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
            onSwapSlots={(from, to) =>
              dispatch({ type: 'swap-slots', from, to })
            }
            pulse={
              rejection?.type === 'slot' && !rejection.invalid
                ? rejection
                : null
            }
            respectCooldowns={respectCooldowns}
            slots={slots}
          />
        </div>
        {menu !== null && (
          <ContextMenu
            key={menu.at}
            onClose={() => setMenu(null)}
            position={menu.position}
            state={state}
            target={menu.target}
          />
        )}
      </div>
    </EditorControlsContext.Provider>
  );
}
