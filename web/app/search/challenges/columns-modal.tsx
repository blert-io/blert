'use client';

import { ChallengeType } from '@blert/common';
import { useEffect, useMemo, useRef, useState } from 'react';

import Button from '@/components/button';
import Checkbox from '@/components/checkbox';
import Menu from '@/components/menu';
import Modal from '@/components/modal';
import Select from '@/components/select';
import { useDisplay } from '@/display';
import { useReorderableList } from '@/hooks/reorderable-list';
import { challengeSlug } from '@/utils/challenge';

import {
  Column,
  DEFAULT_SELECTED_COLUMNS,
  PresetColumns,
  SelectedColumn,
} from './types';

import styles from './columns-modal.module.scss';

export type ColumnMeta = {
  name: string;
  fullName?: string;
};

type CatalogCategory = ChallengeType | 'all' | 'general';

type ColumnGroup = {
  id: string;
  label: string;
  category: Exclude<CatalogCategory, 'all'>;
  columns: Column[];
};

const CATALOG_CATEGORIES: { id: CatalogCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'general', label: 'General' },
  { id: ChallengeType.TOB, label: 'ToB' },
  { id: ChallengeType.TFA, label: 'TFA' },
  { id: ChallengeType.INFERNO, label: 'Inferno' },
  { id: ChallengeType.COLOSSEUM, label: 'Colosseum' },
  { id: ChallengeType.MOKHAIOTL, label: 'Mokhaiotl' },
];

