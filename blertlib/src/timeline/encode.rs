//! Encoding of a timeline to proto events.

use std::cmp::Ordering;
use std::collections::{BTreeSet, HashMap, HashSet};

use crate::actor::{Actor, DataSource, NpcProperties, NpcState, PartyIndex, PlayerState, RoomId};
use crate::event::{
    EventKind, EzekielLightning, Maze, OcellusCenser, OcellusPhase, SolDust, XarpusSplatSource,
};
use crate::item::{EQUIPMENT_SLOTS, Item, ItemDelta, Slot};
use crate::objects::{ObjectKind, TickObjects};
use crate::tick::Tick;
use crate::world::SOTETSEG_OVERWORLD_MAZE;
use crate::{Point, Stage, npc, proto};

use super::{PlayerCooldowns, StageData, TickState, Timeline, XarpusExhumed};

/// Encodes every tick of `timeline` from `start` to proto events.
pub(super) fn encode_from(timeline: &Timeline, start: Tick) -> impl Iterator<Item = proto::Event> {
    Encoder::new(timeline, start)
}

struct Encoder<'a> {
    timeline: &'a Timeline,
    next: Tick,
    pending: std::vec::IntoIter<proto::Event>,
    players: Vec<Option<&'a PlayerState>>,
    cooldowns: PlayerCooldowns,
    npcs: HashMap<RoomId, &'a NpcState>,
    dead_players: HashSet<PartyIndex>,
    stage: StageContext,
}

impl<'a> Encoder<'a> {
    fn new(timeline: &'a Timeline, start: Tick) -> Self {
        let mut encoder = Self {
            timeline,
            next: start,
            pending: Vec::new().into_iter(),
            players: vec![None; timeline.party.len()],
            cooldowns: PlayerCooldowns::new(timeline.stage, timeline.party.len()),
            npcs: HashMap::new(),
            dead_players: HashSet::new(),
            stage: StageContext::new(timeline.stage),
        };
        for tick in start.up_to() {
            encoder.tick(tick, false);
        }
        encoder
    }

    fn tick(&mut self, tick: Tick, encode_events: bool) -> Vec<proto::Event> {
        let mut events = Vec::new();
        let Some(state) = self.timeline.get_state(tick) else {
            return events;
        };

        self.stage.tick(state);
        self.cooldowns.observe(tick, state);

        for (index, player) in state.players.iter() {
            if self.dead_players.contains(&index) {
                continue;
            }
            if let Some(attack) = state.events.iter().find_map(|event| match &event.kind {
                EventKind::PlayerAttack(attack) if attack.player == index => Some(attack),
                _ => None,
            }) {
                self.cooldowns.track_attack(tick, state, attack);
            }
            if encode_events {
                events.push(self.player_update_event(tick, index, player));
            }
            self.players[index.as_usize()] = Some(player);
        }

        for (&room_id, npc) in &state.npcs {
            if self.npc_despawned(room_id, tick) {
                continue;
            }
            if encode_events {
                let previous = self.npcs.get(&room_id).copied();
                events.push(self.npc_state_event(tick, room_id, npc, previous));
            }
            self.npcs.insert(room_id, npc);
        }

        if encode_events {
            self.encode_object_events(tick, state, &mut events);
            for event in &state.events {
                events.extend(self.encode_event(tick, state, &event.kind));
            }
        }

        // Mark dead players after all events are encoded so that they are dead
        // starting from the next tick.
        for event in &state.events {
            if let EventKind::PlayerDeath(index) = event.kind {
                self.dead_players.insert(index);
            }
        }

        events
    }

    fn npc_despawned(&self, room_id: RoomId, tick: Tick) -> bool {
        self.timeline
            .npc(room_id)
            .and_then(|npc| npc.death)
            .is_some_and(|death| death <= tick)
    }

    fn event(&self, kind: proto::event::Type, tick: Tick, position: Option<Point>) -> proto::Event {
        proto::Event {
            r#type: kind as i32,
            stage: self.timeline.stage as i32,
            tick: tick.0,
            x_coord: position.map_or(0, |position| i32::from(position.0)),
            y_coord: position.map_or(0, |position| i32::from(position.1)),
            ..Default::default()
        }
    }

    fn name(&self, index: PartyIndex) -> String {
        self.timeline.party[index.as_usize()].to_string()
    }

    fn player_update_event(
        &self,
        tick: Tick,
        index: PartyIndex,
        player: &PlayerState,
    ) -> proto::Event {
        let previous = self.players[index.as_usize()];
        let stats = match player.data {
            DataSource::Primary(stats) => Some(stats),
            DataSource::Secondary => None,
        };
        let mut event = self.event(
            proto::event::Type::PlayerUpdate,
            tick,
            Some(player.position),
        );
        event.player = Some(proto::event::Player {
            name: self.name(index),
            off_cooldown_tick: self.cooldowns.off_cooldown_tick(index).0,
            hitpoints: stats.map(|stats| stats.hitpoints.to_raw()),
            prayer: stats.map(|stats| stats.prayer.to_raw()),
            attack: stats.map(|stats| stats.attack.to_raw()),
            strength: stats.map(|stats| stats.strength.to_raw()),
            defence: stats.map(|stats| stats.defence.to_raw()),
            ranged: stats.map(|stats| stats.ranged.to_raw()),
            magic: stats.map(|stats| stats.magic.to_raw()),
            equipment_deltas: encode_equipment_deltas(
                &previous.map_or([None; EQUIPMENT_SLOTS], |previous| previous.equipment),
                &player.equipment,
            ),
            active_prayers: Some(player.prayers.to_raw()),
            data_source: match player.data {
                DataSource::Primary(_) => proto::event::player::DataSource::Primary,
                DataSource::Secondary => proto::event::player::DataSource::Secondary,
            } as i32,
            party_index: u32::from(index.0),
            ..Default::default()
        });
        event
    }

