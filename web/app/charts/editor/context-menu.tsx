'use client';

import { BCFAction } from '@blert/bcf';
import { useEffect, useMemo } from 'react';

import Menu, { MENU_DIVIDER, MenuItem } from '@/components/menu';
import { useIsApple } from '@/display';

import { actionName } from './action-registry';
import { MAX_TICKS } from './constants';
import { EditorControls, useEditorControls } from './editor-controls';
import {
  CellCoord,
  CellRange,
  EditorState,
  currentDocument,
  currentSpecSettings,
  displayWindow,
  hasCells,
  partyFull,
  rangeToRegion,
  rowRange,
  tickRange,
  unusedPlayerName,
} from './editor-state';
import { Intent, MenuTarget, npcTemplateIntents } from './input';
import { TEMPLATES, npcTemplate } from './npcs';
import { DEFAULT_PLAYER_SETTINGS } from './spec-energy';

type ContextMenuProps = {
  onClose: () => void;
  position: { x: number; y: number };
  state: EditorState;
  target: MenuTarget;
};

export function ContextMenu({
  onClose,
  position,
  state,
  target,
}: ContextMenuProps) {
  const controls = useEditorControls();
  const isApple = useIsApple();

  useEffect(() => {
    controls.enableShortcuts(false);
    return () => controls.enableShortcuts(true);
  }, [controls]);

  const items = useMemo(
    () => menuItems(state, target, isApple, controls.runIntents),
    [controls, isApple, state, target],
  );
  return <Menu items={items} onClose={onClose} open position={position} />;
}

