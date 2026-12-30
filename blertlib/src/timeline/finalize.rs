//! Conversions from working state to a complete timeline.

use std::collections::{BTreeMap, BTreeSet};

use crate::actor::{Guardian, Moia, NpcProperties, OcellusProperties, PartyIndex, RoomId, Rsn};
use crate::event::{
    BorkSpeed, Event, EventKind, Exhumed, GuardianShrooms, NyloWave, OcellusPhase,
    OcellusUnleashStacks, Shroom, ShroomState, XarpusExhumedEvent, XarpusExhumes, XarthBombs,
};
use crate::objects::ObjectKind;
use crate::tick::{Tick, Ticks};
use crate::{ChallengeMode, NpcAttack, Point, SkillLevel, Stage, npc};

use super::{RawActor, StageData, StageNpc, TickState, Timeline, XarpusExhumed};

/// List of NPC IDs which to remove from the finalized timeline, typically
/// because they only exist to assist in interpretation of the stage.
const NPCS_TO_EXCLUDE: [u32; 2] = [npc::id::EZEKIEL_FINALE_SWORD, npc::id::OCELLUS_LANE];

struct FinalizeContext<'a> {
    party: &'a [Rsn],
    npcs: &'a BTreeMap<RoomId, StageNpc>,
}

/// A `Finalizer` is responsible for writing some part of the finished version
/// of a working tick, such as deriving events from game state. Finalizers may
/// be run in full or incrementally. In the latter case, the finalizer is
/// initialized with the portion of the timeline that was previously finalized,
/// and will continue from the following tick.
trait Finalizer {
    /// Initializes the finalizer's state from a previously finalized prefix.
    /// Returns the tick from which the finalizer must run, which is at or
    /// before the end of the prefix.
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick;

    /// Finalizes the state for a single tick, updating it in place.
    fn tick(&mut self, ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>);

    /// Writes the finalizer's results to the stage data after the last tick.
    fn finish(&mut self, _stage_data: &mut StageData) {}
}

/// Creates the finished version of a timeline from its working state.
pub(super) struct TimelineFinalizer {
    finalizers: Vec<Box<dyn Finalizer>>,
    start: Tick,
}

impl TimelineFinalizer {
    /// Creates a finalizer for a given timeline.
    pub(super) fn new(timeline: &Timeline) -> Self {
        let mut finalizers: Vec<Box<dyn Finalizer>> = Vec::new();
        match timeline.stage {
            Stage::TobNylocas => finalizers.push(Box::new(NylocasFinalizer::new(timeline.mode))),
            Stage::TobXarpus => {
                let legacy = timeline
                    .states
                    .iter()
                    .flatten()
                    .flat_map(|state| &state.events)
                    .any(|event| matches!(event.kind, EventKind::XarpusExhumed(_)));
                finalizers.push(Box::new(XarpusFinalizer::new(legacy)));
            }
            Stage::TfaGuardian => finalizers.push(Box::new(GuardianFinalizer::default())),
            Stage::TfaEzekiel => {
                finalizers.push(Box::new(EzekielFinalizer::new(&timeline.states)));
            }
            Stage::TfaBork => finalizers.push(Box::new(BorkFinalizer::default())),
            Stage::TfaMoia => finalizers.push(Box::new(MoiaFinalizer::new(&timeline.states))),
            Stage::TfaXarth => finalizers.push(Box::new(XarthFinalizer)),
            Stage::TfaOcellus => {
                finalizers.push(Box::new(OcellusFinalizer::new(&timeline.states)));
            }
            _ => {}
        }
        Self {
            finalizers,
            start: Tick(0),
        }
    }

