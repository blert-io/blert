import { ChallengeStatus, ChallengeType, Stage } from '@blert/common';

import { ExtraChallengeFields, SortableFields } from '@/actions/challenge';
import { SortQuery } from '@/actions/query';
import { Comparator } from '@/components/tick-input';
import {
  TFA_SCALAR_FIELDS,
  TfaScalarField,
  tfaBossFromToken,
} from '@/utils/tfa';
import { NextSearchParams, stagePath, UrlParam, UrlParams } from '@/utils/url';

import {
  SharedFilters,
  applySharedFilterParam,
  countSharedFilters,
  emptySharedFilters,
  numericList,
  sharedFiltersToUrlParams,
} from '../shared-filters';

function serializeComparator(comparator: Comparator): string {
  switch (comparator) {
    case Comparator.EQUAL:
      return 'eq';
    case Comparator.LESS_THAN:
      return 'lt';
    case Comparator.GREATER_THAN:
      return 'gt';
    case Comparator.LESS_THAN_OR_EQUAL:
      return 'le';
    case Comparator.GREATER_THAN_OR_EQUAL:
      return 'ge';
  }
}

function parseComparatorParam<T extends number>(
  value: string,
): [Comparator, T] | null {
  let comparator: Comparator;

  if (value.startsWith('eq')) {
    comparator = Comparator.EQUAL;
  } else if (value.startsWith('le')) {
    comparator = Comparator.LESS_THAN_OR_EQUAL;
  } else if (value.startsWith('ge')) {
    comparator = Comparator.GREATER_THAN_OR_EQUAL;
  } else if (value.startsWith('lt')) {
    comparator = Comparator.LESS_THAN;
  } else if (value.startsWith('gt')) {
    comparator = Comparator.GREATER_THAN;
  } else {
    return null;
  }

  const num = parseFloat(value.slice(2));
  if (isNaN(num)) {
    return null;
  }

  return [comparator, num as T];
}

export type TobFilters = {
  bloatDowns: Map<number, [Comparator, number]>;
  bloatDownCount: [Comparator, number] | null;
  bloatFirstDownHpPercent: [Comparator, number] | null;
  nylocasPreCapStalls: [Comparator, number] | null;
  nylocasPostCapStalls: [Comparator, number] | null;
  xarpusHealing: [Comparator, number] | null;
  verzikRedsCount: [Comparator, number] | null;
};

const EXCLUDED_TFA_FIELDS = new Set([
  'xarthCorpsesIgnored',
  'xarthCorpsesDoused',
  'xarthP2Blasts',
] as const);

type ExcludedTfaField =
  typeof EXCLUDED_TFA_FIELDS extends Set<infer F> ? F : never;
type TfaSearchField = Exclude<TfaScalarField, ExcludedTfaField>;

function isTfaSearchField(field: TfaScalarField): field is TfaSearchField {
  const excludedFields: ReadonlySet<TfaScalarField> = EXCLUDED_TFA_FIELDS;
  return !excludedFields.has(field);
}

const TFA_SEARCH_FIELDS = TFA_SCALAR_FIELDS.filter(isTfaSearchField);

export type TfaFilters = {
  route: Stage[];
} & Record<TfaSearchField, [Comparator, number] | null>;

export type MokhaiotlFilters = {
  maxCompletedDelve: [Comparator, number] | null;
  avgDeepDelveTicks: [Comparator, number] | null;
};

function parseTobParam(tob: TobFilters, key: string, value: string): void {
  if (key.startsWith('bloatDown:')) {
    const down = parseInt(key.slice(10));
    if (!isNaN(down)) {
      const parsed = parseComparatorParam(value);
      if (parsed !== null) {
        tob.bloatDowns.set(down, parsed);
      }
    }
    return;
  }

  const scalarFields: Exclude<keyof TobFilters, 'bloatDowns'>[] = [
    'bloatDownCount',
    'bloatFirstDownHpPercent',
    'nylocasPreCapStalls',
    'nylocasPostCapStalls',
    'xarpusHealing',
    'verzikRedsCount',
  ];
  const field = scalarFields.find((f) => f === key);
  if (field !== undefined) {
    const parsed = parseComparatorParam(value);
    if (parsed !== null) {
      tob[field] = parsed;
    }
  }
}

