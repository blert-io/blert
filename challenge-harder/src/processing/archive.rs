//! Fractured Archive challenge processing.

use std::collections::BTreeMap;

use async_trait::async_trait;
use blert::npc;
use blert::{
    EventKind, NpcAttack, NpcAttacked, NpcProperties, OcellusP4, OcellusPhase, OcellusProperties,
    OcellusQuadrant, Point, RoomId, StageNpc, Tick, TickState, Ticks, Timeline,
};
use serde::{Deserialize, Serialize};

use super::StoredState;
use super::challenge_processor::{
    ChallengeContext, ChallengeProcessor, ChallengeTicks, RoomNpc, StageContext,
};
use super::db;
use super::split::SplitType;
use crate::lifecycle::core::types::{
    ChallengeInfo, ChallengeStatus, ProcessingError, Stage, StageStatus, TFA_ROWS,
};
use crate::merging::MergedTimeline;
use crate::price::PriceResolver;
use crate::proto::challenge_data::tfa_boss;
use crate::proto::{ChallengeData, challenge_data};

/// In-flight state stored between stages.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CustomData {
    bosses: Vec<BossData>,
    #[serde(default)]
    started_stages: Vec<Stage>,
    inaccurate_room: bool,
}

impl CustomData {
    fn route(&self) -> Option<i16> {
        let started = |stage: &Stage| self.started_stages.contains(stage);
        let furthest = TFA_ROWS.iter().rposition(|row| row.iter().any(started))?;
        TFA_ROWS[..=furthest]
            .iter()
            .enumerate()
            .try_fold(0, |route, (index, row)| match row {
                [_] => Some(route),
                [_, right] if started(right) => Some(route | (1 << (index - 1))),
                [left, _] if started(left) => Some(route),
                _ => None,
            })
    }
}

/// Final state of a processed boss, following the `TfaBoss` proto message.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BossData {
    stage: Stage,
    ticks_lost: u32,
    offset: Ticks,
    deaths: Vec<String>,
    npcs: Vec<RoomNpc>,
}

impl BossData {
    fn to_proto(&self) -> challenge_data::TfaBoss {
        let boss = match self.stage {
            Stage::TfaGuardian => tfa_boss::Boss::Guardian(tfa_boss::Guardian {}),
            Stage::TfaEzekiel => tfa_boss::Boss::Ezekiel(tfa_boss::Ezekiel {}),
            Stage::TfaBork => tfa_boss::Boss::Bork(tfa_boss::Bork {}),
            Stage::TfaMoia => tfa_boss::Boss::Moia(tfa_boss::Moia {}),
            Stage::TfaDreadnoth => tfa_boss::Boss::Dreadnoth(tfa_boss::Dreadnoth {}),
            Stage::TfaDagonhai => tfa_boss::Boss::Dagonhai(tfa_boss::Dagonhai {}),
            Stage::TfaXarth => tfa_boss::Boss::Xarth(tfa_boss::Xarth {}),
            Stage::TfaOcellus => tfa_boss::Boss::Ocellus(tfa_boss::Ocellus {}),
            stage => panic!("invalid TFA stage {stage:?}"),
        };
        challenge_data::TfaBoss {
            ticks_lost: self.ticks_lost,
            deaths: self.deaths.clone(),
            npcs: self.npcs.iter().map(Into::into).collect(),
            offset: Some(self.offset.0),
            boss: Some(boss),
        }
    }
}

fn boss_split(stage: Stage) -> SplitType {
    match stage {
        Stage::TfaGuardian => SplitType::TfaGuardian,
        Stage::TfaEzekiel => SplitType::TfaEzekiel,
        Stage::TfaBork => SplitType::TfaBork,
        Stage::TfaMoia => SplitType::TfaMoia,
        Stage::TfaDreadnoth => SplitType::TfaDreadnoth,
        Stage::TfaDagonhai => SplitType::TfaDagonhai,
        Stage::TfaXarth => SplitType::TfaXarth,
        Stage::TfaOcellus => SplitType::TfaOcellus,
        _ => panic!("invalid TFA stage {stage:?}"),
    }
}

