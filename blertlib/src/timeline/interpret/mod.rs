//! Interpreters to convert raw game signals into structured events.

mod bloat;
mod bork;
mod colosseum;
mod ezekiel;
mod guardian;
mod maiden;
mod moia;
mod mokhaiotl;
mod ocellus;
mod player_attack;
mod sotetseg;
mod verzik;
mod xarpus;
mod xarth;

use std::collections::{BTreeMap, BTreeSet};

use bloat::BloatInterpreter;
use bork::BorkInterpreter;
use colosseum::ColosseumInterpreter;
use ezekiel::EzekielInterpreter;
use guardian::GuardianInterpreter;
use maiden::MaidenInterpreter;
use moia::MoiaInterpreter;
use mokhaiotl::MokhaiotlInterpreter;
use ocellus::OcellusInterpreter;
use player_attack::PlayerAttackInterpreter;
use sotetseg::SotetsegInterpreter;
use verzik::VerzikInterpreter;
use xarpus::XarpusInterpreter;
use xarth::XarthInterpreter;

use crate::event::{Event, EventKind, NpcDeath};
use crate::objects::ObjectKind;
use crate::proto::event::object_update;
use crate::skill::SkillLevel;
use crate::timeline::{BuildMismatch, BuildWarning, ConfigVersion, RawActor, Recording, TickState};
use crate::{
    AncientCurse, ClientId, Direction, PluginVersion, Point, Prayer, RoomId, Stage, StandardPrayer,
    Tick, npc, proto,
};

/// Plugin version which introduced standalone spotanim recording.
const SPOT_ANIMS_PLUGIN_VERSION: PluginVersion = PluginVersion::new(0, 10, 7);

const GENERIC_NPCS: [(Option<PluginVersion>, &[u32]); 4] = [
    (
        Some(bloat::MIN_SUPPORTED_VERSION),
        &[
            npc::id::BLOAT_ENTRY,
            npc::id::BLOAT_REGULAR,
            npc::id::BLOAT_HARD,
        ],
    ),
    (
        Some(xarpus::GENERIC_VERSION),
        &[
            npc::id::XARPUS_IDLE_ENTRY,
            npc::id::XARPUS_IDLE_REGULAR,
            npc::id::XARPUS_IDLE_HARD,
            npc::id::XARPUS_P1_ENTRY,
            npc::id::XARPUS_P1_REGULAR,
            npc::id::XARPUS_P1_HARD,
            npc::id::XARPUS_ENTRY,
            npc::id::XARPUS_REGULAR,
            npc::id::XARPUS_HARD,
        ],
    ),
    (
        Some(mokhaiotl::GENERIC_VERSION),
        &[
            npc::id::MOKHAIOTL,
            npc::id::MOKHAIOTL_SHIELDED,
            npc::id::MOKHAIOTL_BURROWED,
            npc::id::DEMONIC_LARVA,
            npc::id::DEMONIC_RANGE_LARVA,
            npc::id::DEMONIC_MAGIC_LARVA,
            npc::id::DEMONIC_MELEE_LARVA,
            npc::id::VOLATILE_EARTH,
            npc::id::EARTHEN_SHIELD,
            npc::id::GIANT_DEMONIC_RANGE_LARVA,
            npc::id::GIANT_DEMONIC_MAGIC_LARVA,
        ],
    ),
    (
        None,
        &[
            npc::id::ARCHIVE_GUARDIAN_INERT,
            npc::id::ARCHIVE_GUARDIAN_DEFEATED,
            npc::id::ARCHIVE_GUARDIAN,
            npc::id::ARCHIVE_GUARDIAN_UNSHIELDED,
            npc::id::GUARDIAN_BATTERY_INACTIVE,
            npc::id::GUARDIAN_BATTERY,
            npc::id::GUARDIAN_BATTERY_DESTROYED,
            npc::id::GUARDIAN_VINE,
            npc::id::EZEKIEL,
            npc::id::BORK,
            npc::id::THE_SMORKS,
            npc::id::MOIA,
            npc::id::UNDEAD_BINDER,
            npc::id::XARTH,
            npc::id::XARTH_CORPSE,
            npc::id::XARTH_CORPSE_DOUSED,
            npc::id::VOID_RIFT,
            npc::id::VOID_SIPHON,
            npc::id::VOID_AUGMENTER,
            npc::id::VOID_VINE,
        ],
    ),
];

