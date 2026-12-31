import { BCFResolver, BlertChartFormat } from '@blert/bcf';
import { NpcId } from '@blert/common';

import { TimelineDisplay } from '../display-utils';

function splitsByTick(
  display: TimelineDisplay,
  totalTicks: number,
): Record<number, string> {
  const splits: Record<number, string> = {};
  for (let tick = 0; tick < totalTicks; tick++) {
    const name = display.getSplitNameAt(tick);
    if (name !== undefined) {
      splits[tick] = name;
    }
  }
  return splits;
}

describe('TimelineDisplay', () => {
  describe('Verzik reds splits', () => {
    it('defines numbered reds splits, prioritizing phases on the same tick', () => {
      const doc: BlertChartFormat = {
        version: '1.0',
        config: { totalTicks: 504, startTick: 1 },
        timeline: {
          actors: [
            { type: 'player', id: 'caywu', name: 'Caywu' },
            { type: 'player', id: 'lc8', name: 'LC8' },
            {
              type: 'npc',
              id: 'npc-34728',
              name: 'Verzik',
              npcId: NpcId.VERZIK_P1_HARD,
              spawnTick: 0,
              deathTick: 498,
            },
            {
              type: 'npc',
              id: 'npc-39464',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_HARD,
              spawnTick: 226,
              deathTick: 268,
            },
            {
              type: 'npc',
              id: 'npc-39465',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_HARD,
              spawnTick: 226,
              deathTick: 268,
            },
            {
              type: 'npc',
              id: 'npc-40201',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_HARD,
              spawnTick: 270,
              deathTick: 290,
            },
            {
              type: 'npc',
              id: 'npc-40202',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_HARD,
              spawnTick: 270,
              deathTick: 296,
            },
            {
              type: 'npc',
              id: 'npc-41077',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_HARD,
              spawnTick: 314,
              deathTick: 316,
            },
            {
              type: 'npc',
              id: 'npc-41078',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_HARD,
              spawnTick: 314,
              deathTick: 316,
            },
          ],
          ticks: [
            {
              tick: 90,
              cells: [
                {
                  actorId: 'npc-34728',
                  actions: [{ type: 'npcPhase', phaseType: 'TOB_VERZIK_P2' }],
                },
              ],
            },
            {
              tick: 314,
              cells: [
                {
                  actorId: 'npc-34728',
                  actions: [{ type: 'npcPhase', phaseType: 'TOB_VERZIK_P3' }],
                },
              ],
            },
          ],
        },
      };

      const display = new TimelineDisplay(new BCFResolver(doc));

      expect(splitsByTick(display, 504)).toEqual({
        90: 'P1 End',
        103: 'P2',
        226: 'Reds',
        236: 'Attackable',
        270: 'Reds 2',
        280: 'Attackable',
        314: 'P2 End',
        320: 'P3',
      });
    });

    it('labels all attackable ticks if the recording ends before P3', () => {
      const doc: BlertChartFormat = {
        version: '1.0',
        config: { totalTicks: 625, startTick: 1 },
        timeline: {
          actors: [
            { type: 'player', id: 'yieldofin', name: 'Yieldofin' },
            { type: 'player', id: 'caps_lock13', name: 'Caps lock13' },
            {
              type: 'npc',
              id: 'npc-38434',
              name: 'Verzik',
              npcId: NpcId.VERZIK_P1_REGULAR,
              spawnTick: 0,
              deathTick: 0,
            },
            {
              type: 'npc',
              id: 'npc-48728',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_REGULAR,
              spawnTick: 571,
              deathTick: 613,
            },
            {
              type: 'npc',
              id: 'npc-48729',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_REGULAR,
              spawnTick: 571,
              deathTick: 613,
            },
            {
              type: 'npc',
              id: 'npc-49433',
              name: 'Red crab',
              npcId: NpcId.VERZIK_MATOMENOS_REGULAR,
              spawnTick: 615,
              deathTick: 625,
            },
          ],
          ticks: [
            {
              tick: 275,
              cells: [
                {
                  actorId: 'npc-38434',
                  actions: [{ type: 'npcPhase', phaseType: 'TOB_VERZIK_P2' }],
                },
              ],
            },
          ],
        },
      };

      const display = new TimelineDisplay(new BCFResolver(doc));

      expect(splitsByTick(display, 625)).toEqual({
        275: 'P1 End',
        288: 'P2',
        571: 'Reds',
        581: 'Attackable',
        615: 'Reds 2',
      });
    });
  });

  describe('Archive Guardian splits', () => {
    it('numbers each down and labels ups and enrage', () => {
      const doc: BlertChartFormat = {
        version: '1.0',
        config: { totalTicks: 189, startTick: 1 },
        timeline: {
          actors: [
            { type: 'player', id: '715', name: '715' },
            { type: 'player', id: '1ogp', name: '1Ogp' },
            {
              type: 'npc',
              id: 'npc-57933',
              name: 'Archive Guardian',
              npcId: NpcId.ARCHIVE_GUARDIAN_INERT,
              spawnTick: 0,
            },
          ],
          ticks: [
            {
              tick: 43,
              cells: [
                {
                  actorId: 'npc-57933',
                  actions: [
                    { type: 'npcPhase', phaseType: 'TFA_GUARDIAN_DOWN' },
                  ],
                },
              ],
            },
            {
              tick: 78,
              cells: [
                {
                  actorId: 'npc-57933',
                  actions: [{ type: 'npcPhase', phaseType: 'TFA_GUARDIAN_UP' }],
                },
              ],
            },
            {
              tick: 116,
              cells: [
                {
                  actorId: 'npc-57933',
                  actions: [
                    { type: 'npcPhase', phaseType: 'TFA_GUARDIAN_DOWN' },
                  ],
                },
              ],
            },
            {
              tick: 130,
              cells: [
                {
                  actorId: 'npc-57933',
                  actions: [
                    { type: 'npcPhase', phaseType: 'TFA_GUARDIAN_ENRAGE' },
                  ],
                },
              ],
            },
          ],
        },
      };

      const display = new TimelineDisplay(new BCFResolver(doc));

      expect(splitsByTick(display, 189)).toEqual({
        43: 'Down 1',
        78: 'Up',
        116: 'Down 2',
        130: 'Enrage',
      });
    });
  });

  describe('Ezekiel splits', () => {
    it('labels the enrage with its phase type', () => {
      const doc: BlertChartFormat = {
        version: '1.0',
        config: { totalTicks: 150, startTick: 1 },
        timeline: {
          actors: [
            { type: 'player', id: 'player1', name: 'Player 1' },
            {
              type: 'npc',
              id: 'npc-12345',
              name: 'Ezekiel',
              npcId: NpcId.EZEKIEL,
              spawnTick: 0,
            },
          ],
          ticks: [
            {
              tick: 104,
              cells: [
                {
                  actorId: 'npc-12345',
                  actions: [
                    { type: 'npcPhase', phaseType: 'TFA_EZEKIEL_ENRAGE' },
                  ],
                },
              ],
            },
          ],
        },
      };

      const display = new TimelineDisplay(new BCFResolver(doc));

      expect(display.getSplits()).toEqual([
        { tick: 104, splitName: 'Enrage', phaseType: 'TFA_EZEKIEL_ENRAGE' },
      ]);
    });
  });

  describe('Moia splits', () => {
    it('labels the enrage and each chant with their phase types', () => {
      const doc: BlertChartFormat = {
        version: '1.0',
        config: { totalTicks: 150, startTick: 1 },
        timeline: {
          actors: [
            { type: 'player', id: 'player1', name: 'Player 1' },
            { type: 'player', id: 'player2', name: 'Player 2' },
            {
              type: 'npc',
              id: 'npc-12345',
              name: 'Moia',
              npcId: NpcId.MOIA,
              spawnTick: 0,
            },
          ],
          ticks: [
            {
              tick: 40,
              cells: [
                {
                  actorId: 'npc-12345',
                  actions: [{ type: 'npcPhase', phaseType: 'TFA_MOIA_CHANT' }],
                },
              ],
            },
            {
              tick: 95,
              cells: [
                {
                  actorId: 'npc-12345',
                  actions: [{ type: 'npcPhase', phaseType: 'TFA_MOIA_ENRAGE' }],
                },
              ],
            },
            {
              tick: 120,
              cells: [
                {
                  actorId: 'npc-12345',
                  actions: [{ type: 'npcPhase', phaseType: 'TFA_MOIA_CHANT' }],
                },
              ],
            },
          ],
        },
      };

      const display = new TimelineDisplay(new BCFResolver(doc));

      expect(display.getSplits()).toEqual([
        { tick: 40, splitName: 'Chant', phaseType: 'TFA_MOIA_CHANT' },
        { tick: 95, splitName: 'Enrage', phaseType: 'TFA_MOIA_ENRAGE' },
        { tick: 120, splitName: 'Chant', phaseType: 'TFA_MOIA_CHANT' },
      ]);
    });
  });

  describe('Ocellus splits', () => {
    it('labels each phase start and end with their phase types', () => {
      const phases: [number, string][] = [
        [225, 'TFA_OCELLUS_P1_END'],
        [241, 'TFA_OCELLUS_P2'],
        [340, 'TFA_OCELLUS_P2_END'],
        [356, 'TFA_OCELLUS_P3_QUADRANT_1_START'],
        [400, 'TFA_OCELLUS_P3_QUADRANT_1_END'],
        [425, 'TFA_OCELLUS_P3_QUADRANT_2_START'],
        [545, 'TFA_OCELLUS_P3_QUADRANT_2_END'],
        [570, 'TFA_OCELLUS_P3_QUADRANT_3_START'],
        [680, 'TFA_OCELLUS_P3_QUADRANT_3_END'],
        [700, 'TFA_OCELLUS_P4'],
      ];
      const doc: BlertChartFormat = {
        version: '1.0',
        config: { totalTicks: 830, startTick: 1 },
        timeline: {
          actors: [
            { type: 'player', id: 'player1', name: 'Player 1' },
            { type: 'player', id: 'player2', name: 'Player 2' },
            {
              type: 'npc',
              id: 'npc-12345',
              name: 'Ocellus',
              npcId: NpcId.OCELLUS_P1,
              spawnTick: 0,
            },
          ],
          ticks: phases.map(([tick, phaseType]) => ({
            tick,
            cells: [
              {
                actorId: 'npc-12345',
                actions: [{ type: 'npcPhase', phaseType }],
              },
            ],
          })),
        },
      };

      const display = new TimelineDisplay(new BCFResolver(doc));

      expect(display.getSplits()).toEqual([
        { tick: 225, splitName: 'P1 End', phaseType: 'TFA_OCELLUS_P1_END' },
        { tick: 241, splitName: 'P2', phaseType: 'TFA_OCELLUS_P2' },
        { tick: 340, splitName: 'P2 End', phaseType: 'TFA_OCELLUS_P2_END' },
        {
          tick: 356,
          splitName: 'P3 Q1',
          phaseType: 'TFA_OCELLUS_P3_QUADRANT_1_START',
        },
        {
          tick: 400,
          splitName: 'P3 Q1 End',
          phaseType: 'TFA_OCELLUS_P3_QUADRANT_1_END',
        },
        {
          tick: 425,
          splitName: 'P3 Q2',
          phaseType: 'TFA_OCELLUS_P3_QUADRANT_2_START',
        },
        {
          tick: 545,
          splitName: 'P3 Q2 End',
          phaseType: 'TFA_OCELLUS_P3_QUADRANT_2_END',
        },
        {
          tick: 570,
          splitName: 'P3 Q3',
          phaseType: 'TFA_OCELLUS_P3_QUADRANT_3_START',
        },
        {
          tick: 680,
          splitName: 'P3 Q3 End',
          phaseType: 'TFA_OCELLUS_P3_QUADRANT_3_END',
        },
        { tick: 700, splitName: 'P4', phaseType: 'TFA_OCELLUS_P4' },
      ]);
    });
  });
});
