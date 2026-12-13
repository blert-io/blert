import { ChallengeMode, ChallengeType } from '@blert/common';
import { NextRequest } from 'next/server';

import { InvalidQueryError } from '@/actions/errors';
import { withApiRoute } from '@/api/handler';
import {
  dateParam,
  enumParam,
  integerListParam,
  integerParam,
} from '@/api/query';
import { clamp } from '@/utils/math';
import { MS_PER_DAY } from '@/utils/time';
import { NextSearchParams, requestParams } from '@/utils/url';

import {
  CACHE_TTL_SEC,
  getPlayerNetwork,
  MAX_LIMIT,
  MIN_CONNECTIONS_FLOOR,
  ResolvedNetworkOptions,
} from './cache';

/**
 * The limit is applied after the pair aggregation, so it bounds the size of the
 * response rather than the cost of the query. Capping it stops a single request
 * from serializing the entire pair table.
 */
const DEFAULT_LIMIT = MAX_LIMIT;

const DEFAULT_MIN_CONNECTIONS = 5;
const MIN_CONNECTIONS_CAP = 1_000;

const VALID_SCALES = new Set([1, 2, 3, 4, 5, 6, 7, 8]);

// Network pairs are bucketed by UTC date so cache keys are truncated to days.
const EARLIEST_DAY = Date.UTC(2024, 0, 1);

const RESPONSE_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': `public, max-age=${CACHE_TTL_SEC}, stale-while-revalidate=86400`,
};

/** Truncates a timestamp to UTC midnight. */
function normalizeDay(timestamp: number, latest: number): Date {
  const clamped = clamp(timestamp, EARLIEST_DAY, latest);
  return new Date(Math.floor(clamped / MS_PER_DAY) * MS_PER_DAY);
}

/**
 * Parses the network filters from a request's query parameters, bounding each
 * to a range the graph query can serve cheaply.
 *
 * @param params The request's search parameters.
 * @returns The filters to load, with defaults applied.
 * @throws InvalidQueryError If a parameter is malformed or out of range.
 */
function parseNetworkOptions(params: NextSearchParams): ResolvedNetworkOptions {
  const type = enumParam(ChallengeType, params, 'type');
  const mode = enumParam(ChallengeMode, params, 'mode');

  const requestedScales = integerListParam(params, 'scale');
  let scale: number[] | undefined;
  if (requestedScales !== undefined) {
    if (requestedScales.length === 0) {
      throw new InvalidQueryError('scale: Expected at least one team size');
    }
    if (requestedScales.some((s) => !VALID_SCALES.has(s))) {
      throw new InvalidQueryError('scale: Invalid team size');
    }
    scale = Array.from(new Set(requestedScales)).sort((a, b) => a - b);
  }

  const latestDay = Math.floor(Date.now() / MS_PER_DAY) * MS_PER_DAY;
  const requestedFrom = dateParam(params, 'from');
  const requestedTo = dateParam(params, 'to');
  const from =
    requestedFrom === undefined
      ? undefined
      : normalizeDay(requestedFrom.getTime(), latestDay);
  const to =
    requestedTo === undefined
      ? undefined
      : normalizeDay(requestedTo.getTime(), latestDay);
  if (from !== undefined && to !== undefined && from > to) {
    throw new InvalidQueryError('from: Range starts after it ends');
  }

  const limit = integerParam(params, 'limit', 1, MAX_LIMIT) ?? DEFAULT_LIMIT;
  const minChallengesTogether =
    integerParam(
      params,
      'minConnections',
      MIN_CONNECTIONS_FLOOR,
      MIN_CONNECTIONS_CAP,
    ) ?? DEFAULT_MIN_CONNECTIONS;

  return {
    type,
    mode,
    scale,
    from,
    to,
    limit,
    minChallengesTogether,
  };
}

export const GET = withApiRoute(
  { route: '/api/v1/network' },
  async (request: NextRequest) => {
    const options = parseNetworkOptions(
      requestParams(request.nextUrl.searchParams),
    );
    const network = await getPlayerNetwork(options);
    return new Response(JSON.stringify(network), { headers: RESPONSE_HEADERS });
  },
);
