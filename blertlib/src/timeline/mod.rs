//! State representation and operations on a recording of a challenge stage.

use std::collections::{BTreeMap, VecDeque};

use crate::actor::{Actor, NpcProperties, NpcState, PartyIndex, Players, RoomId, Rsn};
use crate::event::{Event, EventKind, Maze, PlayerAttacked};
use crate::objects::TickObjects;
use crate::tick::{Tick, Ticks};
use crate::{ChallengeMode, Coords, PlayerAttack, Point, Stage, item, npc, proto};

mod builder;
mod config;
mod encode;
mod finalize;
mod interpret;
mod recording;

use interpret::{RawNpc, RawObjects, RawPlayer, RawProjectile, RawSpotAnim, Vars};

pub(crate) use interpret::OcellusProperties;

pub use builder::{
    BuildMismatch, BuildRejection, BuildWarning, FieldError, Modified, RawActor, RecordingBuilder,
    RejectionReason, WarningReason,
};
pub use config::{ConfigVersion, InvalidVersion};
pub use recording::Recording;

/// The state of the world on a single tick alongside the events that occurred.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TickState {
    pub players: Players,
    pub npcs: BTreeMap<RoomId, NpcState>,
    pub objects: TickObjects,
    pub(crate) raw_objects: RawObjects,
    pub(crate) raw_npcs: BTreeMap<RoomId, RawNpc>,
    pub(crate) raw_players: BTreeMap<PartyIndex, RawPlayer>,
    pub(crate) raw_projectiles: Vec<RawProjectile>,
    pub(crate) raw_spot_anims: BTreeMap<u32, Vec<RawSpotAnim>>,
    pub(crate) vars: Vars,
    pub events: Vec<Event>,
}

impl TickState {
    /// Returns true if `actor` was recorded on the tick.
    #[must_use]
    pub fn has_actor(&self, actor: Actor) -> bool {
        match actor {
            Actor::Npc(room_id) => self.npcs.contains_key(&room_id),
            Actor::Player(player) => self.players.get(player).is_some(),
        }
    }

    /// Returns all state for a generic NPC.
    pub(crate) fn generic_npc(&self, room_id: RoomId) -> Option<(&NpcState, &RawNpc)> {
        self.npcs.get(&room_id).zip(self.raw_npcs.get(&room_id))
    }