export const COLUMN_GROUPS: ColumnGroup[] = [
  {
    id: 'general',
    label: 'General',
    category: 'general',
    columns: [
      Column.DATE,
      Column.TYPE,
      Column.STATUS,
      Column.SCALE,
      Column.PARTY,
      Column.CHALLENGE_TIME,
      Column.OVERALL_TIME,
      Column.TOTAL_DEATHS,
    ],
  },
  {
    id: 'tob-splits',
    label: 'ToB Splits',
    category: ChallengeType.TOB,
    columns: [
      Column.TOB_MAIDEN_ROOM,
      Column.TOB_MAIDEN_70S,
      Column.TOB_MAIDEN_50S,
      Column.TOB_MAIDEN_30S,
      Column.TOB_BLOAT_ROOM,
      Column.TOB_NYLOCAS_ENTRY,
      Column.TOB_NYLOCAS_ROOM,
      Column.TOB_NYLOCAS_CLEANUP,
      Column.TOB_NYLOCAS_BOSS_SPAWN,
      Column.TOB_NYLOCAS_BOSS,
      Column.TOB_SOTETSEG_ENTRY,
      Column.TOB_SOTETSEG_ROOM,
      Column.TOB_SOTETSEG_66,
      Column.TOB_SOTETSEG_33,
      Column.TOB_XARPUS_ENTRY,
      Column.TOB_XARPUS_ROOM,
      Column.TOB_XARPUS_SCREECH,
      Column.TOB_VERZIK_ENTRY,
      Column.TOB_VERZIK_ROOM,
      Column.TOB_VERZIK_P1,
      Column.TOB_VERZIK_REDS_PUSH,
      Column.TOB_VERZIK_REDS,
      Column.TOB_VERZIK_P2,
      Column.TOB_VERZIK_P3,
    ],
  },
  {
    id: 'tob-stats',
    label: 'ToB Stats',
    category: ChallengeType.TOB,
    columns: [
      Column.TOB_BLOAT_DOWN_COUNT,
      Column.TOB_BLOAT_FIRST_DOWN_HP_PERCENT,
      Column.TOB_NYLOCAS_PRE_CAP_STALLS,
      Column.TOB_NYLOCAS_POST_CAP_STALLS,
      Column.TOB_XARPUS_HEALING,
      Column.TOB_VERZIK_REDS_COUNT,
    ],
  },
  {
    id: 'tfa-splits',
    label: 'TFA Splits',
    category: ChallengeType.TFA,
    columns: [
      Column.TFA_GUARDIAN,
      Column.TFA_GUARDIAN_ENRAGE,
      Column.TFA_EZEKIEL,
      Column.TFA_EZEKIEL_ENRAGE,
      Column.TFA_BORK,
      Column.TFA_ROW_2_ENTRY,
      Column.TFA_MOIA,
      Column.TFA_MOIA_ENRAGE,
      Column.TFA_DREADNOTH,
      Column.TFA_ROW_3_ENTRY,
      Column.TFA_DAGONHAI,
      Column.TFA_XARTH,
      Column.TFA_OCELLUS_ENTRY,
      Column.TFA_OCELLUS,
      Column.TFA_OCELLUS_P1,
      Column.TFA_OCELLUS_P2_END,
      Column.TFA_OCELLUS_P3_END,
      Column.TFA_OCELLUS_P2,
      Column.TFA_OCELLUS_P3Q1,
      Column.TFA_OCELLUS_P3Q2,
      Column.TFA_OCELLUS_P3Q3,
      Column.TFA_OCELLUS_P3,
      Column.TFA_OCELLUS_P4,
    ],
  },
  {
    id: 'tfa-stats',
    label: 'TFA Stats',
    category: ChallengeType.TFA,
    columns: [
      Column.TFA_GUARDIAN_DOWN_COUNT,
      Column.TFA_EZEKIEL_SWORDS_MISSED,
      Column.TFA_EZEKIEL_SWORDS_TOTAL,
      Column.TFA_BORK_CANNONBALLS_MISSED,
      Column.TFA_BORK_CANNONBALLS_TOTAL,
      Column.TFA_MOIA_BINDERS_KILLED_PRE_ENRAGE,
      Column.TFA_MOIA_BINDERS_KILLED_POST_ENRAGE,
      Column.TFA_MOIA_CHANT_COUNT,
      Column.TFA_XARTH_CORPSES_LEAKED,
      Column.TFA_OCELLUS_P3_START_HP_PERCENT,
      Column.TFA_OCELLUS_P3_UNTETHER_COUNT,
      Column.TFA_OCELLUS_P4_MELEE_PHASES,
    ],
  },
  {
    id: 'inferno',
    label: 'Inferno',
    category: ChallengeType.INFERNO,
    columns: [
      Column.INFERNO_WAVE_9,
      Column.INFERNO_WAVE_18,
      Column.INFERNO_WAVE_25,
      Column.INFERNO_WAVE_35,
      Column.INFERNO_WAVE_42,
      Column.INFERNO_WAVE_50,
      Column.INFERNO_WAVE_57,
      Column.INFERNO_WAVE_60,
      Column.INFERNO_WAVE_63,
      Column.INFERNO_WAVE_66,
      Column.INFERNO_WAVE_68,
      Column.INFERNO_WAVE_69,
    ],
  },
  {
    id: 'colosseum',
    label: 'Colosseum',
    category: ChallengeType.COLOSSEUM,
    columns: [
      Column.COLOSSEUM_WAVE_1,
      Column.COLOSSEUM_WAVE_2,
      Column.COLOSSEUM_WAVE_3_ENTRY,
      Column.COLOSSEUM_WAVE_3,
      Column.COLOSSEUM_WAVE_4_ENTRY,
      Column.COLOSSEUM_WAVE_4,
      Column.COLOSSEUM_WAVE_5_ENTRY,
      Column.COLOSSEUM_WAVE_5,
      Column.COLOSSEUM_WAVE_6_ENTRY,
      Column.COLOSSEUM_WAVE_6,
      Column.COLOSSEUM_WAVE_7_ENTRY,
      Column.COLOSSEUM_WAVE_7,
      Column.COLOSSEUM_WAVE_8_ENTRY,
      Column.COLOSSEUM_WAVE_8,
      Column.COLOSSEUM_WAVE_9_ENTRY,
      Column.COLOSSEUM_WAVE_9,
      Column.COLOSSEUM_WAVE_10_ENTRY,
      Column.COLOSSEUM_WAVE_10,
      Column.COLOSSEUM_WAVE_11_ENTRY,
      Column.COLOSSEUM_WAVE_11,
      Column.COLOSSEUM_WAVE_12_ENTRY,
      Column.COLOSSEUM_WAVE_12,
    ],
  },
  {
    id: 'mokhaiotl',
    label: 'Mokhaiotl',
    category: ChallengeType.MOKHAIOTL,
    columns: [
      Column.MOKHAIOTL_DELVE_1,
      Column.MOKHAIOTL_DELVE_2,
      Column.MOKHAIOTL_DELVE_3_ENTRY,
      Column.MOKHAIOTL_DELVE_3,
      Column.MOKHAIOTL_DELVE_4_ENTRY,
      Column.MOKHAIOTL_DELVE_4,
      Column.MOKHAIOTL_DELVE_5_ENTRY,
      Column.MOKHAIOTL_DELVE_5,
      Column.MOKHAIOTL_DELVE_6_ENTRY,
      Column.MOKHAIOTL_DELVE_6,
      Column.MOKHAIOTL_DELVE_7_ENTRY,
      Column.MOKHAIOTL_DELVE_7,
      Column.MOKHAIOTL_DELVE_8_ENTRY,
      Column.MOKHAIOTL_DELVE_8,
      Column.MOKHAIOTL_DELVE,
      Column.MOKHAIOTL_MAX_COMPLETED_DELVE,
      Column.MOKHAIOTL_AVG_DEEP_DELVE_TICKS,
    ],
  },
];