const HEADICONS_PRAYER: u16 = 440;

pub(super) struct InterpretContext {
    pub(super) client_id: ClientId,
    pub(super) plugin_version: PluginVersion,
    pub(super) config_version: ConfigVersion,
    pub(super) start: Tick,
}

/// An `Interpreter` is responsible for converting raw signals recorded by a
/// plugin into events. Interpreters run in two phases: `decide` performs the
/// interpretation without modifying the recording, and `apply` later updates
/// the recording's state based on the decisions made.
trait Interpreter: Sized {
    fn decide(&mut self, _recording: &Recording) {}

    /// Writes any planned updates to the recording's state and events.
    /// Returns the earliest tick that changed that would not otherwise have
    /// been modified by ingesting the same raw state.
    ///
    /// For example, if an interpreter reads raw signals from a particular tick
    /// and inserts events on that same tick, it can return `None`, as the
    /// addition of new raw signals would already have marked the tick as
    /// modified. However, if it reaches back into earlier ticks in response
    /// to those signals, it should return that tick.
    fn apply(self, recording: &mut Recording) -> Option<Tick>;

    fn interpret(mut self, recording: &mut Recording) -> Option<Tick> {
        self.decide(recording);
        self.apply(recording)
    }
}

// TODO(frolv): Temporary until bespoke events are removed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum InterpretMode {
    Write,
    Compare,
}

pub(super) fn interpret(
    recording: &mut Recording,
    ctx: &InterpretContext,
    warnings: &mut BTreeMap<Tick, Vec<BuildWarning>>,
    mode: InterpretMode,
) -> Option<Tick> {
    if ctx.config_version == ConfigVersion::NONE {
        return None;
    }

    if mode == InterpretMode::Compare {
        return match recording.stage() {
            Stage::TobMaiden => MaidenInterpreter::new(ctx).interpret(recording),
            Stage::TobSotetseg => SotetsegInterpreter::new(ctx).interpret(recording),
            Stage::TobVerzik => VerzikInterpreter::new(ctx).interpret(recording),
            stage if (Stage::ColosseumWave1..=Stage::ColosseumWave12).contains(&stage) => {
                ColosseumInterpreter::new(ctx).interpret(recording)
            }
            _ => None,
        };
    }

    let deaths = NpcDeathInterpreter::new(ctx).interpret(recording);
    let stage =
        match recording.stage() {
            Stage::TobBloat => BloatInterpreter::new(ctx).interpret(recording),
            Stage::TobXarpus => XarpusInterpreter::new(ctx, recording)
                .and_then(|xarpus| xarpus.interpret(recording)),
            stage if (Stage::MokhaiotlDelve1..=Stage::MokhaiotlDelve8plus).contains(&stage) => {
                MokhaiotlInterpreter::new(ctx, recording)
                    .and_then(|mokhaiotl| mokhaiotl.interpret(recording))
            }
            Stage::TfaGuardian => GuardianInterpreter::new(ctx, recording)
                .and_then(|guardian| guardian.interpret(recording)),
            Stage::TfaEzekiel => EzekielInterpreter::new(ctx, recording)
                .and_then(|ezekiel| ezekiel.interpret(recording)),
            Stage::TfaBork => {
                BorkInterpreter::new(ctx, recording).and_then(|bork| bork.interpret(recording))
            }
            Stage::TfaMoia => {
                MoiaInterpreter::new(ctx, recording).and_then(|moia| moia.interpret(recording))
            }
            Stage::TfaXarth => {
                XarthInterpreter::new(ctx, recording).and_then(|xarth| xarth.interpret(recording))
            }
            Stage::TfaOcellus => OcellusInterpreter::new(ctx, recording)
                .and_then(|ocellus| ocellus.interpret(recording)),
            _ => None,
        };
    let cooldowns = PlayerAttackInterpreter::new(warnings).interpret(recording);
    deaths.into_iter().chain(stage).chain(cooldowns).min()
}