    /// Prepares state for the finalization process from previously finalized
    /// `history`.
    ///
    /// Returns the tick from which the finalization must run for incremental
    /// finalization. This is either `history.len()` or earlier if finalization
    /// would rewrite existing state.
    ///
    /// If the return tick is earlier, the timeline passed to `finalize` must
    /// discard any previously finalized history beyond this tick, replacing it
    /// with copies of state from the working `Recording`.
    pub(super) fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        self.start = self
            .finalizers
            .iter_mut()
            .map(|finalizer| finalizer.initialize(history))
            .min()
            .unwrap_or(Tick::from_usize(history.len()));
        self.start
    }

    /// Finalizes the timeline from the determined start tick.
    /// `initialize` must have been called first.
    /// All state in `timeline` prior to the start tick is treated as previously
    /// finalized, and is not modified.
    pub(super) fn finalize(mut self, timeline: &mut Timeline) {
        let end = timeline.last_tick();
        let states = &mut timeline.states[self.start.as_usize()..];

        timeline.npcs.retain(|_, npc| npc.spawn < self.start);
        for npc in timeline.npcs.values_mut() {
            npc.dying.take_if(|dying| *dying >= self.start);
            npc.death.take_if(|death| *death >= self.start);
        }

        for (tick, state) in self.start.through(end).zip(states) {
            if let Some(state) = state {
                state
                    .npcs
                    .retain(|_, npc| !NPCS_TO_EXCLUDE.contains(&npc.id));
                for &room_id in state.npcs.keys() {
                    timeline.npcs.entry(room_id).or_insert(StageNpc {
                        spawn: tick,
                        dying: None,
                        death: None,
                    });
                }
                for event in &state.events {
                    match event.kind {
                        EventKind::NpcDying(room_id) => {
                            if let Some(npc) = timeline.npcs.get_mut(&room_id) {
                                npc.dying = Some(tick);
                            }
                        }
                        EventKind::NpcDeath(death) => {
                            if let Some(npc) = timeline.npcs.get_mut(&death.npc) {
                                npc.death = Some(tick);
                            }
                        }
                        _ => {}
                    }
                }
            }

            let ctx = FinalizeContext {
                party: &timeline.party,
                npcs: &timeline.npcs,
            };
            for finalizer in &mut self.finalizers {
                finalizer.tick(&ctx, tick, state);
            }
        }

        for finalizer in &mut self.finalizers {
            finalizer.finish(&mut timeline.stage_data);
        }
    }
}

struct NylocasFinalizer {
    mode: ChallengeMode,
    current_wave: u8,
    next_spawn_check_tick: Tick,
    boss_spawned: bool,
}

impl NylocasFinalizer {
    const WAVE_CYCLE: Ticks = Ticks(4);

    fn new(mode: ChallengeMode) -> Self {
        Self {
            mode,
            current_wave: 0,
            next_spawn_check_tick: Tick(0),
            boss_spawned: false,
        }
    }

    fn nylos_alive(ctx: &FinalizeContext, tick: Tick, state: &TickState) -> u8 {
        state
            .npcs
            .iter()
            .filter(|(room_id, _)| {
                ctx.npcs
                    .get(room_id)
                    .and_then(|npc| npc.death)
                    .is_none_or(|death| death > tick)
            })
            .map(|(_, npc)| {
                if npc::is_nylocas(npc.id) {
                    1
                } else if npc::is_nylocas_prinkipas(npc.id) {
                    3
                } else {
                    0
                }
            })
            .fold(0, u8::saturating_add)
    }
}

impl Finalizer for NylocasFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        let start = Tick::from_usize(history.len());
        let events = history
            .iter()
            .enumerate()
            .rev()
            .filter_map(|(tick, state)| Some((Tick::from_usize(tick), state.as_ref()?)))
            .flat_map(|(tick, state)| state.events.iter().map(move |event| (tick, event)));

        for (tick, event) in events {
            match event.kind {
                EventKind::NyloBossSpawn => {
                    self.boss_spawned = true;
                    return start;
                }
                EventKind::NyloCleanupEnd => return start,
                EventKind::NyloWaveSpawn(spawn) => {
                    self.current_wave = spawn.wave;
                    self.next_spawn_check_tick =
                        tick + NyloWave::natural_stall(self.mode, spawn.wave);
                    while self.next_spawn_check_tick < start {
                        self.next_spawn_check_tick += Self::WAVE_CYCLE;
                    }
                    return start;
                }
                _ => {}
            }
        }
        start
    }

    fn tick(&mut self, ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>) {
        if self.boss_spawned {
            return;
        }

        let spawn_check = (1..NyloWave::LAST_WAVE).contains(&self.current_wave)
            && tick == self.next_spawn_check_tick;

        let Some(state) = state else {
            if spawn_check {
                self.next_spawn_check_tick += Self::WAVE_CYCLE;
            }
            return;
        };

        if state
            .npcs
            .values()
            .any(|npc| npc::is_nylocas_vasilias(npc.id))
        {
            state
                .events
                .push(Event::synthetic(EventKind::NyloBossSpawn));
            self.boss_spawned = true;
            return;
        }

        let spawn = state.events.iter().find_map(|event| match event.kind {
            EventKind::NyloWaveSpawn(spawn) => Some(spawn),
            _ => None,
        });
        if let Some(spawn) = spawn {
            self.current_wave = spawn.wave;
            self.next_spawn_check_tick = tick + NyloWave::natural_stall(self.mode, spawn.wave);
            return;
        }

        if self.current_wave == NyloWave::LAST_WAVE {
            if Self::nylos_alive(ctx, tick, state) == 0 {
                state
                    .events
                    .push(Event::synthetic(EventKind::NyloCleanupEnd));
                self.current_wave = 0;
            }
        } else if spawn_check {
            self.next_spawn_check_tick += Self::WAVE_CYCLE;
            let nylos_alive = Self::nylos_alive(ctx, tick, state);
            if nylos_alive >= NyloWave::room_cap(self.mode, self.current_wave) {
                state
                    .events
                    .push(Event::synthetic(EventKind::NyloWaveStall(NyloWave {
                        wave: self.current_wave,
                        nylos_alive,
                    })));
            }
        }
    }
}

