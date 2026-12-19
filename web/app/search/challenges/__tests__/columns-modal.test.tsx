/**
 * @jest-environment jsdom
 */
import { ChallengeType } from '@blert/common';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import { Display, DisplayContext } from '@/display';

import {
  COLUMN_GROUPS,
  ColumnMeta,
  ColumnsModal,
  DEFAULT_PRESET,
  columnsEqual,
  findMatchingPreset,
} from '../columns-modal';
import {
  Column,
  DEFAULT_SELECTED_COLUMNS,
  PresetColumns,
  SelectedColumn,
} from '../types';

const TEST_COLUMN_META: Record<Column, ColumnMeta> = Object.values(
  Column,
).reduce(
  (acc, col) => {
    acc[col] = {
      name: col === Column.UUID ? '' : col,
      fullName: col === Column.UUID ? undefined : formatColumnLabel(col),
    };
    return acc;
  },
  {} as Record<Column, ColumnMeta>,
);

function formatColumnLabel(col: Column): string {
  switch (col) {
    case Column.DATE:
      return 'Date';
    case Column.TYPE:
      return 'Type';
    case Column.STATUS:
      return 'Status';
    case Column.SCALE:
      return 'Scale';
    case Column.PARTY:
      return 'Party';
    case Column.CHALLENGE_TIME:
      return 'Challenge Time';
    case Column.OVERALL_TIME:
      return 'Overall Time';
    case Column.TOTAL_DEATHS:
      return 'Total Deaths';
    case Column.TOB_MAIDEN_ROOM:
      return 'Maiden';
    case Column.TOB_BLOAT_ROOM:
      return 'Bloat';
    case Column.TOB_BLOAT_DOWN_COUNT:
      return 'Bloat down count';
    case Column.MOKHAIOTL_DELVE_1:
      return 'Delve 1';
    default:
      return col
        .toLowerCase()
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
  }
}

type HarnessOptions = {
  initialColumns?: SelectedColumn[];
  initialPresets?: PresetColumns[];
  activeChallengeType?: ChallengeType | null;
  display?: Display;
  onApply?: jest.Mock;
  onClose?: jest.Mock;
  onPresetsChange?: jest.Mock;
};

function renderModal(options: HarnessOptions = {}) {
  const onApply = options.onApply ?? jest.fn();
  const onClose = options.onClose ?? jest.fn();
  const onPresetsChange = options.onPresetsChange ?? jest.fn();
  const display = options.display ?? Display.FULL;

  function Harness() {
    const [selectedColumns, setSelectedColumns] = useState<SelectedColumn[]>(
      options.initialColumns ?? DEFAULT_SELECTED_COLUMNS,
    );
    const [presets, setPresets] = useState<PresetColumns[]>(
      options.initialPresets ?? [],
    );

    return (
      <DisplayContext.Provider value={display}>
        <ColumnsModal
          open
          close={onClose}
          selectedColumns={selectedColumns}
          setAllColumns={(cols) => {
            setSelectedColumns(cols);
            onApply(cols);
          }}
          presets={presets}
          setPresets={(next) => {
            setPresets(next);
            onPresetsChange(next);
          }}
          columnMeta={TEST_COLUMN_META}
          activeChallengeType={options.activeChallengeType ?? null}
        />
      </DisplayContext.Provider>
    );
  }

  const result = render(<Harness />);
  return { ...result, onApply, onClose, onPresetsChange };
}

function getActiveColumnNames(): string[] {
  const items = document.querySelectorAll('[data-column-item]');
  return Array.from(items).map(
    (el) => el.getAttribute('data-column-item') ?? '',
  );
}

describe('COLUMN_GROUPS', () => {
  it('lists every column except the ID in exactly one group', () => {
    const groupedColumns = COLUMN_GROUPS.flatMap((group) => group.columns);
    const selectableColumns = Object.values(Column).filter(
      (column) => column !== Column.UUID,
    );
    expect(groupedColumns.sort()).toEqual(selectableColumns.sort());
  });
});