struct NpcDeathInterpreter<'a> {
    ctx: &'a InterpretContext,
    dying: BTreeMap<RoomId, Tick>,
    last_seen: BTreeMap<RoomId, Tick>,
}

impl<'a> NpcDeathInterpreter<'a> {
    fn new(ctx: &'a InterpretContext) -> Self {
        Self {
            ctx,
            dying: BTreeMap::new(),
            last_seen: BTreeMap::new(),
        }
    }
}

impl Interpreter for NpcDeathInterpreter<'_> {
    fn decide(&mut self, recording: &Recording) {
        let ids = GENERIC_NPCS
            .iter()
            .filter(|(version, _)| version.is_none_or(|version| self.ctx.plugin_version >= version))
            .flat_map(|(_, ids)| ids.iter().copied())
            .collect::<BTreeSet<_>>();
        for (tick, state) in recording.states() {
            for (&room_id, npc) in &state.npcs {
                if !ids.contains(&npc.id) {
                    continue;
                }
                self.last_seen.insert(room_id, tick);
                if let Some(animation) =
                    npc::definition(npc.id).and_then(|definition| definition.death_animation)
                    && state
                        .raw_npcs
                        .get(&room_id)
                        .and_then(|raw| raw.animation_id)
                        == Some(animation)
                {
                    self.dying.entry(room_id).or_insert(tick);
                }
            }
        }
    }

    fn apply(self, recording: &mut Recording) -> Option<Tick> {
        let mut dying = self
            .dying
            .iter()
            .map(|(&room_id, &tick)| (tick, room_id))
            .collect::<Vec<_>>();
        dying.sort();
        let mut dying = dying.into_iter().peekable();
        let mut last_seen = self
            .last_seen
            .iter()
            .map(|(&room_id, &tick)| (tick, room_id))
            .collect::<Vec<_>>();
        last_seen.sort();
        let mut last_seen = last_seen.into_iter().peekable();
        let mut pending_deaths = Vec::new();
        let mut changed = None;

        for (tick, state) in recording.states_mut() {
            let removed = state
                .events
                .extract_if(.., |event| match event.kind {
                    EventKind::NpcDying(npc) => self.dying.contains_key(&npc),
                    EventKind::NpcDeath(death) => self.last_seen.contains_key(&death.npc),
                    _ => false,
                })
                .collect::<Vec<_>>();
            let mut added = Vec::new();
            while let Some((_, npc)) = dying.next_if(|&(dying_tick, _)| dying_tick == tick) {
                added.push(Event::recorded(
                    self.ctx.client_id,
                    EventKind::NpcDying(npc),
                ));
            }
            added.extend(
                pending_deaths
                    .drain(..)
                    .map(|death| Event::recorded(self.ctx.client_id, EventKind::NpcDeath(death))),
            );
            // Ignore any deaths added before this batch, since an earlier batch already
            // placed them.
            if tick >= self.ctx.start && removed != added {
                changed.get_or_insert(tick);
            }
            if removed.iter().any(|event| match event.kind {
                EventKind::NpcDeath(death) => self.last_seen[&death.npc] >= tick,
                _ => false,
            }) {
                changed.get_or_insert(tick);
            }
            state.events.extend(added);

            while let Some((_, room_id)) = last_seen.next_if(|&(seen_tick, _)| seen_tick == tick) {
                let npc = &state.npcs[&room_id];
                pending_deaths.push(NpcDeath {
                    position: npc.position.point,
                    npc: room_id,
                    npc_id: Some(npc.id),
                });
            }
        }

        changed
    }
}

/// An object recorded by a plugin and fed through an interpreter.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(super) struct ObjectDef(pub(super) object_update::Type, pub(super) u32);

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct RawObjects(BTreeMap<ObjectDef, BTreeSet<Point>>);