struct XarpusFinalizer {
    legacy: bool,
    exhumes: BTreeMap<u32, XarpusExhumed>,
    next_exhumed: u32,
}

impl XarpusFinalizer {
    const HEAL_PROJECTILE: u32 = 1550;

    fn new(legacy: bool) -> Self {
        Self {
            legacy,
            exhumes: BTreeMap::new(),
            next_exhumed: 0,
        }
    }

    fn new_exhumed_id(&mut self) -> u32 {
        let id = self.next_exhumed;
        self.next_exhumed += 1;
        id
    }

    fn insert_exhumed_from_event(&mut self, tick: Tick, event: &XarpusExhumedEvent) {
        let id = self.new_exhumed_id();
        self.exhumes.insert(
            id,
            XarpusExhumed {
                position: event.position,
                spawn_tick: event.spawn_tick,
                despawn_tick: Some(tick),
                heal_count: u32::try_from(event.heal_ticks.len()).expect("heals fit in u32"),
            },
        );
    }
}

impl Finalizer for XarpusFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        for (tick, state) in history.iter().enumerate() {
            let Some(state) = state else {
                continue;
            };
            let tick = Tick::from_usize(tick);
            for event in &state.events {
                match &event.kind {
                    EventKind::XarpusExhumes(exhumes) => {
                        for id in &exhumes.despawned {
                            if let Some(exhumed) = self.exhumes.get_mut(id) {
                                exhumed.despawn_tick = Some(tick);
                            }
                        }
                        for exhumed in &exhumes.spawned {
                            self.exhumes.insert(
                                exhumed.id,
                                XarpusExhumed {
                                    position: exhumed.position,
                                    spawn_tick: tick,
                                    despawn_tick: None,
                                    heal_count: 0,
                                },
                            );
                            self.next_exhumed = self.next_exhumed.max(exhumed.id + 1);
                        }
                    }
                    EventKind::XarpusHeal(id) => {
                        if let Some(exhumed) = self.exhumes.get_mut(id) {
                            exhumed.heal_count += 1;
                        }
                    }
                    EventKind::XarpusExhumed(event) => self.insert_exhumed_from_event(tick, event),
                    _ => {}
                }
            }
        }
        Tick::from_usize(history.len())
    }

    fn tick(&mut self, _ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>) {
        let Some(state) = state else {
            return;
        };

        if self.legacy {
            // Old plugins sent heals in their exhumed events, so they don't
            // need to be rederived.
            for event in &state.events {
                if let EventKind::XarpusExhumed(event) = &event.kind {
                    self.insert_exhumed_from_event(tick, event);
                }
            }
            return;
        }

        let mut despawned = Vec::new();
        for (&id, exhumed) in &mut self.exhumes {
            if exhumed.despawn_tick.is_none()
                && !state
                    .objects
                    .contains(ObjectKind::XarpusExhumes, exhumed.position)
            {
                exhumed.despawn_tick = Some(tick);
                despawned.push(id);
            }
        }

        let mut spawned = Vec::new();
        for position in state.objects.iter_of(ObjectKind::XarpusExhumes) {
            if self
                .exhumes
                .values()
                .any(|exhumed| exhumed.despawn_tick.is_none() && exhumed.position == position)
            {
                continue;
            }
            let id = self.new_exhumed_id();
            self.exhumes.insert(
                id,
                XarpusExhumed {
                    position,
                    spawn_tick: tick,
                    despawn_tick: None,
                    heal_count: 0,
                },
            );
            spawned.push(Exhumed { id, position });
        }

        if !spawned.is_empty() || !despawned.is_empty() {
            state
                .events
                .push(Event::synthetic(EventKind::XarpusExhumes(XarpusExhumes {
                    spawned,
                    despawned,
                })));
        }

        let mut heals = Vec::new();
        for projectile in &state.raw_projectiles {
            if projectile.id != Self::HEAL_PROJECTILE {
                continue;
            }
            if let Some((&id, exhumed)) = self.exhumes.iter_mut().find(|(_, exhumed)| {
                exhumed.despawn_tick.is_none() && exhumed.position == projectile.source_coords
            }) {
                exhumed.heal_count += 1;
                heals.push(Event::synthetic(EventKind::XarpusHeal(id)));
            }
        }
        state.events.extend(heals);
    }

    fn finish(&mut self, stage_data: &mut StageData) {
        *stage_data = StageData::Xarpus {
            exhumes: std::mem::take(&mut self.exhumes),
        };
    }
}