export const DEFAULT_PRESET: PresetColumns = {
  name: 'Default',
  id: 0,
  columns: DEFAULT_SELECTED_COLUMNS,
};

const PRESET_NAME_PATTERN = '[a-zA-Z0-9 _-]{1,50}';

export function columnsEqual(
  a: SelectedColumn[],
  b: SelectedColumn[],
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((col, i) => col.column === b[i].column);
}

export function findMatchingPreset(
  columns: SelectedColumn[],
  presets: PresetColumns[],
): PresetColumns | null {
  if (columnsEqual(columns, DEFAULT_PRESET.columns)) {
    return DEFAULT_PRESET;
  }
  return presets.find((p) => columnsEqual(columns, p.columns)) ?? null;
}

function categoryForChallengeType(type: ChallengeType | null): CatalogCategory {
  return CATALOG_CATEGORIES.find((cat) => cat.id === type)?.id ?? 'all';
}

function categorySlug(category: CatalogCategory): string | undefined {
  return typeof category === 'string' ? undefined : challengeSlug(category);
}

type PresetBarMode =
  | { type: 'idle' }
  | { type: 'save-as'; name: string }
  | { type: 'rename'; name: string }
  | { type: 'confirm-delete' };

type CompactTab = 'browse' | 'selected';

export type ColumnsModalProps = {
  open: boolean;
  close: () => void;
  selectedColumns: SelectedColumn[];
  setAllColumns: (columns: SelectedColumn[]) => void;
  presets: PresetColumns[];
  setPresets: (presets: PresetColumns[]) => void;
  columnMeta: Record<Column, ColumnMeta>;
  activeChallengeType: ChallengeType | null;
};

type ColumnChanges = {
  added: number;
  removed: number;
};

function summarizeChanges(
  initial: SelectedColumn[],
  draft: SelectedColumn[],
): ColumnChanges {
  const initialSet = new Set(initial.map((c) => c.column));
  const draftSet = new Set(draft.map((c) => c.column));

  let added = 0;
  for (const col of draftSet) {
    if (!initialSet.has(col)) {
      added++;
    }
  }

  let removed = 0;
  for (const col of initialSet) {
    if (!draftSet.has(col)) {
      removed++;
    }
  }

  return { added, removed };
}

function rowActionId(column: Column, action: 'up' | 'down' | 'remove'): string {
  return `columns-modal-${column}-${action}`;
}

const PRESET_MENU_TRIGGER_ID = 'columns-modal-preset-menu-trigger';

function PresetMenu({
  presetName,
  setPresetMode,
}: {
  presetName: string;
  setPresetMode: (mode: PresetBarMode) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        icon
        subtle
        id={PRESET_MENU_TRIGGER_ID}
        onClick={() => setOpen((o) => !o)}
      >
        <i className="fas fa-ellipsis-vertical" aria-hidden="true" />
        <span className="sr-only">Preset actions</span>
      </Button>
      <Menu
        targetId={PRESET_MENU_TRIGGER_ID}
        width="auto"
        open={open}
        onClose={() => setOpen(false)}
        items={[
          {
            label: 'Save as…',
            customAction: () => setPresetMode({ type: 'save-as', name: '' }),
          },
          {
            label: 'Rename',
            customAction: () =>
              setPresetMode({ type: 'rename', name: presetName }),
          },
          {
            label: 'Delete',
            customAction: () => setPresetMode({ type: 'confirm-delete' }),
          },
        ]}
      />
    </>
  );
}