function parseTfaParam(tfa: TfaFilters, key: string, value: string): void {
  if (key === 'route') {
    const route = value.split(',').map(tfaBossFromToken);
    if (route.every((stage) => stage !== null)) {
      tfa.route = route;
    }
    return;
  }

  const field = TFA_SEARCH_FIELDS.find((f) => f === key);
  if (field !== undefined) {
    const parsed = parseComparatorParam(value);
    if (parsed !== null) {
      tfa[field] = parsed;
    }
  }
}

function parseMokhaiotlParam(
  mokhaiotl: MokhaiotlFilters,
  key: string,
  value: string,
): void {
  const scalarFields: (keyof MokhaiotlFilters)[] = [
    'maxCompletedDelve',
    'avgDeepDelveTicks',
  ];
  const field = scalarFields.find((f) => f === key);
  if (field !== undefined) {
    const parsed = parseComparatorParam(value);
    if (parsed !== null) {
      mokhaiotl[field] = parsed;
    }
  }
}

export function emptyTobFilters(): TobFilters {
  return {
    bloatDowns: new Map(),
    bloatDownCount: null,
    bloatFirstDownHpPercent: null,
    nylocasPreCapStalls: null,
    nylocasPostCapStalls: null,
    xarpusHealing: null,
    verzikRedsCount: null,
  };
}

export function hasTobFilters(tob: TobFilters): boolean {
  return countTobFilters(tob) > 0;
}

export function hasTfaFilters(tfa: TfaFilters): boolean {
  return countTfaFilters(tfa) > 0;
}

export function hasMokhaiotlFilters(mokhaiotl: MokhaiotlFilters): boolean {
  return countMokhaiotlFilters(mokhaiotl) > 0;
}

function countTobFilters(tob: TobFilters): number {
  let count = tob.bloatDowns.size;
  if (tob.bloatDownCount !== null) {
    count++;
  }
  if (tob.bloatFirstDownHpPercent !== null) {
    count++;
  }
  if (tob.nylocasPreCapStalls !== null) {
    count++;
  }
  if (tob.nylocasPostCapStalls !== null) {
    count++;
  }
  if (tob.xarpusHealing !== null) {
    count++;
  }
  if (tob.verzikRedsCount !== null) {
    count++;
  }
  return count;
}

export function emptyTfaFilters(): TfaFilters {
  const emptyFields = Object.fromEntries(
    TFA_SEARCH_FIELDS.map((field) => [field, null]),
  ) as Record<TfaSearchField, null>;
  return { route: [], ...emptyFields };
}

function countTfaFilters(tfa: TfaFilters): number {
  let count = 0;
  if (tfa.route.length > 0) {
    count++;
  }
  const activeFields = TFA_SEARCH_FIELDS.filter((field) => tfa[field] !== null);
  count += activeFields.length;
  return count;
}

export function emptyMokhaiotlFilters(): MokhaiotlFilters {
  return {
    maxCompletedDelve: null,
    avgDeepDelveTicks: null,
  };
}

function countMokhaiotlFilters(mokhaiotl: MokhaiotlFilters): number {
  let count = 0;
  if (mokhaiotl.maxCompletedDelve !== null) {
    count++;
  }
  if (mokhaiotl.avgDeepDelveTicks !== null) {
    count++;
  }
  return count;
}

export function countActiveFilters(filters: SearchFilters): number {
  let count = countSharedFilters(filters);
  if (filters.status.length > 0) {
    count++;
  }
  if (filters.stage !== null) {
    count++;
  }
  count += filters.splits.size;
  count += countTobFilters(filters.tob);
  count += countTfaFilters(filters.tfa);
  count += countMokhaiotlFilters(filters.mokhaiotl);
  if (filters.accurateSplits) {
    count++;
  }
  if (filters.fullRecordings) {
    count++;
  }
  count += filters.passthrough.spawns.length;
  return count;
}