#[derive(Default)]
struct GuardianFinalizer {
    guardian: Option<u32>,
    downs: u8,
    braziers: BTreeMap<RoomId, u32>,
    shrooms: BTreeMap<Point, Shroom>,
    next_shroom: u32,
}

impl GuardianFinalizer {
    const ROCK_PROJECTILE: u32 = 4201;
    const SHROOMS: [(ObjectKind, ShroomState); 3] = [
        (ObjectKind::GuardianShroomSpawning, ShroomState::Spawning),
        (ObjectKind::GuardianShroomGrown, ShroomState::Grown),
        (ObjectKind::GuardianShroomPopped, ShroomState::Popped),
    ];

    fn new_shroom_id(&mut self) -> u32 {
        let id = self.next_shroom;
        self.next_shroom += 1;
        id
    }
}

impl Finalizer for GuardianFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        for state in history.iter().flatten() {
            for (&room_id, npc) in &state.npcs {
                if npc::is_guardian(npc.id) {
                    self.guardian = Some(npc.id);
                } else if npc::is_guardian_brazier(npc.id) {
                    self.braziers.insert(room_id, npc.id);
                }
            }
            for event in &state.events {
                match &event.kind {
                    EventKind::GuardianDown(down_number) => self.downs = *down_number,
                    EventKind::GuardianShrooms(shrooms) => {
                        self.shrooms
                            .retain(|_, shroom| !shrooms.removed.contains(&shroom.id));
                        for &shroom in &shrooms.updated {
                            self.shrooms.insert(shroom.position, shroom);
                            self.next_shroom = self.next_shroom.max(shroom.id + 1);
                        }
                    }
                    _ => {}
                }
            }
        }
        Tick::from_usize(history.len())
    }

    fn tick(&mut self, ctx: &FinalizeContext, _tick: Tick, state: &mut Option<TickState>) {
        let Some(state) = state else {
            return;
        };

        let auto_attacked = state.events.iter().any(|event| {
            matches!(
                &event.kind,
                EventKind::NpcAttack(attack) if attack.attack == NpcAttack::TfaGuardianAuto
            )
        });
        if auto_attacked {
            let rocks = state
                .raw_projectiles
                .iter()
                .filter(|projectile| projectile.id == Self::ROCK_PROJECTILE)
                .filter_map(|projectile| match &projectile.target {
                    Some(RawActor::Player(name)) => PartyIndex::resolve(ctx.party, name),
                    Some(RawActor::Npc(_)) | None => None,
                })
                .collect::<Vec<_>>();
            if !rocks.is_empty() {
                state
                    .events
                    .push(Event::synthetic(EventKind::GuardianRocks(rocks)));
            }
        }

        for (&room_id, npc) in &state.npcs {
            if npc::is_guardian(npc.id) {
                let enraged = matches!(
                    &npc.properties,
                    Some(NpcProperties::Guardian(Guardian { enraged: true, .. }))
                );
                let previous = self.guardian.replace(npc.id);
                let event = match (previous, npc.id) {
                    (Some(npc::id::ARCHIVE_GUARDIAN), npc::id::ARCHIVE_GUARDIAN_UNSHIELDED)
                        if !enraged =>
                    {
                        self.downs += 1;
                        Some(EventKind::GuardianDown(self.downs))
                    }
                    (Some(npc::id::ARCHIVE_GUARDIAN_UNSHIELDED), npc::id::ARCHIVE_GUARDIAN) => {
                        Some(EventKind::GuardianUp)
                    }
                    _ => None,
                };
                state.events.extend(event.map(Event::synthetic));
            } else if npc::is_guardian_brazier(npc.id) {
                let previous = self.braziers.insert(room_id, npc.id);
                if matches!(
                    (previous, npc.id),
                    (
                        Some(npc::id::GUARDIAN_BATTERY),
                        npc::id::GUARDIAN_BATTERY_DESTROYED
                    )
                ) {
                    state
                        .events
                        .push(Event::synthetic(EventKind::GuardianBrazier(room_id)));
                }
            }
        }

        let mut tiles = BTreeMap::new();
        for (kind, shroom_state) in Self::SHROOMS {
            for position in state.objects.iter_of(kind) {
                tiles.insert(position, shroom_state);
            }
        }

        let mut removed = self
            .shrooms
            .extract_if(.., |position, _| !tiles.contains_key(position))
            .map(|(_, shroom)| shroom.id)
            .collect::<Vec<_>>();

        let mut updated = Vec::new();
        for (position, shroom_state) in tiles {
            let id = match self.shrooms.get(&position) {
                Some(shroom) if shroom.state == shroom_state => continue,
                Some(shroom) if shroom_state == ShroomState::Spawning => {
                    removed.push(shroom.id);
                    self.new_shroom_id()
                }
                Some(shroom) => shroom.id,
                None => self.new_shroom_id(),
            };
            let shroom = Shroom {
                id,
                position,
                state: shroom_state,
            };
            self.shrooms.insert(position, shroom);
            updated.push(shroom);
        }

        if !updated.is_empty() || !removed.is_empty() {
            state
                .events
                .push(Event::synthetic(EventKind::GuardianShrooms(
                    GuardianShrooms { updated, removed },
                )));
        }
    }
}