impl RawObjects {
    /// Returns the recorded points for the given object definition, if any.
    pub(super) fn get(&self, def: ObjectDef) -> Option<&BTreeSet<Point>> {
        self.0.get(&def)
    }

    pub(super) fn insert(
        &mut self,
        def: ObjectDef,
        points: impl IntoIterator<Item = Point>,
    ) -> Vec<Point> {
        let mut duplicates = Vec::new();
        for point in points {
            if !self.0.entry(def).or_default().insert(point) {
                duplicates.push(point);
            }
        }
        duplicates
    }

    pub(super) fn remove(
        &mut self,
        def: ObjectDef,
        points: impl IntoIterator<Item = Point>,
    ) -> Vec<Point> {
        let mut unknown = Vec::new();
        for point in points {
            if !self.0.get_mut(&def).is_some_and(|held| held.remove(&point)) {
                unknown.push(point);
            }
        }
        if self.0.get(&def).is_some_and(BTreeSet::is_empty) {
            self.0.remove(&def);
        }
        unknown
    }

    pub(super) fn replace(&mut self, def: ObjectDef, points: impl IntoIterator<Item = Point>) {
        let points = points.into_iter().collect::<BTreeSet<_>>();
        if points.is_empty() {
            self.0.remove(&def);
        } else {
            self.0.insert(def, points);
        }
    }
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct Vars {
    pub(super) varbits: BTreeMap<u32, i32>,
    pub(super) varps: BTreeMap<u32, i32>,
}

struct HitpointsVarbits {
    room_id: RoomId,
    current_varbit: u32,
    max_varbit: u32,
    start_value: Option<(Tick, SkillLevel)>,
    death_tick: Option<Tick>,
}

impl HitpointsVarbits {
    fn new(room_id: RoomId, current_varbit: u32, max_varbit: u32) -> Self {
        Self {
            room_id,
            current_varbit,
            max_varbit,
            start_value: None,
            death_tick: None,
        }
    }

    fn decide(&mut self, tick: Tick, state: &TickState) {
        if self.start_value.is_none() {
            self.start_value = self
                .read(&state.vars)
                .filter(|hitpoints| hitpoints.current > 0)
                .map(|hitpoints| (tick, hitpoints));
        }
        let dying = state.generic_npc(self.room_id).is_some_and(|(npc, raw)| {
            let death_animation =
                npc::definition(npc.id).and_then(|definition| definition.death_animation);
            death_animation.is_some() && raw.animation_id == death_animation
        });
        if self.start_value.is_some() && self.death_tick.is_none() && dying {
            self.death_tick = Some(tick);
        }
    }

    fn hitpoints(&self, tick: Tick, vars: &Vars) -> Option<SkillLevel> {
        let (start, hitpoints) = self.start_value?;
        if tick < start {
            return (hitpoints.current == hitpoints.base).then_some(hitpoints);
        }
        let hitpoints = self.read(vars)?;
        if self.death_tick.is_some_and(|death| tick >= death) {
            return Some(SkillLevel {
                current: 0,
                ..hitpoints
            });
        }
        Some(hitpoints)
    }