export type SearchFilters = SharedFilters & {
  status: ChallengeStatus[];
  stage: [Comparator, Stage] | null;
  splits: Map<number, [Comparator, number]>;
  tob: TobFilters;
  tfa: TfaFilters;
  mokhaiotl: MokhaiotlFilters;
  accurateSplits: boolean;
  fullRecordings: boolean;
  /** Params that are forwarded directly without being interpreted. */
  passthrough: {
    spawns: string[];
  };
};

export function defaultSearchFilters(): SearchFilters {
  return {
    ...emptySharedFilters(),
    status: [],
    stage: null,
    splits: new Map(),
    tob: emptyTobFilters(),
    tfa: emptyTfaFilters(),
    mokhaiotl: emptyMokhaiotlFilters(),
    accurateSplits: true,
    fullRecordings: false,
    passthrough: { spawns: [] },
  };
}

/**
 * Whether every filter is at its default value. At defaults the only active
 * contributor to {@link countActiveFilters} is `accurateSplits=true`.
 */
export function isDefaultSearchFilters(filters: SearchFilters): boolean {
  return filters.accurateSplits && countActiveFilters(filters) === 1;
}

/**
 * Whether the filters define a result set over which aggregates are meaningful.
 */
export function aggregatesAreMeaningful(filters: SearchFilters): boolean {
  if (filters.type.length !== 1) {
    return false;
  }
  const [type] = filters.type;

  switch (type) {
    case ChallengeType.TOB:
    case ChallengeType.COX:
    case ChallengeType.TOA:
      return filters.mode.length === 1 && filters.scale.length === 1;

    case ChallengeType.TFA:
      return filters.scale.length === 1;

    // Solo challenges.
    case ChallengeType.COLOSSEUM:
    case ChallengeType.INFERNO:
    case ChallengeType.MOKHAIOTL:
      return true;

    default:
      const _exhaustive: never = type;
      return false;
  }
}

export type SearchContext = {
  filters: SearchFilters;
  sort: SortQuery<SortableFields>[];
  extraFields: ExtraChallengeFields;
  pagination: {
    before?: string;
    after?: string;
  };
};

/**
 * Takes a set of challenge filters and converts them into an object that can be
 * serialized into a URL query string.
 * @param filters Filters to convert.
 * @returns The URL parameters.
 */
export function filtersToUrlParams(filters: SearchFilters): UrlParams {
  const options: string[] = [];

  if (!filters.accurateSplits) {
    options.push('noAccurateSplits');
  }
  if (filters.fullRecordings) {
    options.push('fullRecordings');
  }

  const params: UrlParams = {
    ...sharedFiltersToUrlParams(filters),
    status: filters.status,
    options,
    spawn: { repeated: filters.passthrough.spawns },
  };

  if (filters.stage !== null) {
    const [comparator, value] = filters.stage;
    params.stage = `${serializeComparator(comparator)}${value}`;
  }

  for (const [split, [comparator, value]] of filters.splits) {
    params[`split:${split}`] = `${serializeComparator(comparator)}${value}`;
  }

  for (const [down, [comparator, value]] of filters.tob.bloatDowns) {
    params[`tob.bloatDown:${down}`] =
      `${serializeComparator(comparator)}${value}`;
  }

  const tobScalarFields: Exclude<keyof TobFilters, 'bloatDowns'>[] = [
    'bloatDownCount',
    'bloatFirstDownHpPercent',
    'nylocasPreCapStalls',
    'nylocasPostCapStalls',
    'xarpusHealing',
    'verzikRedsCount',
  ];
  for (const field of tobScalarFields) {
    const v = filters.tob[field];
    if (v !== null) {
      const [comparator, value] = v;
      params[`tob.${field}`] = `${serializeComparator(comparator)}${value}`;
    }
  }

  if (filters.tfa.route.length > 0) {
    params['tfa.route'] = filters.tfa.route
      .toSorted((a, b) => a - b)
      .map((stage) => stagePath(stage));
  }

  for (const field of TFA_SEARCH_FIELDS) {
    const v = filters.tfa[field];
    if (v !== null) {
      const [comparator, value] = v;
      params[`tfa.${field}`] = `${serializeComparator(comparator)}${value}`;
    }
  }

  const mokhaiotlScalarFields: (keyof MokhaiotlFilters)[] = [
    'maxCompletedDelve',
    'avgDeepDelveTicks',
  ];
  for (const field of mokhaiotlScalarFields) {
    const v = filters.mokhaiotl[field];
    if (v !== null) {
      const [comparator, value] = v;
      params[`mok.${field}`] = `${serializeComparator(comparator)}${value}`;
    }
  }

  return params;
}