fn quadrant_split(quadrant: OcellusQuadrant) -> Option<SplitType> {
    match quadrant {
        OcellusQuadrant::First => Some(SplitType::TfaOcellusP3q1),
        OcellusQuadrant::Second => Some(SplitType::TfaOcellusP3q2),
        OcellusQuadrant::Third => Some(SplitType::TfaOcellusP3q3),
        OcellusQuadrant::Fourth => None,
    }
}

fn next_row_start_split(stage: Stage) -> Option<SplitType> {
    match stage {
        Stage::TfaEzekiel | Stage::TfaBork => Some(SplitType::TfaRow2Start),
        Stage::TfaMoia | Stage::TfaDreadnoth => Some(SplitType::TfaRow3Start),
        Stage::TfaDagonhai | Stage::TfaXarth => Some(SplitType::TfaFinalStart),
        _ => None,
    }
}

fn deaths_column(stage: Stage) -> &'static str {
    match stage {
        Stage::TfaGuardian => "guardian_deaths",
        Stage::TfaEzekiel => "ezekiel_deaths",
        Stage::TfaBork => "bork_deaths",
        Stage::TfaMoia => "moia_deaths",
        Stage::TfaDreadnoth => "dreadnoth_deaths",
        Stage::TfaDagonhai => "dagonhai_deaths",
        Stage::TfaXarth => "xarth_deaths",
        Stage::TfaOcellus => "ocellus_deaths",
        _ => panic!("invalid TFA stage {stage:?}"),
    }
}

#[derive(Debug, Default)]
struct GuardianState {
    downs: u8,
}

#[derive(Debug, Default)]
struct EzekielState {
    swords_missed: u8,
    swords_total: u8,
}

#[derive(Debug, Default)]
struct BorkState {
    bomb_landing_to_launch_tick: BTreeMap<Tick, Tick>,
    cannonballs_missed: u8,
    cannonballs_total: u8,
}

#[derive(Debug, Default)]
struct MoiaState {
    enraged_from: Option<Tick>,
    chants: u8,
}

#[derive(Debug)]
struct CorpseState {
    last_move: (Point, Tick),
    stopped: bool,
    doused: bool,
}

#[derive(Debug, Default)]
struct XarthState {
    corpses: BTreeMap<RoomId, CorpseState>,
    leaked: u8,
    ignored: u8,
    doused: u8,
    p2_blasts: u8,
}

#[derive(Debug, Default)]
struct OcellusState {
    p2_start_tick: Option<Tick>,
    quadrant_start_ticks: Vec<(OcellusQuadrant, Tick)>,
    p3_start_hp_percent: Option<f32>,
    p3_untethers: u8,
    p4_start_tick: Option<Tick>,
    p4_cycle: Option<OcellusP4>,
    p4_melee_phases: u8,
}

impl OcellusState {
    fn quadrant_start_tick(&self, quadrant: OcellusQuadrant) -> Option<Tick> {
        self.quadrant_start_ticks
            .iter()
            .find(|&&(started, _)| started == quadrant)
            .map(|&(_, tick)| tick)
    }
}

#[derive(Debug)]
pub struct ArchiveProcessor {
    challenge: ChallengeInfo,
    data: CustomData,
    guardian: GuardianState,
    ezekiel: EzekielState,
    bork: BorkState,
    moia: MoiaState,
    xarth: XarthState,
    ocellus: OcellusState,
}

