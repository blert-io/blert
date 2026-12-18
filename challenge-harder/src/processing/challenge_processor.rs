//! Type-specific challenge processing.

#![cfg_attr(not(test), expect(dead_code))]

use std::collections::BTreeMap;

use async_trait::async_trait;
use blert::proto::{Coords, event};
use blert::{EventKind, NpcProperties, RoomId, Rsn, Tick, TickState, Ticks, Timeline};
use serde::{Deserialize, Serialize};

use super::StoredState;
use super::db;
use super::split::{ChallengeSplit, SavedSplit, SplitType, StageSplit};
use super::stats::PlayerStatsDelta;
use crate::lifecycle::core::types::{PrimaryMeleeGear, Stage};
use crate::merging::MergedTimeline;
use crate::price::PriceResolver;
use crate::proto::{ChallengeData, challenge_data};

/// An NPC tracked through a stage.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomNpc {
    pub spawn_npc_id: u32,
    pub room_id: u64,
    pub spawn_tick: u32,
    pub spawn_point: (i32, i32),
    // TODO(frolv): Remove after initial deploy.
    #[serde(default)]
    pub dying_tick: u32,
    pub death_tick: u32,
    pub death_point: (i32, i32),
    pub kind: Option<event::npc::Type>,
}

impl RoomNpc {
    /// Constructs a [`RoomNpc`] for the given room ID in `timeline`.
    pub fn new(timeline: &Timeline, room_id: RoomId) -> RoomNpc {
        let npc = timeline.npc(room_id).expect("npc is in the timeline");
        let state = timeline
            .get_state(npc.spawn)
            .and_then(|state| state.npcs.get(&room_id))
            .expect("npc has state on its spawn tick");
        let death = npc.death.and_then(|tick| {
            timeline
                .events_for_tick(tick)
                .iter()
                .find_map(|event| match &event.kind {
                    EventKind::NpcDeath(death) if death.npc == room_id => {
                        Some((tick, death.position))
                    }
                    _ => None,
                })
        });
        RoomNpc {
            spawn_npc_id: state.id,
            room_id: room_id.0,
            spawn_tick: npc.spawn.0,
            spawn_point: (
                i32::from(state.position.point.0),
                i32::from(state.position.point.1),
            ),
            dying_tick: npc.dying.map_or(0, |tick| tick.0),
            death_tick: death.map_or(0, |(tick, _)| tick.0),
            death_point: death.map_or((0, 0), |(_, point)| {
                (i32::from(point.0), i32::from(point.1))
            }),
            kind: Some(
                state
                    .properties
                    .as_ref()
                    .and_then(NpcProperties::to_proto)
                    .unwrap_or(event::npc::Type::Basic(())),
            ),
        }
    }
}

impl From<&RoomNpc> for challenge_data::StageNpc {
    fn from(npc: &RoomNpc) -> challenge_data::StageNpc {
        let kind = npc.kind.map(|kind| match kind {
            event::npc::Type::Basic(())
            | event::npc::Type::Mokhaiotl(_)
            | event::npc::Type::Guardian(_)
            | event::npc::Type::Bork(_)
            | event::npc::Type::Smorks(_)
            | event::npc::Type::Moia(_)
            | event::npc::Type::Ocellus(_) => challenge_data::stage_npc::Type::Basic(()),
            event::npc::Type::MaidenCrab(crab) => challenge_data::stage_npc::Type::MaidenCrab(crab),
            event::npc::Type::Nylo(nylo) => challenge_data::stage_npc::Type::Nylo(nylo),
            event::npc::Type::VerzikCrab(crab) => challenge_data::stage_npc::Type::VerzikCrab(crab),
            event::npc::Type::GuardianBrazier(brazier) => {
                challenge_data::stage_npc::Type::GuardianBrazier(brazier)
            }
        });
        challenge_data::StageNpc {
            spawn_npc_id: npc.spawn_npc_id,
            room_id: npc.room_id,
            spawn_tick: npc.spawn_tick,
            dying_tick: npc.dying_tick,
            death_tick: npc.death_tick,
            spawn_point: Some(Coords {
                x: npc.spawn_point.0,
                y: npc.spawn_point.1,
            }),
            death_point: Some(Coords {
                x: npc.death_point.0,
                y: npc.death_point.1,
            }),
            r#type: kind,
        }
    }
}

