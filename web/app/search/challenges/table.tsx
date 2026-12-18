'use client';

import { isAnonymousPlayerName, SplitType } from '@blert/common';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Dispatch,
  SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ChallengeOverview,
  ExtraChallengeFields,
  QueryableField,
  SortableFields,
} from '@/actions/challenge';
import { SortQuery } from '@/actions/query';
import Button from '@/components/button';
import Input from '@/components/input';
import Modal from '@/components/modal';
import Menu, { MENU_DIVIDER, MenuItem } from '@/components/menu';
import { DisplayContext } from '@/display';
import { challengeSlug, modeName, statusNameAndColor } from '@/utils/challenge';
import { ticksToFormattedSeconds } from '@/utils/tick';
import { challengeUrl } from '@/utils/url';

import {
  aggregatesAreMeaningful,
  defaultSearchFilters,
  SearchContext,
} from './context';
import {
  Column,
  DEFAULT_SELECTED_COLUMNS,
  PresetColumns,
  SelectedColumn,
} from './types';
import SummaryFooter, { SummaryColumn } from './summary-footer';
import { useAggregateStats } from './use-aggregate-stats';
import { useSearchPresets } from './use-search-presets';

import styles from './style.module.scss';

export { Column, DEFAULT_SELECTED_COLUMNS };

type ColumnRenderer = (challenge: ChallengeOverview) => React.ReactNode;
type ColumnExtraFieldsToggler = (
  existing: ExtraChallengeFields,
  add: boolean,
) => ExtraChallengeFields;

type AggregateInfo = {
  renderer: (value: number) => React.ReactNode;
};

type ColumnInfo = {
  name: string;
  fullName?: string;
  renderer: ColumnRenderer;
  toggleFields?: ColumnExtraFieldsToggler;
  align?: 'left' | 'right' | 'center';
  width?: number;
  /** The column's identity in the challenges API, if it has one. */
  field?: QueryableField;
  /** Whether the column can be sorted. Requires `field`. */
  sortable?: boolean;
  /** Whether and how the column can be aggregated. Requires `field`. */
  aggregate?: AggregateInfo;
};

function aggregateTicks(value: number): string {
  return ticksToFormattedSeconds(Math.round(value));
}