#[derive(Default)]
struct SwordSet {
    pending: BTreeSet<RoomId>,
    hit: bool,
}

struct EzekielFinalizer {
    enrage_tick: Option<Tick>,
    sword_outcomes: BTreeMap<Tick, bool>,
}

impl EzekielFinalizer {
    const WALK_ANIMATION: u32 = 14684;
    const WEAKENED_ANIMATION: u32 = 14691;
    const FINALE_ANIMATION: u32 = 14694;

    const ENRAGE_TICKS_BEFORE_WALK: Ticks = Ticks(1);
    const ENRAGE_TICKS_BEFORE_FINALE: Ticks = Ticks(4);

    fn new(states: &[Option<TickState>]) -> Self {
        let mut enrage_tick = None;
        let mut spawn_ticks = BTreeMap::new();
        let mut sword_sets = BTreeMap::<Tick, SwordSet>::new();
        let mut sword_outcomes = BTreeMap::new();

        let recorded_states = states
            .iter()
            .enumerate()
            .filter_map(|(tick, state)| Some((Tick::from_usize(tick), state.as_ref()?)));
        for (tick, state) in recorded_states {
            let previous_state = states[tick.pred().as_usize()].as_ref();
            let ezekiel = state
                .npcs
                .iter()
                .find(|(_, npc)| npc.id == npc::id::EZEKIEL)
                .and_then(|(room_id, _)| state.raw_npcs.get(room_id));

            if enrage_tick.is_none() {
                enrage_tick = match ezekiel.and_then(|ezekiel| ezekiel.animation(tick)) {
                    Some(Self::WALK_ANIMATION) => tick.checked_sub(Self::ENRAGE_TICKS_BEFORE_WALK),
                    Some(Self::FINALE_ANIMATION) => {
                        tick.checked_sub(Self::ENRAGE_TICKS_BEFORE_FINALE)
                    }
                    _ => None,
                };
            }

            let swords = state
                .npcs
                .iter()
                .filter(|(_, npc)| npc.id == npc::id::EZEKIEL_ANIMATED_SWORD);

            for (&room_id, sword) in swords {
                let spawn_tick = *spawn_ticks.entry(room_id).or_insert(tick);
                let sword_set = sword_sets.entry(spawn_tick).or_default();
                if spawn_tick == tick {
                    sword_set.pending.insert(room_id);
                }

                let launched = previous_state
                    .and_then(|previous_state| previous_state.npcs.get(&room_id))
                    .is_some_and(|previous_sword| {
                        previous_sword.position.point != sword.position.point
                    });
                if launched
                    && let Some(ezekiel) = ezekiel
                    && sword_set.pending.remove(&room_id)
                {
                    sword_set.hit |= ezekiel.animation(tick) == Some(Self::WEAKENED_ANIMATION);
                    if sword_set.pending.is_empty() {
                        sword_outcomes.insert(tick, sword_set.hit);
                    }
                }
            }
        }

        Self {
            enrage_tick,
            sword_outcomes,
        }
    }
}

