import { NextRequest } from 'next/server';

import {
  aggregateSessions,
  SessionAggregationOptions,
} from '@/actions/challenge';
import { InvalidQueryError } from '@/actions/errors';
import { AggregationKey, Comparator, SortQuery } from '@/actions/query';
import { withApiRoute } from '@/api/handler';
import {
  expectSingle,
  integerParam,
  normalizeSortAggregation,
  parseAggregateParams,
  restoreAggregateAliases,
  stringListParam,
} from '@/api/query';
import { MS_PER_DAY } from '@/utils/time';
import { NextSearchParams, requestParams } from '@/utils/url';

import { parseSessionQuery } from '../query';

const MAX_GROUPINGS = 2;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const MAX_PARTY_TIME_RANGE_DAYS = 31;
const MAX_PARTY_TIME_RANGE_MS = MAX_PARTY_TIME_RANGE_DAYS * MS_PER_DAY;

function parseGroupings(params: NextSearchParams): string[] {
  return stringListParam(params, 'group', MAX_GROUPINGS) ?? [];
}

function startTimeLowerBound(startTime: Comparator<Date>): Date | null {
  switch (startTime[0]) {
    case '==':
    case '>':
    case '>=':
      return startTime[1];

    case 'range': {
      const [start, end] = startTime[1];
      if (end.getTime() < start.getTime()) {
        throw new InvalidQueryError('startTime: Range starts after it ends');
      }
      return start;
    }

    default:
      return null;
  }
}

function assertBoundedStartTime(
  startTime: Comparator<Date> | undefined,
  now: number = Date.now(),
): void {
  const lowerBound =
    startTime === undefined ? null : startTimeLowerBound(startTime);
  if (
    lowerBound === null ||
    now - lowerBound.getTime() > MAX_PARTY_TIME_RANGE_MS
  ) {
    throw new InvalidQueryError(
      `startTime: Grouping by party requires a party filter or a startTime within the last ${MAX_PARTY_TIME_RANGE_DAYS} days`,
    );
  }
}

export const GET = withApiRoute(
  {
    route: '/api/v1/sessions/stats',
    concurrencyGroup: (_req, params) =>
      parseGroupings(params).includes('party') ? 'statsHeavy' : 'stats',
  },
  async (request: NextRequest) => {
    const searchParams = request.nextUrl.searchParams;
    const params = requestParams(searchParams);

    const limit = integerParam(params, 'limit', 1, MAX_LIMIT) ?? DEFAULT_LIMIT;
    const options: SessionAggregationOptions = { limit };

    const rawSort = expectSingle(params, 'sort');
    if (rawSort !== undefined) {
      if (!rawSort.startsWith('-') && !rawSort.startsWith('+')) {
        return new Response(null, { status: 400 });
      }
      options.sort = normalizeSortAggregation(
        rawSort,
      ) as SortQuery<AggregationKey>;
    }

    const parsed = parseAggregateParams(searchParams.getAll('aggregate'));
    if (parsed === null) {
      return new Response(null, { status: 400 });
    }
    const { aggregations, aliases } = parsed;

    const groupings = parseGroupings(params);

    const query = parseSessionQuery(params);
    if (groupings.includes('party') && query.party === undefined) {
      assertBoundedStartTime(query.startTime);
    }

    const result = await aggregateSessions(
      query,
      aggregations,
      options,
      groupings,
    );
    if (result !== null) {
      restoreAggregateAliases(result, groupings.length, aliases);
    }
    return Response.json(result);
  },
);