    fn read(&self, vars: &Vars) -> Option<SkillLevel> {
        let current = u16::try_from(*vars.varbits.get(&self.current_varbit)?).ok()?;
        let base = u16::try_from(*vars.varbits.get(&self.max_varbit)?).ok()?;
        Some(SkillLevel { current, base })
    }
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct RawPlayer {
    pub(super) spot_anims: Vec<u32>,
}

/// An NPC as recorded by a plugin.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct RawNpc {
    pub(super) animation_id: Option<u32>,
    pub(super) animation_start_tick: Tick,
    pub(super) target: Option<RawActor>,
    pub(super) spot_anims: Vec<u32>,
    pub(super) overheads: Vec<Overhead>,
    pub(super) orientation: Orientation,
    pub(super) overhead_text: Option<String>,
}

impl RawNpc {
    pub(super) fn animation(&self, tick: Tick) -> Option<u32> {
        self.animation_id
            .filter(|_| self.animation_start_tick == tick)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Overhead {
    pub(super) archive: u16,
    pub(super) sprite: u16,
}

impl Overhead {
    pub(crate) fn from_raw(raw: u32) -> Self {
        Self {
            archive: (raw >> 16) as u16,
            sprite: (raw & 0xffff) as u16,
        }
    }

    pub(crate) fn to_prayers(self) -> &'static [Prayer] {
        if self.archive != HEADICONS_PRAYER {
            return &[];
        }
        match self.sprite {
            0 => &[Prayer::Standard(StandardPrayer::ProtectFromMelee)],
            1 => &[Prayer::Standard(StandardPrayer::ProtectFromMissiles)],
            2 => &[Prayer::Standard(StandardPrayer::ProtectFromMagic)],
            6 => &[
                Prayer::Standard(StandardPrayer::ProtectFromMissiles),
                Prayer::Standard(StandardPrayer::ProtectFromMagic),
            ],
            7 => &[
                Prayer::Standard(StandardPrayer::ProtectFromMissiles),
                Prayer::Standard(StandardPrayer::ProtectFromMelee),
            ],
            8 => &[
                Prayer::Standard(StandardPrayer::ProtectFromMagic),
                Prayer::Standard(StandardPrayer::ProtectFromMelee),
            ],
            9 => &[
                Prayer::Standard(StandardPrayer::ProtectFromMissiles),
                Prayer::Standard(StandardPrayer::ProtectFromMagic),
                Prayer::Standard(StandardPrayer::ProtectFromMelee),
            ],
            10 => &[Prayer::Curse(AncientCurse::Wrath)],
            11 => &[Prayer::Curse(AncientCurse::SoulSplit)],
            15 => &[Prayer::Curse(AncientCurse::DeflectMelee)],
            16 => &[Prayer::Curse(AncientCurse::DeflectRanged)],
            17 => &[Prayer::Curse(AncientCurse::DeflectMagic)],
            _ => &[],
        }
    }
}

/// An `Orientation` is the direction an actor is rendered as facing, in Jagex's
/// engine units, where a full circle is 2048 discrete steps.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) struct Orientation(u16);

impl Orientation {
    const MAX: u16 = 2047;