    fn npc_state_event(
        &self,
        tick: Tick,
        room_id: RoomId,
        npc: &NpcState,
        previous: Option<&NpcState>,
    ) -> proto::Event {
        let kind = if self
            .timeline
            .npc(room_id)
            .is_some_and(|stage_npc| stage_npc.spawn == tick)
        {
            proto::event::Type::NpcSpawn
        } else {
            proto::event::Type::NpcUpdate
        };
        let mut event = self.event(kind, tick, Some(npc.position.point));
        event.npc = Some(proto::event::Npc {
            id: npc.id,
            room_id: room_id.0,
            hitpoints: npc.hitpoints.to_raw(),
            active_prayers: npc.prayers.to_raw(),
            r#type: npc
                .properties
                .as_ref()
                .filter(|&properties| {
                    previous.and_then(|previous| previous.properties.as_ref()) != Some(properties)
                })
                .and_then(NpcProperties::to_proto),
            ..Default::default()
        });
        event
    }

    #[expect(clippy::too_many_lines)]
    fn encode_object_events(&self, tick: Tick, state: &TickState, events: &mut Vec<proto::Event>) {
        let empty = TickObjects::default();
        let previous = if tick == Tick(0) {
            &empty
        } else {
            self.timeline
                .get_state(tick.pred())
                .map_or(&empty, |previous| &previous.objects)
        };

        let current = &state.objects;
        let points = |kind| {
            current
                .iter_of(kind)
                .map(proto::Coords::from)
                .collect::<Vec<_>>()
        };

        let event_types_to_send = current
            .kinds()
            .chain(previous.kinds())
            .filter_map(|kind| {
                let (event_type, encoding) = object_encoding(kind)?;
                let should_send = match encoding {
                    ObjectEncoding::Snapshot => current.contains_kind(kind),
                    ObjectEncoding::SnapshotOnChange | ObjectEncoding::Delta => {
                        !current.iter_of(kind).eq(previous.iter_of(kind))
                    }
                };
                should_send.then_some(event_type)
            })
            .collect::<BTreeSet<_>>();

        for event_type in event_types_to_send {
            let mut event = self.event(event_type, tick, None);
            match event_type {
                proto::event::Type::TobMaidenBloodSplats => {
                    event.maiden_blood_splats = points(ObjectKind::MaidenBloodSplats);
                }
                proto::event::Type::TobSoteMazePath => {
                    let StageContext::Sotetseg { maze: Some(maze) } = self.stage else {
                        continue;
                    };
                    let Point(maze_x, maze_y) = SOTETSEG_OVERWORLD_MAZE.point;
                    let maze_tiles = current
                        .iter_of(ObjectKind::SoteMazeTiles)
                        .map(|Point(x, y)| proto::Coords {
                            x: i32::from(x) - i32::from(maze_x),
                            y: i32::from(y) - i32::from(maze_y),
                        })
                        .collect();
                    event.sote_maze = Some(proto::event::SoteMaze {
                        maze: maze as i32,
                        overworld_tiles: maze_tiles,
                        ..Default::default()
                    });
                }
                proto::event::Type::TobVerzikYellows => {
                    event.verzik_yellows = points(ObjectKind::VerzikYellows);
                }
                proto::event::Type::ColosseumReentryPools => {
                    let (primary_spawned, primary_despawned) =
                        diff_objects(previous, current, ObjectKind::ColosseumReentryPrimaryPool);
                    let (secondary_spawned, secondary_despawned) =
                        diff_objects(previous, current, ObjectKind::ColosseumReentrySecondaryPool);
                    event.colosseum_reentry_pools = Some(proto::event::ColosseumReentryPools {
                        primary_spawned,
                        secondary_spawned,
                        primary_despawned,
                        secondary_despawned,
                    });
                }
                proto::event::Type::MokhaiotlObjects => {
                    let (rocks_spawned, rocks_despawned) =
                        diff_objects(previous, current, ObjectKind::MokhaiotlRock);
                    let (splats_spawned, splats_despawned) =
                        diff_objects(previous, current, ObjectKind::MokhaiotlSplat);
                    event.mokhaiotl_objects = Some(proto::event::MokhaiotlObjects {
                        rocks_spawned,
                        rocks_despawned,
                        splats_spawned,
                        splats_despawned,
                    });
                }
                proto::event::Type::MokhaiotlShockwave => {
                    event.mokhaiotl_shockwave = Some(proto::event::MokhaiotlShockwave {
                        tiles: points(ObjectKind::MokhaiotlShockwave),
                    });
                }
                proto::event::Type::TfaEzekielBlast => {
                    event.tfa_ezekiel_blast = Some(proto::event::TfaEzekielBlast {
                        tiles: points(ObjectKind::EzekielBlast),
                    });
                }
                proto::event::Type::TfaEzekielDust => {
                    event.tfa_ezekiel_dust = Some(proto::event::TfaEzekielDust {
                        tiles: points(ObjectKind::EzekielDust),
                    });
                }
                proto::event::Type::TfaBorkDust => {
                    event.tfa_bork_dust = Some(proto::event::TfaBorkDust {
                        tiles: points(ObjectKind::BorkDust),
                    });
                }
                proto::event::Type::TfaBorkNapalm => {
                    let (added, removed) = diff_objects(previous, current, ObjectKind::BorkNapalm);
                    event.tfa_bork_napalm = Some(proto::event::TfaBorkNapalm { added, removed });
                }
                proto::event::Type::TfaXarthBlast => {
                    event.tfa_xarth_blast = Some(proto::event::TfaXarthBlast {
                        full: points(ObjectKind::XarthBlastFull),
                        partial: points(ObjectKind::XarthBlastPartial),
                    });
                }
                proto::event::Type::TfaXarthFires => {
                    let (added, removed) = diff_objects(previous, current, ObjectKind::XarthFire);
                    event.tfa_xarth_fires = Some(proto::event::TfaXarthFires { added, removed });
                }
                proto::event::Type::TfaOcellusObjects => {
                    let censers = OcellusCenser::ALL
                        .into_iter()
                        .flat_map(|censer| {
                            [
                                (censer.object_kind(), true),
                                (censer.inactive_object_kind(), false),
                            ]
                            .into_iter()
                            .flat_map(move |(kind, active)| {
                                current.iter_of(kind).map(move |point| {
                                    proto::event::tfa_ocellus_objects::Censer {
                                        censer: censer as i32,
                                        position: Some(proto::Coords::from(point)),
                                        active,
                                    }
                                })
                            })
                        })
                        .collect();
                    event.tfa_ocellus_objects = Some(proto::event::TfaOcellusObjects {
                        censers,
                        teleports: points(ObjectKind::OcellusTeleport),
                        pools: points(ObjectKind::OcellusPool),
                        voids: points(ObjectKind::OcellusVoid),
                        debris: points(ObjectKind::OcellusDebris),
                        cracks: points(ObjectKind::OcellusCrack),
                    });
                }
                _ => continue,
            }
            events.push(event);
        }
    }