impl Finalizer for EzekielFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        let end = Tick::from_usize(history.len());
        let enrage_finalized = history
            .iter()
            .flatten()
            .flat_map(|state| &state.events)
            .any(|event| matches!(event.kind, EventKind::EzekielEnrage));
        match self.enrage_tick {
            Some(enrage_tick) if !enrage_finalized => enrage_tick.min(end),
            _ => end,
        }
    }

    fn tick(&mut self, _ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>) {
        let Some(state) = state else {
            return;
        };

        if self.enrage_tick == Some(tick) {
            state
                .events
                .push(Event::synthetic(EventKind::EzekielEnrage));
        }
        if let Some(&hit) = self.sword_outcomes.get(&tick) {
            state
                .events
                .push(Event::synthetic(EventKind::EzekielSwords { hit }));
        }
    }
}

#[derive(Default)]
struct BorkFinalizer {
    bomb_landing_to_launch_tick: BTreeMap<Tick, Tick>,
    speed: Option<BorkSpeed>,
}

impl BorkFinalizer {
    const STUN_ANIMATION: u32 = 14545;
}

impl Finalizer for BorkFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        for (tick, state) in history.iter().enumerate() {
            let Some(state) = state else {
                continue;
            };
            for event in &state.events {
                if let EventKind::BorkBomb(bomb) = &event.kind {
                    self.bomb_landing_to_launch_tick
                        .insert(bomb.landing_tick, Tick::from_usize(tick));
                }
            }
            for npc in state.npcs.values() {
                if let Some(NpcProperties::Smorks(speed)) = npc.properties {
                    self.speed = Some(speed);
                }
            }
        }
        Tick::from_usize(history.len())
    }

    fn tick(&mut self, _ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>) {
        let Some(state) = state else {
            return;
        };

        for event in &state.events {
            if let EventKind::BorkBomb(bomb) = &event.kind {
                self.bomb_landing_to_launch_tick
                    .insert(bomb.landing_tick, tick);
            }
        }

        let stunned = state.npcs.iter().any(|(room_id, npc)| {
            npc.id == npc::id::BORK
                && state
                    .raw_npcs
                    .get(room_id)
                    .and_then(|raw| raw.animation(tick))
                    == Some(Self::STUN_ANIMATION)
        });
        if stunned && let Some(&bomb_tick) = self.bomb_landing_to_launch_tick.get(&tick) {
            state
                .events
                .push(Event::synthetic(EventKind::BorkStun { bomb_tick }));
        }

        for npc in state.npcs.values() {
            if let Some(NpcProperties::Smorks(speed)) = npc.properties {
                let previous = self.speed.replace(speed);
                if speed != BorkSpeed::BorkEnrage
                    && previous.is_some_and(|previous| previous < speed)
                {
                    state
                        .events
                        .push(Event::synthetic(EventKind::BorkSpeedup(speed)));
                }
            }
        }
    }
}

struct Binder {
    hitpoints_at_reset: u16,
    recorded_hitpoints_at_reset: u16,
}

struct MoiaFinalizer {
    moia: Option<RoomId>,
    enraged_from: Option<Tick>,
    enrage_tick: Option<Tick>,
    chanted_since_enrage: bool,
    binders: BTreeMap<RoomId, Binder>,
}

impl MoiaFinalizer {
    const MIDDLE: Point = Point(4062, 5662);
    const ENRAGE_PERCENT: u32 = 34;
    const CHANT_ANIMATION: u32 = 14787;
    const BINDER_HITPOINTS: [u16; 8] = [95, 95, 135, 170, 210, 250, 290, 330];