function aggregateNumber(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

type PickType<T, U> = Pick<
  T,
  {
    [K in keyof Required<T>]: T[K] extends U ? K : never;
  }[keyof T]
>;

function valueRenderer(
  field: keyof PickType<ChallengeOverview, string | number>,
): ColumnRenderer {
  return (challenge) => challenge[field];
}

function ticksRenderer(
  field: keyof PickType<ChallengeOverview, number | null>,
): ColumnRenderer {
  return (challenge) =>
    challenge[field] !== null ? ticksToFormattedSeconds(challenge[field]) : '-';
}

function splitsRenderer(type: SplitType): ColumnRenderer {
  return (challenge) => {
    const split = challenge.splits?.[type];
    if (split === undefined) {
      return '-';
    }
    const ticks = ticksToFormattedSeconds(split.ticks);
    return `${!split.accurate ? '*' : ''}${ticks}`;
  };
}

function toggleSplitField(type: SplitType): ColumnExtraFieldsToggler {
  return (fields, add) => {
    const splits = fields.splits ?? [];
    if (add) {
      if (splits.includes(type)) {
        return fields;
      }
      return { ...fields, splits: [...splits, type] };
    }
    return { ...fields, splits: splits.filter((s) => s !== type) };
  };
}

const includeStats: ColumnExtraFieldsToggler = (fields, add) => {
  if (add) {
    return { ...fields, stats: true };
  }
  return fields;
};

function splitColumn(
  name: string,
  type: SplitType,
  width: number,
  fullName?: string,
): ColumnInfo {
  return {
    name,
    fullName,
    align: 'right',
    renderer: splitsRenderer(type),
    toggleFields: toggleSplitField(type),
    width,
    field: `splits:${type}`,
    sortable: true,
    aggregate: { renderer: aggregateTicks },
  };
}

type ColumnGroup = {
  label: string;
  columns: Column[];
};

const COLUMN_GROUPS: ColumnGroup[] = [
  {
    label: 'General',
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
    label: 'ToB Splits',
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
    label: 'ToB Stats',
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
    label: 'TFA',
    columns: [
      Column.TFA_GUARDIAN,
      Column.TFA_GUARDIAN_ENRAGE,
      Column.TFA_GUARDIAN_DOWN_COUNT,
      Column.TFA_EZEKIEL,
      Column.TFA_BORK,
      Column.TFA_BORK_CANNONBALLS_HIT,
      Column.TFA_BORK_CANNONBALLS_MISSED,
      Column.TFA_ROW_2_ENTRY,
      Column.TFA_MOIA,
      Column.TFA_MOIA_ENRAGE,
      Column.TFA_MOIA_BINDERS_KILLED_PRE_ENRAGE,
      Column.TFA_MOIA_BINDERS_KILLED_POST_ENRAGE,
      Column.TFA_MOIA_CHANT_COUNT,
      Column.TFA_DREADNOTH,
      Column.TFA_ROW_3_ENTRY,
      Column.TFA_DAGONHAI,
      Column.TFA_XARTH,
      Column.TFA_XARTH_CORPSES_LEAKED,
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
      Column.TFA_OCELLUS_P3_START_HP_PERCENT,
      Column.TFA_OCELLUS_P3_UNTETHER_COUNT,
      Column.TFA_OCELLUS_P4_MELEE_PHASES,
    ],
  },
  {
    label: 'Inferno',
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
    label: 'Colosseum',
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
    label: 'Mokhaiotl',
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

const COLUMNS: Record<Column, ColumnInfo> = {
  [Column.UUID]: {
    name: '', // Intentionally empty.
    renderer: (challenge) => (
      <Link
        className={styles.id}
        href={challengeUrl(challenge.type, challenge.uuid)}
      >
        {challenge.uuid.substring(0, 6)}
      </Link>
    ),
    width: 75,
  },
  [Column.DATE]: {
    name: 'Date',
    renderer: (challenge) => {
      const date = challenge.startTime;
      return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
    },
    width: 110,
    field: 'startTime',
    sortable: true,
  },
  [Column.TYPE]: {
    name: 'Type',
    renderer: (challenge) => {
      const type = modeName(challenge.type, challenge.mode, false, true);
      return (
        <span
          className={styles.modeText}
          data-challenge={challengeSlug(challenge.type, challenge.mode)}
        >
          {type}
        </span>
      );
    },
  },
  [Column.STATUS]: {
    name: 'Status',
    renderer: (challenge) => {
      const [status, color] = statusNameAndColor(
        challenge.status,
        challenge.stage,
      );
      return <span style={{ color }}>{status}</span>;
    },
    width: 150,
  },
  [Column.SCALE]: {
    name: 'Scale',
    align: 'right',
    renderer: (challenge) => challenge.party.length,
    field: 'scale',
    sortable: true,
  },
  [Column.PARTY]: {
    name: 'Party',
    renderer: (challenge) => challenge.party.map((p) => p.username).join(', '),
    width: 400,
  },
  [Column.CHALLENGE_TIME]: {
    name: 'Challenge',
    fullName: 'Challenge Time',
    align: 'right',
    renderer: ticksRenderer('challengeTicks'),
    field: 'challengeTicks',
    sortable: true,
    aggregate: { renderer: aggregateTicks },
    width: 120,
  },
  [Column.OVERALL_TIME]: {
    name: 'Overall',
    fullName: 'Overall Time',
    align: 'right',
    renderer: ticksRenderer('overallTicks'),
    field: 'overallTicks',
    sortable: true,
    aggregate: { renderer: aggregateTicks },
    width: 100,
  },
  [Column.TOTAL_DEATHS]: {
    name: 'Deaths',
    fullName: 'Total Deaths',
    align: 'right',
    renderer: valueRenderer('totalDeaths'),
    field: 'totalDeaths',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
  },
  [Column.TOB_MAIDEN_ROOM]: splitColumn(
    'Maiden',
    SplitType.TOB_MAIDEN,
    100,
    'Maiden Time',
  ),
  [Column.TOB_MAIDEN_70S]: splitColumn(
    'Maiden - 70s',
    SplitType.TOB_MAIDEN_70S,
    130,
  ),
  [Column.TOB_MAIDEN_50S]: splitColumn(
    'Maiden - 50s',
    SplitType.TOB_MAIDEN_50S,
    130,
  ),
  [Column.TOB_MAIDEN_30S]: splitColumn(
    'Maiden - 30s',
    SplitType.TOB_MAIDEN_30S,
    130,
  ),
  [Column.TOB_BLOAT_ROOM]: splitColumn(
    'Bloat',
    SplitType.TOB_BLOAT,
    100,
    'Bloat Time',
  ),
  [Column.TOB_NYLOCAS_ROOM]: splitColumn(
    'Nylocas',
    SplitType.TOB_NYLO_ROOM,
    100,
    'Nylocas Time',
  ),
  [Column.TOB_NYLOCAS_CLEANUP]: splitColumn(
    'Nylo - Cleanup',
    SplitType.TOB_NYLO_CLEANUP,
    120,
    'Nylocas - Cleanup',
  ),
  [Column.TOB_NYLOCAS_BOSS_SPAWN]: splitColumn(
    'Nylo - Boss Spawn',
    SplitType.TOB_NYLO_BOSS_SPAWN,
    170,
    'Nylocas - Boss Spawn',
  ),
  [Column.TOB_NYLOCAS_BOSS]: splitColumn(
    'Nylo - Boss Time',
    SplitType.TOB_NYLO_BOSS,
    120,
    'Nylocas - Boss Time',
  ),
  [Column.TOB_SOTETSEG_ROOM]: splitColumn(
    'Sotetseg',
    SplitType.TOB_SOTETSEG,
    100,
    'Sotetseg Time',
  ),
  [Column.TOB_SOTETSEG_66]: splitColumn(
    'Sote - 66%',
    SplitType.TOB_SOTETSEG_66,
    120,
    'Sotetseg - 66%',
  ),
  [Column.TOB_SOTETSEG_33]: splitColumn(
    'Sote - 33%',
    SplitType.TOB_SOTETSEG_33,
    120,
    'Sotetseg - 33%',
  ),
  [Column.TOB_XARPUS_ROOM]: splitColumn(
    'Xarpus',
    SplitType.TOB_XARPUS,
    100,
    'Xarpus Time',
  ),
  [Column.TOB_XARPUS_SCREECH]: splitColumn(
    'Xarp - Screech',
    SplitType.TOB_XARPUS_SCREECH,
    150,
    'Xarpus - Screech',
  ),
  [Column.TOB_VERZIK_ROOM]: splitColumn(
    'Verzik',
    SplitType.TOB_VERZIK_ROOM,
    100,
    'Verzik Time',
  ),
  [Column.TOB_VERZIK_P1]: splitColumn(
    'Verzik - P1',
    SplitType.TOB_VERZIK_P1,
    120,
  ),
  [Column.TOB_VERZIK_REDS_PUSH]: splitColumn(
    'Verzik - Reds Push',
    SplitType.TOB_VERZIK_REDS_PUSH,
    170,
  ),
  [Column.TOB_VERZIK_REDS]: splitColumn(
    'Verzik - Reds',
    SplitType.TOB_VERZIK_REDS,
    130,
  ),
  [Column.TOB_VERZIK_P2]: splitColumn(
    'Verzik - P2',
    SplitType.TOB_VERZIK_P2,
    120,
  ),
  [Column.TOB_VERZIK_P3]: splitColumn(
    'Verzik - P3',
    SplitType.TOB_VERZIK_P3,
    120,
  ),
  [Column.INFERNO_WAVE_9]: splitColumn(
    'Inferno - W9',
    SplitType.INFERNO_WAVE_9_START,
    100,
    'Inferno - Wave 9',
  ),
  [Column.INFERNO_WAVE_18]: splitColumn(
    'Inferno - W18',
    SplitType.INFERNO_WAVE_18_START,
    100,
    'Inferno - Wave 18',
  ),
  [Column.INFERNO_WAVE_25]: splitColumn(
    'Inferno - W25',
    SplitType.INFERNO_WAVE_25_START,
    100,
    'Inferno - Wave 25',
  ),
  [Column.INFERNO_WAVE_35]: splitColumn(
    'Inferno - W35',
    SplitType.INFERNO_WAVE_35_START,
    100,
    'Inferno - Wave 35',
  ),
  [Column.INFERNO_WAVE_42]: splitColumn(
    'Inferno - W42',
    SplitType.INFERNO_WAVE_42_START,
    100,
    'Inferno - Wave 42',
  ),
  [Column.INFERNO_WAVE_50]: splitColumn(
    'Inferno - W50',
    SplitType.INFERNO_WAVE_50_START,
    100,
    'Inferno - Wave 50',
  ),
  [Column.INFERNO_WAVE_57]: splitColumn(
    'Inferno - W57',
    SplitType.INFERNO_WAVE_57_START,
    100,
    'Inferno - Wave 57',
  ),
  [Column.INFERNO_WAVE_60]: splitColumn(
    'Inferno - W60',
    SplitType.INFERNO_WAVE_60_START,
    100,
    'Inferno - Wave 60',
  ),
  [Column.INFERNO_WAVE_63]: splitColumn(
    'Inferno - W63',
    SplitType.INFERNO_WAVE_63_START,
    100,
    'Inferno - Wave 63',
  ),
  [Column.INFERNO_WAVE_66]: splitColumn(
    'Inferno - W66',
    SplitType.INFERNO_WAVE_66_START,
    100,
    'Inferno - Wave 66',
  ),
  [Column.INFERNO_WAVE_68]: splitColumn(
    'Inferno - W68',
    SplitType.INFERNO_WAVE_68_START,
    100,
    'Inferno - Wave 68',
  ),
  [Column.INFERNO_WAVE_69]: splitColumn(
    'Inferno - W69',
    SplitType.INFERNO_WAVE_69_START,
    100,
    'Inferno - Wave 69',
  ),
  [Column.COLOSSEUM_WAVE_1]: splitColumn(
    'Colo - W1',
    SplitType.COLOSSEUM_WAVE_1,
    100,
    'Colosseum - Wave 1',
  ),
  [Column.COLOSSEUM_WAVE_2]: splitColumn(
    'Colo - W2',
    SplitType.COLOSSEUM_WAVE_2,
    100,
    'Colosseum - Wave 2',
  ),
  [Column.COLOSSEUM_WAVE_3]: splitColumn(
    'Colo - W3',
    SplitType.COLOSSEUM_WAVE_3,
    100,
    'Colosseum - Wave 3',
  ),
  [Column.COLOSSEUM_WAVE_4]: splitColumn(
    'Colo - W4',
    SplitType.COLOSSEUM_WAVE_4,
    100,
    'Colosseum - Wave 4',
  ),
  [Column.COLOSSEUM_WAVE_5]: splitColumn(
    'Colo - W5',
    SplitType.COLOSSEUM_WAVE_5,
    100,
    'Colosseum - Wave 5',
  ),
  [Column.COLOSSEUM_WAVE_6]: splitColumn(
    'Colo - W6',
    SplitType.COLOSSEUM_WAVE_6,
    100,
    'Colosseum - Wave 6',
  ),
  [Column.COLOSSEUM_WAVE_7]: splitColumn(
    'Colo - W7',
    SplitType.COLOSSEUM_WAVE_7,
    100,
    'Colosseum - Wave 7',
  ),
  [Column.COLOSSEUM_WAVE_8]: splitColumn(
    'Colo - W8',
    SplitType.COLOSSEUM_WAVE_8,
    100,
    'Colosseum - Wave 8',
  ),
  [Column.COLOSSEUM_WAVE_9]: splitColumn(
    'Colo - W9',
    SplitType.COLOSSEUM_WAVE_9,
    100,
    'Colosseum - Wave 9',
  ),
  [Column.COLOSSEUM_WAVE_10]: splitColumn(
    'Colo - W10',
    SplitType.COLOSSEUM_WAVE_10,
    100,
    'Colosseum - Wave 10',
  ),
  [Column.COLOSSEUM_WAVE_11]: splitColumn(
    'Colo - W11',
    SplitType.COLOSSEUM_WAVE_11,
    100,
    'Colosseum - Wave 11',
  ),
  [Column.COLOSSEUM_WAVE_12]: splitColumn(
    'Sol Heredit',
    SplitType.COLOSSEUM_WAVE_12,
    100,
    'Sol Heredit Time',
  ),
  [Column.MOKHAIOTL_DELVE_1]: splitColumn(
    'Mok - D1',
    SplitType.MOKHAIOTL_DELVE_1,
    100,
    'Mokhaiotl - Delve 1',
  ),
  [Column.MOKHAIOTL_DELVE_2]: splitColumn(
    'Mok - D2',
    SplitType.MOKHAIOTL_DELVE_2,
    100,
    'Mokhaiotl - Delve 2',
  ),
  [Column.MOKHAIOTL_DELVE_3]: splitColumn(
    'Mok - D3',
    SplitType.MOKHAIOTL_DELVE_3,
    100,
    'Mokhaiotl - Delve 3',
  ),
  [Column.MOKHAIOTL_DELVE_4]: splitColumn(
    'Mok - D4',
    SplitType.MOKHAIOTL_DELVE_4,
    100,
    'Mokhaiotl - Delve 4',
  ),
  [Column.MOKHAIOTL_DELVE_5]: splitColumn(
    'Mok - D5',
    SplitType.MOKHAIOTL_DELVE_5,
    100,
    'Mokhaiotl - Delve 5',
  ),
  [Column.MOKHAIOTL_DELVE_6]: splitColumn(
    'Mok - D6',
    SplitType.MOKHAIOTL_DELVE_6,
    100,
    'Mokhaiotl - Delve 6',
  ),
  [Column.MOKHAIOTL_DELVE_7]: splitColumn(
    'Mok - D7',
    SplitType.MOKHAIOTL_DELVE_7,
    100,
    'Mokhaiotl - Delve 7',
  ),
  [Column.MOKHAIOTL_DELVE_8]: splitColumn(
    'Mok - D8',
    SplitType.MOKHAIOTL_DELVE_8,
    100,
    'Mokhaiotl - Delve 8',
  ),

  [Column.TOB_BLOAT_DOWN_COUNT]: {
    name: 'Down count',
    fullName: 'Bloat down count',
    align: 'right',
    renderer: (challenge) => challenge.tobStats?.bloatDownCount ?? '-',
    toggleFields: includeStats,
  },
  [Column.TOB_BLOAT_FIRST_DOWN_HP_PERCENT]: {
    name: '1st down HP',
    fullName: 'Bloat 1st down HP',
    align: 'right',
    renderer: (challenge) => {
      const hpPercent = challenge.tobStats?.bloatFirstDownHpPercent ?? null;
      return hpPercent !== null ? `${hpPercent.toFixed(1)}%` : '-';
    },
    field: 'tob:bloatFirstDownHpPercent',
    sortable: true,
    aggregate: { renderer: (value) => `${aggregateNumber(value)}%` },
    toggleFields: includeStats,
  },
  [Column.TOB_NYLOCAS_PRE_CAP_STALLS]: {
    name: 'Pre-cap stalls',
    fullName: 'Nylocas pre-cap stalls',
    align: 'right',
    renderer: (challenge) => challenge.tobStats?.nylocasPreCapStalls ?? '-',
    field: 'tob:nylocasPreCapStalls',
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TOB_NYLOCAS_POST_CAP_STALLS]: {
    name: 'Post-cap stalls',
    fullName: 'Nylocas post-cap stalls',
    align: 'right',
    renderer: (challenge) => challenge.tobStats?.nylocasPostCapStalls ?? '-',
    field: 'tob:nylocasPostCapStalls',
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TOB_VERZIK_REDS_COUNT]: {
    name: 'Reds spawns',
    fullName: 'Verzik reds spawns',
    align: 'right',
    renderer: (challenge) => challenge.tobStats?.verzikRedsCount ?? '-',
    field: 'tob:verzikRedsCount',
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TOB_XARPUS_HEALING]: {
    name: 'Xarpus heal',
    fullName: 'Xarpus healing',
    align: 'right',
    renderer: (challenge) => challenge.tobStats?.xarpusHealing ?? '-',
    field: 'tob:xarpusHealing',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },

  [Column.MOKHAIOTL_DELVE]: {
    name: 'Mok - Delve',
    fullName: 'Last Delve',
    align: 'right',
    renderer: (challenge) => challenge.mokhaiotlStats?.delve ?? '-',
    toggleFields: includeStats,
  },
  [Column.MOKHAIOTL_MAX_COMPLETED_DELVE]: {
    name: 'Mok - Completed',
    fullName: 'Max Competed Delve',
    align: 'right',
    renderer: (challenge) => challenge.mokhaiotlStats?.maxCompletedDelve ?? '-',
    field: 'mok:maxCompletedDelve',
    sortable: true,
    toggleFields: includeStats,
  },
  [Column.MOKHAIOTL_AVG_DEEP_DELVE_TICKS]: {
    name: 'Mok - Deep pace',
    fullName: 'Deep Delve Pace',
    align: 'right',
    renderer: (challenge) => {
      const ticks = challenge.mokhaiotlStats?.avgDeepDelveTicks ?? null;
      if (ticks === null) {
        return '-';
      }
      return ticksToFormattedSeconds(ticks);
    },
    field: 'mok:avgDeepDelveTicks',
    sortable: true,
    toggleFields: includeStats,
  },

  [Column.TOB_NYLOCAS_ENTRY]: splitColumn(
    'Nylo entry',
    SplitType.TOB_NYLO_START,
    120,
    'Nylocas entry',
  ),
  [Column.TOB_SOTETSEG_ENTRY]: splitColumn(
    'Sote entry',
    SplitType.TOB_SOTETSEG_START,
    120,
    'Sotetseg entry',
  ),
  [Column.TOB_XARPUS_ENTRY]: splitColumn(
    'Xarpus entry',
    SplitType.TOB_XARPUS_START,
    120,
    'Xarpus entry',
  ),
  [Column.TOB_VERZIK_ENTRY]: splitColumn(
    'Verzik entry',
    SplitType.TOB_VERZIK_START,
    120,
    'Verzik entry',
  ),
  [Column.COLOSSEUM_WAVE_3_ENTRY]: splitColumn(
    'Wave 3 entry',
    SplitType.COLOSSEUM_WAVE_3_START,
    130,
  ),
  [Column.COLOSSEUM_WAVE_4_ENTRY]: splitColumn(
    'Wave 4 entry',
    SplitType.COLOSSEUM_WAVE_4_START,
    130,
  ),
  [Column.COLOSSEUM_WAVE_5_ENTRY]: splitColumn(
    'Wave 5 entry',
    SplitType.COLOSSEUM_WAVE_5_START,
    130,
  ),
  [Column.COLOSSEUM_WAVE_6_ENTRY]: splitColumn(
    'Wave 6 entry',
    SplitType.COLOSSEUM_WAVE_6_START,
    130,
  ),
  [Column.COLOSSEUM_WAVE_7_ENTRY]: splitColumn(
    'Wave 7 entry',
    SplitType.COLOSSEUM_WAVE_7_START,
    130,
  ),
  [Column.COLOSSEUM_WAVE_8_ENTRY]: splitColumn(
    'Wave 8 entry',
    SplitType.COLOSSEUM_WAVE_8_START,
    130,
  ),
  [Column.COLOSSEUM_WAVE_9_ENTRY]: splitColumn(
    'Wave 9 entry',
    SplitType.COLOSSEUM_WAVE_9_START,
    130,
  ),
  [Column.COLOSSEUM_WAVE_10_ENTRY]: splitColumn(
    'Wave 10 entry',
    SplitType.COLOSSEUM_WAVE_10_START,
    140,
  ),
  [Column.COLOSSEUM_WAVE_11_ENTRY]: splitColumn(
    'Wave 11 entry',
    SplitType.COLOSSEUM_WAVE_11_START,
    140,
  ),
  [Column.COLOSSEUM_WAVE_12_ENTRY]: splitColumn(
    'Sol Heredit entry',
    SplitType.COLOSSEUM_WAVE_12_START,
    160,
  ),
  [Column.MOKHAIOTL_DELVE_3_ENTRY]: splitColumn(
    'Delve 3 entry',
    SplitType.MOKHAIOTL_DELVE_3_START,
    130,
  ),
  [Column.MOKHAIOTL_DELVE_4_ENTRY]: splitColumn(
    'Delve 4 entry',
    SplitType.MOKHAIOTL_DELVE_4_START,
    130,
  ),
  [Column.MOKHAIOTL_DELVE_5_ENTRY]: splitColumn(
    'Delve 5 entry',
    SplitType.MOKHAIOTL_DELVE_5_START,
    130,
  ),
  [Column.MOKHAIOTL_DELVE_6_ENTRY]: splitColumn(
    'Delve 6 entry',
    SplitType.MOKHAIOTL_DELVE_6_START,
    130,
  ),
  [Column.MOKHAIOTL_DELVE_7_ENTRY]: splitColumn(
    'Delve 7 entry',
    SplitType.MOKHAIOTL_DELVE_7_START,
    130,
  ),
  [Column.MOKHAIOTL_DELVE_8_ENTRY]: splitColumn(
    'Delve 8 entry',
    SplitType.MOKHAIOTL_DELVE_8_START,
    130,
  ),
  [Column.TFA_GUARDIAN]: splitColumn(
    'Guardian',
    SplitType.TFA_GUARDIAN,
    100,
    'Guardian Time',
  ),
  [Column.TFA_GUARDIAN_ENRAGE]: splitColumn(
    'Guardian enrage',
    SplitType.TFA_GUARDIAN_ENRAGE,
    140,
  ),
  [Column.TFA_GUARDIAN_DOWN_COUNT]: {
    name: 'Guardian downs',
    fullName: 'Guardian down count',
    align: 'right',
    renderer: (challenge) => challenge.tfaStats?.guardianDownCount ?? '-',
    field: 'tfa:guardianDownCount',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_EZEKIEL]: splitColumn(
    'Ezekiel',
    SplitType.TFA_EZEKIEL,
    100,
    'Ezekiel Time',
  ),
  [Column.TFA_BORK]: splitColumn('Bork', SplitType.TFA_BORK, 100, 'Bork Time'),
  [Column.TFA_BORK_CANNONBALLS_HIT]: {
    name: 'Bombs hit',
    fullName: 'Bork bombs hit',
    align: 'right',
    renderer: (challenge) => challenge.tfaStats?.borkCannonballsHit ?? '-',
    field: 'tfa:borkCannonballsHit',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_BORK_CANNONBALLS_MISSED]: {
    name: 'Bombs missed',
    fullName: 'Bork bombs missed',
    align: 'right',
    renderer: (challenge) => challenge.tfaStats?.borkCannonballsMissed ?? '-',
    field: 'tfa:borkCannonballsMissed',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_ROW_2_ENTRY]: splitColumn(
    'Row 2 entry',
    SplitType.TFA_ROW_2_START,
    120,
  ),
  [Column.TFA_MOIA]: splitColumn('Moia', SplitType.TFA_MOIA, 100, 'Moia Time'),
  [Column.TFA_MOIA_ENRAGE]: splitColumn(
    'Moia enrage',
    SplitType.TFA_MOIA_ENRAGE,
    140,
  ),
  [Column.TFA_MOIA_BINDERS_KILLED_PRE_ENRAGE]: {
    name: 'Binders pre-enrage',
    fullName: 'Moia binders killed pre-enrage',
    align: 'right',
    renderer: (challenge) =>
      challenge.tfaStats?.moiaBindersKilledPreEnrage ?? '-',
    field: 'tfa:moiaBindersKilledPreEnrage',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_MOIA_BINDERS_KILLED_POST_ENRAGE]: {
    name: 'Binders post-enrage',
    fullName: 'Moia binders killed post-enrage',
    align: 'right',
    renderer: (challenge) =>
      challenge.tfaStats?.moiaBindersKilledPostEnrage ?? '-',
    field: 'tfa:moiaBindersKilledPostEnrage',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_MOIA_CHANT_COUNT]: {
    name: 'Countdowns',
    fullName: 'Moia countdowns',
    align: 'right',
    renderer: (challenge) => challenge.tfaStats?.moiaChantCount ?? '-',
    field: 'tfa:moiaChantCount',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_DREADNOTH]: splitColumn(
    'Dreadnoth',
    SplitType.TFA_DREADNOTH,
    110,
    'Dreadnoth Time',
  ),
  [Column.TFA_ROW_3_ENTRY]: splitColumn(
    'Row 3 entry',
    SplitType.TFA_ROW_3_START,
    120,
  ),
  [Column.TFA_DAGONHAI]: splitColumn(
    "Dagon'hai",
    SplitType.TFA_DAGONHAI,
    110,
    "Dagon'hai Time",
  ),
  [Column.TFA_XARTH]: splitColumn(
    'Xarth',
    SplitType.TFA_XARTH,
    100,
    'Xarth Time',
  ),
  [Column.TFA_XARTH_CORPSES_LEAKED]: {
    name: 'Corpses leaked',
    fullName: 'Xarth corpses leaked',
    align: 'right',
    renderer: (challenge) => challenge.tfaStats?.xarthCorpsesLeaked ?? '-',
    field: 'tfa:xarthCorpsesLeaked',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_OCELLUS_ENTRY]: splitColumn(
    'Ocellus entry',
    SplitType.TFA_FINAL_START,
    130,
  ),
  [Column.TFA_OCELLUS]: splitColumn(
    'Ocellus',
    SplitType.TFA_OCELLUS,
    100,
    'Ocellus Time',
  ),
  [Column.TFA_OCELLUS_P1]: splitColumn(
    'Ocellus - P1',
    SplitType.TFA_OCELLUS_P1,
    120,
  ),
  [Column.TFA_OCELLUS_P2_END]: splitColumn(
    'Ocellus - P2 End',
    SplitType.TFA_OCELLUS_P2_END,
    150,
  ),
  [Column.TFA_OCELLUS_P3_END]: splitColumn(
    'Ocellus - P3 End',
    SplitType.TFA_OCELLUS_P3_END,
    150,
  ),
  [Column.TFA_OCELLUS_P2]: splitColumn(
    'Ocellus - P2',
    SplitType.TFA_OCELLUS_P2,
    120,
  ),
  [Column.TFA_OCELLUS_P3Q1]: splitColumn(
    'Ocellus - P3 Q1',
    SplitType.TFA_OCELLUS_P3Q1,
    140,
  ),
  [Column.TFA_OCELLUS_P3Q2]: splitColumn(
    'Ocellus - P3 Q2',
    SplitType.TFA_OCELLUS_P3Q2,
    140,
  ),
  [Column.TFA_OCELLUS_P3Q3]: splitColumn(
    'Ocellus - P3 Q3',
    SplitType.TFA_OCELLUS_P3Q3,
    140,
  ),
  [Column.TFA_OCELLUS_P3]: splitColumn(
    'Ocellus - P3',
    SplitType.TFA_OCELLUS_P3,
    120,
  ),
  [Column.TFA_OCELLUS_P4]: splitColumn(
    'Ocellus - P4',
    SplitType.TFA_OCELLUS_P4,
    120,
  ),
  [Column.TFA_OCELLUS_P3_START_HP_PERCENT]: {
    name: 'P3 start HP',
    fullName: 'Ocellus P3 start HP',
    align: 'right',
    renderer: (challenge) => {
      const hpPercent = challenge.tfaStats?.ocellusP3StartHpPercent ?? null;
      return hpPercent !== null ? `${hpPercent.toFixed(1)}%` : '-';
    },
    field: 'tfa:ocellusP3StartHpPercent',
    sortable: true,
    aggregate: { renderer: (value) => `${aggregateNumber(value)}%` },
    toggleFields: includeStats,
  },
  [Column.TFA_OCELLUS_P3_UNTETHER_COUNT]: {
    name: 'Untether count',
    fullName: 'Ocellus untether count',
    align: 'right',
    renderer: (challenge) => challenge.tfaStats?.ocellusP3UntetherCount ?? '-',
    field: 'tfa:ocellusP3UntetherCount',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
  [Column.TFA_OCELLUS_P4_MELEE_PHASES]: {
    name: 'P4 melee phases',
    fullName: 'Ocellus P4 melee phases',
    align: 'right',
    renderer: (challenge) => challenge.tfaStats?.ocellusP4MeleePhases ?? '-',
    field: 'tfa:ocellusP4MeleePhases',
    sortable: true,
    aggregate: { renderer: aggregateNumber },
    toggleFields: includeStats,
  },
};

type ContextMenu = {
  x: number;
  y: number;
  heading?: {
    column: Column;
  };
  challenge?: {
    index: number;
    column: Column;
  };
  multipleChallenges?: number[];
};

const UUID_COLUMN: SelectedColumn = { column: Column.UUID };

/**
 * Returns the extra fields that should be loaded based on the selected columns.
 * @param columns List of selected columns.
 * @returns Additional fields to load.
 */
export function extraFieldsForColumns(
  columns: SelectedColumn[],
): ExtraChallengeFields {
  let extraFields: ExtraChallengeFields = {};
  for (const column of columns) {
    const toggleFields = COLUMNS[column.column].toggleFields;
    if (toggleFields !== undefined) {
      extraFields = toggleFields(extraFields, true);
    }
  }
  return extraFields;
}

type TableProps = {
  challenges: ChallengeOverview[];
  context: SearchContext;
  setContext: Dispatch<SetStateAction<SearchContext>>;
  loading: boolean;
  totalCount: number;
  loadError: { message: string; details?: string } | null;
  onRetry?: () => void;
};

export default function Table(props: TableProps) {
  const router = useRouter();
  const display = useContext(DisplayContext);

  const tableRef = useRef<HTMLTableElement>(null);
  const headingRef = useRef<HTMLTableSectionElement>(null);

  const [contextMenu, setContextMenu] = useState<ContextMenu | null>(null);
  const [columnsModalOpen, setColumnsModalOpen] = useState(false);

  const [selectedChallenges, setSelectedChallenges] = useState<number[]>([]);
  const [lastClickedChallenge, setLastClickedChallenge] = useState<
    [number, number] | null
  >(null);

  const isCompact = display.isCompact();

  useEffect(() => {
    const menuListener = (e: MouseEvent) => {
      if (tableRef.current?.contains(e.target as Node)) {
        e.preventDefault();

        const menu: ContextMenu = {
          y: e.clientY,
          x: isCompact ? 60 : e.clientX,
        };

        let target: HTMLElement | null = e.target as HTMLElement;
        if (target.tagName !== 'TD' && target.tagName !== 'TH') {
          target = target.closest('td, th');
        }

        if (target === null) {
          return;
        }

        const [type, ...rest] = (target.dataset.context ?? '').split(':');
        switch (type) {
          case 'heading': {
            const column = rest[0] as Column;
            menu.heading = { column };
            break;
          }

          case 'row': {
            const index = Number.parseInt(rest[0]);
            const column = rest[1] as Column;

            if (selectedChallenges.length > 1) {
              menu.multipleChallenges = selectedChallenges;
            } else {
              menu.challenge = { index, column };
              setSelectedChallenges([index]);
            }
            break;
          }
        }

        setContextMenu(menu);
      } else {
        setContextMenu(null);
      }
    };
    window.addEventListener('contextmenu', menuListener);
    return () => {
      window.removeEventListener('contextmenu', menuListener);
    };
  }, [selectedChallenges, isCompact]);

  const {
    activeColumns: selectedColumns,
    setActiveColumns: setSelectedColumns,
    presets,
    setPresets,
  } = useSearchPresets();

  const aggregateFields = useMemo(
    () =>
      selectedColumns
        .map((c) => COLUMNS[c.column])
        .filter(
          (info) => info.aggregate !== undefined && info.field !== undefined,
        )
        .map((info) => info.field!),
    [selectedColumns],
  );

  // Only request aggregates if the selected filters define a meaningful
  // result set.
  const showAggregates =
    aggregateFields.length > 0 &&
    aggregatesAreMeaningful(props.context.filters);
  const { stats: aggregateStats, loading: aggregateLoading } =
    useAggregateStats(
      props.context.filters,
      showAggregates ? aggregateFields : [],
      props.context.sort,
    );

  useEffect(() => setSelectedChallenges([]), [props.challenges]);

  const { setContext } = props;

  const removeColumn = useCallback(
    (col: Column) => {
      const column = COLUMNS[col];
      const newColumns = selectedColumns.filter((c) => c.column !== col);
      setSelectedColumns(newColumns);

      if (column.toggleFields) {
        setContext((context) => ({
          ...context,
          extraFields: column.toggleFields!(context.extraFields, false),
        }));
      }
    },
    [selectedColumns, setSelectedColumns, setContext],
  );

  const setAllColumns = useCallback(
    (columns: SelectedColumn[]) => {
      setSelectedColumns(columns);
      setContext((prev) => ({
        ...prev,
        extraFields: extraFieldsForColumns(columns),
      }));
    },
    [setSelectedColumns, setContext],
  );

  const applyPreset = useCallback(
    (preset: PresetColumns) => {
      setAllColumns(preset.columns);
    },
    [setAllColumns],
  );

  const columnsModal = useMemo(
    () => (
      <ColumnsModal
        close={() => setColumnsModalOpen(false)}
        open={columnsModalOpen}
        selectedColumns={selectedColumns}
        setAllColumns={setAllColumns}
        presets={presets}
        setPresets={setPresets}
      />
    ),
    [columnsModalOpen, selectedColumns, setAllColumns, presets, setPresets],
  );

  const allColumns = [UUID_COLUMN, ...selectedColumns];

  const summaryColumns: SummaryColumn[] = allColumns.map((c) => {
    const column = COLUMNS[c.column];
    let width = column.width;
    if (width !== undefined && display.isCompact()) {
      width = Math.floor(width * 0.9);
    }
    return {
      key: c.column,
      field: column.field,
      render: column.aggregate?.renderer,
      align: column.align,
      width,
    };
  });

  return (
    <>
      <div className={styles.tableHeader}>
        <h3>
          <i className="fas fa-table" />
          Challenges
          <span className={styles.totalCount}>
            ({props.totalCount.toLocaleString()})
          </span>
        </h3>
      </div>
      <div className={styles.wrapper}>
        <table className={styles.table} ref={tableRef}>
          <thead ref={headingRef}>
            <tr>
              {allColumns.map((c) => {
                const column = COLUMNS[c.column];
                let content;

                if (props.context.sort && column.sortable && column.field) {
                  const field = column.field as SortableFields;
                  const mainSort = props.context.sort[0];
                  let icon;
                  let nextSort: SortQuery<SortableFields>[];
                  const currentSort = mainSort.slice(1);
                  if (currentSort === field) {
                    icon = (
                      <i
                        className={`fas fa-sort-${mainSort.startsWith('+') ? 'up' : 'down'}`}
                      />
                    );
                    nextSort = mainSort.startsWith('+')
                      ? [`-${field}`]
                      : currentSort === 'startTime'
                        ? ['+startTime']
                        : ['-startTime'];
                  } else {
                    icon = <i className="fas fa-sort" />;
                    nextSort = [`+${field}`];
                  }
                  content = (
                    <button
                      onClick={() =>
                        props.setContext((context) => ({
                          ...context,
                          sort: nextSort,
                          pagination: {},
                        }))
                      }
                    >
                      {column.name} {icon}
                    </button>
                  );
                } else {
                  content = <span>{column.name}</span>;
                }

                let width = column.width;
                if (width !== undefined && display.isCompact()) {
                  width = Math.floor(width * 0.9);
                }

                return (
                  <th
                    key={c.column}
                    data-context={`heading:${c.column}`}
                    style={{ width }}
                  >
                    {content}
                  </th>
                );
              })}
              <th className={styles.addColumns}>
                <button onClick={() => setColumnsModalOpen(true)}>
                  <i className="fas fa-plus" />
                  <span className="sr-only">Add columns</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {props.loadError ? (
              <tr>
                <td colSpan={allColumns.length + 1}>
                  <div className={styles.emptyState}>
                    <i className="fas fa-triangle-exclamation" />
                    <p className={styles.title}>{props.loadError.message}</p>
                    {props.loadError.details ? (
                      <p className={styles.hint}>{props.loadError.details}</p>
                    ) : null}
                    {props.onRetry ? (
                      <div className={styles.actions}>
                        <Button
                          simple
                          onClick={props.onRetry}
                          disabled={props.loading}
                        >
                          <i className="fas fa-rotate-right" />
                          Retry
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </td>
              </tr>
            ) : props.challenges.length > 0 ? (
              props.challenges.map((challenge, i) => (
                <tr
                  key={challenge.uuid}
                  className={
                    selectedChallenges.includes(i)
                      ? styles.selectedChallenge
                      : ''
                  }
                  onClick={(e) => {
                    const now = Date.now();
                    if (lastClickedChallenge !== null) {
                      const [id, time] = lastClickedChallenge;
                      if (id === i && now - time < DOUBLE_CLICK_THRESHOLD) {
                        router.push(
                          challengeUrl(challenge.type, challenge.uuid),
                        );
                        return;
                      }
                    }

                    setLastClickedChallenge([i, now]);

                    setSelectedChallenges((selected) => {
                      if (e.ctrlKey || e.metaKey) {
                        if (selected.includes(i)) {
                          return selected.filter((j) => j !== i);
                        }
                        return [...selected, i];
                      }

                      if (e.shiftKey) {
                        if (selected.length === 0) {
                          return [i];
                        }

                        const start = Math.min(selected[0], i);
                        const end = Math.max(selected[0], i);
                        return Array.from(
                          { length: end - start + 1 },
                          (_, j) => j + start,
                        );
                      }

                      if (selected.length > 1) {
                        return [i];
                      }

                      return selected[0] === i ? [] : [i];
                    });
                  }}
                >
                  {allColumns.map((c) => {
                    const column = COLUMNS[c.column];
                    const align = column.align ?? 'left';
                    let width = column.width;
                    if (width !== undefined && display.isCompact()) {
                      width = Math.floor(width * 0.9);
                    }
                    return (
                      <td
                        key={c.column}
                        data-context={`row:${i}:${c.column}`}
                        style={{ textAlign: align, width }}
                      >
                        {column.renderer(challenge)}
                      </td>
                    );
                  })}
                  <td style={{ width: 40, padding: 0 }} />
                </tr>
              ))
            ) : (
              !props.loading && (
                <tr>
                  <td colSpan={allColumns.length + 1}>
                    <div className={styles.emptyState}>
                      <i className="fas fa-search" />
                      <p className={styles.title}>
                        No challenges match your filters
                      </p>
                      <p className={styles.hint}>
                        Try adjusting filters or clearing them.
                      </p>
                      <div className={styles.actions}>
                        <Button
                          simple
                          onClick={() =>
                            props.setContext((prev) => ({
                              ...prev,
                              filters: defaultSearchFilters(),
                              pagination: {},
                            }))
                          }
                        >
                          Clear filters
                        </Button>
                      </div>
                    </div>
                  </td>
                </tr>
              )
            )}
          </tbody>
          {aggregateFields.length > 0 &&
            props.loadError === null &&
            props.challenges.length > 0 && (
              <SummaryFooter
                columns={summaryColumns}
                stats={aggregateStats}
                loading={aggregateLoading}
                meaningful={showAggregates}
              />
            )}
        </table>
      </div>
      {contextMenu && (
        <ContextMenu
          context={contextMenu}
          challenges={props.challenges}
          onClose={() => setContextMenu(null)}
          openColumnsModal={() => setColumnsModalOpen(true)}
          removeColumn={removeColumn}
          router={router}
          setContext={props.setContext}
          presets={presets}
          applyPreset={applyPreset}
        />
      )}
      {columnsModal}
    </>
  );
}

const DOUBLE_CLICK_THRESHOLD = 300;

function ContextMenu({
  challenges,
  context,
  onClose,
  openColumnsModal,
  setContext,
  removeColumn,
  router,
  presets,
  applyPreset,
}: {
  challenges: ChallengeOverview[];
  context: ContextMenu;
  onClose: () => void;
  openColumnsModal: () => void;
  setContext: Dispatch<SetStateAction<SearchContext>>;
  removeColumn: (col: Column) => void;
  router: ReturnType<typeof useRouter>;
  presets: PresetColumns[];
  applyPreset: (preset: PresetColumns) => void;
}) {
  const items: MenuItem[] = [];

  if (context.multipleChallenges) {
    const allChallenges = context.multipleChallenges.map((i) => challenges[i]);

    items.push({
      label: `${context.multipleChallenges.length} challenges selected`,
    });
    items.push(MENU_DIVIDER);
    items.push({
      label: 'Copy IDs',
      customAction: () => {
        void navigator.clipboard.writeText(
          allChallenges.map((c) => c.uuid).join('\n'),
        );
      },
    });
  }

  if (context.heading !== undefined) {
    const column = COLUMNS[context.heading.column];

    if (column.name !== '') {
      if (column.sortable && column.field) {
        const field = column.field as SortableFields;
        items.push({
          label: `Sort by ${column.fullName ?? column.name}`,
          icon: 'fas fa-arrow-up-wide-short',
          customAction: () =>
            setContext((context) => ({
              ...context,
              sort: [`+${field}`],
              pagination: {},
            })),
        });
        items.push({
          label: `Sort by ${column.fullName ?? column.name}`,
          icon: 'fas fa-arrow-down-wide-short',
          customAction: () =>
            setContext((context) => ({
              ...context,
              sort: [`-${field}`],
              pagination: {},
            })),
        });
      }

      if (items.length > 0) {
        items.push(MENU_DIVIDER);
      }

      items.push({
        label: `Remove column ${column.name}`,
        customAction: () => removeColumn(context.heading!.column),
      });
    }

    const allPresets = [DEFAULT_PRESET, ...presets];
    if (allPresets.length > 0) {
      items.push({
        label: 'Column presets',
        icon: 'fas fa-layer-group',
        subMenu: allPresets.map((preset) => ({
          label: preset.name,
          customAction: () => applyPreset(preset),
        })),
      });
    }

    items.push({
      label: 'Manage columns…',
      customAction: openColumnsModal,
    });
  }

  if (context.challenge !== undefined) {
    const challenge = challenges[context.challenge.index];

    if (context.challenge.column === Column.PARTY) {
      items.push({
        label: challenge.party.map((p) => p.username).join(', '),
        wrap: true,
      });
      items.push(MENU_DIVIDER);
    }

    items.push({
      label: 'View challenge',
      customAction: () =>
        router.push(challengeUrl(challenge.type, challenge.uuid)),
    });

    items.push({
      label: 'Find similar challenges',
      customAction: () => {
        setContext((prev) => ({
          ...prev,
          filters: {
            ...prev.filters,
            party: challenge.party
              .map((p) => p.currentUsername)
              .filter((username) => !isAnonymousPlayerName(username)),
            scale: [challenge.party.length],
            type: [challenge.type],
          },
        }));
      },
    });

    items.push({
      label: 'Copy URL',
      customAction: () => {
        void navigator.clipboard.writeText(
          window.location.origin + challengeUrl(challenge.type, challenge.uuid),
        );
      },
    });
    items.push({
      label: 'Copy ID',
      customAction: () => {
        void navigator.clipboard.writeText(challenge.uuid);
      },
    });
  }

  return <Menu items={items} onClose={onClose} open position={context} />;
}

enum DraggingHighlight {
  NONE,
  HINT,
  ACTIVE,
}

type DraggingHighlights = [DraggingHighlight, DraggingHighlight];

const COLUMN_ENTRY_HEIGHT = 20;
const COLUMN_PADDING = 2;
const TOTAL_COLUMN_HEIGHT = COLUMN_ENTRY_HEIGHT + COLUMN_PADDING * 2;

type ConfirmAction = {
  message: string;
  action: () => void;
  customContent?: React.ReactNode;
  yesButton?: string;
  noButton?: string;
  variant?: 'primary' | 'danger';
};

const DEFAULT_PRESET: PresetColumns = {
  name: 'Default',
  id: 0,
  columns: DEFAULT_SELECTED_COLUMNS,
};

function ColumnsModal({
  close,
  open,
  selectedColumns,
  setAllColumns,
  presets,
  setPresets,
}: {
  close: () => void;
  open: boolean;
  selectedColumns: SelectedColumn[];
  setAllColumns: (columns: SelectedColumn[]) => void;
  presets: PresetColumns[];
  setPresets: (presets: PresetColumns[]) => void;
}) {
  const [columns, setColumns] = useState<SelectedColumn[]>(selectedColumns);
  const [searchQuery, setSearchQuery] = useState('');

  const [dragging, setDragging] = useState<Column | null>(null);
  const [lastClick, setLastClick] = useState<[Column, number] | null>(null);
  const [newIndex, setNewIndex] = useState<number | null>(null);

  const [[selectedHighlight, availableHighlight], setHighlights] =
    useState<DraggingHighlights>([
      DraggingHighlight.NONE,
      DraggingHighlight.NONE,
    ]);

  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );

  const stopDragging = () => {
    setDragging(null);
    setNewIndex(null);
    setHighlights([DraggingHighlight.NONE, DraggingHighlight.NONE]);
  };

  useEffect(() => {
    setColumns(selectedColumns);
  }, [selectedColumns]);

  const allPresets = [DEFAULT_PRESET, ...presets];

  const selectedRef = useRef<HTMLDivElement>(null);
  const availableRef = useRef<HTMLDivElement>(null);

  function columnListEntry(col: Column) {
    const column = COLUMNS[col];

    return (
      <div
        className={`${styles.column} ${col === dragging ? styles.selected : ''}`}
        key={col}
        onMouseDown={() => {
          const isSelected = columns.some((c) => c.column === col);

          if (lastClick !== null) {
            const [last, time] = lastClick;
            if (last === col && Date.now() - time < DOUBLE_CLICK_THRESHOLD) {
              if (isSelected) {
                setColumns(columns.filter((c) => c.column !== col));
              } else {
                setColumns([...columns, { column: col }]);
              }
              stopDragging();
              setLastClick(null);
              return;
            }
          }

          setDragging(col);
          setLastClick([col, Date.now()]);
        }}
        onMouseUp={() => {
          stopDragging();
        }}
        style={{
          height: TOTAL_COLUMN_HEIGHT,
          padding: `${COLUMN_PADDING}px 4px`,
        }}
      >
        {column.fullName ?? column.name}
      </div>
    );
  }

  function onMouseMove(e: React.MouseEvent) {
    if (dragging === null) {
      return;
    }

    const isSelected = columns.some((c) => c.column === dragging);

    let highlights: DraggingHighlights = [
      DraggingHighlight.NONE,
      DraggingHighlight.NONE,
    ];

    if (isSelected) {
      if (availableRef.current!.contains(e.target as Node)) {
        highlights[1] = DraggingHighlight.ACTIVE;
      }
    }

    if (selectedRef.current!.contains(e.target as Node)) {
      highlights = [DraggingHighlight.ACTIVE, DraggingHighlight.NONE];

      // Reorder columns.
      const rect = selectedRef.current!.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const index = Math.min(
        Math.max(Math.floor(y / TOTAL_COLUMN_HEIGHT), 0),
        columns.length,
      );
      setNewIndex(index);
    } else {
      setNewIndex(null);
    }

    setHighlights(highlights);
  }

  function onMouseUp(e: React.MouseEvent) {
    if (dragging === null) {
      return;
    }

    if (
      columns.some((c) => c.column === dragging) &&
      availableRef.current!.contains(e.target as Node)
    ) {
      setColumns(columns.filter((c) => c.column !== dragging));
    }

    if (newIndex !== null) {
      setColumns((existing) => {
        if (existing.some((c) => c.column === dragging)) {
          return [
            ...columns.slice(0, newIndex).filter((c) => c.column !== dragging),
            { column: dragging },
            ...columns.slice(newIndex).filter((c) => c.column !== dragging),
          ];
        }

        return [
          ...columns.slice(0, newIndex),
          { column: dragging },
          ...columns.slice(newIndex),
        ];
      });
    }

    stopDragging();
  }

  useEffect(() => {
    window.addEventListener('mouseup', stopDragging);
    return () => window.removeEventListener('mouseup', stopDragging);
  }, [setDragging, setHighlights]);

  const modified =
    columns.length !== selectedColumns.length ||
    columns.some((c, i) => c !== selectedColumns[i]);

  function tryClose() {
    if (confirmAction !== null) {
      setConfirmAction(null);
      return;
    }
    if (modified) {
      setConfirmAction({
        message: 'Exit without saving?',
        action: () => {
          setColumns(selectedColumns);
          close();
        },
      });
    } else {
      close();
    }
  }

  function loadPreset(preset: PresetColumns) {
    setConfirmAction({
      message: `Load preset ${preset.name}?`,
      action: () => {
        setAllColumns(preset.columns);
      },
    });
  }

  const listClass = (highlight: DraggingHighlight) => {
    let className = styles.columnsList;
    if (dragging !== null) {
      className += ` ${styles.dragging}`;
      if (highlight === DraggingHighlight.HINT) {
        className += ` ${styles.hint}`;
      } else if (highlight === DraggingHighlight.ACTIVE) {
        className += ` ${styles.active}`;
      }
    }
    return className;
  };

  return (
    <Modal
      className={styles.columnsModal}
      open={open}
      onClose={tryClose}
      header="Manage columns"
    >
      <div
        className={styles.selection}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
      >
        <div className={listClass(selectedHighlight)} ref={selectedRef}>
          <label className={styles.label}>
            <i className="fas fa-check-circle" />
            Selected
          </label>
          <div className={styles.listWrapper}>
            {columns
              .filter((c) => COLUMNS[c.column].name !== '')
              .map((c) => columnListEntry(c.column))}
            {newIndex !== null && (
              <div
                className={styles.insertion}
                style={{
                  position: 'absolute',
                  top: newIndex * (TOTAL_COLUMN_HEIGHT + 2),
                  left: '12px',
                  width: 'calc(100% - 24px)',
                }}
              >
                <i className="fas fa-caret-right" />
                <i className="fas fa-caret-left" />
              </div>
            )}
          </div>
        </div>
        <div className={listClass(availableHighlight)} ref={availableRef}>
          <label className={styles.label}>
            <i className="fas fa-plus-circle" />
            Available
          </label>
          <input
            className={styles.columnSearch}
            type="text"
            placeholder="Search columns..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <div className={styles.listWrapper}>
            {(() => {
              const query = searchQuery.trim().toLowerCase();
              const matches = (col: Column) => {
                const info = COLUMNS[col];
                if (query === '') {
                  return true;
                }
                return (
                  info.name.toLowerCase().includes(query) ||
                  (info.fullName?.toLowerCase().includes(query) ?? false)
                );
              };
              return COLUMN_GROUPS.map((group) => {
                const available = group.columns.filter(
                  (col) =>
                    columns.every((c) => c.column !== col) &&
                    COLUMNS[col].name !== '' &&
                    matches(col),
                );
                if (available.length === 0) {
                  return null;
                }
                return (
                  <div key={group.label} className={styles.columnGroup}>
                    <div className={styles.groupHeading}>{group.label}</div>
                    {available.map(columnListEntry)}
                  </div>
                );
              });
            })()}
          </div>
        </div>
        <div className={styles.columnsList}>
          <label className={styles.label}>
            <i className="fas fa-bookmark" />
            Presets
          </label>
          <div className={styles.listWrapper}>
            {allPresets.map((preset) => (
              <div
                className={styles.column}
                key={preset.id}
                onClick={() => loadPreset(preset)}
                style={{
                  height: TOTAL_COLUMN_HEIGHT,
                  padding: `${COLUMN_PADDING}px 4px`,
                }}
              >
                <span>{preset.name}</span>
                {preset !== DEFAULT_PRESET && (
                  <i
                    className="fas fa-trash"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmAction({
                        message: `Delete preset ${preset.name}?`,
                        action: () => {
                          setPresets(presets.filter((p) => p.id !== preset.id));
                        },
                        yesButton: 'Delete',
                        variant: 'danger',
                      });
                    }}
                  />
                )}
              </div>
            ))}
            <div
              className={styles.column}
              style={{
                height: TOTAL_COLUMN_HEIGHT,
                padding: `${COLUMN_PADDING}px 4px`,
                opacity: 0.8,
              }}
              onClick={() => {
                setConfirmAction({
                  message: 'Save selected columns as preset?',
                  action: () => {
                    const input = document.getElementById('new-preset-name');
                    if (!input || !(input instanceof HTMLInputElement)) {
                      return;
                    }

                    const newPresets = [
                      ...presets,
                      {
                        name: input.value,
                        id: presets.length + 1,
                        columns,
                      },
                    ];
                    setPresets(newPresets);
                  },
                  customContent: (
                    <div className={styles.presetInput}>
                      <Input
                        autoFocus
                        id="new-preset-name"
                        label="Preset name"
                        pattern="[a-zA-Z0-9 _-]{1,50}"
                        required
                      />
                    </div>
                  ),
                  yesButton: 'Save',
                  noButton: 'Cancel',
                });
              }}
            >
              <i className="fas fa-plus" />
              New Preset…
            </div>
          </div>
        </div>
      </div>
      <div className={styles.modalFooter}>
        <Button
          disabled={!modified}
          onClick={() => {
            setAllColumns(columns);
          }}
        >
          Accept
        </Button>
        <Button
          disabled={!modified}
          onClick={() => setColumns(selectedColumns)}
        >
          Reset
        </Button>
        <Button simple onClick={tryClose}>
          Close
        </Button>
      </div>
      {confirmAction && (
        <div className={styles.dimmer}>
          <form
            className={styles.confirm}
            onSubmit={() => {
              confirmAction.action();
              setConfirmAction(null);
            }}
          >
            <p className={styles.message}>{confirmAction.message}</p>
            {confirmAction.customContent}
            <div className={styles.confirmActions}>
              <Button type="submit" variant={confirmAction.variant}>
                {confirmAction.yesButton ?? 'Yes'}
              </Button>
              <Button simple onClick={() => setConfirmAction(null)}>
                {confirmAction.noButton ?? 'No'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}
