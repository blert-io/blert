import {
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  Handicap,
  SplitType,
  Stage,
} from '@blert/common';

import { InvalidQueryError } from '@/actions/errors';
import { NextSearchParams } from '@/utils/url';

import { parseChallengeQuery } from '../query';

describe('parseChallengeQuery', () => {
  it('parses nothing into an empty query', () => {
    expect(parseChallengeQuery({})).toEqual({
      splits: new Map(),
      customConditions: [],
    });
  });

  it('parses party and mode', () => {
    expect(
      parseChallengeQuery({
        party: 'Caps lock13,Yieldofin',
        mode: `${ChallengeMode.TOB_REGULAR},${ChallengeMode.TOB_HARD}`,
      }),
    ).toEqual({
      party: ['Caps lock13', 'Yieldofin'],
      mode: [ChallengeMode.TOB_REGULAR, ChallengeMode.TOB_HARD],
      splits: new Map(),
      customConditions: [],
    });
  });

  it('sorts and pages after a cursor', () => {
    expect(
      parseChallengeQuery({ sort: '+challengeTicks,-deaths', after: '100,2' }),
    ).toEqual({
      splits: new Map(),
      sort: ['+challengeTicks#nl', '-deaths#nl'],
      customConditions: [
        [
          [['challengeTicks', '>', 100], '||', ['challengeTicks', 'is', null]],
          '||',
          [['challengeTicks', '==', 100], '&&', ['deaths', '<', 2]],
        ],
      ],
    });
    expect(
      parseChallengeQuery({ sort: '-tob:xarpusHealing', after: '100' }),
    ).toEqual({
      splits: new Map(),
      sort: ['-tob:xarpusHealing#nl'],
      customConditions: [
        [
          ['tob:xarpusHealing', '<', 100],
          '||',
          ['tob:xarpusHealing', 'is', null],
        ],
      ],
    });
  });

  it('reverse sorts and pages before a cursor', () => {
    expect(
      parseChallengeQuery({ sort: '-tob:xarpusHealing', before: '200' }),
    ).toEqual({
      splits: new Map(),
      sort: ['+tob:xarpusHealing#nf'],
      customConditions: [['tob:xarpusHealing', '>', 200]],
    });
    expect(
      parseChallengeQuery({
        sort: '+challengeTicks,-deaths',
        before: 'null,2',
      }),
    ).toEqual({
      splits: new Map(),
      sort: ['-challengeTicks#nf', '+deaths#nf'],
      customConditions: [
        [
          ['challengeTicks', 'isnot', null],
          '||',
          [['challengeTicks', 'is', null], '&&', ['deaths', '>', 2]],
        ],
      ],
    });
  });

  it('pages percent sorts by fractional cursors', () => {
    expect(
      parseChallengeQuery({
        sort: '+tob:bloatFirstDownHpPercent,-deaths',
        after: '62.5,2',
      }),
    ).toEqual({
      splits: new Map(),
      sort: ['+tob:bloatFirstDownHpPercent#nl', '-deaths#nl'],
      customConditions: [
        [
          [
            ['tob:bloatFirstDownHpPercent', '>', 62.5],
            '||',
            ['tob:bloatFirstDownHpPercent', 'is', null],
          ],
          '||',
          [
            ['tob:bloatFirstDownHpPercent', '==', 62.5],
            '&&',
            ['deaths', '<', 2],
          ],
        ],
      ],
    });
    expect(
      parseChallengeQuery({
        sort: '-tob:bloatFirstDownHpPercent',
        before: '91.25',
      }),
    ).toEqual({
      splits: new Map(),
      sort: ['+tob:bloatFirstDownHpPercent#nf'],
      customConditions: [['tob:bloatFirstDownHpPercent', '>', 91.25]],
    });
  });

  it('parses namespaced parameters and ignores unknown namespaces', () => {
    expect(
      parseChallengeQuery({
        [`split:${SplitType.TOB_MAIDEN}`]: '<=110',
        'tob.bloatDown:2': 'eq30',
        'colo.handicap:bees': '1,2',
        'colo.handicap:mantimayhem': '<=2',
        [`colo.handicap:${Handicap.DYNAMIC_DUO}`]: '1..3',
        'foo:1': '1',
      }),
    ).toEqual({
      splits: new Map([[SplitType.TOB_MAIDEN, ['<=', 110]]]),
      tob: { bloatDowns: new Map([[2, ['==', 30]]]) },
      colosseum: {
        levels: new Map([
          [Handicap.BEES, ['in', [1, 2]]],
          [Handicap.MANTIMAYHEM, ['<=', 2]],
          [Handicap.DYNAMIC_DUO, ['range', [1, 3]]],
        ]),
      },
      customConditions: [],
    });
  });

  it('parses comparator parameters', () => {
    expect(
      parseChallengeQuery({
        type: `${ChallengeType.TOB},${ChallengeType.COLOSSEUM}`,
        scale: 'ge3',
        status: `!${ChallengeStatus.COMPLETED}`,
        startTime: '>=1700000000000',
        challengeTicks: '..1000',
        stage: `${Stage.TOB_VERZIK}`,
      }),
    ).toEqual({
      splits: new Map(),
      customConditions: [],
      type: ['in', [ChallengeType.TOB, ChallengeType.COLOSSEUM]],
      scale: ['>=', 3],
      status: ['!=', ChallengeStatus.COMPLETED],
      startTime: ['>=', new Date(1700000000000)],
      challengeTicks: ['<', 1000],
      stage: ['==', Stage.TOB_VERZIK],
    });
    expect(parseChallengeQuery({ status: '!1,2' })?.status).toEqual([
      'nin',
      [1, 2],
    ]);
    expect(parseChallengeQuery({ status: 'ne2,3,4' })?.status).toEqual([
      'nin',
      [2, 3, 4],
    ]);
  });

  it('parses ToB and Mokhaiotl scalar parameters', () => {
    expect(
      parseChallengeQuery({
        'tob.bloatDownCount': '2..5',
        'tob.bloatFirstDownHpPercent': '62.5..70.25',
        'tob.nylocasPreCapStalls': '2',
        'tob.nylocasPostCapStalls': '0',
        'tob.xarpusHealing': '>100',
        'tob.verzikRedsCount': '<5',
        'tfa.guardianDownCount': '<=2',
        'tfa.ezekielSwordsMissed': '>=1',
        'tfa.ezekielSwordsTotal': '2..4',
        'tfa.borkCannonballsMissed': '0',
        'tfa.borkCannonballsTotal': '>=3',
        'tfa.moiaBindersKilledPreEnrage': '>=4',
        'tfa.moiaBindersKilledPostEnrage': '6..10',
        'tfa.moiaChantCount': '<3',
        'tfa.xarthCorpsesLeaked': '>=1',
        'tfa.xarthCorpsesIgnored': '0',
        'tfa.xarthCorpsesDoused': '>0',
        'tfa.xarthP2Blasts': '1..3',
        'tfa.ocellusP3StartHpPercent': '<50',
        'tfa.ocellusP3UntetherCount': '1',
        'tfa.ocellusP4MeleePhases': '>=2',
        'mok.maxCompletedDelve': '30..50',
        'mok.avgDeepDelveTicks': '<=120',
      }),
    ).toEqual({
      splits: new Map(),
      customConditions: [],
      tob: {
        bloatDownCount: ['range', [2, 5]],
        bloatFirstDownHpPercent: ['range', [62.5, 70.25]],
        nylocasPreCapStalls: ['==', 2],
        nylocasPostCapStalls: ['==', 0],
        xarpusHealing: ['>', 100],
        verzikRedsCount: ['<', 5],
      },
      tfa: {
        guardianDownCount: ['<=', 2],
        ezekielSwordsMissed: ['>=', 1],
        ezekielSwordsTotal: ['range', [2, 4]],
        borkCannonballsMissed: ['==', 0],
        borkCannonballsTotal: ['>=', 3],
        moiaBindersKilledPreEnrage: ['>=', 4],
        moiaBindersKilledPostEnrage: ['range', [6, 10]],
        moiaChantCount: ['<', 3],
        xarthCorpsesLeaked: ['>=', 1],
        xarthCorpsesIgnored: ['==', 0],
        xarthCorpsesDoused: ['>', 0],
        xarthP2Blasts: ['range', [1, 3]],
        ocellusP3StartHpPercent: ['<', 50],
        ocellusP3UntetherCount: ['==', 1],
        ocellusP4MeleePhases: ['>=', 2],
      },
      mokhaiotl: {
        maxCompletedDelve: ['range', [30, 50]],
        avgDeepDelveTicks: ['<=', 120],
      },
    });
  });

  it('parses handicap tokens', () => {
    const base = { splits: new Map(), customConditions: [] };
    expect(parseChallengeQuery({ 'colo.handicap': 'bees' })).toEqual({
      ...base,
      colosseum: { has: ['==', Handicap.BEES] },
    });
    expect(
      parseChallengeQuery({ 'colo.handicap': String(Handicap.DOOM) }),
    ).toEqual({ ...base, colosseum: { has: ['==', Handicap.DOOM] } });
    expect(parseChallengeQuery({ 'colo.handicap': '!bees' })).toEqual({
      ...base,
      colosseum: { has: ['!=', Handicap.BEES] },
    });
    expect(parseChallengeQuery({ 'colo.handicap': 'bees,3' })).toEqual({
      ...base,
      colosseum: { has: ['in', [Handicap.BEES, Handicap.VOLATILITY]] },
    });
    expect(parseChallengeQuery({ 'colo.handicap': '!bees,quartet' })).toEqual({
      ...base,
      colosseum: { has: ['nin', [Handicap.BEES, Handicap.QUARTET]] },
    });
    expect(
      parseChallengeQuery({
        'colo.handicap': 'bees',
        [`colo.handicap:${Handicap.QUARTET}`]: 'ge2',
      }),
    ).toEqual({
      ...base,
      colosseum: {
        has: ['==', Handicap.BEES],
        levels: new Map([[Handicap.QUARTET, ['>=', 2]]]),
      },
    });
  });

  it('parses tfa routes', () => {
    const base = { splits: new Map(), customConditions: [] };
    expect(
      parseChallengeQuery({
        'tfa.route': 'guardian,bork,dreadnoth,xarth,ocellus',
      }),
    ).toEqual({
      ...base,
      tfa: {
        route: [
          Stage.TFA_GUARDIAN,
          Stage.TFA_BORK,
          Stage.TFA_DREADNOTH,
          Stage.TFA_XARTH,
          Stage.TFA_OCELLUS,
        ],
      },
    });
    expect(parseChallengeQuery({ 'tfa.route': 'moia' })).toEqual({
      ...base,
      tfa: { route: [Stage.TFA_MOIA] },
    });
    expect(
      parseChallengeQuery({
        'tfa.route': `${Stage.TFA_EZEKIEL},${Stage.TFA_DAGONHAI}`,
      }),
    ).toEqual({
      ...base,
      tfa: { route: [Stage.TFA_EZEKIEL, Stage.TFA_DAGONHAI] },
    });
    expect(parseChallengeQuery({ 'tfa.route': 'guardian,ocellus' })).toEqual({
      ...base,
      tfa: { route: [Stage.TFA_GUARDIAN, Stage.TFA_OCELLUS] },
    });
  });

  it('parses a custom query', () => {
    expect(parseChallengeQuery({ q: btoa('challengeTicks > 100') })).toEqual({
      splits: new Map(),
      customConditions: [['challengeTicks', '>', 100]],
    });
  });

  const SHAMAN = {
    stage: null,
    values: [331],
    tiles: [],
    player: null,
    match: 'contains',
  };

  it('infers a challenge type from spawns', () => {
    expect(
      parseChallengeQuery({ spawn: ['npc:shaman@10.11', 'player:1818.3112'] }),
    ).toEqual({
      splits: new Map(),
      customConditions: [],
      type: ['==', ChallengeType.COLOSSEUM],
      spawns: [SHAMAN, { ...SHAMAN, values: [], player: 2826 }],
    });
  });

  it('narrows a provided challenge type by spawn', () => {
    expect(parseChallengeQuery({ spawn: 'npc:shaman@10.11' })).toEqual({
      splits: new Map(),
      customConditions: [],
      type: ['==', ChallengeType.COLOSSEUM],
      spawns: [SHAMAN],
    });
    expect(
      parseChallengeQuery({
        type: `${ChallengeType.COLOSSEUM},${ChallengeType.INFERNO}`,
        spawn: 'npc:shaman@10.11',
      })?.type,
    ).toEqual(['==', ChallengeType.COLOSSEUM]);
  });

  it('narrows the challenge type to the challenge of an ordered stage filter', () => {
    expect(parseChallengeQuery({ stage: `>=${Stage.TFA_MOIA}` })).toEqual({
      splits: new Map(),
      customConditions: [],
      type: ['==', ChallengeType.TFA],
      stage: ['>=', Stage.TFA_MOIA],
    });
    expect(
      parseChallengeQuery({
        type: `${ChallengeType.TOB},${ChallengeType.TFA}`,
        stage: `${Stage.TFA_EZEKIEL}..${Stage.TFA_OCELLUS}`,
      })?.type,
    ).toEqual(['==', ChallengeType.TFA]);
    expect(
      parseChallengeQuery({ stage: `!${Stage.TFA_MOIA}` })?.type,
    ).toBeUndefined();
  });

  it.each<NextSearchParams>([
    { party: ['WWWWWWWWWWQQ', 'WWWWWWWWWWQQ'] },
    { scale: 'x' },
    { scale: '9' },
    { type: '99' },
    { status: '99' },
    { stage: '99999' },
    { challengeTicks: '99999999999' },
    { 'tob.bloatDownCount': '9002' },
    { 'tob.bloatDownCount': '2.5' },
    { 'tob.bloatFirstDownHpPercent': '100.5' },
    { 'tfa.guardianDownCount': '9002' },
    { 'tfa.ezekielSwordsMissed': '9002' },
    { 'tfa.ezekielSwordsTotal': '9002' },
    { 'tfa.borkCannonballsMissed': '9002' },
    { 'tfa.borkCannonballsTotal': '9002' },
    { 'tfa.moiaBindersKilledPreEnrage': '9002' },
    { 'tfa.moiaBindersKilledPostEnrage': '9002' },
    { 'tfa.moiaChantCount': '9002' },
    { 'tfa.xarthCorpsesLeaked': '9002' },
    { 'tfa.xarthCorpsesIgnored': '9002' },
    { 'tfa.xarthCorpsesDoused': '9002' },
    { 'tfa.xarthP2Blasts': '9002' },
    { 'split:99999': '1' },
    { before: '1', after: '1' },
    { sort: 'challengeTicks' },
    { sort: '+challengeTicks,-deaths,+startTime' },
    { sort: '+challengeTicks', after: '1,2' },
    { sort: '+challengeTicks', after: 'x' },
    { sort: '+challengeTicks,-deaths', after: '1,x' },
    { mode: 'x' },
    { mode: `${ChallengeMode.TOB_HARD},99` },
    { 'split:1': ['1', '2'] },
    { 'split:': '1' },
    { 'split:x': '1' },
    { 'split:1': 'abc' },
    { 'tob.bloatDown:0': '1' },
    { 'tob.bloatDown:-10': '1' },
    { 'colo.handicap:jaguar': '1' },
    { 'colo.handicap:99': '1' },
    { 'colo.handicap:bees': '4' },
    { 'colo.handicap:bees': '-1' },
    { 'colo.handicap:bees': 'three' },
    { 'colo.handicap': 'jaguar' },
    { 'colo.handicap': `bees,${Handicap.BEES_2}` },
    { 'colo.handicap': '1..3' },
    { 'colo.handicap': '>=2' },
    { 'tfa.route': 'ezekiel,bork' },
    { 'tfa.route': 'xarth,xarth' },
    { 'tfa.route': 'verzik' },
    { 'tfa.route': `${Stage.TOB_VERZIK}` },
    { 'tfa.route': '!bork' },
    { 'tfa.route': 'bork..xarth' },
    { type: `${ChallengeType.TOB}`, stage: `>=${Stage.TFA_MOIA}` },
    { stage: `${Stage.TOB_MAIDEN}..${Stage.TFA_MOIA}` },
    { stage: `>=${Stage.UNKNOWN}` },
    { type: `${ChallengeType.TOB}`, spawn: 'npc:shaman@10.11' },
    {
      type: `${ChallengeType.TOB},${ChallengeType.INFERNO}`,
      spawn: 'npc:shaman@10.11',
    },
    { spawn: ['npc:shaman@10.11', 'player:2267.5347'] },
    { q: btoa('()') },
    { q: btoa('challengeTicks >') },
    { q: 'not base64!' },
  ])('rejects %j', (params) => {
    expect(() => parseChallengeQuery(params)).toThrow(InvalidQueryError);
  });
});
