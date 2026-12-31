import {
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  SplitType,
  Stage,
} from '@blert/common';

import { Comparator } from '@/components/tick-input';
import { NextSearchParams, queryString } from '@/utils/url';

import {
  SearchFilters,
  aggregatesAreMeaningful,
  contextFromUrlParams,
  countActiveFilters,
  defaultSearchFilters,
  emptyMokhaiotlFilters,
  emptyTobFilters,
  filtersToUrlParams,
} from '../context';

function queryToParams(qs: string): NextSearchParams {
  const params: NextSearchParams = {};
  const search = new URLSearchParams(qs);
  for (const key of Array.from(new Set(search.keys()))) {
    const values = search.getAll(key);
    params[key] = values.length > 1 ? values : values[0];
  }
  return params;
}

function roundTrip(filters: SearchFilters): SearchFilters {
  const url = queryString(filtersToUrlParams(filters));
  const ctx = contextFromUrlParams(queryToParams(url));
  return ctx.filters;
}

describe('challenges filter URL round-trip', () => {
  it('preserves all shared fields', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      party: ['WWWWWWWWWWQQ'],
      type: [ChallengeType.INFERNO],
      mode: [ChallengeMode.NO_MODE],
      scale: [1],
      startDate: new Date('2026-01-01T00:00:00Z'),
    };
    const result = roundTrip(filters);
    expect(result.party).toEqual(['WWWWWWWWWWQQ']);
    expect(result.type).toEqual([ChallengeType.INFERNO]);
    expect(result.mode).toEqual([ChallengeMode.NO_MODE]);
    expect(result.scale).toEqual([1]);
    expect(result.startDate?.getTime()).toBe(filters.startDate!.getTime());
  });

  it('preserves status', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      status: [
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.ABANDONED,
      ],
    };
    const result = roundTrip(filters);
    expect(result.status).toEqual([
      ChallengeStatus.COMPLETED,
      ChallengeStatus.WIPED,
      ChallengeStatus.ABANDONED,
    ]);
  });

  it('preserves stage with comparator', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      stage: [Comparator.GREATER_THAN_OR_EQUAL, Stage.TOB_VERZIK],
    };
    const result = roundTrip(filters);
    expect(result.stage).toEqual([
      Comparator.GREATER_THAN_OR_EQUAL,
      Stage.TOB_VERZIK,
    ]);
  });

  it('preserves splits map entries', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      splits: new Map<number, [Comparator, number]>([
        [SplitType.TOB_MAIDEN, [Comparator.LESS_THAN_OR_EQUAL, 110]],
        [SplitType.TOB_BLOAT, [Comparator.EQUAL, 85]],
      ]),
    };
    const result = roundTrip(filters);
    expect(result.splits.get(SplitType.TOB_MAIDEN)).toEqual([
      Comparator.LESS_THAN_OR_EQUAL,
      110,
    ]);
    expect(result.splits.get(SplitType.TOB_BLOAT)).toEqual([
      Comparator.EQUAL,
      85,
    ]);
  });

  it('preserves TOB sub-filters', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      tob: {
        bloatDowns: new Map<number, [Comparator, number]>([
          [1, [Comparator.EQUAL, 30]],
          [2, [Comparator.LESS_THAN_OR_EQUAL, 40]],
        ]),
        bloatDownCount: [Comparator.GREATER_THAN_OR_EQUAL, 3],
        bloatFirstDownHpPercent: [Comparator.LESS_THAN, 62.5],
        nylocasPreCapStalls: [Comparator.EQUAL, 2],
        nylocasPostCapStalls: null,
        xarpusHealing: [Comparator.GREATER_THAN, 100],
        verzikRedsCount: [Comparator.LESS_THAN, 5],
      },
    };
    const params = filtersToUrlParams(filters);
    expect(params['tob.bloatFirstDownHpPercent']).toBe('lt62.5');
    const result = roundTrip(filters);
    expect(result.tob.bloatDowns.get(1)).toEqual([Comparator.EQUAL, 30]);
    expect(result.tob.bloatDowns.get(2)).toEqual([
      Comparator.LESS_THAN_OR_EQUAL,
      40,
    ]);
    expect(result.tob.bloatDownCount).toEqual([
      Comparator.GREATER_THAN_OR_EQUAL,
      3,
    ]);
    expect(result.tob.bloatFirstDownHpPercent).toEqual([
      Comparator.LESS_THAN,
      62.5,
    ]);
    expect(result.tob.nylocasPreCapStalls).toEqual([Comparator.EQUAL, 2]);
    expect(result.tob.nylocasPostCapStalls).toBeNull();
    expect(result.tob.xarpusHealing).toEqual([Comparator.GREATER_THAN, 100]);
    expect(result.tob.verzikRedsCount).toEqual([Comparator.LESS_THAN, 5]);
  });

  it('preserves TFA sub-filters', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      tfa: {
        route: [
          Stage.TFA_OCELLUS,
          Stage.TFA_BORK,
          Stage.TFA_GUARDIAN,
          Stage.TFA_XARTH,
          Stage.TFA_DREADNOTH,
        ],
        guardianDownCount: [Comparator.LESS_THAN_OR_EQUAL, 2],
        ezekielSwordsMissed: [Comparator.GREATER_THAN_OR_EQUAL, 1],
        ezekielSwordsTotal: [Comparator.LESS_THAN, 4],
        borkCannonballsMissed: [Comparator.EQUAL, 0],
        borkCannonballsTotal: [Comparator.GREATER_THAN_OR_EQUAL, 3],
        moiaBindersKilledPreEnrage: [Comparator.GREATER_THAN_OR_EQUAL, 4],
        moiaBindersKilledPostEnrage: [Comparator.LESS_THAN, 10],
        moiaChantCount: [Comparator.EQUAL, 2],
        xarthCorpsesLeaked: [Comparator.GREATER_THAN_OR_EQUAL, 1],
        ocellusP3StartHpPercent: [Comparator.LESS_THAN, 85.4],
        ocellusP3UntetherCount: [Comparator.EQUAL, 1],
        ocellusP4MeleePhases: [Comparator.GREATER_THAN_OR_EQUAL, 2],
      },
    };
    const params = filtersToUrlParams(filters);
    expect(params['tfa.route']).toEqual([
      'guardian',
      'bork',
      'dreadnoth',
      'xarth',
      'ocellus',
    ]);
    expect(params['tfa.guardianDownCount']).toBe('le2');
    expect(params['tfa.ezekielSwordsMissed']).toBe('ge1');
    expect(params['tfa.ezekielSwordsTotal']).toBe('lt4');
    expect(params['tfa.borkCannonballsMissed']).toBe('eq0');
    expect(params['tfa.borkCannonballsTotal']).toBe('ge3');
    expect(params['tfa.moiaBindersKilledPreEnrage']).toBe('ge4');
    expect(params['tfa.moiaBindersKilledPostEnrage']).toBe('lt10');
    expect(params['tfa.moiaChantCount']).toBe('eq2');
    expect(params['tfa.xarthCorpsesLeaked']).toBe('ge1');
    expect(params['tfa.ocellusP3StartHpPercent']).toBe('lt85.4');
    expect(params['tfa.ocellusP3UntetherCount']).toBe('eq1');
    expect(params['tfa.ocellusP4MeleePhases']).toBe('ge2');
    expect(roundTrip(filters).tfa).toEqual({
      route: [
        Stage.TFA_GUARDIAN,
        Stage.TFA_BORK,
        Stage.TFA_DREADNOTH,
        Stage.TFA_XARTH,
        Stage.TFA_OCELLUS,
      ],
      guardianDownCount: [Comparator.LESS_THAN_OR_EQUAL, 2],
      ezekielSwordsMissed: [Comparator.GREATER_THAN_OR_EQUAL, 1],
      ezekielSwordsTotal: [Comparator.LESS_THAN, 4],
      borkCannonballsMissed: [Comparator.EQUAL, 0],
      borkCannonballsTotal: [Comparator.GREATER_THAN_OR_EQUAL, 3],
      moiaBindersKilledPreEnrage: [Comparator.GREATER_THAN_OR_EQUAL, 4],
      moiaBindersKilledPostEnrage: [Comparator.LESS_THAN, 10],
      moiaChantCount: [Comparator.EQUAL, 2],
      xarthCorpsesLeaked: [Comparator.GREATER_THAN_OR_EQUAL, 1],
      ocellusP3StartHpPercent: [Comparator.LESS_THAN, 85.4],
      ocellusP3UntetherCount: [Comparator.EQUAL, 1],
      ocellusP4MeleePhases: [Comparator.GREATER_THAN_OR_EQUAL, 2],
    });
  });

  it('preserves Mokhaiotl sub-filters', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      mokhaiotl: {
        maxCompletedDelve: [Comparator.GREATER_THAN_OR_EQUAL, 40],
        avgDeepDelveTicks: [Comparator.LESS_THAN, 125],
      },
    };
    const result = roundTrip(filters);
    expect(result.mokhaiotl).toEqual({
      maxCompletedDelve: [Comparator.GREATER_THAN_OR_EQUAL, 40],
      avgDeepDelveTicks: [Comparator.LESS_THAN, 125],
    });
  });

  it('omits Mokhaiotl sub-filter params when null', () => {
    const filters = defaultSearchFilters();
    const params = filtersToUrlParams(filters);
    expect(params['mok.maxCompletedDelve']).toBeUndefined();
    expect(params['mok.avgDeepDelveTicks']).toBeUndefined();
  });

  it('preserves options', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      accurateSplits: false,
      fullRecordings: true,
    };
    const result = roundTrip(filters);
    expect(result.accurateSplits).toBe(false);
    expect(result.fullRecordings).toBe(true);
  });

  it('defaults accurateSplits to true when omitted', () => {
    const result = contextFromUrlParams({});
    expect(result.filters.accurateSplits).toBe(true);
    expect(result.filters.fullRecordings).toBe(false);
  });

  it('preserves passthrough spawns as repeated parameters', () => {
    const spawns = ['stage:104,105;npc:shaman@13.20', 'stage:100;value:915'];
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      passthrough: { spawns },
    };
    const url = queryString(filtersToUrlParams(filters));
    expect(url.match(/spawn=/g)).toHaveLength(2);
    expect(roundTrip(filters).passthrough.spawns).toEqual(spawns);
    expect(
      contextFromUrlParams({ spawn: spawns[1] }).filters.passthrough.spawns,
    ).toEqual([spawns[1]]);
  });
});