/**
 * Sorting by a split with accurate splits enabled implicitly limits results to
 * challenges that have that split recorded. Returns the URL params encoding that
 * filter, so results and aggregate stats summarize the same set of challenges.
 */
export function implicitSplitFilters(
  filters: SearchFilters,
  sort: SortQuery<SortableFields>[],
): Record<string, string> {
  const params: Record<string, string> = {};
  if (!filters.accurateSplits) {
    return params;
  }
  for (const entry of sort) {
    const field = entry.slice(1).split('#')[0];
    if (field.startsWith('splits:')) {
      params[`split:${field.slice(7)}`] = 'ge0';
    }
  }
  return params;
}

export function extraFieldsToUrlParam(
  extraFields: ExtraChallengeFields,
): UrlParam {
  const param: string[] = [];

  if (extraFields.splits) {
    for (const split of extraFields.splits) {
      param.push(`splits:${split}`);
    }
  }
  if (extraFields.stats) {
    param.push('stats');
  }

  return param;
}

export function contextFromUrlParams(params: NextSearchParams): SearchContext {
  const context: SearchContext = {
    filters: defaultSearchFilters(),
    sort: [],
    extraFields: {},
    pagination: {},
  };

  for (const [key, v] of Object.entries(params)) {
    const value = v as string;

    if (applySharedFilterParam(context.filters, key, value)) {
      continue;
    }

    switch (key) {
      case 'status':
        context.filters.status = numericList<ChallengeStatus>(value);
        break;

      case 'stage': {
        const parsed = parseComparatorParam<Stage>(value);
        if (parsed !== null) {
          context.filters.stage = parsed;
        }
        break;
      }

      case 'spawn':
        context.filters.passthrough.spawns = Array.isArray(v) ? v : [value];
        break;

      case 'options': {
        const options = value.split(',');
        for (const option of options) {
          switch (option) {
            case 'noAccurateSplits':
              context.filters.accurateSplits = false;
              break;
            case 'fullRecordings':
              context.filters.fullRecordings = true;
              break;
          }
        }
        break;
      }

      case 'sort': {
        const sorts = value.split(',');
        for (const sort of sorts) {
          context.sort.push(sort as SortQuery<SortableFields>);
        }
        break;
      }

      case 'before':
        context.pagination.before = value;
        break;

      case 'after':
        context.pagination.after = value;
        break;

      default:
        if (key.startsWith('split:')) {
          const split = parseInt(key.slice(6));
          if (!isNaN(split)) {
            const parsed = parseComparatorParam(value);
            if (parsed !== null) {
              context.filters.splits.set(split, parsed);
            }
          }
        } else if (key.startsWith('tob.')) {
          parseTobParam(context.filters.tob, key.slice(4), value);
        } else if (key.startsWith('tfa.')) {
          parseTfaParam(context.filters.tfa, key.slice(4), value);
        } else if (key.startsWith('mok.')) {
          parseMokhaiotlParam(context.filters.mokhaiotl, key.slice(4), value);
        }
        break;
    }
  }

  if (context.sort.length === 0) {
    context.sort.push('-startTime');
  }

  return context;
}