function menuItems(
  state: EditorState,
  target: MenuTarget,
  isApple: boolean,
  runIntents: EditorControls['runIntents'],
): MenuItem[] {
  const modifier = isApple ? '⌘' : 'Ctrl+';
  const bcf = currentDocument(state);
  const rowOrder = bcf.config.rowOrder ?? [];
  const [firstTick, lastTick] = displayWindow(bcf);

  const menuItem = (
    label: string,
    intents: ((at: number) => Intent[]) | null,
    shortcut?: string,
  ): MenuItem => {
    if (intents === null) {
      return { label, secondary: shortcut };
    }
    return {
      label,
      secondary: shortcut,
      customAction: () => runIntents(intents(Date.now())),
    };
  };

  const actorName = (actorId: string) =>
    bcf.timeline.actors.find((a) => a.id === actorId)?.name ?? actorId;

  const clipboardItems = (range: CellRange, anchor: CellCoord): MenuItem[] => [
    menuItem(
      'Cut',
      hasCells(bcf, range)
        ? (at) => [
            { type: 'copy', range },
            { type: 'clear-cells', range, at },
          ]
        : null,
      `${modifier}X`,
    ),
    menuItem('Copy', () => [{ type: 'copy', range }], `${modifier}C`),
    menuItem(
      'Paste',
      state.clipboard === null ? null : (at) => [{ type: 'paste', anchor, at }],
      `${modifier}V`,
    ),
  ];

  const deleteItem = (range: CellRange) =>
    menuItem(
      'Delete',
      hasCells(bcf, range)
        ? (at) => [{ type: 'clear-cells', range, at }]
        : null,
      isApple ? '⌫' : 'Del',
    );

  const tickItems = (startTick: number, endTick: number): MenuItem[] => {
    const count = endTick - startTick + 1;
    const ticks = count === 1 ? 'tick' : `${count} ticks`;
    const displayed = lastTick - firstTick + 1;
    const insertable = displayed + count <= MAX_TICKS;
    return [
      menuItem(
        `Insert ${ticks} before`,
        insertable
          ? (at) => [{ type: 'insert-ticks', atTick: startTick, count, at }]
          : null,
      ),
      menuItem(
        `Insert ${ticks} after`,
        insertable
          ? (at) => [{ type: 'insert-ticks', atTick: endTick + 1, count, at }]
          : null,
      ),
      menuItem(
        `Delete ${ticks}`,
        count < displayed
          ? (at) => [{ type: 'remove-ticks', fromTick: startTick, count, at }]
          : null,
      ),
    ];
  };

  const rowItems = (actorId: string): MenuItem[] => {
    const row = rowOrder.indexOf(actorId);
    const range = rowRange(bcf, actorId, actorId);
    const actor = bcf.timeline.actors.find((a) => a.id === actorId);
    const template = actor?.type === 'npc' ? npcTemplate(actor.npcId) : null;
    return [
      menuItem('Rename', () => [{ type: 'rename-row', actorId }], 'F2'),
      menuItem('Select row', () => [
        { type: 'set-selection', selection: range },
      ]),
      menuItem(
        'Duplicate row',
        actor?.type === 'player' && partyFull(bcf)
          ? null
          : (at) => [{ type: 'duplicate-actor', actorId, at }],
      ),
      menuItem(
        'Move up',
        row > 0 ? (at) => [{ type: 'move-row', actorId, rows: -1, at }] : null,
      ),
      menuItem(
        'Move down',
        row < rowOrder.length - 1
          ? (at) => [{ type: 'move-row', actorId, rows: 1, at }]
          : null,
      ),
      ...(actor?.type === 'npc'
        ? [
            {
              label: 'Change NPC',
              subMenu: TEMPLATES.map((choice) => ({
                ...menuItem(choice.label, (at) =>
                  npcTemplateIntents(
                    bcf,
                    choice,
                    { type: 'existing', actorId },
                    at,
                  ),
                ),
                checked: choice === template,
              })),
            },
          ]
        : []),
      ...(template === null
        ? []
        : [
            menuItem('Reset attack cycle', (at) =>
              npcTemplateIntents(
                bcf,
                template,
                { type: 'existing', actorId },
                at,
              ),
            ),
          ]),
      menuItem(
        'Clear row',
        hasCells(bcf, range)
          ? (at) => [{ type: 'clear-cells', range, at }]
          : null,
      ),
      menuItem(
        'Delete row',
        rowOrder.length > 1
          ? (at) => [{ type: 'remove-actor', actorId, at }]
          : null,
      ),
    ];
  };

  const specSettingsItems = (actorId: string): MenuItem[] => {
    const settings =
      currentSpecSettings(state).playerOverrides.get(actorId) ??
      DEFAULT_PLAYER_SETTINGS;
    return [
      {
        ...menuItem('Lightbearer', (at) => [
          {
            type: 'set-player-spec-settings',
            actorId,
            settings: { ...settings, lightbearer: !settings.lightbearer },
            at,
          },
        ]),
        checked: settings.lightbearer,
      },
      menuItem('Spec settings…', () => [
        { type: 'set-spec-settings-open', open: true },
      ]),
    ];
  };

  const actionItems = (action: BCFAction): MenuItem[] => [
    menuItem('Use as brush', () => [{ type: 'set-brush', brush: action }]),
    menuItem(
      'Add to hotbar',
      state.slotsLoaded ? () => [{ type: 'add-to-hotbar', action }] : null,
    ),
  ];

  const addPlayerItem = menuItem(
    'Add player',
    partyFull(bcf)
      ? null
      : (at) => [
          {
            type: 'add-actor',
            actor: { type: 'player', name: unusedPlayerName(bcf) },
            at,
          },
        ],
  );

  const addNpcItem: MenuItem = {
    label: 'Add NPC',
    subMenu: TEMPLATES.map((template) =>
      menuItem(template.label, (at) =>
        npcTemplateIntents(bcf, template, { type: 'new' }, at),
      ),
    ),
  };

  const zoomItems: MenuItem[] = [
    menuItem('Zoom in', () => [{ type: 'zoom', delta: 2 }], `${modifier}=`),
    menuItem('Zoom out', () => [{ type: 'zoom', delta: -2 }], `${modifier}-`),
  ];

  let sections: MenuItem[][];
  switch (target.type) {
    case 'cells': {
      const { actorId, range } = target;
      const { actorIds, endTick, startTick } = rangeToRegion(bcf, range);
      const ticks = endTick - startTick + 1;
      const header =
        actorIds.length === 1 && ticks === 1
          ? `${actorName(actorIds[0])} · tick ${startTick}`
          : `${actorIds.length} ${actorIds.length === 1 ? 'row' : 'rows'} × ${ticks} ${ticks === 1 ? 'tick' : 'ticks'}`;
      sections = [
        [{ label: header }],
        [
          ...clipboardItems(range, { actorId: actorIds[0], tick: startTick }),
          deleteItem(range),
        ],
        tickItems(startTick, endTick),
        rowItems(actorId),
      ];
      break;
    }

    case 'ticks': {
      const { endTick, startTick } = target;
      const header =
        startTick === endTick
          ? `Tick ${startTick}`
          : `Ticks ${startTick}–${endTick}`;
      const ticks = tickRange(bcf, startTick, endTick);
      sections = [
        [{ label: header }],
        tickItems(startTick, endTick),
        [...clipboardItems(ticks, ticks.start), deleteItem(ticks)],
      ];
      break;
    }

    case 'chart': {
      const { clipboard, focus } = state;
      const all = tickRange(bcf, firstTick, lastTick);
      sections = [
        [
          menuItem(
            'Paste',
            clipboard === null || focus === null
              ? null
              : (at) => [{ type: 'paste', anchor: focus, at }],
            `${modifier}V`,
          ),
          menuItem(
            'Select all',
            () => [{ type: 'set-selection', selection: all }],
            `${modifier}A`,
          ),
          addPlayerItem,
          addNpcItem,
        ],
        zoomItems,
      ];
      break;
    }

    case 'toolbar':
      sections = [
        [
          menuItem(
            'Rows panel',
            () => [{ type: 'toggle-drawer', panel: 'rows' }],
            'R',
          ),
          menuItem(
            'Actions panel',
            () => [{ type: 'toggle-drawer', panel: 'actions' }],
            'A',
          ),
        ],
        zoomItems,
      ];
      break;

    case 'cell-bar':
      sections = [];
      break;

    case 'cell-action': {
      const { cell, index } = target;
      const action = bcf.timeline.ticks
        .find((t) => t.tick === cell.tick)
        ?.cells.find((c) => c.actorId === cell.actorId)?.actions?.[index];
      if (action === undefined) {
        sections = [];
        break;
      }
      sections = [
        [{ label: actionName(action) }],
        [
          menuItem('Remove', (at) => [
            { type: 'remove-action', cell, index, at },
          ]),
          ...actionItems(action),
        ],
      ];
      break;
    }

    case 'drawer': {
      const { panel } = target;
      const closeItem = menuItem(
        'Close panel',
        () => [{ type: 'toggle-drawer', panel }],
        panel === 'rows' ? 'R' : 'A',
      );
      sections =
        panel === 'rows'
          ? [
              [
                addPlayerItem,
                addNpcItem,
                menuItem('Reset row order', (at) => [
                  { type: 'reset-row-order', at },
                ]),
              ],
              [closeItem],
            ]
          : [
              [
                menuItem(
                  'Search actions',
                  () => [{ type: 'open-search' }],
                  '/',
                ),
              ],
              [closeItem],
            ];
      break;
    }

    case 'row': {
      const { actorId } = target;
      const range = rowRange(bcf, actorId, actorId);
      const isPlayer = bcf.timeline.actors.some(
        (actor) => actor.id === actorId && actor.type === 'player',
      );
      sections = [
        [{ label: actorName(actorId) }],
        rowItems(actorId),
        ...(isPlayer ? [specSettingsItems(actorId)] : []),
        // The clipboard shortcuts don't act on the whole row.
        clipboardItems(range, range.start).map((item) => ({
          ...item,
          secondary: undefined,
        })),
      ];
      break;
    }

    case 'hotbar': {
      const { brush, respectCooldowns } = state;
      sections = [
        [
          menuItem(
            'Clear brush',
            brush === null ? null : () => [{ type: 'set-brush', brush: null }],
            'Esc',
          ),
          {
            ...menuItem('Respect cooldowns', () => [
              {
                type: 'set-respect-cooldowns',
                respectCooldowns: !respectCooldowns,
              },
            ]),
            checked: respectCooldowns,
          },
        ],
      ];
      break;
    }

    case 'slot': {
      const { slot } = target;
      const { brush, slots, slotsLoaded } = state;
      const action = slots[slot];
      const header = `Slot ${slot + 1} · ${action === null ? 'empty' : actionName(action)}`;
      sections = [
        [{ label: header }],
        [
          menuItem(
            'Use as brush',
            action === null ? null : () => [{ type: 'select-slot', slot }],
          ),
          menuItem(
            'Bind brush',
            brush !== null && slotsLoaded
              ? () => [{ type: 'set-slot', slot, action: brush }]
              : null,
          ),
          menuItem(
            'Clear slot',
            action === null
              ? null
              : () => [{ type: 'set-slot', slot, action: null }],
          ),
        ],
      ];
      break;
    }

    case 'palette-action': {
      const { action } = target;
      sections = [[{ label: actionName(action) }], actionItems(action)];
      break;
    }
  }

  const commonItems = [
    menuItem(
      'Undo',
      state.position > 0 ? () => [{ type: 'undo' }] : null,
      `${modifier}Z`,
    ),
    menuItem(
      'Redo',
      state.position < state.history.length - 1
        ? () => [{ type: 'redo' }]
        : null,
      isApple ? '⌘⇧Z' : 'Ctrl+Y',
    ),
  ];

  return [...sections, commonItems].flatMap((section, i) =>
    i === 0 ? section : [MENU_DIVIDER, ...section],
  );
}