describe('countActiveFilters', () => {
  it('counts accurateSplits=true by default', () => {
    const filters = defaultSearchFilters();
    expect(countActiveFilters(filters)).toBe(1);
  });

  it('drops to 0 when accurateSplits is disabled and nothing else is set', () => {
    const filters = defaultSearchFilters();
    filters.accurateSplits = false;
    expect(countActiveFilters(filters)).toBe(0);
  });

  it('counts fullRecordings when enabled', () => {
    const filters = defaultSearchFilters();
    expect(countActiveFilters(filters)).toBe(1);
    filters.fullRecordings = true;
    expect(countActiveFilters(filters)).toBe(2);
  });

  it('counts status, stage, and date each as one', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      status: [ChallengeStatus.COMPLETED],
      stage: [Comparator.EQUAL, Stage.TOB_VERZIK],
      startDate: new Date('2026-01-01T00:00:00Z'),
    };
    expect(countActiveFilters(filters)).toBe(4);
  });

  it('counts each custom split separately', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      splits: new Map<number, [Comparator, number]>([
        [SplitType.TOB_MAIDEN, [Comparator.EQUAL, 100]],
        [SplitType.TOB_BLOAT, [Comparator.EQUAL, 80]],
      ]),
    };
    expect(countActiveFilters(filters)).toBe(3);
  });

  it('counts TOB sub-filters individually', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      tob: {
        ...emptyTobFilters(),
        bloatDowns: new Map([[1, [Comparator.EQUAL, 30]]]),
        bloatDownCount: [Comparator.EQUAL, 3],
        bloatFirstDownHpPercent: [Comparator.LESS_THAN, 62.5],
        verzikRedsCount: [Comparator.LESS_THAN, 5],
      },
    };
    expect(countActiveFilters(filters)).toBe(5);
  });

  it('counts TFA sub-filters individually', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      tfa: {
        route: [Stage.TFA_BORK, Stage.TFA_MOIA, Stage.TFA_XARTH],
        guardianDownCount: [Comparator.EQUAL, 3],
        ezekielSwordsMissed: [Comparator.EQUAL, 1],
        ezekielSwordsTotal: [Comparator.EQUAL, 3],
        borkCannonballsMissed: [Comparator.EQUAL, 1],
        borkCannonballsTotal: [Comparator.EQUAL, 3],
        moiaBindersKilledPreEnrage: [Comparator.EQUAL, 5],
        moiaBindersKilledPostEnrage: [Comparator.EQUAL, 8],
        moiaChantCount: [Comparator.EQUAL, 2],
        xarthCorpsesLeaked: [Comparator.EQUAL, 0],
        ocellusP3StartHpPercent: [Comparator.EQUAL, 90],
        ocellusP3UntetherCount: [Comparator.EQUAL, 1],
        ocellusP4MeleePhases: [Comparator.EQUAL, 2],
      },
    };
    expect(countActiveFilters(filters)).toBe(14);
  });

  it('counts Mokhaiotl sub-filters individually', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      mokhaiotl: {
        ...emptyMokhaiotlFilters(),
        maxCompletedDelve: [Comparator.GREATER_THAN_OR_EQUAL, 40],
        avgDeepDelveTicks: [Comparator.LESS_THAN_OR_EQUAL, 140],
      },
    };
    expect(countActiveFilters(filters)).toBe(3);
  });

  it('counts passthrough parameters', () => {
    const filters: SearchFilters = {
      ...defaultSearchFilters(),
      passthrough: { spawns: ['stage:104;value:436', 'stage:100;value:915'] },
    };
    expect(countActiveFilters(filters)).toBe(3);
  });
});