    fn new(states: &[Option<TickState>]) -> Self {
        let ticks = || states.iter().map(Option::as_ref);
        let Some((room_id, first_position)) = ticks().flatten().find_map(|state| {
            state
                .npcs
                .iter()
                .find(|(_, npc)| npc.id == npc::id::MOIA)
                .map(|(&room_id, npc)| (room_id, npc.position.point))
        }) else {
            return Self {
                moia: None,
                enraged_from: None,
                enrage_tick: None,
                chanted_since_enrage: false,
                binders: BTreeMap::new(),
            };
        };

        let enrage_tick =
            ticks()
                .zip(ticks().skip(1))
                .enumerate()
                .find_map(|(tick, (state, next))| {
                    let hitpoints = state?.npcs.get(&room_id)?.hitpoints;
                    let disappeared = next.is_some_and(|next| !next.npcs.contains_key(&room_id));
                    (disappeared && Self::can_enrage(hitpoints)).then_some(Tick::from_usize(tick))
                });

        Self {
            moia: Some(room_id),
            enraged_from: enrage_tick.or((first_position == Self::MIDDLE).then_some(Tick(0))),
            enrage_tick,
            chanted_since_enrage: false,
            binders: BTreeMap::new(),
        }
    }

    fn can_enrage(hitpoints: SkillLevel) -> bool {
        hitpoints.current > 0
            && u32::from(hitpoints.current) * 100 < u32::from(hitpoints.base) * Self::ENRAGE_PERCENT
    }

    fn apply_binder_hitpoints(
        &mut self,
        ctx: &FinalizeContext,
        state: &mut TickState,
        binders_reset: bool,
    ) {
        let full_hitpoints = Self::BINDER_HITPOINTS[state.players.len().clamp(1, 8) - 1];
        for (&room_id, npc) in &mut state.npcs {
            if npc.id != npc::id::UNDEAD_BINDER {
                continue;
            }
            let dying = ctx
                .npcs
                .get(&room_id)
                .is_some_and(|binder| binder.dying.is_some());
            if dying {
                npc.hitpoints = SkillLevel {
                    current: 0,
                    base: full_hitpoints,
                };
                continue;
            }
            if binders_reset || !self.binders.contains_key(&room_id) {
                self.binders.insert(
                    room_id,
                    Binder {
                        hitpoints_at_reset: full_hitpoints,
                        recorded_hitpoints_at_reset: npc.hitpoints.current,
                    },
                );
            }

            let binder = &self.binders[&room_id];
            let damage_since_reset = binder
                .recorded_hitpoints_at_reset
                .saturating_sub(npc.hitpoints.current);
            npc.hitpoints = SkillLevel {
                current: binder.hitpoints_at_reset.saturating_sub(damage_since_reset),
                base: binder.hitpoints_at_reset,
            };
        }
    }
}

impl Finalizer for MoiaFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        let end = Tick::from_usize(history.len());
        let first_reset = self.enrage_tick.map(Tick::succ);

        let mut latest_reset = None;
        let mut first_chant = None;
        let mut history_enrage = None;
        for (tick, state) in history.iter().enumerate() {
            let Some(state) = state else {
                continue;
            };
            let tick = Tick::from_usize(tick);
            if first_reset == Some(tick) {
                latest_reset = Some(tick);
            }
            for event in &state.events {
                match event.kind {
                    EventKind::MoiaEnrage => {
                        history_enrage.get_or_insert(tick);
                    }
                    EventKind::MoiaChant if first_reset.is_some_and(|reset| tick >= reset) => {
                        if first_chant.is_some() {
                            latest_reset = Some(tick);
                        }
                        first_chant.get_or_insert(tick);
                    }
                    _ => {}
                }
            }
        }

        let mut start = latest_reset.unwrap_or(Tick(0));
        let enrage_tick = self.enrage_tick.filter(|&tick| tick < end);
        if history_enrage != enrage_tick {
            start = history_enrage
                .into_iter()
                .chain(enrage_tick)
                .fold(start, Tick::min);
        }
        self.chanted_since_enrage = first_chant.is_some_and(|chant| chant < start);
        start
    }

    fn tick(&mut self, ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>) {
        let Some(state) = state else {
            return;
        };

        let chant_started = self
            .moia
            .and_then(|room_id| state.generic_npc(room_id))
            .is_some_and(|(_, raw)| raw.animation(tick) == Some(Self::CHANT_ANIMATION));

        // Binders reset their HP right after enrage, and with every new chant
        // following that.
        let mut binders_reset = self
            .enrage_tick
            .is_some_and(|enrage_tick| tick == enrage_tick.succ());
        if chant_started
            && self
                .enrage_tick
                .is_some_and(|enrage_tick| tick > enrage_tick)
        {
            binders_reset |= self.chanted_since_enrage;
            self.chanted_since_enrage = true;
        }
        self.apply_binder_hitpoints(ctx, state, binders_reset);

        let Some(moia) = self.moia.and_then(|room_id| state.npcs.get_mut(&room_id)) else {
            return;
        };

        moia.properties = Some(NpcProperties::Moia(Moia {
            enraged: self.enraged_from.is_some_and(|from| tick >= from),
        }));

        if self.enrage_tick == Some(tick) {
            state.events.push(Event::synthetic(EventKind::MoiaEnrage));
        }
        if chant_started {
            state.events.push(Event::synthetic(EventKind::MoiaChant));
        }
    }
}