/// Data accumulated about a single party member during a processing run.
#[derive(Debug, Clone, Default)]
pub struct PlayerData {
    pub gear: Option<PrimaryMeleeGear>,
    pub stats: PlayerStatsDelta,
}

/// Challenge-scoped state accumulated by a processing run.
#[derive(Debug)]
pub struct ChallengeContext {
    party: Vec<Rsn>,
    /// Per-player data, indexed by party position.
    players: Vec<PlayerData>,
    /// Challenge-wide splits recorded during the run.
    challenge_splits: BTreeMap<SplitType, ChallengeSplit>,
}

impl ChallengeContext {
    pub(super) fn new(party: Vec<Rsn>) -> ChallengeContext {
        let scale = party.len();
        ChallengeContext {
            party,
            players: vec![PlayerData::default(); scale],
            challenge_splits: BTreeMap::new(),
        }
    }

    /// Returns all players' collected data, indexed by party position.
    pub(super) fn players(&self) -> &[PlayerData] {
        &self.players
    }

    /// Returns the accumulated data of the player at `party_index`.
    pub(super) fn player_mut(&mut self, party_index: usize) -> Option<&mut PlayerData> {
        self.players.get_mut(party_index)
    }

    /// Returns the index of `username` in the party.
    pub(super) fn party_index(&self, username: &str) -> Option<usize> {
        self.party.iter().position(|name| name == username)
    }

    /// Records a split whose timer spans the entire challenge.
    pub fn set_challenge_split(&mut self, split: SplitType, ticks: Ticks, accurate: Option<bool>) {
        if ticks.is_nonzero() {
            self.challenge_splits
                .insert(split, ChallengeSplit { ticks, accurate });
        }
    }

    /// Iterates over recorded challenge splits in split order.
    pub(super) fn challenge_splits(
        &self,
    ) -> impl Iterator<Item = (SplitType, ChallengeSplit)> + '_ {
        self.challenge_splits
            .iter()
            .map(|(&split, &entry)| (split, entry))
    }

    /// Resolves the recorded challenge splits to their final accuracy.
    pub(super) fn splits(&self, default_accuracy: bool) -> Vec<SavedSplit> {
        self.challenge_splits
            .iter()
            .map(|(&split, entry)| SavedSplit {
                split,
                ticks: entry.ticks.0,
                accurate: entry.accurate.unwrap_or(default_accuracy),
            })
            .collect()
    }
}

/// Stage-scoped state accumulated by the event loop.
#[derive(Debug)]
pub struct StageContext {
    stage: Stage,
    challenge: ChallengeContext,
    /// Party indices of players who died this stage, in death order.
    deaths: Vec<usize>,
    /// Local splits recorded within the stage.
    stage_splits: BTreeMap<SplitType, StageSplit>,
}

impl StageContext {
    pub(super) fn new(stage: Stage, party: Vec<Rsn>) -> StageContext {
        StageContext {
            stage,
            challenge: ChallengeContext::new(party),
            deaths: Vec::new(),
            stage_splits: BTreeMap::new(),
        }
    }

    pub fn stage(&self) -> Stage {
        self.stage
    }

    /// Party indices of players who died this stage, in death order.
    pub fn deaths(&self) -> &[usize] {
        &self.deaths
    }

    /// Records the death of the player at `party_index`.
    /// Deaths of players outside the party are ignored.
    pub(super) fn record_death(&mut self, party_index: usize) {
        if party_index < self.challenge.players.len() {
            self.deaths.push(party_index);
        }
    }

    /// Returns all players' collected data, indexed by party position.
    pub(super) fn players(&self) -> &[PlayerData] {
        self.challenge.players()
    }