    #[expect(clippy::too_many_lines)]
    fn encode_event(
        &self,
        tick: Tick,
        state: &TickState,
        kind: &EventKind,
    ) -> Option<proto::Event> {
        match kind {
            EventKind::PlayerDeath(index) => {
                let position = state.players.get(*index).map(|player| player.position);
                let mut event = self.event(proto::event::Type::PlayerDeath, tick, position);
                event.player = Some(proto::event::Player {
                    name: self.name(*index),
                    party_index: u32::from(index.0),
                    ..Default::default()
                });
                Some(event)
            }

            EventKind::PlayerAttack(attack) => {
                if self.dead_players.contains(&attack.player) {
                    return None;
                }
                let player = state.players.get(attack.player)?;
                let target = match attack.target {
                    Some(Actor::Npc(room_id)) => Some((room_id, state.npcs.get(&room_id))),
                    Some(Actor::Player(_)) | None => None,
                };
                let mut event = self.event(
                    proto::event::Type::PlayerAttack,
                    tick,
                    Some(player.position),
                );
                event.player = Some(proto::event::Player {
                    name: self.name(attack.player),
                    party_index: u32::from(attack.player.0),
                    ..Default::default()
                });
                event.player_attack = Some(proto::event::Attack {
                    r#type: attack.attack as i32,
                    weapon: attack.weapon.filter(|weapon| weapon.id > 0).map(|weapon| {
                        proto::event::player::EquippedItem {
                            slot: proto::event::player::EquipmentSlot::Weapon as i32,
                            id: weapon.id,
                            quantity: weapon.quantity,
                        }
                    }),
                    target: target.map(|(room_id, npc)| proto::event::Npc {
                        id: npc.map_or(0, |npc| npc.id),
                        room_id: room_id.0,
                        ..Default::default()
                    }),
                    distance_to_target: target
                        .and_then(|(_, npc)| npc)
                        .map_or(-1, |npc| i32::from(npc.position.distance(player.position))),
                });
                Some(event)
            }

            EventKind::PlayerSpell(cast) => {
                if self.dead_players.contains(&cast.player) {
                    return None;
                }
                let player = state.players.get(cast.player)?;
                let target = match cast.target {
                    Some(Actor::Player(target)) => {
                        proto::event::spell::Target::TargetPlayer(self.name(target))
                    }
                    Some(Actor::Npc(room_id)) => {
                        proto::event::spell::Target::TargetNpc(proto::event::Npc {
                            id: state.npcs.get(&room_id).map_or(0, |npc| npc.id),
                            room_id: room_id.0,
                            ..Default::default()
                        })
                    }
                    None => proto::event::spell::Target::NoTarget(()),
                };
                let mut event =
                    self.event(proto::event::Type::PlayerSpell, tick, Some(player.position));
                event.player = Some(proto::event::Player {
                    name: self.name(cast.player),
                    party_index: u32::from(cast.player.0),
                    ..Default::default()
                });
                event.player_spell = Some(proto::event::Spell {
                    r#type: cast.spell as i32,
                    target: Some(target),
                });
                Some(event)
            }

            EventKind::NpcDeath(death) => {
                if self.timeline.npc(death.npc).and_then(|npc| npc.death) != Some(tick) {
                    return None;
                }
                let npc = self.npcs.get(&death.npc);
                let mut event =
                    self.event(proto::event::Type::NpcDeath, tick, Some(death.position));
                event.npc = Some(proto::event::Npc {
                    id: death.npc_id.unwrap_or_else(|| npc.map_or(0, |npc| npc.id)),
                    room_id: death.npc.0,
                    hitpoints: npc.map_or(0, |npc| npc.hitpoints.to_raw()),
                    active_prayers: npc.map_or(0, |npc| npc.prayers.to_raw()),
                    r#type: None,
                    ..Default::default()
                });
                Some(event)
            }

            EventKind::NpcAttack(attack) => {
                if self.npc_despawned(attack.npc, tick) {
                    return None;
                }
                let npc = state.npcs.get(&attack.npc)?;
                let mut event = self.event(
                    proto::event::Type::NpcAttack,
                    tick,
                    Some(npc.position.point),
                );
                event.npc = Some(proto::event::Npc {
                    id: npc.id,
                    room_id: attack.npc.0,
                    ..Default::default()
                });
                event.npc_attack = Some(proto::event::NpcAttacked {
                    attack: attack.attack as i32,
                    target: match attack.target {
                        Some(Actor::Player(target)) => Some(self.name(target)),
                        Some(Actor::Npc(_)) | None => None,
                    },
                });
                Some(event)
            }

            EventKind::MaidenCrabLeak(room_id) => {
                let npc = self.npcs.get(room_id)?;
                let mut event = self.event(
                    proto::event::Type::TobMaidenCrabLeak,
                    tick,
                    Some(npc.position.point),
                );
                event.npc = Some(proto::event::Npc {
                    id: npc.id,
                    room_id: room_id.0,
                    hitpoints: npc.hitpoints.to_raw(),
                    active_prayers: npc.prayers.to_raw(),
                    r#type: npc.properties.as_ref().and_then(NpcProperties::to_proto),
                    ..Default::default()
                });
                Some(event)
            }

            EventKind::BloatDown(down) => {
                let position = state
                    .npcs
                    .values()
                    .find(|npc| npc::is_bloat(npc.id))
                    .map(|bloat| bloat.position.point);
                let mut event = self.event(proto::event::Type::TobBloatDown, tick, position);
                event.bloat_down = Some(proto::event::BloatDown {
                    down_number: down.down_number,
                    up_ticks: down.up_ticks.0,
                });
                Some(event)
            }

            EventKind::BloatUp => Some(self.event(proto::event::Type::TobBloatUp, tick, None)),

            EventKind::BloatHandsDrop(hands) => {
                let mut event = self.event(proto::event::Type::TobBloatHandsDrop, tick, None);
                event.bloat_hands = coords(hands);
                Some(event)
            }

            EventKind::BloatHandsSplat(hands) => {
                let mut event = self.event(proto::event::Type::TobBloatHandsSplat, tick, None);
                event.bloat_hands = coords(hands);
                Some(event)
            }

            EventKind::NyloWaveSpawn(wave) => {
                let mut event = self.event(proto::event::Type::TobNyloWaveSpawn, tick, None);
                event.nylo_wave = Some(proto::event::NyloWave {
                    wave: u32::from(wave.wave),
                    nylos_alive: u32::from(wave.nylos_alive),
                    room_cap: u32::from(wave.current_cap(self.timeline.mode)),
                });
                Some(event)
            }

            EventKind::NyloWaveStall(wave) => {
                let mut event = self.event(proto::event::Type::TobNyloWaveStall, tick, None);
                event.nylo_wave = Some(proto::event::NyloWave {
                    wave: u32::from(wave.wave),
                    nylos_alive: u32::from(wave.nylos_alive),
                    room_cap: u32::from(wave.current_cap(self.timeline.mode)),
                });
                Some(event)
            }

            EventKind::NyloCleanupEnd => {
                Some(self.event(proto::event::Type::TobNyloCleanupEnd, tick, None))
            }

            EventKind::NyloBossSpawn => {
                Some(self.event(proto::event::Type::TobNyloBossSpawn, tick, None))
            }

            EventKind::SoteMazeProc(maze) => {
                let mut event = self.event(proto::event::Type::TobSoteMazeProc, tick, None);
                event.sote_maze = Some(proto::event::SoteMaze {
                    maze: *maze as i32,
                    ..Default::default()
                });
                Some(event)
            }

            EventKind::XarpusPhase(phase) => {
                let mut event = self.event(proto::event::Type::TobXarpusPhase, tick, None);
                event.xarpus_phase = Some(*phase as i32);
                Some(event)
            }

            EventKind::XarpusExhumed(exhumed) => {
                let mut event = self.event(
                    proto::event::Type::TobXarpusExhumed,
                    tick,
                    Some(exhumed.position),
                );
                event.xarpus_exhumed = Some(proto::event::XarpusExhumed {
                    spawn_tick: exhumed.spawn_tick.0,
                    heal_amount: XarpusExhumed::heal_amount(
                        self.timeline.mode,
                        self.timeline.party.len(),
                    ),
                    heal_ticks: exhumed.heal_ticks.iter().map(|tick| tick.0).collect(),
                });
                Some(event)
            }

            EventKind::XarpusExhumes(exhumes) => {
                let mut event = self.event(proto::event::Type::TobXarpusExhumes, tick, None);
                event.xarpus_exhumes = Some(proto::event::XarpusExhumes {
                    spawned: exhumes
                        .spawned
                        .iter()
                        .map(|exhumed| proto::event::xarpus_exhumes::Exhumed {
                            id: exhumed.id,
                            position: Some(proto::Coords::from(exhumed.position)),
                        })
                        .collect(),
                    despawned: exhumes.despawned.clone(),
                });
                Some(event)
            }

            EventKind::XarpusHeal(exhumed) => {
                let position = match &self.timeline.stage_data {
                    StageData::Xarpus { exhumes } => {
                        exhumes.get(exhumed).map(|exhumed| exhumed.position)
                    }
                    _ => None,
                };
                let mut event = self.event(proto::event::Type::TobXarpusHeal, tick, position);
                event.xarpus_heal = Some(proto::event::XarpusHeal { exhumed: *exhumed });
                Some(event)
            }

            EventKind::XarpusSplat(splat) => {
                let mut event = self.event(
                    proto::event::Type::TobXarpusSplat,
                    tick,
                    Some(splat.position),
                );
                let (source, bounce_from) = match splat.source {
                    XarpusSplatSource::Unknown => {
                        (proto::event::xarpus_splat::Source::Unknown, None)
                    }
                    XarpusSplatSource::Xarpus => (proto::event::xarpus_splat::Source::Xarpus, None),
                    XarpusSplatSource::Bounce(from) => (
                        proto::event::xarpus_splat::Source::Bounce,
                        Some(proto::Coords::from(from)),
                    ),
                };
                event.xarpus_splat = Some(proto::event::XarpusSplat {
                    source: source as i32,
                    bounce_from,
                    start_tick: splat.start_tick.map(|start_tick| start_tick.0),
                });
                Some(event)
            }

            EventKind::VerzikPhase(phase) => {
                let mut event = self.event(proto::event::Type::TobVerzikPhase, tick, None);
                event.verzik_phase = Some(*phase as i32);
                Some(event)
            }

            EventKind::VerzikDawnDropped(point) => {
                let mut event =
                    self.event(proto::event::Type::TobVerzikDawnDrop, tick, Some(*point));
                event.verzik_dawn_drop = Some(proto::event::VerzikDawnDrop { dropped: true });
                Some(event)
            }

            EventKind::VerzikDawnPickedUp(point) => {
                let mut event =
                    self.event(proto::event::Type::TobVerzikDawnDrop, tick, Some(*point));
                event.verzik_dawn_drop = Some(proto::event::VerzikDawnDrop { dropped: false });
                Some(event)
            }

            EventKind::VerzikDawnHit(hit) => {
                let mut event = self.event(proto::event::Type::TobVerzikDawn, tick, None);
                event.verzik_dawn = Some(proto::event::VerzikDawn {
                    attack_tick: hit.attack_tick.0,
                    damage: hit.damage,
                    player: self.name(hit.player),
                });
                Some(event)
            }

            EventKind::VerzikBounce(bounce) => {
                let players_alive = (0..self.timeline.party.len())
                    .map(PartyIndex::from_usize)
                    .filter(|index| !self.dead_players.contains(index))
                    .count();
                let not_in_range =
                    players_alive.saturating_sub(usize::from(bounce.players_in_range));
                let mut event = self.event(proto::event::Type::TobVerzikBounce, tick, None);
                event.verzik_bounce = Some(proto::event::VerzikBounce {
                    npc_attack_tick: bounce.attack_tick.0.cast_signed(),
                    players_in_range: u32::from(bounce.players_in_range),
                    players_not_in_range: u32::try_from(not_in_range).expect("party is small"),
                    bounced_player: bounce.bounced.map(|player| self.name(player)),
                });
                Some(event)
            }

            EventKind::VerzikHeal(heal) => {
                let position = state.players.get(heal.player).map(|player| player.position);
                let mut event = self.event(proto::event::Type::TobVerzikHeal, tick, position);
                event.verzik_heal = Some(proto::event::VerzikHeal {
                    player: self.name(heal.player),
                    heal_amount: heal.amount.map_or(-1, u32::cast_signed),
                });
                Some(event)
            }

            EventKind::DoomApplied => {
                Some(self.event(proto::event::Type::ColosseumDoomApplied, tick, None))
            }

            EventKind::TotemHeal(heal) => {
                let mut event = self.event(proto::event::Type::ColosseumTotemHeal, tick, None);
                event.colosseum_totem_heal = Some(proto::event::ColosseumTotemHeal {
                    source: Some(proto::event::Npc {
                        id: self.npcs.get(&heal.totem).map_or(0, |npc| npc.id),
                        room_id: heal.totem.0,
                        ..Default::default()
                    }),
                    target: Some(proto::event::Npc {
                        id: self.npcs.get(&heal.target).map_or(0, |npc| npc.id),
                        room_id: heal.target.0,
                        ..Default::default()
                    }),
                    start_tick: heal.start_tick.0,
                    heal_amount: heal.amount,
                });
                Some(event)
            }

            EventKind::SolDust(dust) => {
                let mut event = self.event(proto::event::Type::ColosseumSolDust, tick, None);
                event.colosseum_sol_dust = Some(match *dust {
                    SolDust::Trident1(direction) => proto::event::ColosseumSolDust {
                        pattern: proto::event::colosseum_sol_dust::Pattern::Trident1 as i32,
                        direction: Some(direction as i32),
                    },
                    SolDust::Trident2(direction) => proto::event::ColosseumSolDust {
                        pattern: proto::event::colosseum_sol_dust::Pattern::Trident2 as i32,
                        direction: Some(direction as i32),
                    },
                    SolDust::Shield1 => proto::event::ColosseumSolDust {
                        pattern: proto::event::colosseum_sol_dust::Pattern::Shield1 as i32,
                        direction: None,
                    },
                    SolDust::Shield2 => proto::event::ColosseumSolDust {
                        pattern: proto::event::colosseum_sol_dust::Pattern::Shield2 as i32,
                        direction: None,
                    },
                });
                Some(event)
            }

            EventKind::SolGrapple(grapple) => {
                let mut event = self.event(proto::event::Type::ColosseumSolGrapple, tick, None);
                event.colosseum_sol_grapple = Some(proto::event::ColosseumSolGrapple {
                    attack_tick: grapple.attack_tick.0,
                    target: grapple.target as i32,
                    outcome: grapple.outcome as i32,
                });
                Some(event)
            }

            EventKind::SolPools(pools) => {
                let mut event = self.event(proto::event::Type::ColosseumSolPools, tick, None);
                event.colosseum_sol_pools = Some(proto::event::ColosseumSolPools {
                    pools: coords(pools),
                });
                Some(event)
            }

            EventKind::SolLasers(phase) => {
                let mut event = self.event(proto::event::Type::ColosseumSolLasers, tick, None);
                event.colosseum_sol_lasers = Some(proto::event::ColosseumSolLasers {
                    phase: *phase as i32,
                });
                Some(event)
            }

            EventKind::MokhaiotlOrb(orb) => {
                let mut event = self.event(proto::event::Type::MokhaiotlOrb, tick, None);
                event.mokhaiotl_orb = Some(proto::event::MokhaiotlOrb {
                    source: orb.source as i32,
                    source_point: Some(proto::Coords::from(orb.source_point)),
                    style: proto::event::attack_style::Style::from(orb.style) as i32,
                    start_tick: orb.spawn_tick.0,
                    end_tick: orb.end_tick.0,
                });
                Some(event)
            }

            EventKind::MokhaiotlLarvaLeak(leak) => {
                let mut event = self.event(proto::event::Type::MokhaiotlLarvaLeak, tick, None);
                event.mokhaiotl_larva_leak = Some(proto::event::MokhaiotlLarvaLeak {
                    room_id: leak.larva.0,
                    heal_amount: leak.heal_amount,
                });
                Some(event)
            }

            EventKind::GuardianDown(down_number) => {
                let mut event = self.event(proto::event::Type::TfaGuardianDown, tick, None);
                event.tfa_guardian_down = Some(proto::event::TfaGuardianDown {
                    down_number: u32::from(*down_number),
                });
                Some(event)
            }

            EventKind::GuardianUp => {
                Some(self.event(proto::event::Type::TfaGuardianUp, tick, None))
            }

            EventKind::GuardianRocks(targets) => {
                let mut event = self.event(proto::event::Type::TfaGuardianRocks, tick, None);
                event.tfa_guardian_rocks = Some(proto::event::TfaGuardianRocks {
                    targets: targets.iter().map(|&index| self.name(index)).collect(),
                    target_party_indices: targets.iter().map(|index| u32::from(index.0)).collect(),
                });
                Some(event)
            }

            EventKind::GuardianShrooms(shrooms) => {
                let mut event = self.event(proto::event::Type::TfaGuardianShrooms, tick, None);
                event.tfa_guardian_shrooms = Some(proto::event::TfaGuardianShrooms {
                    updated: shrooms
                        .updated
                        .iter()
                        .map(|shroom| proto::event::tfa_guardian_shrooms::Shroom {
                            id: shroom.id,
                            position: Some(proto::Coords::from(shroom.position)),
                            state: shroom.state as i32,
                        })
                        .collect(),
                    removed: shrooms.removed.clone(),
                });
                Some(event)
            }

            EventKind::GuardianBrazier(room_id) => {
                let brazier = state.npcs.get(room_id)?;
                let Some(NpcProperties::GuardianBrazier(properties)) = &brazier.properties else {
                    return None;
                };
                let mut event = self.event(
                    proto::event::Type::TfaGuardianBrazier,
                    tick,
                    Some(brazier.position.point),
                );
                event.tfa_guardian_brazier = Some(proto::event::TfaGuardianBrazier {
                    room_id: room_id.0,
                    position: properties.position as i32,
                });
                Some(event)
            }

            EventKind::EzekielEnrage => Some(self.event(
                proto::event::Type::TfaEzekielEnrage,
                tick,
                unique_npc_position(state, npc::id::EZEKIEL),
            )),
            EventKind::EzekielSwords { hit } => {
                let position = unique_npc_position(state, npc::id::EZEKIEL);
                let mut event = self.event(proto::event::Type::TfaEzekielSwords, tick, position);
                event.tfa_ezekiel_swords = Some(proto::event::TfaEzekielSwords { hit: *hit });
                Some(event)
            }
            EventKind::EzekielLightning(lightning) => {
                let position = unique_npc_position(state, npc::id::EZEKIEL);
                let mut event = self.event(proto::event::Type::TfaEzekielLightning, tick, position);
                let pattern = match lightning {
                    EzekielLightning::LeftMiddleRight => {
                        proto::event::tfa_ezekiel_lightning::Pattern::LeftMiddleRight
                    }
                    EzekielLightning::MiddleLeftRight => {
                        proto::event::tfa_ezekiel_lightning::Pattern::MiddleLeftRight
                    }
                    EzekielLightning::MiddleRightLeft => {
                        proto::event::tfa_ezekiel_lightning::Pattern::MiddleRightLeft
                    }
                    EzekielLightning::RightMiddleLeft => {
                        proto::event::tfa_ezekiel_lightning::Pattern::RightMiddleLeft
                    }
                };
                event.tfa_ezekiel_lightning = Some(proto::event::TfaEzekielLightning {
                    pattern: pattern as i32,
                });
                Some(event)
            }

            EventKind::BorkCannonAuto(auto) => {
                let mut event = self.event(proto::event::Type::TfaBorkCannonAuto, tick, None);
                event.tfa_bork_cannon_auto = Some(proto::event::TfaBorkCannonAuto {
                    targets: auto.targets.iter().map(|&index| self.name(index)).collect(),
                    target_party_indices: auto
                        .targets
                        .iter()
                        .map(|index| u32::from(index.0))
                        .collect(),
                    landing_tick: auto.landing_tick.0,
                });
                Some(event)
            }

            EventKind::BorkBomb(bomb) => {
                let mut event = self.event(proto::event::Type::TfaBorkBomb, tick, None);
                event.tfa_bork_bomb = Some(proto::event::TfaBorkBomb {
                    target: Some(proto::Coords::from(bomb.target)),
                    landing_tick: bomb.landing_tick.0,
                });
                Some(event)
            }

            EventKind::BorkStun { bomb_tick } => {
                let mut event = self.event(proto::event::Type::TfaBorkStun, tick, None);
                event.tfa_bork_stun = Some(proto::event::TfaBorkStun {
                    bomb_tick: bomb_tick.0,
                });
                Some(event)
            }
            EventKind::BorkSpeedup(speed) => {
                let mut event = self.event(proto::event::Type::TfaBorkSpeedup, tick, None);
                event.tfa_bork_speedup = Some(proto::event::TfaBorkSpeedup {
                    speed: *speed as i32,
                });
                Some(event)
            }

            EventKind::MoiaEnrage => {
                Some(self.event(proto::event::Type::TfaMoiaEnrage, tick, None))
            }
            EventKind::MoiaChant => Some(self.event(proto::event::Type::TfaMoiaChant, tick, None)),

            EventKind::XarthBombs(bombs) => {
                let mut event = self.event(proto::event::Type::TfaXarthBombs, tick, None);
                event.tfa_xarth_bombs = Some(proto::event::TfaXarthBombs {
                    tiles: coords(&bombs.tiles),
                    landing_tick: bombs.landing_tick.0,
                });
                Some(event)
            }

            EventKind::XarthCorpseLeak(room_id) => {
                let mut event = self.event(proto::event::Type::TfaXarthCorpseLeak, tick, None);
                event.tfa_xarth_corpse_leak =
                    Some(proto::event::TfaXarthCorpseLeak { room_id: room_id.0 });
                Some(event)
            }

            EventKind::OcellusPhase(phase) => {
                let (wire_phase, quadrant_number) = match *phase {
                    OcellusPhase::P1 => (proto::event::OcellusPhase::OcellusP1, 0),
                    OcellusPhase::P1End => (proto::event::OcellusPhase::OcellusP1End, 0),
                    OcellusPhase::P2 => (proto::event::OcellusPhase::OcellusP2, 0),
                    OcellusPhase::P2End => (proto::event::OcellusPhase::OcellusP2End, 0),
                    OcellusPhase::P3QuadrantStart(quadrant) => (
                        proto::event::OcellusPhase::OcellusP3QuadrantStart,
                        quadrant as u8,
                    ),
                    OcellusPhase::P3QuadrantEnd(quadrant) => (
                        proto::event::OcellusPhase::OcellusP3QuadrantEnd,
                        quadrant as u8,
                    ),
                    OcellusPhase::P4 => (proto::event::OcellusPhase::OcellusP4, 0),
                };
                let mut event = self.event(proto::event::Type::TfaOcellusPhase, tick, None);
                event.tfa_ocellus_phase = Some(proto::event::TfaOcellusPhase {
                    phase: wire_phase as i32,
                    quadrant_number: u32::from(quadrant_number),
                });
                Some(event)
            }

            EventKind::OcellusVine(vine) => {
                let mut event =
                    self.event(proto::event::Type::TfaOcellusVine, tick, Some(vine.point));
                event.tfa_ocellus_vine = Some(proto::event::TfaOcellusVine {
                    direction: proto::event::tfa_ocellus_vine::Direction::from(vine.direction)
                        as i32,
                });
                Some(event)
            }

            EventKind::OcellusUnleash(stacks) => {
                let mut event = self.event(proto::event::Type::TfaOcellusUnleash, tick, None);
                event.tfa_ocellus_unleash = Some(proto::event::TfaOcellusUnleash {
                    stacks: u32::from(stacks.count()),
                });
                Some(event)
            }

            EventKind::OcellusCenser(censer) => {
                let position = state.objects.iter_of(censer.object_kind()).next();
                let mut event = self.event(proto::event::Type::TfaOcellusCenser, tick, position);
                event.tfa_ocellus_censer = Some(proto::event::TfaOcellusCenser {
                    censer: *censer as i32,
                });
                Some(event)
            }

            EventKind::OcellusPortals { safe_area } => {
                let mut event = self.event(proto::event::Type::TfaOcellusPortals, tick, None);
                event.tfa_ocellus_portals = Some(proto::event::TfaOcellusPortals {
                    safe_area: safe_area.map(proto::Coords::from),
                });
                Some(event)
            }

            EventKind::OcellusSlash { tiles, insolence } => {
                let mut event = self.event(proto::event::Type::TfaOcellusSlash, tick, None);
                event.tfa_ocellus_slash = Some(proto::event::TfaOcellusSlash {
                    tiles: coords(tiles),
                    insolence: *insolence,
                });
                Some(event)
            }

            EventKind::OcellusVoids(targets) => {
                let mut event = self.event(proto::event::Type::TfaOcellusVoids, tick, None);
                event.tfa_ocellus_voids = Some(proto::event::TfaOcellusVoids {
                    targets: targets.iter().map(|&index| self.name(index)).collect(),
                    target_party_indices: targets.iter().map(|index| u32::from(index.0)).collect(),
                });
                Some(event)
            }

            // Deliberately omitted from the wire.
            EventKind::NpcDying(_) | EventKind::SoteMazeEnd(_) | EventKind::HandicapChoice(_) => {
                None
            }
        }
    }
}