    /// Applies `remap` to each tick value stored within this state.
    pub fn remap_ticks(&mut self, mut remap: impl FnMut(Tick) -> Tick) {
        for npc in self.npcs.values_mut() {
            if let Some(properties) = &mut npc.properties {
                properties.remap_ticks(&mut remap);
            }
        }
        for raw in self.raw_npcs.values_mut() {
            raw.animation_start_tick = remap(raw.animation_start_tick);
        }
        for projectile in &mut self.raw_projectiles {
            projectile.landing_tick = remap(projectile.landing_tick);
        }
        for spot_anim in self.raw_spot_anims.values_mut().flatten() {
            spot_anim.draw_tick = remap(spot_anim.draw_tick);
            spot_anim.end_tick = remap(spot_anim.end_tick);
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StageNpc {
    pub spawn: Tick,
    pub dying: Option<Tick>,
    pub death: Option<Tick>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SoteMazePivots {
    pub overworld: Vec<Coords>,
    pub underworld: Vec<Coords>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct XarpusExhumed {
    pub position: Point,
    pub spawn_tick: Tick,
    pub despawn_tick: Option<Tick>,
    pub heal_count: u32,
}

impl XarpusExhumed {
    /// Returns the amount an exhumed heals Xarpus per splat.
    #[must_use]
    pub fn heal_amount(mode: ChallengeMode, scale: usize) -> u32 {
        match (scale, mode) {
            (1, ChallengeMode::TobHard) => 21,
            (1, _) => 20,
            (2, ChallengeMode::TobHard) => 14,
            (2, _) => 16,
            (3, _) => 12,
            (4, _) => 9,
            (5, _) => 8,
            _ => 0,
        }
    }
}

/// Information about a recording that exists at the stage level instead of
/// occurring on a specific tick.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StageData {
    None,
    Sotetseg {
        mazes: BTreeMap<Maze, SoteMazePivots>,
    },
    Xarpus {
        exhumes: BTreeMap<u32, XarpusExhumed>,
    },
    Inferno {
        /// The plugin sends a wave start on tick 0 of each wave with its own
        /// accounting of the ticks elapsed since the start of the challenge,
        /// including inter-wave gaps. Not sent if the player ever logs out
        /// since the clock is no longer monotonic.
        wave_start: Ticks,
    },
}

impl StageData {
    fn normalize(&mut self) {
        match self {
            Self::None | Self::Xarpus { .. } | Self::Inferno { .. } => {}
            Self::Sotetseg { mazes } => {
                for pivots in mazes.values_mut() {
                    pivots.overworld.sort_by_key(|point| point.1);
                    pivots.underworld.sort_by_key(|point| point.1);
                }
            }
        }
    }
}

#[derive(Debug)]
pub struct Timeline {
    stage: Stage,
    mode: ChallengeMode,
    party: Vec<Rsn>,
    states: Vec<Option<TickState>>,
    npcs: BTreeMap<RoomId, StageNpc>,
    stage_data: StageData,
}

impl Timeline {
    /// Returns the stage recorded in this timeline.
    #[must_use]
    pub fn stage(&self) -> Stage {
        self.stage
    }

    /// Returns the mode of the recorded challenge.
    #[must_use]
    pub fn mode(&self) -> ChallengeMode {
        self.mode
    }

    /// Returns the party of the recorded challenge.
    #[must_use]
    pub fn party(&self) -> &[Rsn] {
        &self.party
    }

    /// Returns the party index of `rsn`, or `None` if they are not in the party.
    #[must_use]
    pub fn party_index(&self, rsn: &Rsn) -> Option<PartyIndex> {
        PartyIndex::resolve(&self.party, rsn.as_str())
    }

    /// Returns the last recorded tick in the timeline.
    #[must_use]
    pub fn last_tick(&self) -> Tick {
        Tick::from_usize(self.states.len() - 1)
    }

    /// Returns the number of ticks without any recorded state.
    #[must_use]
    pub fn missing_tick_count(&self) -> usize {
        self.states.iter().filter(|state| state.is_none()).count()
    }

    /// Returns the state of the world on `tick`.
    #[must_use]
    pub fn get_state(&self, tick: Tick) -> Option<&TickState> {
        self.states.get(tick.as_usize())?.as_ref()
    }

    /// Returns an iterator over each event in the timeline with its tick.
    pub fn events(&self) -> impl Iterator<Item = (Tick, &Event)> {
        self.states
            .iter()
            .enumerate()
            .filter_map(|(tick, state)| state.as_ref().map(|state| (Tick::from_usize(tick), state)))
            .flat_map(|(tick, state)| state.events.iter().map(move |event| (tick, event)))
    }

    /// Returns the events recorded on `tick` or an empty slice if none occurred.
    #[must_use]
    pub fn events_for_tick(&self, tick: Tick) -> &[Event] {
        self.get_state(tick)
            .map_or_default(|state| state.events.as_slice())
    }

    /// Returns stage-level information about an NPC.
    #[must_use]
    pub fn npc(&self, room_id: RoomId) -> Option<StageNpc> {
        self.npcs.get(&room_id).copied()
    }

    /// Returns stage-level information about every recorded NPC.
    pub fn npcs(&self) -> impl Iterator<Item = (RoomId, StageNpc)> {
        self.npcs.iter().map(|(&room_id, &npc)| (room_id, npc))
    }

    /// Returns data recorded for the stage as a whole.
    #[must_use]
    pub fn stage_data(&self) -> &StageData {
        &self.stage_data
    }

    /// Returns whether this timeline is compatible with the given recording.
    #[must_use]
    pub fn is_compatible(&self, recording: &Recording) -> bool {
        self.stage == recording.stage()
            && self.mode == recording.mode()
            && self.party == recording.party()
    }

    /// Replaces every tick starting at `modified.from_tick` with state from a
    /// recording, growing the timeline if the recording has grown. Copies the
    /// recording's stage data if it was modified. Returns the first tick whose
    /// state differs from before, which can be earlier than `modified.from_tick`.
    pub fn refresh(&mut self, recording: &Recording, modified: Modified) -> Tick {
        if !self.is_compatible(recording) {
            return Tick::from_usize(self.states.len());
        }

        if modified.stage_data {
            self.stage_data = recording.stage_data().clone();
            self.stage_data.normalize();
        }

        let Some(from) = modified.from_tick else {
            return Tick::from_usize(self.states.len());
        };
        if from > recording.last_tick() {
            return Tick::from_usize(self.states.len());
        }

        let mut previous = self
            .states
            .split_off(from.as_usize().min(self.states.len()));
        let start = Tick::from_usize(self.states.len());
        self.states.extend(
            start
                .through(recording.last_tick())
                .map(|tick| recording.get_state(tick).cloned()),
        );

        let mut finalizer = finalize::TimelineFinalizer::new(self);
        let finalize_start = finalizer.initialize(&self.states[..start.as_usize()]);
        let replaced_ticks = finalize_start.as_usize()..start.as_usize();
        let recorded_states = replaced_ticks
            .clone()
            .map(|tick| recording.get_state(Tick::from_usize(tick)).cloned());
        let finalized_history = self.states.splice(replaced_ticks, recorded_states);
        previous.splice(0..0, finalized_history);
        finalizer.finalize(self);

        let finalized_states = &self.states[finalize_start.as_usize()..];
        let unchanged_ticks = finalized_states
            .iter()
            .zip(&previous)
            .take_while(|(state, previous_state)| state == previous_state)
            .count();

        Tick::from_usize(finalize_start.as_usize() + unchanged_ticks)
    }

    /// Encodes the full timeline as wire events in tick order.
    pub fn to_proto(&self) -> impl Iterator<Item = proto::Event> {
        self.to_proto_from(Tick(0))
    }

    /// Encodes the timeline from `start` onward as wire events in tick order.
    pub fn to_proto_from(&self, start: Tick) -> impl Iterator<Item = proto::Event> {
        encode::encode_from(self, start)
    }
}

/// Tracks the cooldowns of players in a party.
pub struct PlayerCooldowns {
    players: Vec<PlayerCooldown>,
}

#[derive(Clone)]
struct PlayerCooldown {
    off_cooldown_tick: Tick,
    recent_attacks: VecDeque<(Tick, PlayerAttacked)>,
    next_attack_ignores_cooldown: bool,
}

impl PlayerCooldown {
    const RECENT_ATTACKS: usize = 4;
}

impl PlayerCooldowns {
    /// Creates a new `PlayerCooldowns` for a party of `size`.
    #[must_use]
    pub fn new(party_size: usize) -> Self {
        Self {
            players: vec![
                PlayerCooldown {
                    off_cooldown_tick: Tick(0),
                    recent_attacks: VecDeque::with_capacity(PlayerCooldown::RECENT_ATTACKS),
                    next_attack_ignores_cooldown: false,
                };
                party_size
            ],
        }
    }

    /// Observes the state of the world on the given tick.
    /// Must be called before processing any attacks for the tick.
    pub fn observe(&mut self, tick: Tick, state: &TickState) {
        for event in &state.events {
            let EventKind::NpcDying(room_id) = event.kind else {
                continue;
            };

            // TODO(frolv): This is a workaround for not knowing who killed the
            // rift. If damage attribution is implemented in the future, this
            // mechanic could be properly implemented by clearing that player's
            // cooldown.
            if state
                .npcs
                .get(&room_id)
                .is_none_or(|npc| npc.id != npc::id::VOID_RIFT)
            {
                continue;
            }

            for player in &mut self.players {
                if player.recent_attacks.iter().any(|(attack_tick, attack)| {
                    attack.target == Some(Actor::Npc(room_id))
                        && (Ticks(1)..=Ticks(4)).contains(&(tick - *attack_tick))
                }) {
                    player.next_attack_ignores_cooldown = true;
                }
            }
        }
    }

    /// Returns `true` if `attack` can be performed on the given tick.
    #[must_use]
    pub fn can_attack(&self, tick: Tick, state: &TickState, attack: &PlayerAttacked) -> bool {
        let player = &self.players[attack.player.as_usize()];
        if tick >= player.off_cooldown_tick || player.next_attack_ignores_cooldown {
            return true;
        }
        if state.npcs.values().any(|npc| {
            matches!(
                &npc.properties,
                Some(NpcProperties::Ocellus(OcellusProperties::P4(p4)))
                    if p4.attacks_ignore_cooldown(tick)
            )
        }) {
            return true;
        }

        let Some(Actor::Npc(room_id)) = attack.target else {
            return false;
        };
        state
            .npcs
            .get(&room_id)
            .is_some_and(|target| !target.attack_checks_cooldown(attack.attack))
    }

    /// Updates the cooldown of the attacking player following `attack`.
    pub fn track_attack(&mut self, tick: Tick, state: &TickState, attack: &PlayerAttacked) {
        let player = &mut self.players[attack.player.as_usize()];
        if player.recent_attacks.len() == PlayerCooldown::RECENT_ATTACKS {
            player.recent_attacks.pop_front();
        }
        player.recent_attacks.push_back((tick, attack.clone()));
        player.next_attack_ignores_cooldown = false;

        if let Some(Actor::Npc(room_id)) = attack.target
            && let Some(target) = state.npcs.get(&room_id)
            && !target.attack_applies_cooldown(attack.attack)
        {
            return;
        }

        let mut cooldown = attack.attack.cooldown();
        let is_standard_spell = matches!(
            attack.attack,
            PlayerAttack::WindSurge
                | PlayerAttack::WaterSurge
                | PlayerAttack::EarthSurge
                | PlayerAttack::FireSurge
        );
        if is_standard_spell && let Some(weapon) = attack.weapon {
            if weapon.id == item::id::HARMONISED_NIGHTMARE_STAFF {
                cooldown = Ticks(4);
            } else if weapon.id == item::id::TWINFLAME_STAFF {
                cooldown = Ticks(6);
            }
        }

        player.off_cooldown_tick = tick + cooldown;
    }

    /// Returns the tick on which `player` will be off cooldown.
    #[must_use]
    pub fn off_cooldown_tick(&self, player: PartyIndex) -> Tick {
        self.players[player.as_usize()].off_cooldown_tick
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::item::EQUIPMENT_SLOTS;
    use crate::{
        BloatDown, ClientId, DataSource, EventKind, MaidenCrab, MaidenCrabPosition,
        MaidenCrabSpawn, NpcDeath, NpcProperties, PlayerState, Point, PrayerBook, PrayerSet, Rect,
        SkillLevel, Source, Ticks,
    };

    #[test]
    fn timeline_accessors() {
        let timeline = Timeline {
            stage: Stage::TobBloat,
            mode: ChallengeMode::TobHard,
            party: vec![
                Rsn::try_from("1Ogp").unwrap(),
                Rsn::try_from("WWWWWWWWWWQQ").unwrap(),
            ],
            states: vec![
                None,
                Some(TickState {
                    players: Players::empty(2),
                    npcs: BTreeMap::new(),
                    objects: TickObjects::default(),
                    raw_objects: RawObjects::default(),
                    raw_npcs: BTreeMap::new(),
                    raw_players: BTreeMap::new(),
                    raw_projectiles: Vec::new(),
                    raw_spot_anims: BTreeMap::new(),
                    vars: Vars::default(),
                    events: vec![Event::recorded(ClientId(7), EventKind::BloatUp)],
                }),
                Some(TickState {
                    players: Players::empty(2),
                    npcs: BTreeMap::new(),
                    objects: TickObjects::default(),
                    raw_objects: RawObjects::default(),
                    raw_npcs: BTreeMap::new(),
                    raw_players: BTreeMap::new(),
                    raw_projectiles: Vec::new(),
                    raw_spot_anims: BTreeMap::new(),
                    vars: Vars::default(),
                    events: Vec::new(),
                }),
                None,
                Some(TickState {
                    players: Players::empty(2),
                    npcs: BTreeMap::new(),
                    objects: TickObjects::default(),
                    raw_objects: RawObjects::default(),
                    raw_npcs: BTreeMap::new(),
                    raw_players: BTreeMap::new(),
                    raw_projectiles: Vec::new(),
                    raw_spot_anims: BTreeMap::new(),
                    vars: Vars::default(),
                    events: vec![Event::recorded(
                        ClientId(7),
                        EventKind::BloatDown(BloatDown {
                            down_number: 2,
                            up_ticks: Ticks(3),
                        }),
                    )],
                }),
                None,
            ],
            npcs: BTreeMap::new(),
            stage_data: StageData::None,
        };

        assert_eq!(timeline.stage(), Stage::TobBloat);
        assert_eq!(timeline.mode(), ChallengeMode::TobHard);
        assert_eq!(timeline.party(), ["1Ogp", "WWWWWWWWWWQQ"]);
        assert_eq!(
            timeline.party_index(&Rsn::try_from("WWWWWWWWWWQQ").unwrap()),
            Some(PartyIndex(1))
        );
        assert_eq!(
            timeline.party_index(&Rsn::try_from("TobDataEgirl").unwrap()),
            None
        );
        assert_eq!(timeline.last_tick(), Tick(5));
        assert_eq!(timeline.missing_tick_count(), 3);

        assert_eq!(timeline.get_state(Tick(0)), None);
        assert_eq!(
            timeline.get_state(Tick(2)),
            Some(&TickState {
                players: Players::empty(2),
                npcs: BTreeMap::new(),
                objects: TickObjects::default(),
                raw_objects: RawObjects::default(),
                raw_npcs: BTreeMap::new(),
                raw_players: BTreeMap::new(),
                raw_projectiles: Vec::new(),
                raw_spot_anims: BTreeMap::new(),
                vars: Vars::default(),
                events: Vec::new(),
            })
        );
        assert_eq!(
            timeline.get_state(Tick(4)),
            Some(&TickState {
                players: Players::empty(2),
                npcs: BTreeMap::new(),
                objects: TickObjects::default(),
                raw_objects: RawObjects::default(),
                raw_npcs: BTreeMap::new(),
                raw_players: BTreeMap::new(),
                raw_projectiles: Vec::new(),
                raw_spot_anims: BTreeMap::new(),
                vars: Vars::default(),
                events: vec![Event::recorded(
                    ClientId(7),
                    EventKind::BloatDown(BloatDown {
                        down_number: 2,
                        up_ticks: Ticks(3),
                    }),
                )],
            })
        );
        assert_eq!(timeline.get_state(Tick(6)), None);

        assert_eq!(
            timeline.events().collect::<Vec<_>>(),
            [
                (Tick(1), &Event::recorded(ClientId(7), EventKind::BloatUp)),
                (
                    Tick(4),
                    &Event::recorded(
                        ClientId(7),
                        EventKind::BloatDown(BloatDown {
                            down_number: 2,
                            up_ticks: Ticks(3),
                        }),
                    )
                ),
            ]
        );

        assert_eq!(
            timeline.events_for_tick(Tick(1)),
            [Event::recorded(ClientId(7), EventKind::BloatUp)]
        );
        assert_eq!(timeline.events_for_tick(Tick(2)), []);
        assert_eq!(timeline.events_for_tick(Tick(3)), []);
        assert_eq!(timeline.events_for_tick(Tick(6)), []);
    }

    #[test]
    fn timeline_npcs() {
        let mut recording = Recording::vacant(
            Stage::TobMaiden,
            ChallengeMode::TobRegular,
            vec![
                Rsn::try_from("Sacolyn").unwrap(),
                Rsn::try_from("715").unwrap(),
                Rsn::try_from("1Ogp").unwrap(),
                Rsn::try_from("WWWWWWWWWWQQ").unwrap(),
            ],
            Tick(69),
        );
        recording.set_state(
            Tick(0),
            TickState {
                players: Players::empty(4),
                npcs: BTreeMap::from([(
                    RoomId(64386),
                    NpcState {
                        source: Source::Synthetic,
                        id: 8360,
                        position: Rect::square(Point(3162, 4444), 6),
                        hitpoints: SkillLevel {
                            current: 3062,
                            base: 3062,
                        },
                        prayers: PrayerSet::empty(PrayerBook::Normal),
                        properties: None,
                    },
                )]),
                objects: TickObjects::default(),
                raw_objects: RawObjects::default(),
                raw_npcs: BTreeMap::new(),
                raw_players: BTreeMap::new(),
                raw_projectiles: Vec::new(),
                raw_spot_anims: BTreeMap::new(),
                vars: Vars::default(),
                events: Vec::new(),
            },
        );
        recording.set_state(
            Tick(32),
            TickState {
                players: Players::empty(4),
                npcs: BTreeMap::from([
                    (
                        RoomId(64386),
                        NpcState {
                            source: Source::Client(ClientId(344)),
                            id: 8361,
                            position: Rect::square(Point(3162, 4444), 6),
                            hitpoints: SkillLevel {
                                current: 2078,
                                base: 3062,
                            },
                            prayers: PrayerSet::empty(PrayerBook::Normal),
                            properties: None,
                        },
                    ),
                    (
                        RoomId(64745),
                        NpcState {
                            source: Source::Client(ClientId(344)),
                            id: 8366,
                            position: Rect::square(Point(3177, 4456), 2),
                            hitpoints: SkillLevel {
                                current: 87,
                                base: 87,
                            },
                            prayers: PrayerSet::empty(PrayerBook::Normal),
                            properties: Some(NpcProperties::MaidenCrab(MaidenCrab {
                                spawn: MaidenCrabSpawn::Seventies,
                                position: MaidenCrabPosition::N2,
                                scuffed: false,
                            })),
                        },
                    ),
                ]),
                objects: TickObjects::default(),
                raw_objects: RawObjects::default(),
                raw_npcs: BTreeMap::new(),
                raw_players: BTreeMap::new(),
                raw_projectiles: Vec::new(),
                raw_spot_anims: BTreeMap::new(),
                vars: Vars::default(),
                events: Vec::new(),
            },
        );
        recording.set_state(
            Tick(68),
            TickState {
                players: Players::empty(4),
                npcs: BTreeMap::from([
                    (
                        RoomId(64386),
                        NpcState {
                            source: Source::Client(ClientId(344)),
                            id: 8362,
                            position: Rect::square(Point(3162, 4444), 6),
                            hitpoints: SkillLevel {
                                current: 1343,
                                base: 3062,
                            },
                            prayers: PrayerSet::empty(PrayerBook::Normal),
                            properties: None,
                        },
                    ),
                    (
                        RoomId(64745),
                        NpcState {
                            source: Source::Client(ClientId(344)),
                            id: 8366,
                            position: Rect::square(Point(3171, 4450), 2),
                            hitpoints: SkillLevel {
                                current: 0,
                                base: 87,
                            },
                            prayers: PrayerSet::empty(PrayerBook::Normal),
                            properties: Some(NpcProperties::MaidenCrab(MaidenCrab {
                                spawn: MaidenCrabSpawn::Seventies,
                                position: MaidenCrabPosition::N2,
                                scuffed: false,
                            })),
                        },
                    ),
                ]),
                objects: TickObjects::default(),
                raw_objects: RawObjects::default(),
                raw_npcs: BTreeMap::new(),
                raw_players: BTreeMap::new(),
                raw_projectiles: Vec::new(),
                raw_spot_anims: BTreeMap::new(),
                vars: Vars::default(),
                events: Vec::new(),
            },
        );
        recording.set_state(
            Tick(69),
            TickState {
                players: Players::empty(4),
                npcs: BTreeMap::from([(
                    RoomId(64386),
                    NpcState {
                        source: Source::Client(ClientId(344)),
                        id: 8362,
                        position: Rect::square(Point(3162, 4444), 6),
                        hitpoints: SkillLevel {
                            current: 1343,
                            base: 3062,
                        },
                        prayers: PrayerSet::empty(PrayerBook::Normal),
                        properties: None,
                    },
                )]),
                objects: TickObjects::default(),
                raw_objects: RawObjects::default(),
                raw_npcs: BTreeMap::new(),
                raw_players: BTreeMap::new(),
                raw_projectiles: Vec::new(),
                raw_spot_anims: BTreeMap::new(),
                vars: Vars::default(),
                events: vec![Event::recorded(
                    ClientId(344),
                    EventKind::NpcDeath(NpcDeath {
                        position: Point(3171, 4450),
                        npc: RoomId(64745),
                        npc_id: Some(8366),
                    }),
                )],
            },
        );

        let timeline = recording.finalize();

        assert_eq!(
            timeline.npc(RoomId(64386)),
            Some(StageNpc {
                spawn: Tick(0),
                dying: None,
                death: None,
            })
        );
        assert_eq!(
            timeline.npc(RoomId(64745)),
            Some(StageNpc {
                spawn: Tick(32),
                dying: None,
                death: Some(Tick(69)),
            })
        );
        assert_eq!(timeline.npc(RoomId(64744)), None);
        assert_eq!(
            timeline.npcs().collect::<Vec<_>>(),
            [
                (
                    RoomId(64386),
                    StageNpc {
                        spawn: Tick(0),
                        dying: None,
                        death: None,
                    }
                ),
                (
                    RoomId(64745),
                    StageNpc {
                        spawn: Tick(32),
                        dying: None,
                        death: Some(Tick(69)),
                    }
                ),
            ]
        );
    }

    #[test]
    fn tick_state_has_actor() {
        let mut players = Players::empty(3);
        players[PartyIndex(1)] = Some(PlayerState {
            source: Source::Client(ClientId(52)),
            position: Point(3166, 4441),
            equipment: [None; EQUIPMENT_SLOTS],
            prayers: PrayerSet::empty(PrayerBook::Normal),
            data: DataSource::Secondary,
        });
        let state = TickState {
            players,
            npcs: BTreeMap::from([(
                RoomId(64386),
                NpcState {
                    source: Source::Client(ClientId(52)),
                    id: 8360,
                    position: Rect::square(Point(3162, 4444), 6),
                    hitpoints: SkillLevel {
                        current: 3062,
                        base: 3062,
                    },
                    prayers: PrayerSet::empty(PrayerBook::Normal),
                    properties: None,
                },
            )]),
            objects: TickObjects::default(),
            raw_objects: RawObjects::default(),
            raw_npcs: BTreeMap::new(),
            raw_players: BTreeMap::new(),
            raw_projectiles: Vec::new(),
            raw_spot_anims: BTreeMap::new(),
            vars: Vars::default(),
            events: Vec::new(),
        };

        assert!(state.has_actor(Actor::Player(PartyIndex(1))));
        assert!(!state.has_actor(Actor::Player(PartyIndex(2))));
        assert!(state.has_actor(Actor::Npc(RoomId(64386))));
        assert!(!state.has_actor(Actor::Npc(RoomId(64745))));
    }

    #[test]
    fn stage_data_normalize() {
        let mut stage_data = StageData::Sotetseg {
            mazes: BTreeMap::from([(
                Maze::Maze66,
                SoteMazePivots {
                    overworld: vec![
                        Coords(7, 10),
                        Coords(8, 0),
                        Coords(2, 8),
                        Coords(11, 4),
                        Coords(7, 12),
                        Coords(8, 2),
                        Coords(7, 6),
                    ],
                    underworld: vec![
                        Coords(3, 14),
                        Coords(8, 2),
                        Coords(7, 6),
                        Coords(8, 0),
                        Coords(7, 12),
                        Coords(11, 4),
                        Coords(7, 10),
                        Coords(2, 8),
                    ],
                },
            )]),
        };

        stage_data.normalize();

        assert_eq!(
            stage_data,
            StageData::Sotetseg {
                mazes: BTreeMap::from([(
                    Maze::Maze66,
                    SoteMazePivots {
                        overworld: vec![
                            Coords(8, 0),
                            Coords(8, 2),
                            Coords(11, 4),
                            Coords(7, 6),
                            Coords(2, 8),
                            Coords(7, 10),
                            Coords(7, 12),
                        ],
                        underworld: vec![
                            Coords(8, 0),
                            Coords(8, 2),
                            Coords(11, 4),
                            Coords(7, 6),
                            Coords(2, 8),
                            Coords(7, 10),
                            Coords(7, 12),
                            Coords(3, 14),
                        ],
                    },
                )]),
            }
        );

        let copy = stage_data.clone();
        stage_data.normalize();
        assert_eq!(stage_data, copy);

        let mut none = StageData::None;
        none.normalize();
        assert_eq!(none, StageData::None);

        let mut inferno = StageData::Inferno {
            wave_start: Ticks(1216),
        };
        inferno.normalize();
        assert_eq!(
            inferno,
            StageData::Inferno {
                wave_start: Ticks(1216)
            }
        );
    }
}
