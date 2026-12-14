import { NextRequest } from 'next/server';

import { QueryOptions, aggregateChallenges } from '@/actions/challenge';
import { AggregationKey, SortQuery } from '@/actions/query';
import { withApiRoute } from '@/api/handler';
import {
  expectSingle,
  integerParam,
  normalizeSortAggregation,
  parseAggregateParams,
  parseAggregationParam,
  restoreAggregateAliases,
  stringListParam,
} from '@/api/query';
import { NextSearchParams, requestParams } from '@/utils/url';

import { parseChallengeQuery } from '../query';

const MAX_GROUPINGS = 2;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

function parseGroupings(params: NextSearchParams): string[] {
  return stringListParam(params, 'group', MAX_GROUPINGS) ?? [];
}

export const GET = withApiRoute(
  {
    route: '/api/v1/challenges/stats',
    concurrencyGroup: (_req, params) =>
      parseGroupings(params).includes('username') ? 'statsHeavy' : 'stats',
  },
  async (request: NextRequest) => {
    const searchParams = request.nextUrl.searchParams;
    const params = requestParams(searchParams);

    const query = parseChallengeQuery(params);
    const groupings = parseGroupings(params);

    const limit = integerParam(params, 'limit', 1, MAX_LIMIT) ?? DEFAULT_LIMIT;
    const options: QueryOptions = { accurateSplits: true, limit };

    const optionsParam = expectSingle(params, 'options');
    if (optionsParam !== undefined) {
      const opts = optionsParam.split(',');
      for (const opt of opts) {
        switch (opt) {
          case 'accurateSplits': // TODO(frolv): Remove this.
            break;
          case 'noAccurateSplits':
            options.accurateSplits = false;
            break;
          case 'fullRecordings':
            options.fullRecordings = true;
            break;
          default:
            return new Response(null, { status: 400 });
        }
      }
    }

    const rawSort = expectSingle(params, 'sort');
    if (rawSort !== undefined) {
      if (!rawSort.startsWith('-') && !rawSort.startsWith('+')) {
        return new Response(null, { status: 400 });
      }
      const sort = normalizeSortAggregation(rawSort);
      if (parseAggregationParam(sort.slice(1)) === null) {
        return new Response(null, { status: 400 });
      }

      options.sort = sort as SortQuery<AggregationKey>;
    }

    const parsed = parseAggregateParams(searchParams.getAll('aggregate'));
    if (parsed === null) {
      return new Response(null, { status: 400 });
    }
    const { aggregations, aliases } = parsed;

    const result = await aggregateChallenges(
      query,
      aggregations,
      options,
      groupings,
    );
    if (result === null) {
      return new Response(null, { status: 404 });
    }

    restoreAggregateAliases(result, groupings.length, aliases);
    return Response.json(result);
  },
);