impl Iterator for Encoder<'_> {
    type Item = proto::Event;

    fn next(&mut self) -> Option<Self::Item> {
        loop {
            if let Some(event) = self.pending.next() {
                return Some(event);
            }
            if self.next > self.timeline.last_tick() {
                return None;
            }
            let tick = self.next;
            self.next = tick.succ();
            self.pending = self.tick(tick, true).into_iter();
        }
    }
}

enum StageContext {
    None,
    Sotetseg { maze: Option<Maze> },
}

impl StageContext {
    fn new(stage: Stage) -> Self {
        match stage {
            Stage::TobSotetseg => Self::Sotetseg { maze: None },
            _ => Self::None,
        }
    }

    /// Updates stage state based on what happened on a tick.
    fn tick(&mut self, state: &TickState) {
        match self {
            Self::Sotetseg { maze } => {
                for event in &state.events {
                    match event.kind {
                        EventKind::SoteMazeProc(proc) => *maze = Some(proc),
                        EventKind::SoteMazeEnd(_) => *maze = None,
                        _ => {}
                    }
                }
            }
            Self::None => {}
        }
    }
}

fn encode_equipment_deltas(
    previous: &[Option<Item>; EQUIPMENT_SLOTS],
    current: &[Option<Item>; EQUIPMENT_SLOTS],
) -> Vec<u64> {
    let mut deltas = Vec::new();
    for (slot, (previous, current)) in previous.iter().zip(current).enumerate() {
        let slot = Slot(u8::try_from(slot).expect("equipment has few slots"));
        let delta = match (previous, current) {
            (Some(previous), Some(current)) if previous.id == current.id => {
                match current.quantity.cmp(&previous.quantity) {
                    Ordering::Greater => ItemDelta::Add(
                        slot,
                        Item {
                            id: current.id,
                            quantity: current.quantity - previous.quantity,
                        },
                    ),
                    Ordering::Less => ItemDelta::Remove(
                        slot,
                        Item {
                            id: current.id,
                            quantity: previous.quantity - current.quantity,
                        },
                    ),
                    Ordering::Equal => continue,
                }
            }
            (_, Some(current)) => ItemDelta::Add(slot, *current),
            (Some(previous), None) => ItemDelta::Remove(slot, *previous),
            (None, None) => continue,
        };
        deltas.push(delta.to_raw());
    }
    deltas
}