export function ColumnsModal({
  open,
  close,
  selectedColumns,
  setAllColumns,
  presets,
  setPresets,
  columnMeta,
  activeChallengeType,
}: ColumnsModalProps) {
  const display = useDisplay();
  const isCompact = display.isCompact();

  const [columns, setColumns] = useState<SelectedColumn[]>(selectedColumns);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CatalogCategory>(() =>
    categoryForChallengeType(activeChallengeType),
  );
  const [compactTab, setCompactTab] = useState<CompactTab>('browse');

  const [selectedPresetId, setSelectedPresetId] = useState<number | null>(
    () => findMatchingPreset(selectedColumns, presets)?.id ?? null,
  );
  const [presetMode, setPresetMode] = useState<PresetBarMode>({ type: 'idle' });
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const activeListRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<string | null>(null);

  const allPresets = useMemo(() => [DEFAULT_PRESET, ...presets], [presets]);

  useEffect(() => {
    const actionKey = pendingFocusRef.current;
    if (actionKey === null) {
      return;
    }
    pendingFocusRef.current = null;
    document.getElementById(actionKey)?.focus();
  }, [columns]);

  const selectedSet = useMemo(
    () => new Set(columns.map((c) => c.column)),
    [columns],
  );

  const modified = !columnsEqual(columns, selectedColumns);
  const changeSummary = useMemo(
    () => summarizeChanges(selectedColumns, columns),
    [selectedColumns, columns],
  );

  const selectedPreset =
    selectedPresetId !== null
      ? (allPresets.find((p) => p.id === selectedPresetId) ?? null)
      : null;
  const isCustomPreset =
    selectedPreset !== null && selectedPreset.id !== DEFAULT_PRESET.id;
  const matchesSelectedPreset =
    selectedPreset !== null && columnsEqual(columns, selectedPreset.columns);

  const query = searchQuery.trim().toLowerCase();
  const isSearching = query !== '';

  const filteredGroups = useMemo(() => {
    return COLUMN_GROUPS.filter(
      (group) =>
        isSearching ||
        activeCategory === 'all' ||
        group.category === activeCategory,
    )
      .map((group) => {
        const groupColumns = group.columns.filter((col) => {
          if (!isSearching) {
            return true;
          }
          const info = columnMeta[col];
          return (
            info.name.toLowerCase().includes(query) ||
            (info.fullName?.toLowerCase().includes(query) ?? false) ||
            group.label.toLowerCase().includes(query)
          );
        });
        return { ...group, columns: groupColumns };
      })
      .filter((group) => group.columns.length > 0);
  }, [activeCategory, columnMeta, isSearching, query]);

  function toggleColumn(col: Column) {
    setConfirmDiscard(false);
    setColumns((prev) => {
      if (prev.some((c) => c.column === col)) {
        return prev.filter((c) => c.column !== col);
      }
      return [...prev, { column: col }];
    });
  }

  function selectGroupColumns(groupCols: Column[]) {
    setConfirmDiscard(false);
    setColumns((prev) => {
      const existing = new Set(prev.map((c) => c.column));
      const toAdd = groupCols
        .filter((col) => !existing.has(col))
        .map((column) => ({ column }));
      if (toAdd.length === 0) {
        return prev;
      }
      return [...prev, ...toAdd];
    });
  }

  function clearGroupColumns(groupCols: Column[]) {
    setConfirmDiscard(false);
    const toRemove = new Set(groupCols);
    setColumns((prev) => prev.filter((c) => !toRemove.has(c.column)));
  }

  function removeColumn(col: Column) {
    setConfirmDiscard(false);
    const idx = columns.findIndex((c) => c.column === col);
    const nextCol = columns[idx + 1]?.column ?? columns[idx - 1]?.column;
    if (nextCol !== undefined) {
      pendingFocusRef.current = rowActionId(nextCol, 'remove');
    }
    setColumns((prev) => prev.filter((c) => c.column !== col));
  }

  function moveColumn(col: Column, direction: -1 | 1) {
    const fromIdx = columns.findIndex((c) => c.column === col);
    const toIdx = fromIdx + direction;
    if (fromIdx === -1 || toIdx < 0 || toIdx >= columns.length) {
      return;
    }

    const nextAction =
      direction === -1
        ? toIdx === 0
          ? 'down'
          : 'up'
        : toIdx === columns.length - 1
          ? 'up'
          : 'down';
    pendingFocusRef.current = rowActionId(col, nextAction);
    reorderColumn(col, toIdx);
  }

  function reorderColumn(col: Column, toIndex: number) {
    setConfirmDiscard(false);
    setColumns((prev) => {
      const next = prev.filter((c) => c.column !== col);
      next.splice(toIndex, 0, { column: col });
      return next;
    });
  }

  const { itemBeingDragged, committed, getItemProps } = useReorderableList({
    keys: columns.map((c) => c.column),
    onReorder: (col, _fromIndex, toIndex) => reorderColumn(col, toIndex),
    disabled: !open,
    scrollContainerRef: activeListRef,
  });

  useEffect(() => {
    if (open) {
      setColumns(selectedColumns);
      setSearchQuery('');
      setActiveCategory(categoryForChallengeType(activeChallengeType));
      setCompactTab('browse');
      setSelectedPresetId(
        findMatchingPreset(selectedColumns, presets)?.id ?? null,
      );
      setPresetMode({ type: 'idle' });
      setConfirmDiscard(false);
    }
    // Reset the draft only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handlePresetSelect(value: string) {
    if (value === 'custom') {
      return;
    }
    const id = Number.parseInt(value, 10);
    const preset = allPresets.find((p) => p.id === id);
    if (preset === undefined) {
      return;
    }
    setConfirmDiscard(false);
    setColumns(preset.columns);
    setSelectedPresetId(preset.id);
    setPresetMode({ type: 'idle' });
  }

  function handleSaveNewPreset(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (presetMode.type !== 'save-as') {
      return;
    }

    const input = e.currentTarget.elements.namedItem(
      'preset-name',
    ) as HTMLInputElement | null;
    const name = presetMode.name.trim();
    if (name.length === 0) {
      input?.setCustomValidity('Preset name cannot be blank');
      input?.reportValidity();
      return;
    }

    const nextId = presets.reduce((max, p) => Math.max(max, p.id), 0) + 1;
    setPresets([...presets, { id: nextId, name, columns }]);
    setSelectedPresetId(nextId);
    setPresetMode({ type: 'idle' });
  }

  function handleUpdatePreset() {
    if (!isCustomPreset || selectedPreset === null) {
      return;
    }
    setPresets(
      presets.map((p) => (p.id === selectedPreset.id ? { ...p, columns } : p)),
    );
  }

  function handleRenamePreset(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (
      presetMode.type !== 'rename' ||
      !isCustomPreset ||
      selectedPreset === null
    ) {
      return;
    }

    const input = e.currentTarget.elements.namedItem(
      'preset-name',
    ) as HTMLInputElement | null;
    const name = presetMode.name.trim();
    if (name.length === 0) {
      input?.setCustomValidity('Preset name cannot be blank');
      input?.reportValidity();
      return;
    }

    setPresets(
      presets.map((p) => (p.id === selectedPreset.id ? { ...p, name } : p)),
    );
    setPresetMode({ type: 'idle' });
  }

  function handleDeletePreset() {
    if (!isCustomPreset || selectedPreset === null) {
      return;
    }
    setPresets(presets.filter((p) => p.id !== selectedPreset.id));
    setSelectedPresetId(null);
    setPresetMode({ type: 'idle' });
  }

  function tryClose() {
    if (confirmDiscard) {
      setConfirmDiscard(false);
      return;
    }
    if (modified) {
      setConfirmDiscard(true);
      return;
    }
    close();
  }

  function handleApply() {
    setAllColumns(columns);
    close();
  }

  function handleDiscard() {
    setColumns(selectedColumns);
    setConfirmDiscard(false);
    close();
  }

  const presetSelectValue =
    selectedPreset !== null && (isCustomPreset || matchesSelectedPreset)
      ? String(selectedPreset.id)
      : 'custom';

  const catalogPane = (
    <div className={styles.catalogPane}>
      <div className={styles.catalogControls}>
        <div className={styles.searchWrapper}>
          <i className="fas fa-magnifying-glass" aria-hidden="true" />
          <input
            className={styles.searchInput}
            type="text"
            aria-label="Search columns"
            placeholder="Search columns…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {isSearching && (
            <button
              type="button"
              className={styles.searchClear}
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
            >
              <i className="fas fa-xmark" aria-hidden="true" />
            </button>
          )}
        </div>
        <div
          className={styles.categoryPills}
          role="group"
          aria-label="Column categories"
        >
          {CATALOG_CATEGORIES.map((cat) => {
            const active = !isSearching && activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                data-challenge={categorySlug(cat.id)}
                className={`${styles.categoryPill} ${active ? styles.activePill : ''}`}
                onClick={() => {
                  setActiveCategory(cat.id);
                  if (isSearching) {
                    setSearchQuery('');
                  }
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className={styles.catalogList}>
        {filteredGroups.length === 0 ? (
          <div className={styles.emptyState}>
            <i className="fas fa-magnifying-glass" aria-hidden="true" />
            <p>No columns match &ldquo;{searchQuery.trim()}&rdquo;</p>
            <Button simple onClick={() => setSearchQuery('')}>
              Clear search
            </Button>
          </div>
        ) : (
          filteredGroups.map((group) => {
            const selectedInGroup = group.columns.filter((col) =>
              selectedSet.has(col),
            ).length;
            const allSelected = selectedInGroup === group.columns.length;

            return (
              <section
                key={group.id}
                className={styles.catalogGroup}
                aria-label={group.label}
              >
                <div
                  className={styles.groupHeader}
                  data-challenge={categorySlug(group.category)}
                >
                  <span className={styles.groupTitle}>
                    {group.label}
                    <span className={styles.groupCount}>
                      {selectedInGroup > 0
                        ? `${selectedInGroup}/${group.columns.length}`
                        : group.columns.length}
                    </span>
                  </span>
                  <div className={styles.groupActions}>
                    {!allSelected && (
                      <button
                        type="button"
                        className={styles.groupAction}
                        onClick={() => selectGroupColumns(group.columns)}
                      >
                        Select all
                      </button>
                    )}
                    {selectedInGroup > 0 && (
                      <button
                        type="button"
                        className={styles.groupAction}
                        onClick={() => clearGroupColumns(group.columns)}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <div className={styles.groupItems}>
                  {group.columns.map((col) => {
                    const info = columnMeta[col];
                    const displayName = info.fullName ?? info.name;
                    const checked = selectedSet.has(col);

                    return (
                      <Checkbox
                        key={col}
                        simple
                        className={`${styles.catalogItem} ${checked ? styles.checked : ''}`}
                        label={displayName}
                        checked={checked}
                        onChange={() => toggleColumn(col)}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </div>
    </div>
  );

  const activePane = (
    <div
      className={`${styles.activePane} ${itemBeingDragged !== null ? styles.dragging : ''}`}
    >
      <div className={styles.activeHeader}>
        <h3 className={styles.activeTitle}>
          Selected columns
          <span className={styles.countBadge}>{columns.length}</span>
        </h3>
        {columns.length > 0 && (
          <button
            type="button"
            className={styles.headerTextAction}
            onClick={() => {
              setConfirmDiscard(false);
              setColumns([]);
            }}
          >
            Clear
          </button>
        )}
      </div>
      <div
        className={`${styles.activeList} ${committed ? styles.committed : ''}`}
        ref={activeListRef}
      >
        <div className={styles.pinnedColumn}>
          <i className="fas fa-lock" aria-hidden="true" />
          <span className={styles.activeName}>ID</span>
          <span className={styles.pinnedNote}>Always first</span>
        </div>
        {columns.length === 0 ? (
          <div className={styles.emptyState}>
            <p>No columns selected</p>
            <span>Check columns from the catalog to add them.</span>
          </div>
        ) : (
          columns.map((c, index) => {
            const col = c.column;
            const info = columnMeta[col];
            const displayName = info.fullName ?? info.name;
            const [itemProps, handleProps] = getItemProps(col, index);

            return (
              <div
                key={col}
                data-column-item={col}
                className={`${styles.activeItem} ${itemBeingDragged === col ? styles.held : ''}`}
                {...itemProps}
              >
                <span
                  className={styles.dragHandle}
                  aria-hidden="true"
                  {...handleProps}
                >
                  <i className="fas fa-grip-vertical" />
                </span>
                <span className={styles.activeName} title={displayName}>
                  {displayName}
                </span>
                <div className={styles.itemActions}>
                  <Button
                    icon
                    subtle
                    id={rowActionId(col, 'up')}
                    disabled={index === 0}
                    tooltip="Move up"
                    onClick={() => moveColumn(col, -1)}
                  >
                    <i className="fas fa-arrow-up" aria-hidden="true" />
                    <span className="sr-only">{`Move ${displayName} up`}</span>
                  </Button>
                  <Button
                    icon
                    subtle
                    id={rowActionId(col, 'down')}
                    disabled={index === columns.length - 1}
                    tooltip="Move down"
                    onClick={() => moveColumn(col, 1)}
                  >
                    <i className="fas fa-arrow-down" aria-hidden="true" />
                    <span className="sr-only">{`Move ${displayName} down`}</span>
                  </Button>
                  <Button
                    icon
                    subtle
                    id={rowActionId(col, 'remove')}
                    variant="danger"
                    tooltip="Remove column"
                    onClick={() => removeColumn(col)}
                  >
                    <i className="fas fa-xmark" aria-hidden="true" />
                    <span className="sr-only">{`Remove ${displayName}`}</span>
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <Modal
      className={styles.columnsModal}
      open={open}
      onClose={tryClose}
      header="Manage columns"
    >
      <div className={styles.presetBar}>
        {presetMode.type === 'idle' && (
          <>
            <div className={styles.presetSelector}>
              <label
                htmlFor="columns-preset-select"
                className={styles.presetLabel}
              >
                <i className="fas fa-bookmark" aria-hidden="true" />
                <span className={isCompact ? 'sr-only' : undefined}>
                  Preset
                </span>
              </label>
              <Select
                id="columns-preset-select"
                compact
                className={styles.presetSelect}
                value={presetSelectValue}
                onChange={(e) => handlePresetSelect(e.target.value)}
              >
                {presetSelectValue === 'custom' && (
                  <option value="custom" disabled>
                    Custom
                  </option>
                )}
                {allPresets.map((preset) => {
                  const isSelectedCustomModified =
                    preset.id === selectedPresetId &&
                    isCustomPreset &&
                    !matchesSelectedPreset;
                  return (
                    <option key={preset.id} value={String(preset.id)}>
                      {isSelectedCustomModified
                        ? `${preset.name} (modified)`
                        : preset.name}
                    </option>
                  );
                })}
              </Select>
            </div>
            <div className={styles.presetActions}>
              {isCustomPreset && !matchesSelectedPreset && (
                <Button simple onClick={handleUpdatePreset}>
                  <i className="fas fa-floppy-disk" aria-hidden="true" />
                  Update
                </Button>
              )}
              {isCompact && isCustomPreset ? (
                <PresetMenu
                  presetName={selectedPreset.name}
                  setPresetMode={setPresetMode}
                />
              ) : (
                <>
                  <Button
                    simple
                    variant="neutral"
                    onClick={() => setPresetMode({ type: 'save-as', name: '' })}
                  >
                    <i className="fas fa-plus" aria-hidden="true" />
                    Save as…
                  </Button>
                  {isCustomPreset && (
                    <>
                      <Button
                        simple
                        variant="neutral"
                        onClick={() =>
                          setPresetMode({
                            type: 'rename',
                            name: selectedPreset.name,
                          })
                        }
                      >
                        <i className="fas fa-pen" aria-hidden="true" />
                        Rename
                      </Button>
                      <Button
                        simple
                        variant="danger"
                        onClick={() =>
                          setPresetMode({ type: 'confirm-delete' })
                        }
                      >
                        <i className="fas fa-trash" aria-hidden="true" />
                        Delete
                      </Button>
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {(presetMode.type === 'save-as' || presetMode.type === 'rename') && (
          <form
            className={styles.presetInlineForm}
            onSubmit={
              presetMode.type === 'save-as'
                ? handleSaveNewPreset
                : handleRenamePreset
            }
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setPresetMode({ type: 'idle' });
              }
            }}
          >
            <label htmlFor="preset-name-input" className={styles.presetLabel}>
              <i
                className={`fas ${presetMode.type === 'save-as' ? 'fa-plus' : 'fa-pen'}`}
                aria-hidden="true"
              />
              <span className={isCompact ? 'sr-only' : undefined}>
                {presetMode.type === 'save-as' ? 'New preset' : 'Rename preset'}
              </span>
            </label>
            <input
              id="preset-name-input"
              name="preset-name"
              type="text"
              autoFocus
              required
              maxLength={50}
              pattern={PRESET_NAME_PATTERN}
              placeholder="Preset name…"
              className={styles.presetNameInput}
              value={presetMode.name}
              onChange={(e) => {
                e.target.setCustomValidity('');
                setPresetMode({ type: presetMode.type, name: e.target.value });
              }}
            />
            <div className={styles.presetActions}>
              <Button type="submit">
                {presetMode.type === 'save-as' ? 'Save' : 'Rename'}
              </Button>
              <Button simple onClick={() => setPresetMode({ type: 'idle' })}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {presetMode.type === 'confirm-delete' && selectedPreset !== null && (
          <>
            <span className={styles.deleteMessage}>
              Delete preset <strong>{selectedPreset.name}</strong>?
            </span>
            <div className={styles.presetActions}>
              <Button variant="danger" onClick={handleDeletePreset}>
                Delete
              </Button>
              <Button simple onClick={() => setPresetMode({ type: 'idle' })}>
                Cancel
              </Button>
            </div>
          </>
        )}
      </div>

      {isCompact && (
        <div
          className={styles.compactTabs}
          role="tablist"
          aria-label="Column manager view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={compactTab === 'browse'}
            className={`${styles.compactTab} ${compactTab === 'browse' ? styles.activeTab : ''}`}
            onClick={() => setCompactTab('browse')}
          >
            <i className="fas fa-list-check" aria-hidden="true" />
            Browse
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={compactTab === 'selected'}
            className={`${styles.compactTab} ${compactTab === 'selected' ? styles.activeTab : ''}`}
            onClick={() => setCompactTab('selected')}
          >
            <i className="fas fa-bars" aria-hidden="true" />
            Selected ({columns.length})
          </button>
        </div>
      )}

      <div className={styles.body}>
        {(!isCompact || compactTab === 'browse') && catalogPane}
        {(!isCompact || compactTab === 'selected') && activePane}
      </div>

      <div className={styles.footer}>
        {confirmDiscard ? (
          <>
            <span className={styles.discardMessage}>
              Discard unsaved column changes?
            </span>
            <div className={styles.footerButtons}>
              <Button variant="danger" onClick={handleDiscard}>
                Discard
              </Button>
              <Button simple onClick={() => setConfirmDiscard(false)}>
                Keep editing
              </Button>
            </div>
          </>
        ) : (
          <>
            <span className={styles.changeSummary}>
              {!modified ? (
                'No unsaved changes'
              ) : changeSummary.added === 0 && changeSummary.removed === 0 ? (
                'Order changed'
              ) : (
                <>
                  {changeSummary.added > 0 && (
                    <>
                      <span className={styles.addedCount}>
                        +{changeSummary.added}
                      </span>{' '}
                      added
                    </>
                  )}
                  {changeSummary.added > 0 && changeSummary.removed > 0 && ', '}
                  {changeSummary.removed > 0 && (
                    <>
                      <span className={styles.removedCount}>
                        -{changeSummary.removed}
                      </span>{' '}
                      removed
                    </>
                  )}
                </>
              )}
            </span>
            <div className={styles.footerButtons}>
              {modified && (
                <Button
                  simple
                  disabled={presetMode.type !== 'idle'}
                  onClick={() => {
                    setColumns(selectedColumns);
                    setSelectedPresetId(
                      findMatchingPreset(selectedColumns, presets)?.id ?? null,
                    );
                  }}
                >
                  Revert
                </Button>
              )}
              <Button simple onClick={tryClose}>
                Cancel
              </Button>
              <Button
                disabled={!modified || presetMode.type !== 'idle'}
                onClick={handleApply}
              >
                Apply
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