impl ArchiveProcessor {
    pub fn new(
        challenge: ChallengeInfo,
        custom_data: Option<&serde_json::Value>,
    ) -> Result<ArchiveProcessor, ProcessingError> {
        let data = match custom_data {
            Some(value) => {
                let mut data: CustomData =
                    serde_json::from_value(value.clone()).map_err(|error| ProcessingError {
                        retriable: false,
                        message: format!("custom data deserialization failed: {error}"),
                    })?;
                // TODO(frolv): Remove once challenges created before started stages were stored have finished.
                if data.started_stages.is_empty() {
                    data.started_stages = data.bosses.iter().map(|boss| boss.stage).collect();
                    if !data.started_stages.contains(&challenge.stage) {
                        data.started_stages.push(challenge.stage);
                    }
                }
                data
            }
            None => CustomData::default(),
        };
        Ok(ArchiveProcessor {
            challenge,
            data,
            guardian: GuardianState::default(),
            ezekiel: EzekielState::default(),
            bork: BorkState::default(),
            moia: MoiaState::default(),
            xarth: XarthState::default(),
            ocellus: OcellusState::default(),
        })
    }

    fn process_guardian_tick(&mut self, ctx: &mut StageContext, tick: Tick, state: &TickState) {
        let enraged = state.npcs.values().any(|npc| {
            matches!(
                &npc.properties,
                Some(NpcProperties::Guardian(guardian)) if guardian.enraged
            )
        });
        for event in &state.events {
            match event.kind {
                EventKind::GuardianDown(_) => self.guardian.downs += 1,
                EventKind::GuardianUp if enraged => {
                    ctx.set_stage_split(SplitType::TfaGuardianEnrage, tick, Tick(0), false);
                }
                _ => {}
            }
        }
    }

    fn process_ezekiel_tick(&mut self, ctx: &mut StageContext, tick: Tick, state: &TickState) {
        for event in &state.events {
            match event.kind {
                EventKind::EzekielEnrage => {
                    ctx.set_stage_split(SplitType::TfaEzekielEnrage, tick, Tick(0), false);
                }
                EventKind::EzekielSwords { hit } => {
                    self.ezekiel.swords_total += 1;
                    if !hit {
                        self.ezekiel.swords_missed += 1;
                    }
                }
                _ => {}
            }
        }
    }

    fn process_bork_tick(&mut self, tick: Tick, state: &TickState, timeline: &Timeline) {
        for event in &state.events {
            if let EventKind::BorkBomb(bomb) = &event.kind {
                self.bork
                    .bomb_landing_to_launch_tick
                    .insert(bomb.landing_tick, tick);
            }
        }

        let Some(&launch_tick) = self.bork.bomb_landing_to_launch_tick.get(&tick) else {
            return;
        };
        let bork_alive = state.npcs.iter().any(|(&room_id, npc)| {
            npc.id == npc::id::BORK
                && timeline
                    .npc(room_id)
                    .is_some_and(|bork| bork.dying.is_none_or(|dying| tick < dying))
        });
        if !bork_alive {
            return;
        }

        let stunned = state.events.iter().any(|event| {
            matches!(event.kind, EventKind::BorkStun { bomb_tick } if bomb_tick == launch_tick)
        });
        self.bork.cannonballs_total += 1;
        if !stunned {
            self.bork.cannonballs_missed += 1;
        }
    }

    fn process_moia_tick(&mut self, ctx: &mut StageContext, tick: Tick, state: &TickState) {
        for event in &state.events {
            match event.kind {
                EventKind::MoiaEnrage => {
                    ctx.set_stage_split(SplitType::TfaMoiaEnrage, tick, Tick(0), false);
                }
                EventKind::MoiaChant => self.moia.chants += 1,
                _ => {}
            }
        }

        // Store the tick at which Moia was first enraged for the binder kill
        // stats. This is done separately to the event, as the event is only
        // emitted when the enrage was actually observed.
        if self.moia.enraged_from.is_none() {
            let enraged = state.npcs.values().any(|npc| {
                matches!(
                    &npc.properties,
                    Some(NpcProperties::Moia(moia)) if moia.enraged
                )
            });
            if enraged {
                self.moia.enraged_from = Some(tick);
            }
        }
    }