    /// Returns the accumulated data of the player at `party_index`.
    pub(super) fn player_mut(&mut self, party_index: usize) -> Option<&mut PlayerData> {
        self.challenge.player_mut(party_index)
    }

    /// Returns the index of `username` in the party.
    pub(super) fn party_index(&self, username: &str) -> Option<usize> {
        self.challenge.party_index(username)
    }

    /// Records a split whose timer spans the entire challenge.
    pub fn set_challenge_split(&mut self, split: SplitType, ticks: Ticks, accurate: Option<bool>) {
        self.challenge.set_challenge_split(split, ticks, accurate);
    }

    /// Records a split whose timer is local to the current stage.
    ///
    /// `tick` is the tick on which the split occurred, counted as elapsed from
    /// `start`. `requires_completion` indicates whether the split lasts until
    /// the end of the stage. When set, accuracy is contingent on completion.
    ///
    /// Recording the same split again overwrites it.
    pub fn set_stage_split(
        &mut self,
        split: SplitType,
        tick: Tick,
        start: Tick,
        requires_completion: bool,
    ) {
        if tick > start {
            self.stage_splits.insert(
                split,
                StageSplit {
                    tick,
                    start,
                    requires_completion,
                },
            );
        }
    }

    /// Returns the recorded stage split of the given type.
    pub fn stage_split(&self, split: SplitType) -> Option<StageSplit> {
        self.stage_splits.get(&split).copied()
    }

    /// Iterates over recorded stage splits in split order.
    pub(super) fn stage_splits(&self) -> impl Iterator<Item = (SplitType, StageSplit)> + '_ {
        self.stage_splits
            .iter()
            .map(|(&split, &entry)| (split, entry))
    }

    /// Resolves every split recorded during the stage to its final accuracy.
    /// Stage splits are accurate when they fall within the timeline's accurate
    /// prefix. Challenge splits recorded following a stage are inaccurate
    /// unless overridden.
    pub(super) fn splits(&self, accurate_until: Tick, completed: bool) -> Vec<SavedSplit> {
        let mut splits: Vec<SavedSplit> = self
            .stage_splits
            .iter()
            .map(|(&split, entry)| SavedSplit {
                split,
                ticks: (entry.tick - entry.start).0,
                accurate: entry.tick < accurate_until && (!entry.requires_completion || completed),
            })
            .collect();
        splits.extend(self.challenge.splits(false));
        splits
    }
}

/// A stage's contribution to the challenge tick count.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChallengeTicks {
    /// Adds the stage's ticks to the total.
    Add(Ticks),
    /// Replaces the stored total.
    Set(Ticks),
}

/// Type-specific challenge processing behavior.
#[async_trait]
pub trait ChallengeProcessor: Send {
    /// Handles one tick of the stage's timeline during the stage processing loop.
    fn process_tick(
        &mut self,
        ctx: &mut StageContext,
        tick: Tick,
        state: &TickState,
        timeline: &Timeline,
    );

    /// Invoked when the challenge's database records are created.
    async fn on_create(&mut self, txn: &db::Transaction) -> Result<(), db::Error>;

    /// Invoked when the challenge starts a new stage.
    async fn on_stage_started(
        &mut self,
        _txn: &db::Transaction,
        _stage: Stage,
    ) -> Result<(), db::Error> {
        Ok(())
    }

    /// Invoked after a stage's events have been processed, returning how the
    /// stage updates the challenge tick count.
    async fn on_stage_finished(
        &mut self,
        txn: &db::Transaction,
        price_resolver: &PriceResolver,
        stored: &StoredState,
        ctx: &mut StageContext,
        stage: Stage,
        merged: &MergedTimeline,
    ) -> Result<ChallengeTicks, db::Error>;

    /// Invoked when the challenge finishes.
    async fn on_finish(
        &mut self,
        txn: &db::Transaction,
        stored: &StoredState,
        ctx: &mut ChallengeContext,
        final_ticks: Ticks,
    ) -> Result<(), db::Error>;