    /// Returns the compass direction nearest to this orientation.
    pub(super) fn direction(self) -> Direction {
        const DIRECTIONS: [Direction; 8] = [
            Direction::South,
            Direction::Southwest,
            Direction::West,
            Direction::Northwest,
            Direction::North,
            Direction::Northeast,
            Direction::East,
            Direction::Southeast,
        ];
        DIRECTIONS[(usize::from((self.0 + 128) >> 8)) & 7]
    }
}

impl TryFrom<u32> for Orientation {
    type Error = InvalidOrientation;

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        u16::try_from(value)
            .ok()
            .filter(|&orientation| orientation <= Self::MAX)
            .map(Self)
            .ok_or(InvalidOrientation(value))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) struct InvalidOrientation(u32);

impl std::error::Error for InvalidOrientation {}

impl std::fmt::Display for InvalidOrientation {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "invalid orientation {}", self.0)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RawProjectile {
    pub(super) id: u32,
    pub(super) source: Option<RawActor>,
    pub(super) source_coords: Point,
    pub(super) target: Option<RawActor>,
    pub(super) target_coords: Point,
    pub(super) landing_tick: Tick,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RawSpotAnim {
    pub(super) placement: SpotAnimPlacement,
    pub(super) draw_tick: Tick,
    pub(super) end_tick: Tick,
}

impl RawSpotAnim {
    /// Returns the tile on which the spotanim is drawn, or `None` if it is
    /// drawn on an actor.
    pub(super) fn tile(&self) -> Option<Point> {
        match self.placement {
            SpotAnimPlacement::Tile(point) => Some(point),
            SpotAnimPlacement::Actor(_) => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum SpotAnimPlacement {
    Actor(RawActor),
    Tile(Point),
}

/// The set of recorded spotanims first observed by a client on a specific tick.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct RawSpotAnims(BTreeMap<u32, Vec<RawSpotAnim>>);

impl RawSpotAnims {
    /// Returns all spotanims with `id`.
    pub(super) fn get(&self, id: u32) -> &[RawSpotAnim] {
        self.0.get(&id).map_or(&[], Vec::as_slice)
    }

    /// Returns whether any anims with `ids` are present.
    pub(super) fn contains(&self, ids: impl IntoIterator<Item = u32>) -> bool {
        ids.into_iter().any(|id| self.0.contains_key(&id))
    }

    /// Returns all game tiles on which spotanims of `ids` are placed, ignoring
    /// spot anims that are rendered on actors.
    pub(super) fn tiles_of(
        &self,
        ids: impl IntoIterator<Item = u32>,
    ) -> impl Iterator<Item = Point> {
        ids.into_iter()
            .flat_map(|id| self.get(id))
            .filter_map(RawSpotAnim::tile)
    }

    /// Adds `spot_anim` to the state.
    pub(super) fn insert(&mut self, id: u32, spot_anim: RawSpotAnim) {
        let spot_anims = self.0.entry(id).or_default();
        let index =
            spot_anims.partition_point(|existing| existing.draw_tick <= spot_anim.draw_tick);
        spot_anims.insert(index, spot_anim);
    }

    /// Runs `remap` over the tick values of every stored spot anim.
    pub(super) fn remap_ticks(&mut self, mut remap: impl FnMut(Tick) -> Tick) {
        for spot_anim in self.0.values_mut().flatten() {
            spot_anim.draw_tick = remap(spot_anim.draw_tick);
            spot_anim.end_tick = remap(spot_anim.end_tick);
        }
    }
}

/// Returns each tick where `interpretation` differs from the bespoke events
/// sent by the plugin in `recording`.
// TODO(frolv): Temporary until bespoke object events are removed.
pub(super) fn compare(recording: &Recording, interpretation: &Recording) -> Vec<BuildMismatch> {
    let (objects, events): (&[ObjectKind], &[proto::event::Type]) = match recording.stage() {
        Stage::TobMaiden => (&[ObjectKind::MaidenBloodSplats], &[]),
        Stage::TobSotetseg => (&[ObjectKind::SoteMazeTiles], &[]),
        Stage::TobVerzik => (&[ObjectKind::VerzikYellows], &[]),
        stage if (Stage::ColosseumWave1..=Stage::ColosseumWave12).contains(&stage) => (
            &[
                ObjectKind::ColosseumReentryPrimaryPool,
                ObjectKind::ColosseumReentrySecondaryPool,
            ],
            &[
                proto::event::Type::ColosseumSolPools,
                proto::event::Type::ColosseumSolLasers,
                proto::event::Type::ColosseumSolDust,
            ],
        ),
        _ => return Vec::new(),
    };

    let object_values = |state: &TickState, kind: ObjectKind| -> BTreeSet<String> {
        state
            .objects
            .iter_of(kind)
            .map(|point| point.to_string())
            .collect()
    };
    let state_values = |state: &TickState, kind: proto::event::Type| -> BTreeSet<String> {
        state
            .events
            .iter()
            .filter_map(event_values)
            .filter(|(event_kind, _)| *event_kind == kind)
            .flat_map(|(_, values)| values)
            .collect()
    };

    let mut mismatches = Vec::new();
    for ((tick, bespoke_state), (_, interpreted_state)) in
        recording.states().zip(interpretation.states())
    {
        let compared_objects = objects.iter().map(|&kind| {
            (
                format!("{kind:?}"),
                object_values(bespoke_state, kind),
                object_values(interpreted_state, kind),
            )
        });
        let compared_events = events.iter().map(|&kind| {
            (
                format!("{kind:?}"),
                state_values(bespoke_state, kind),
                state_values(interpreted_state, kind),
            )
        });
        for (kind, bespoke, interpreted) in compared_objects.chain(compared_events) {
            if bespoke != interpreted {
                mismatches.push(BuildMismatch {
                    tick,
                    kind,
                    bespoke: bespoke.difference(&interpreted).cloned().collect(),
                    interpreted: interpreted.difference(&bespoke).cloned().collect(),
                });
            }
        }
    }
    mismatches
}

// TODO(frolv): Temporary until bespoke object events are removed.
fn event_values(event: &Event) -> Option<(proto::event::Type, Vec<String>)> {
    let positions =
        |points: &[Point]| -> Vec<String> { points.iter().map(Point::to_string).collect() };
    match &event.kind {
        EventKind::SolPools(points) => {
            Some((proto::event::Type::ColosseumSolPools, positions(points)))
        }
        EventKind::SolLasers(phase) => Some((
            proto::event::Type::ColosseumSolLasers,
            vec![format!("{phase:?}")],
        )),
        EventKind::SolDust(dust) => Some((
            proto::event::Type::ColosseumSolDust,
            vec![format!("{dust:?}")],
        )),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        ChallengeMode, NpcState, Players, PrayerBook, PrayerSet, Rect, Rsn, SkillLevel, Source,
        TickObjects,
    };

    #[test]
    fn npc_death_interpreter_replaces_earlier_death_on_later_state() {
        let ctx = InterpretContext {
            client_id: ClientId(2),
            plugin_version: PluginVersion::new(0, 10, 1),
            config_version: ConfigVersion::LATEST,
            start: Tick(0),
        };
        let bloat = |position: Point| TickState {
            players: Players::empty(1),
            npcs: BTreeMap::from([(
                RoomId(58490),
                NpcState {
                    source: Source::Client(ClientId(2)),
                    id: 8359,
                    position: Rect::square(position, 5),
                    hitpoints: SkillLevel {
                        current: 1500,
                        base: 1500,
                    },
                    prayers: PrayerSet::empty(PrayerBook::Normal),
                    properties: None,
                },
            )]),
            objects: TickObjects::default(),
            raw_objects: RawObjects::default(),
            raw_npcs: BTreeMap::from([(RoomId(58490), RawNpc::default())]),
            raw_players: BTreeMap::new(),
            raw_projectiles: Vec::new(),
            raw_spot_anims: RawSpotAnims::default(),
            vars: Vars::default(),
            events: Vec::new(),
        };

        let mut recording = Recording::vacant(
            Stage::TobBloat,
            ChallengeMode::TobRegular,
            vec![Rsn::try_from("WWWWWWWWWWQQ").unwrap()],
            Tick(1),
        );
        recording.set_state(Tick(0), bloat(Point(3292, 4440)));
        recording.set_state(
            Tick(1),
            TickState {
                players: Players::empty(1),
                npcs: BTreeMap::new(),
                objects: TickObjects::default(),
                raw_objects: RawObjects::default(),
                raw_npcs: BTreeMap::new(),
                raw_players: BTreeMap::new(),
                raw_projectiles: Vec::new(),
                raw_spot_anims: RawSpotAnims::default(),
                vars: Vars::default(),
                events: Vec::new(),
            },
        );

        assert_eq!(
            NpcDeathInterpreter::new(&ctx).interpret(&mut recording),
            Some(Tick(1))
        );
        assert_eq!(
            recording
                .states()
                .flat_map(|(tick, state)| state.events.iter().map(move |event| (tick, event)))
                .collect::<Vec<_>>(),
            [(
                Tick(1),
                &Event::recorded(
                    ClientId(2),
                    EventKind::NpcDeath(NpcDeath {
                        position: Point(3292, 4440),
                        npc: RoomId(58490),
                        npc_id: Some(8359),
                    })
                )
            )]
        );

        recording.extend_to(Tick(2));
        recording.set_state(Tick(2), bloat(Point(3290, 4440)));

        assert_eq!(
            NpcDeathInterpreter::new(&ctx).interpret(&mut recording),
            Some(Tick(1))
        );
        assert_eq!(
            recording
                .states()
                .flat_map(|(tick, state)| state.events.iter().map(move |event| (tick, event)))
                .collect::<Vec<_>>(),
            []
        );
    }
}