describe('columnsEqual', () => {
  it('compares column lists by their column values', () => {
    const a: SelectedColumn[] = [
      { column: Column.DATE },
      { column: Column.TYPE },
    ];
    const b: SelectedColumn[] = [
      { column: Column.DATE },
      { column: Column.TYPE },
    ];
    const c: SelectedColumn[] = [
      { column: Column.TYPE },
      { column: Column.DATE },
    ];

    expect(columnsEqual(a, b)).toBe(true);
    expect(columnsEqual(a, c)).toBe(false);
    expect(columnsEqual(a, [{ column: Column.DATE }])).toBe(false);
  });
});

describe('findMatchingPreset', () => {
  it('finds default and custom presets', () => {
    const custom: PresetColumns = {
      id: 3,
      name: 'Maiden',
      columns: [{ column: Column.DATE }, { column: Column.TOB_MAIDEN_ROOM }],
    };

    expect(findMatchingPreset(DEFAULT_SELECTED_COLUMNS, [custom])).toBe(
      DEFAULT_PRESET,
    );
    expect(
      findMatchingPreset(
        [{ column: Column.DATE }, { column: Column.TOB_MAIDEN_ROOM }],
        [custom],
      ),
    ).toBe(custom);
    expect(
      findMatchingPreset([{ column: Column.TOB_BLOAT_ROOM }], [custom]),
    ).toBeNull();
  });
});