    /// Returns custom state to persist across the challenge processing runs.
    fn custom_data(&self) -> Option<serde_json::Value>;

    /// Returns the challenge's data file contents for the blob repository.
    fn challenge_data(&self) -> Option<ChallengeData>;

    /// Returns the challenge's official final tick count given its total ticks
    /// across all stages. Overridden where a challenge continues past its last
    /// counted stage.
    fn final_challenge_ticks(&self, total: Ticks) -> Ticks {
        total
    }

    /// Whether every stage between the challenge's first and `stage`,
    /// inclusive, has recorded data.
    fn has_fully_recorded_up_to(&self, stage: Stage) -> bool;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stage_splits_must_progress_past_their_start() {
        let mut ctx = StageContext::new(
            Stage::TobMaiden,
            vec![
                Rsn::try_from("1Ogp").unwrap(),
                Rsn::try_from("WWWWWWWWWWQQ").unwrap(),
            ],
        );
        ctx.set_stage_split(SplitType::TobEntryMaiden70s50s, Tick(0), Tick(0), false);
        ctx.set_stage_split(SplitType::TobEntryMaiden70s50s, Tick(32), Tick(52), false);
        assert_eq!(ctx.stage_split(SplitType::TobEntryMaiden70s50s), None);

        ctx.set_stage_split(SplitType::TobEntryMaiden70s50s, Tick(52), Tick(32), false);
        assert_eq!(
            ctx.stage_split(SplitType::TobEntryMaiden70s50s),
            Some(StageSplit {
                tick: Tick(52),
                start: Tick(32),
                requires_completion: false,
            }),
        );
    }

    #[test]
    fn stage_splits_overwrite_and_iterate_in_split_order() {
        let mut ctx = StageContext::new(
            Stage::TobMaiden,
            vec![
                Rsn::try_from("1Ogp").unwrap(),
                Rsn::try_from("WWWWWWWWWWQQ").unwrap(),
            ],
        );
        ctx.set_stage_split(SplitType::TobEntryMaiden70s, Tick(32), Tick(0), false);
        ctx.set_stage_split(SplitType::TobEntryMaiden, Tick(150), Tick(0), true);
        ctx.set_stage_split(SplitType::TobEntryMaiden, Tick(155), Tick(0), true);
        assert_eq!(
            ctx.stage_splits().collect::<Vec<_>>(),
            vec![
                (
                    SplitType::TobEntryMaiden,
                    StageSplit {
                        tick: Tick(155),
                        start: Tick(0),
                        requires_completion: true,
                    },
                ),
                (
                    SplitType::TobEntryMaiden70s,
                    StageSplit {
                        tick: Tick(32),
                        start: Tick(0),
                        requires_completion: false,
                    },
                ),
            ],
        );
    }

    #[test]
    fn challenge_splits_need_nonzero_ticks_and_iterate_in_split_order() {
        let mut ctx = ChallengeContext::new(vec![
            Rsn::try_from("1Ogp").unwrap(),
            Rsn::try_from("WWWWWWWWWWQQ").unwrap(),
        ]);
        ctx.set_challenge_split(SplitType::TobEntryChallenge, Ticks(0), None);
        assert_eq!(ctx.challenge_splits().count(), 0);

        ctx.set_challenge_split(SplitType::TobEntryNyloStart, Ticks(280), Some(true));
        ctx.set_challenge_split(SplitType::TobEntryChallenge, Ticks(1534), None);
        assert_eq!(
            ctx.challenge_splits().collect::<Vec<_>>(),
            vec![
                (
                    SplitType::TobEntryChallenge,
                    ChallengeSplit {
                        ticks: Ticks(1534),
                        accurate: None,
                    },
                ),
                (
                    SplitType::TobEntryNyloStart,
                    ChallengeSplit {
                        ticks: Ticks(280),
                        accurate: Some(true),
                    },
                ),
            ],
        );
    }
}