    fn process_xarth_tick(&mut self, tick: Tick, state: &TickState) {
        for (&room_id, npc) in &state.npcs {
            if !npc::is_xarth_corpse(npc.id) {
                continue;
            }
            let position = npc.position.point;
            let corpse = self.xarth.corpses.entry(room_id).or_insert(CorpseState {
                last_move: (position, tick),
                stopped: false,
                doused: false,
            });
            if corpse.last_move.0 != position {
                if tick - corpse.last_move.1 >= Ticks(2) {
                    corpse.stopped = true;
                }
                corpse.last_move = (position, tick);
            }
            if npc.id == npc::id::XARTH_CORPSE_DOUSED && !corpse.doused {
                corpse.doused = true;
                self.xarth.doused += 1;
            }
        }

        for event in &state.events {
            match event.kind {
                EventKind::XarthCorpseLeak(room_id) => {
                    self.xarth.leaked += 1;
                    if let Some(corpse) = self.xarth.corpses.get(&room_id)
                        && !corpse.stopped
                        && tick - corpse.last_move.1 <= Ticks(2)
                    {
                        self.xarth.ignored += 1;
                    }
                }
                EventKind::NpcAttack(NpcAttacked {
                    attack: NpcAttack::TfaXarthBlast,
                    ..
                }) if self.xarth.leaked > 0 => self.xarth.p2_blasts += 1,
                _ => {}
            }
        }
    }

    fn process_ocellus_tick(
        &mut self,
        ctx: &mut StageContext,
        tick: Tick,
        state: &TickState,
        previous: Option<&TickState>,
    ) {
        for event in &state.events {
            match event.kind {
                EventKind::OcellusPhase(phase) => {
                    self.process_ocellus_phase(ctx, tick, state, previous, phase);
                }
                EventKind::NpcAttack(NpcAttacked {
                    attack: NpcAttack::TfaOcellusP3Untether,
                    ..
                }) => self.ocellus.p3_untethers += 1,
                _ => {}
            }
        }

        let p4_cycle = state.npcs.values().find_map(|npc| match &npc.properties {
            Some(NpcProperties::Ocellus(OcellusProperties::P4(p4_cycle))) => Some(p4_cycle),
            _ => None,
        });
        if let Some(p4_cycle) = p4_cycle
            && self.ocellus.p4_cycle.as_ref() != Some(p4_cycle)
        {
            if matches!(p4_cycle, OcellusP4::Melee(_)) {
                self.ocellus.p4_melee_phases += 1;
            }
            self.ocellus.p4_cycle = Some(*p4_cycle);
        }
    }