describe('ColumnsModal', () => {
  let portalRoot: HTMLDivElement;

  beforeEach(() => {
    portalRoot = document.createElement('div');
    portalRoot.id = 'portal-root';
    document.body.appendChild(portalRoot);
  });

  afterEach(() => {
    portalRoot.remove();
  });

  it('toggles columns in place via checkboxes and applies on Apply', () => {
    const { onApply, onClose } = renderModal({
      initialColumns: [{ column: Column.DATE }, { column: Column.TYPE }],
    });

    const maidenCheckbox = screen.getByRole('checkbox', { name: 'Maiden' });
    expect(maidenCheckbox).not.toBeChecked();

    fireEvent.click(maidenCheckbox);
    expect(maidenCheckbox).toBeChecked();
    expect(getActiveColumnNames()).toEqual([
      Column.DATE,
      Column.TYPE,
      Column.TOB_MAIDEN_ROOM,
    ]);
    expect(onApply).not.toHaveBeenCalled();

    // Unchecking removes from visible columns while keeping it in the catalog.
    fireEvent.click(maidenCheckbox);
    expect(maidenCheckbox).not.toBeChecked();
    expect(getActiveColumnNames()).toEqual([Column.DATE, Column.TYPE]);

    // Re-check and apply to add the column back.
    fireEvent.click(maidenCheckbox);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(onApply).toHaveBeenCalledWith([
      { column: Column.DATE },
      { column: Column.TYPE },
      { column: Column.TOB_MAIDEN_ROOM },
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('defaults category by activeChallengeType, but searches across all groups', () => {
    renderModal({
      initialColumns: [{ column: Column.DATE }],
      activeChallengeType: ChallengeType.MOKHAIOTL,
    });

    expect(
      screen.getByRole('button', { name: 'Mokhaiotl', pressed: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Delve 1' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: 'Maiden' }),
    ).not.toBeInTheDocument();

    // Typing a search query finds columns in other categories too.
    const searchInput = screen.getByRole('textbox', { name: 'Search columns' });
    fireEvent.change(searchInput, { target: { value: 'Bloat down' } });
    expect(
      screen.getByRole('checkbox', { name: 'Bloat down count' }),
    ).toBeInTheDocument();

    // Searching with no matches renders an empty state with a clear button.
    fireEvent.change(searchInput, { target: { value: 'scurrius' } });
    expect(screen.getByText(/No columns match/)).toBeInTheDocument();
    const emptyStateClear = screen
      .getByText(/No columns match/)
      .closest('div')!
      .querySelector('button')!;
    fireEvent.click(emptyStateClear);
    expect(searchInput).toHaveValue('');
    expect(
      screen.getByRole('checkbox', { name: 'Delve 1' }),
    ).toBeInTheDocument();
  });

  it('allows selecting and clearing all columns in a group', () => {
    renderModal({
      initialColumns: [{ column: Column.DATE }],
      activeChallengeType: ChallengeType.TOB,
    });

    const tobStatsSection = screen.getByRole('region', { name: 'ToB Stats' });
    fireEvent.click(
      within(tobStatsSection).getByRole('button', { name: 'Select all' }),
    );

    const tobStatsGroup = COLUMN_GROUPS.find((g) => g.id === 'tob-stats')!;
    expect(getActiveColumnNames()).toEqual([
      Column.DATE,
      ...tobStatsGroup.columns,
    ]);

    fireEvent.click(
      within(tobStatsSection).getByRole('button', { name: 'Clear' }),
    );
    expect(getActiveColumnNames()).toEqual([Column.DATE]);
  });

  it('reorders and removes columns via buttons and preserves keyboard focus', () => {
    renderModal({
      initialColumns: [
        { column: Column.DATE },
        { column: Column.TYPE },
        { column: Column.STATUS },
      ],
    });

    const moveDateUp = screen.getByRole('button', { name: 'Move Date up' });
    const moveStatusDown = screen.getByRole('button', {
      name: 'Move Status down',
    });
    expect(moveDateUp).toBeDisabled();
    expect(moveStatusDown).toBeDisabled();

    const moveTypeUp = screen.getByRole('button', { name: 'Move Type up' });
    moveTypeUp.focus();
    fireEvent.click(moveTypeUp);

    expect(getActiveColumnNames()).toEqual([
      Column.TYPE,
      Column.DATE,
      Column.STATUS,
    ]);
    // TYPE reached index 0 (Move up disabled), so focus jumps to move down.
    expect(
      screen.getByRole('button', { name: 'Move Type down' }),
    ).toHaveFocus();

    // Move TYPE back down to return the list to its original order, disabling
    // the apply button as nothing has changed.
    fireEvent.click(screen.getByRole('button', { name: 'Move Type down' }));
    expect(getActiveColumnNames()).toEqual([
      Column.DATE,
      Column.TYPE,
      Column.STATUS,
    ]);
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();

    // Remove TYPE; focus moves to next row's remove button.
    fireEvent.click(screen.getByRole('button', { name: 'Remove Type' }));
    expect(getActiveColumnNames()).toEqual([Column.DATE, Column.STATUS]);
    expect(screen.getByRole('button', { name: 'Remove Status' })).toHaveFocus();
  });

  it('loads a preset into the draft without immediately applying it', () => {
    const tobPreset: PresetColumns = {
      id: 1,
      name: 'ToB',
      columns: [
        { column: Column.DATE },
        { column: Column.TOB_MAIDEN_ROOM },
        { column: Column.TOB_BLOAT_ROOM },
      ],
    };

    const { onApply } = renderModal({
      initialColumns: [{ column: Column.DATE }],
      initialPresets: [tobPreset],
    });

    const select = screen.getByRole('combobox', { name: 'Preset' });
    fireEvent.change(select, { target: { value: '1' } });

    expect(getActiveColumnNames()).toEqual([
      Column.DATE,
      Column.TOB_MAIDEN_ROOM,
      Column.TOB_BLOAT_ROOM,
    ]);
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith(tobPreset.columns);
  });

  it('saves, updates, renames, and deletes presets', () => {
    const existingPresets: PresetColumns[] = [
      { id: 2, name: 'Old', columns: [{ column: Column.DATE }] },
      { id: 5, name: 'Keep', columns: [{ column: Column.TYPE }] },
    ];
    const { onPresetsChange } = renderModal({
      initialColumns: [{ column: Column.DATE }, { column: Column.TYPE }],
      initialPresets: existingPresets,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save as…' }));
    const nameInput = screen.getByPlaceholderText('Preset name…');
    fireEvent.change(nameInput, { target: { value: '  My Splits  ' } });

    // Submit should not trigger the native form submission.
    const form = nameInput.closest('form')!;
    const submitEvent = new Event('submit', {
      bubbles: true,
      cancelable: true,
    });
    fireEvent(form, submitEvent);
    expect(submitEvent.defaultPrevented).toBe(true);

    expect(onPresetsChange).toHaveBeenLastCalledWith([
      ...existingPresets,
      {
        id: 6,
        name: 'My Splits',
        columns: [{ column: Column.DATE }, { column: Column.TYPE }],
      },
    ]);

    // Modify draft columns and update the newly saved preset in place.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Maiden' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(onPresetsChange).toHaveBeenLastCalledWith([
      ...existingPresets,
      {
        id: 6,
        name: 'My Splits',
        columns: [
          { column: Column.DATE },
          { column: Column.TYPE },
          { column: Column.TOB_MAIDEN_ROOM },
        ],
      },
    ]);

    // Rename the custom preset.
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    const renameInput = screen.getByPlaceholderText('Preset name…');
    expect(renameInput).toHaveValue('My Splits');
    fireEvent.change(renameInput, { target: { value: 'Renamed Splits' } });
    const renameEvent = new Event('submit', {
      bubbles: true,
      cancelable: true,
    });
    fireEvent(renameInput.closest('form')!, renameEvent);
    expect(renameEvent.defaultPrevented).toBe(true);
    expect(onPresetsChange).toHaveBeenLastCalledWith([
      ...existingPresets,
      {
        id: 6,
        name: 'Renamed Splits',
        columns: [
          { column: Column.DATE },
          { column: Column.TYPE },
          { column: Column.TOB_MAIDEN_ROOM },
        ],
      },
    ]);

    // Delete the custom preset.
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText(/Delete preset/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onPresetsChange).toHaveBeenLastCalledWith(existingPresets);
  });

  it('does not allow renaming, updating, or deleting the Default preset', () => {
    renderModal({
      initialColumns: DEFAULT_SELECTED_COLUMNS,
    });

    expect(
      screen.queryByRole('button', { name: 'Rename' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Update' }),
    ).not.toBeInTheDocument();
  });

  it('prompts before discarding unsaved edits on cancel', () => {
    const { onClose } = renderModal({
      initialColumns: [{ column: Column.DATE }],
    });

    // Unmodified cancel closes immediately.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Modify draft, then cancel.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Type' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByText('Discard unsaved column changes?'),
    ).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);

    // Keep editing dismisses the prompt.
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(
      screen.queryByText('Discard unsaved column changes?'),
    ).not.toBeInTheDocument();

    // Edits can't be applied or reverted while a preset form is open.
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Revert' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save as…' }));
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Revert' })).toBeDisabled();
    const [formCancel] = screen.getAllByRole('button', { name: 'Cancel' });
    fireEvent.click(formCancel);
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Revert' })).toBeEnabled();

    // Confirming Discard closes without applying.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(2);

    // An open preset form doesn't prevent closing.
    fireEvent.click(screen.getByRole('button', { name: 'Save as…' }));
    const [, modalCancel] = screen.getAllByRole('button', { name: 'Cancel' });
    fireEvent.click(modalCancel);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('reorders active columns via pointer drag and cancels on Escape', () => {
    const { onClose } = renderModal({
      initialColumns: [
        { column: Column.DATE },
        { column: Column.TYPE },
        { column: Column.STATUS },
      ],
    });

    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[data-column-item]'),
    );

    items.forEach((item, index) => {
      Object.defineProperty(item, 'offsetTop', {
        configurable: true,
        value: index * 40,
      });
      Object.defineProperty(item, 'offsetHeight', {
        configurable: true,
        value: 36,
      });
    });

    const createPointerEvent = (
      type: string,
      props: {
        pointerId: number;
        pointerType: string;
        button?: number;
        clientX: number;
        clientY: number;
      },
    ) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: props.button ?? 0,
        clientX: props.clientX,
        clientY: props.clientY,
      });
      Object.defineProperty(event, 'pointerId', { value: props.pointerId });
      Object.defineProperty(event, 'pointerType', { value: props.pointerType });
      return event;
    };

    // Drag DATE (index 0, top=0) down by 80px to STATUS (index 2, top=80).
    fireEvent(
      items[0],
      createPointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: 50,
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 50,
        clientY: 98,
      }),
    );

    // While dragging, DATE follows the pointer and TYPE/STATUS shift up.
    expect(items[0].style.transform).toBe('translateY(80px)');
    expect(items[1].style.transform).toBe('translateY(-40px)');
    expect(items[2].style.transform).toBe('translateY(-40px)');

    fireEvent(
      window,
      createPointerEvent('pointerup', {
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 50,
        clientY: 98,
      }),
    );

    expect(getActiveColumnNames()).toEqual([
      Column.TYPE,
      Column.STATUS,
      Column.DATE,
    ]);

    // Start another drag and press Escape to cancel it without closing modal.
    const updatedItems = Array.from(
      document.querySelectorAll<HTMLElement>('[data-column-item]'),
    );
    updatedItems.forEach((item, index) => {
      Object.defineProperty(item, 'offsetTop', {
        configurable: true,
        value: index * 40,
      });
      Object.defineProperty(item, 'offsetHeight', {
        configurable: true,
        value: 36,
      });
    });

    fireEvent(
      updatedItems[0],
      createPointerEvent('pointerdown', {
        pointerId: 2,
        pointerType: 'mouse',
        button: 0,
        clientX: 50,
        clientY: 18,
      }),
    );
    fireEvent(
      window,
      createPointerEvent('pointermove', {
        pointerId: 2,
        pointerType: 'mouse',
        clientX: 50,
        clientY: 98,
      }),
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent(
      window,
      createPointerEvent('pointerup', {
        pointerId: 2,
        pointerType: 'mouse',
        clientX: 50,
        clientY: 98,
      }),
    );
    fireEvent.click(updatedItems[0]);

    expect(getActiveColumnNames()).toEqual([
      Column.TYPE,
      Column.STATUS,
      Column.DATE,
    ]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders separate Browse and Selected tabs in compact display mode', () => {
    renderModal({
      initialColumns: [{ column: Column.DATE }, { column: Column.TYPE }],
      display: Display.COMPACT,
    });

    // Starts on Browse tab: checkboxes visible, active list hidden.
    expect(
      screen.getByRole('tab', { name: 'Browse', selected: true }),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Date' })).toBeInTheDocument();
    expect(getActiveColumnNames()).toEqual([]);

    // Switch to Selected tab: active items visible, catalog hidden.
    fireEvent.click(screen.getByRole('tab', { name: 'Selected (2)' }));
    expect(getActiveColumnNames()).toEqual([Column.DATE, Column.TYPE]);
    expect(
      screen.queryByRole('checkbox', { name: 'Date' }),
    ).not.toBeInTheDocument();
  });

  it('renders a custom preset menu in compact display mode', () => {
    const preset: PresetColumns = {
      id: 1,
      name: 'Dates',
      columns: [{ column: Column.DATE }],
    };
    const { onClose, onPresetsChange } = renderModal({
      initialColumns: preset.columns,
      initialPresets: [preset],
      display: Display.COMPACT,
    });

    const openMenu = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Preset actions' }));

    expect(
      screen.queryByRole('button', { name: 'Save as…' }),
    ).not.toBeInTheDocument();
    openMenu();
    expect(
      screen.getByRole('button', { name: 'Save as…' }),
    ).toBeInTheDocument();

    // Escape closes the menu, but not the modal.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Preset actions' }), {
      key: 'Escape',
    });
    expect(
      screen.queryByRole('button', { name: 'Save as…' }),
    ).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    openMenu();
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Rename' }));
    const nameInput = screen.getByPlaceholderText('Preset name…');
    expect(nameInput).toHaveValue('Dates');
    fireEvent.change(nameInput, { target: { value: 'Days' } });
    fireEvent.submit(nameInput.closest('form')!);
    expect(onPresetsChange).toHaveBeenLastCalledWith([
      { ...preset, name: 'Days' },
    ]);

    openMenu();
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onPresetsChange).toHaveBeenLastCalledWith([]);

    // Without a custom preset, saving is the only action, so there is no menu.
    expect(
      screen.getByRole('button', { name: 'Save as…' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Preset actions' }),
    ).not.toBeInTheDocument();
  });
});