describe('aggregatesAreMeaningful', () => {
  function withFilters(
    type: ChallengeType[],
    scale: number[],
    mode: ChallengeMode[] = [],
  ): SearchFilters {
    return { ...defaultSearchFilters(), type, scale, mode };
  }

  it('is false without a single type', () => {
    expect(aggregatesAreMeaningful(defaultSearchFilters())).toBe(false);
    expect(
      aggregatesAreMeaningful(
        withFilters([ChallengeType.TOB, ChallengeType.COLOSSEUM], [3]),
      ),
    ).toBe(false);
  });

  it('requires a single scale, and a single mode if the type has modes', () => {
    expect(aggregatesAreMeaningful(withFilters([ChallengeType.TOB], []))).toBe(
      false,
    );
    expect(
      aggregatesAreMeaningful(withFilters([ChallengeType.TOB], [3, 4])),
    ).toBe(false);
    expect(
      aggregatesAreMeaningful(
        withFilters(
          [ChallengeType.TOB],
          [3],
          [ChallengeMode.TOB_REGULAR, ChallengeMode.TOB_HARD],
        ),
      ),
    ).toBe(false);
    expect(
      aggregatesAreMeaningful(
        withFilters([ChallengeType.TOB], [5], [ChallengeMode.TOB_HARD]),
      ),
    ).toBe(true);
    expect(aggregatesAreMeaningful(withFilters([ChallengeType.TFA], []))).toBe(
      false,
    );
    expect(
      aggregatesAreMeaningful(withFilters([ChallengeType.TFA], [3, 4])),
    ).toBe(false);
    expect(aggregatesAreMeaningful(withFilters([ChallengeType.TFA], [4]))).toBe(
      true,
    );
  });

  it('needs no scale for solo-only types', () => {
    for (const type of [
      ChallengeType.COLOSSEUM,
      ChallengeType.INFERNO,
      ChallengeType.MOKHAIOTL,
    ]) {
      expect(aggregatesAreMeaningful(withFilters([type], []))).toBe(true);
    }
  });
});