    fn process_ocellus_phase(
        &mut self,
        ctx: &mut StageContext,
        tick: Tick,
        state: &TickState,
        previous: Option<&TickState>,
        phase: OcellusPhase,
    ) {
        match phase {
            OcellusPhase::P1 => {}
            OcellusPhase::P1End => {
                ctx.set_stage_split(SplitType::TfaOcellusP1End, tick, Tick(0), false);
            }
            OcellusPhase::P2 => self.ocellus.p2_start_tick = Some(tick),
            OcellusPhase::P2End => {
                ctx.set_stage_split(SplitType::TfaOcellusP2End, tick, Tick(0), false);
                if let Some(p2_start_tick) = self.ocellus.p2_start_tick {
                    ctx.set_stage_split(SplitType::TfaOcellusP2, tick, p2_start_tick, false);
                }
            }
            OcellusPhase::P3QuadrantStart(quadrant) => {
                // Record Ocellus' HP at the start of P3. Ocellus exists in his
                // P3 form before the first quadrant begins, so require a
                // previous tick to avoid falsely counting a mid-P3 start.
                if quadrant == OcellusQuadrant::First
                    && self.ocellus.quadrant_start_tick(quadrant).is_none()
                    && previous.is_some_and(|previous| {
                        previous
                            .npcs
                            .values()
                            .any(|npc| npc.id == npc::id::OCELLUS_P3)
                    })
                    && let Some(ocellus) = state
                        .npcs
                        .values()
                        .find(|npc| npc.id == npc::id::OCELLUS_P3)
                {
                    self.ocellus.p3_start_hp_percent = ocellus.hitpoints.percentage();
                }
                self.ocellus.quadrant_start_ticks.push((quadrant, tick));
            }
            OcellusPhase::P3QuadrantEnd(quadrant) => {
                if let Some(split) = quadrant_split(quadrant)
                    && let Some(start_tick) = self.ocellus.quadrant_start_tick(quadrant)
                {
                    ctx.set_stage_split(split, tick, start_tick, false);
                }
                if quadrant == OcellusQuadrant::Third {
                    ctx.set_stage_split(SplitType::TfaOcellusP3End, tick, Tick(0), false);
                    if let Some(p3_start_tick) =
                        self.ocellus.quadrant_start_tick(OcellusQuadrant::First)
                    {
                        ctx.set_stage_split(SplitType::TfaOcellusP3, tick, p3_start_tick, false);
                    }
                }
            }
            OcellusPhase::P4 => self.ocellus.p4_start_tick = Some(tick),
        }
    }

    #[expect(clippy::too_many_lines)]
    async fn update_stage_stats(
        &self,
        txn: &db::Transaction,
        stage: Stage,
        timeline: &Timeline,
    ) -> Result<(), db::Error> {
        match stage {
            Stage::TfaGuardian => {
                txn.execute(
                    "UPDATE tfa_challenge_stats SET guardian_down_count = $1 WHERE challenge_id = $2",
                    &[&i16::from(self.guardian.downs), &txn.challenge_id()],
                )
                .await?;
            }
            Stage::TfaEzekiel => {
                txn.execute(
                    "UPDATE tfa_challenge_stats
                    SET ezekiel_swords_missed = $1,
                        ezekiel_swords_total = $2
                    WHERE challenge_id = $3",
                    &[
                        &i16::from(self.ezekiel.swords_missed),
                        &i16::from(self.ezekiel.swords_total),
                        &txn.challenge_id(),
                    ],
                )
                .await?;
            }
            Stage::TfaBork => {
                txn.execute(
                    "UPDATE tfa_challenge_stats
                    SET bork_cannonballs_missed = $1,
                        bork_cannonballs_total = $2
                    WHERE challenge_id = $3",
                    &[
                        &i16::from(self.bork.cannonballs_missed),
                        &i16::from(self.bork.cannonballs_total),
                        &txn.challenge_id(),
                    ],
                )
                .await?;
            }
            Stage::TfaMoia => {
                let is_npc = |room_id: RoomId, npc: StageNpc, id: u32| {
                    timeline
                        .get_state(npc.spawn)
                        .and_then(|state| state.npcs.get(&room_id))
                        .is_some_and(|spawned_npc| spawned_npc.id == id)
                };
                let moia_dying_tick = timeline
                    .npcs()
                    .filter(|&(room_id, npc)| is_npc(room_id, npc, npc::id::MOIA))
                    .find_map(|(_, moia)| moia.dying);

                let mut binders_killed_pre_enrage: u8 = 0;
                let mut binders_killed_post_enrage: u8 = 0;
                for (room_id, npc) in timeline.npcs() {
                    if !is_npc(room_id, npc, npc::id::UNDEAD_BINDER) {
                        continue;
                    }
                    let Some(dying_tick) = npc.dying else {
                        continue;
                    };
                    if Some(dying_tick) == moia_dying_tick {
                        continue;
                    }
                    if self
                        .moia
                        .enraged_from
                        .is_some_and(|enraged_from| dying_tick >= enraged_from)
                    {
                        binders_killed_post_enrage += 1;
                    } else {
                        binders_killed_pre_enrage += 1;
                    }
                }
                txn.execute(
                    "UPDATE tfa_challenge_stats
                    SET moia_binders_killed_pre_enrage = $1,
                        moia_binders_killed_post_enrage = $2,
                        moia_chant_count = $3
                    WHERE challenge_id = $4",
                    &[
                        &i16::from(binders_killed_pre_enrage),
                        &i16::from(binders_killed_post_enrage),
                        &i16::from(self.moia.chants),
                        &txn.challenge_id(),
                    ],
                )
                .await?;
            }
            Stage::TfaXarth => {
                txn.execute(
                    "UPDATE tfa_challenge_stats
                    SET xarth_corpses_leaked = $1,
                        xarth_corpses_ignored = $2,
                        xarth_corpses_doused = $3,
                        xarth_p2_blasts = $4
                    WHERE challenge_id = $5",
                    &[
                        &i16::from(self.xarth.leaked),
                        &i16::from(self.xarth.ignored),
                        &i16::from(self.xarth.doused),
                        &i16::from(self.xarth.p2_blasts),
                        &txn.challenge_id(),
                    ],
                )
                .await?;
            }
            Stage::TfaOcellus => {
                txn.execute(
                    "UPDATE tfa_challenge_stats
                    SET ocellus_p3_start_hp_percent = $1,
                        ocellus_p3_untether_count = $2,
                        ocellus_p4_melee_phases = $3
                    WHERE challenge_id = $4",
                    &[
                        &self.ocellus.p3_start_hp_percent,
                        &i16::from(self.ocellus.p3_untethers),
                        &i16::from(self.ocellus.p4_melee_phases),
                        &txn.challenge_id(),
                    ],
                )
                .await?;
            }
            _ => {}
        }
        Ok(())
    }
}