struct XarthFinalizer;

impl XarthFinalizer {
    const BOMB_PROJECTILE: u32 = 4378;
    const CORPSE_LEAK_ANIMATION: u32 = 15005;
}

impl Finalizer for XarthFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        Tick::from_usize(history.len())
    }

    fn tick(&mut self, _ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>) {
        let Some(state) = state else {
            return;
        };

        let leaks = state
            .npcs
            .iter()
            .filter(|&(room_id, npc)| {
                npc::is_xarth_corpse(npc.id)
                    && state
                        .raw_npcs
                        .get(room_id)
                        .and_then(|raw| raw.animation(tick))
                        == Some(Self::CORPSE_LEAK_ANIMATION)
            })
            .map(|(&room_id, _)| Event::synthetic(EventKind::XarthCorpseLeak(room_id)))
            .collect::<Vec<_>>();
        state.events.extend(leaks);

        if !state.events.iter().any(|event| {
            matches!(
                &event.kind,
                EventKind::NpcAttack(attack) if attack.attack == NpcAttack::TfaXarthBind
            )
        }) {
            return;
        }

        let bombs = state
            .raw_projectiles
            .iter()
            .filter(|projectile| projectile.id == Self::BOMB_PROJECTILE)
            .collect::<Vec<_>>();
        let Some(landing_tick) = bombs.first().map(|projectile| projectile.landing_tick) else {
            return;
        };
        state
            .events
            .push(Event::synthetic(EventKind::XarthBombs(XarthBombs {
                tiles: bombs
                    .iter()
                    .map(|projectile| projectile.target_coords)
                    .collect(),
                landing_tick,
            })));
    }
}

struct OcellusFinalizer {
    unleash_stacks: BTreeMap<Tick, OcellusUnleashStacks>,
}

impl OcellusFinalizer {
    /// Number of ticks before the unleash attack that the final charge count
    /// is reflected in the varbit.
    const CHARGE_TICKS_BEFORE_UNLEASH: Ticks = Ticks(3);

    fn new(states: &[Option<TickState>]) -> Self {
        let mut unleash_stacks = BTreeMap::new();
        let recorded_states = states
            .iter()
            .enumerate()
            .filter_map(|(tick, state)| Some((Tick::from_usize(tick), state.as_ref()?)));
        for (tick, state) in recorded_states {
            let p1_ended = state.events.iter().any(|event| {
                matches!(event.kind, EventKind::OcellusPhase(phase) if phase != OcellusPhase::P1)
            });
            if p1_ended {
                break;
            }

            let unleash_attacked = state.events.iter().any(|event| {
                matches!(
                    &event.kind,
                    EventKind::NpcAttack(attack) if attack.attack == NpcAttack::TfaOcellusP1Unleash
                )
            });
            if !unleash_attacked {
                continue;
            }

            let Some(charge_tick) = tick.checked_sub(Self::CHARGE_TICKS_BEFORE_UNLEASH) else {
                continue;
            };

            let charge = states[charge_tick.as_usize()].as_ref().and_then(|state| {
                state.npcs.values().find_map(|npc| match npc.properties {
                    Some(NpcProperties::Ocellus(OcellusProperties::P1 { charge })) => charge,
                    _ => None,
                })
            });
            if let Some(charge) = charge {
                unleash_stacks.insert(tick, OcellusUnleashStacks::from_varbit(charge));
            }
        }
        Self { unleash_stacks }
    }
}

impl Finalizer for OcellusFinalizer {
    fn initialize(&mut self, history: &[Option<TickState>]) -> Tick {
        Tick::from_usize(history.len())
    }

    fn tick(&mut self, _ctx: &FinalizeContext, tick: Tick, state: &mut Option<TickState>) {
        let Some(state) = state else {
            return;
        };

        if let Some(&stacks) = self.unleash_stacks.get(&tick) {
            state
                .events
                .push(Event::synthetic(EventKind::OcellusUnleash(stacks)));
        }
    }
}