#[derive(Clone, Copy)]
enum ObjectEncoding {
    Snapshot,
    SnapshotOnChange,
    Delta,
}

fn object_encoding(kind: ObjectKind) -> Option<(proto::event::Type, ObjectEncoding)> {
    match kind {
        ObjectKind::MaidenBloodSplats => Some((
            proto::event::Type::TobMaidenBloodSplats,
            ObjectEncoding::Snapshot,
        )),
        ObjectKind::SoteMazeTiles => Some((
            proto::event::Type::TobSoteMazePath,
            ObjectEncoding::Snapshot,
        )),
        ObjectKind::VerzikYellows => Some((
            proto::event::Type::TobVerzikYellows,
            ObjectEncoding::Snapshot,
        )),
        ObjectKind::ColosseumReentryPrimaryPool | ObjectKind::ColosseumReentrySecondaryPool => {
            Some((
                proto::event::Type::ColosseumReentryPools,
                ObjectEncoding::Delta,
            ))
        }
        ObjectKind::MokhaiotlRock | ObjectKind::MokhaiotlSplat => {
            Some((proto::event::Type::MokhaiotlObjects, ObjectEncoding::Delta))
        }
        ObjectKind::MokhaiotlShockwave => Some((
            proto::event::Type::MokhaiotlShockwave,
            ObjectEncoding::Snapshot,
        )),
        ObjectKind::EzekielBlast => Some((
            proto::event::Type::TfaEzekielBlast,
            ObjectEncoding::Snapshot,
        )),
        ObjectKind::EzekielDust => {
            Some((proto::event::Type::TfaEzekielDust, ObjectEncoding::Snapshot))
        }
        ObjectKind::BorkDust => Some((proto::event::Type::TfaBorkDust, ObjectEncoding::Snapshot)),
        ObjectKind::BorkNapalm => Some((proto::event::Type::TfaBorkNapalm, ObjectEncoding::Delta)),
        ObjectKind::XarthBlastFull | ObjectKind::XarthBlastPartial => {
            Some((proto::event::Type::TfaXarthBlast, ObjectEncoding::Snapshot))
        }
        ObjectKind::XarthFire => Some((proto::event::Type::TfaXarthFires, ObjectEncoding::Delta)),
        ObjectKind::OcellusBandosianCenser
        | ObjectKind::OcellusBandosianCenserInactive
        | ObjectKind::OcellusArmadyleanCenser
        | ObjectKind::OcellusArmadyleanCenserInactive
        | ObjectKind::OcellusZarosianCenser
        | ObjectKind::OcellusZarosianCenserInactive
        | ObjectKind::OcellusSaradominCenser
        | ObjectKind::OcellusSaradominCenserInactive
        | ObjectKind::OcellusTeleport
        | ObjectKind::OcellusPool
        | ObjectKind::OcellusVoid
        | ObjectKind::OcellusDebris
        | ObjectKind::OcellusCrack => Some((
            proto::event::Type::TfaOcellusObjects,
            ObjectEncoding::SnapshotOnChange,
        )),
        ObjectKind::XarpusExhumes
        | ObjectKind::GuardianShroomSpawning
        | ObjectKind::GuardianShroomGrown
        | ObjectKind::GuardianShroomPopped => None,
    }
}

fn diff_objects(
    previous: &TickObjects,
    current: &TickObjects,
    kind: ObjectKind,
) -> (Vec<proto::Coords>, Vec<proto::Coords>) {
    let spawned = current
        .iter_of(kind)
        .filter(|&point| !previous.contains(kind, point))
        .map(proto::Coords::from)
        .collect();
    let despawned = previous
        .iter_of(kind)
        .filter(|&point| !current.contains(kind, point))
        .map(proto::Coords::from)
        .collect();
    (spawned, despawned)
}

fn unique_npc_position(state: &TickState, id: u32) -> Option<Point> {
    state
        .npcs
        .values()
        .find_map(|npc| (npc.id == id).then_some(npc.position.point))
}

fn coords(points: &[Point]) -> Vec<proto::Coords> {
    points.iter().copied().map(proto::Coords::from).collect()
}