#[async_trait]
impl ChallengeProcessor for ArchiveProcessor {
    fn process_tick(
        &mut self,
        ctx: &mut StageContext,
        tick: Tick,
        state: &TickState,
        timeline: &Timeline,
    ) {
        match ctx.stage() {
            Stage::TfaGuardian => self.process_guardian_tick(ctx, tick, state),
            Stage::TfaEzekiel => self.process_ezekiel_tick(ctx, tick, state),
            Stage::TfaBork => self.process_bork_tick(tick, state, timeline),
            Stage::TfaMoia => self.process_moia_tick(ctx, tick, state),
            Stage::TfaXarth => self.process_xarth_tick(tick, state),
            Stage::TfaOcellus => {
                let previous = (tick > Tick(0))
                    .then_some(tick.pred())
                    .and_then(|previous_tick| timeline.get_state(previous_tick));
                self.process_ocellus_tick(ctx, tick, state, previous);
            }
            _ => {}
        }
    }

    async fn on_create(&mut self, txn: &db::Transaction) -> Result<(), db::Error> {
        self.data.started_stages.push(self.challenge.stage);
        txn.execute(
            "INSERT INTO tfa_challenge_stats (challenge_id, route) VALUES ($1, $2)",
            &[&txn.challenge_id(), &self.data.route()],
        )
        .await?;
        Ok(())
    }

    async fn on_stage_started(
        &mut self,
        txn: &db::Transaction,
        stage: Stage,
    ) -> Result<(), db::Error> {
        self.data.started_stages.push(stage);
        txn.execute(
            "UPDATE tfa_challenge_stats SET route = $1 WHERE challenge_id = $2",
            &[&self.data.route(), &txn.challenge_id()],
        )
        .await?;
        Ok(())
    }

    async fn on_stage_finished(
        &mut self,
        txn: &db::Transaction,
        _price_resolver: &PriceResolver,
        stored: &StoredState,
        ctx: &mut StageContext,
        stage: Stage,
        merged: &MergedTimeline,
    ) -> Result<ChallengeTicks, db::Error> {
        let timeline = merged.timeline();
        let last_tick = timeline.last_tick();

        self.data.bosses.push(BossData {
            stage,
            ticks_lost: merged.missing_tick_count(),
            offset: merged.offset(),
            deaths: ctx
                .deaths()
                .iter()
                .map(|&index| self.challenge.party[index].to_string())
                .collect(),
            npcs: timeline
                .npcs()
                .map(|(room_id, _)| RoomNpc::new(timeline, room_id))
                .collect(),
        });

        ctx.set_stage_split(boss_split(stage), last_tick, Tick(0), true);
        if stage == Stage::TfaOcellus
            && let Some(p4_start_tick) = self.ocellus.p4_start_tick
        {
            ctx.set_stage_split(SplitType::TfaOcellusP4, last_tick, p4_start_tick, true);
        }

        if merged.status() != StageStatus::Completed || !merged.fully_accurate() {
            self.data.inaccurate_room = true;
        }

        if merged.status() == StageStatus::Completed
            && self.has_fully_recorded_up_to(stage)
            && let Some(row_start) = next_row_start_split(stage)
        {
            ctx.set_challenge_split(
                row_start,
                stored.challenge_ticks + last_tick.duration(),
                Some(
                    !self.challenge.party_changed
                        && !self.data.inaccurate_room
                        && merged.has_precise_server_tick_count(),
                ),
            );
        }

        let deaths = i32::try_from(ctx.deaths().len()).expect("max 8 deaths");
        txn.execute(
            &format!(
                "UPDATE tfa_challenge_stats SET {} = $1, route = $2 WHERE challenge_id = $3",
                deaths_column(stage),
            ),
            &[&deaths, &self.data.route(), &txn.challenge_id()],
        )
        .await?;

        self.update_stage_stats(txn, stage, timeline).await?;

        Ok(ChallengeTicks::Add(last_tick.duration()))
    }

    async fn on_finish(
        &mut self,
        _txn: &db::Transaction,
        _stored: &StoredState,
        ctx: &mut ChallengeContext,
        final_ticks: Ticks,
    ) -> Result<(), db::Error> {
        ctx.set_challenge_split(
            SplitType::TfaChallenge,
            final_ticks,
            self.data.inaccurate_room.then_some(false),
        );
        if let Some(overall) = self
            .challenge
            .reported_times
            .and_then(|times| times.overall)
        {
            ctx.set_challenge_split(SplitType::TfaOverall, Ticks(overall), None);
        }

        for index in 0..self.challenge.party.len() {
            if let Some(player) = ctx.player_mut(index) {
                match self.challenge.status {
                    ChallengeStatus::Completed => player.stats.tfa_completions += 1,
                    ChallengeStatus::Reset => player.stats.tfa_resets += 1,
                    ChallengeStatus::Wiped => player.stats.tfa_wipes += 1,
                    ChallengeStatus::InProgress | ChallengeStatus::Abandoned => {}
                }
            }
        }

        Ok(())
    }

    fn custom_data(&self) -> Option<serde_json::Value> {
        Some(serde_json::to_value(&self.data).expect("custom data serializes"))
    }

    fn challenge_data(&self) -> Option<ChallengeData> {
        Some(ChallengeData {
            challenge_id: self.challenge.uuid.to_string(),
            stage_data: Some(challenge_data::StageData::Tfa(challenge_data::TfaRaid {
                bosses: self.data.bosses.iter().map(BossData::to_proto).collect(),
            })),
        })
    }

    fn has_fully_recorded_up_to(&self, stage: Stage) -> bool {
        let Some(row) = TFA_ROWS.iter().position(|row| row.contains(&stage)) else {
            return false;
        };
        TFA_ROWS[..=row].iter().all(|row| {
            self.data
                .bosses
                .iter()
                .any(|boss| row.contains(&boss.stage))
        })
    }
}
