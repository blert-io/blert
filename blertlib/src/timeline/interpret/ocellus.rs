use std::collections::BTreeSet;

use crate::actor::{Actor, NpcProperties, NpcState, OcellusP4, OcellusProperties, PartyIndex, Rsn};
use crate::event::{
    Event, EventKind, NpcAttacked, OcellusCenser, OcellusPhase, OcellusQuadrant, OcellusVine,
};
use crate::proto::event::object_update;
use crate::tick::{Tick, Ticks};
use crate::timeline::{ConfigVersion, RawActor, Recording, TickState};
use crate::{Coords, Direction, NpcAttack, ObjectKind, Point, Rect, RoomId, Source, npc};

use super::{
    HitpointsVarbits, InterpretContext, Interpreter, ObjectDef, RawNpc, RawSpotAnim,
    SpotAnimPlacement,
};

/// Config version that added most of Ocellus' core information.
const MECHANICS_V1_CONFIG_VERSION: ConfigVersion = ConfigVersion(8);
/// Config version that filled in a couple missing mechanics like censer spot anims.
const MECHANICS_V2_CONFIG_VERSION: ConfigVersion = ConfigVersion(11);
/// Config version that fills in P3 and P4 spot anims.
const MECHANICS_V3_CONFIG_VERSION: ConfigVersion = ConfigVersion(12);

// here be constants. Do yourself a favor and jump ahead to "end constants".

const HITPOINTS_VARBIT: u32 = 6099;
const MAX_HITPOINTS_VARBIT: u32 = 6100;
const CHARGE_VARBIT: u32 = 16570;

const P1_SLAM_ANIMATION: u32 = 14811;
const P1_UNLEASH_ANIMATION: u32 = 14810;

const P1_MAGE_PROJECTILE: u32 = 4229;
const P1_RANGE_PROJECTILE: u32 = 4232;

const P1_MAGE_SPOT_ANIM: u32 = 4228;
const P1_RANGE_SPOT_ANIM: u32 = 4231;

const P1_VINE_SPOT_ANIMS: [(u32, u32, Direction); 8] = [
    (4236, 4241, Direction::South),
    (4237, 4243, Direction::West),
    (4238, 4245, Direction::North),
    (4239, 4247, Direction::East),
    (4248, 4253, Direction::Southwest),
    (4249, 4255, Direction::Northwest),
    (4250, 4257, Direction::Northeast),
    (4251, 4259, Direction::Southeast),
];
const P1_SLAM_SPOT_ANIMS: [u32; 4] = [4262, 4263, 4264, 4265];

const P2_POOL_SPOT_ANIM: u32 = 4270;
const P2_TELEPORT_SPOT_ANIM: u32 = 4271;

const P3_MELEE_ANIMATION: u32 = 14842;
const P3_SLASH_ANIMATION: u32 = 14846;
const P3_MAGE_ANIMATION: u32 = 14851;
const P3_UNTETHER_ANIMATION: u32 = 14857;
const P3_UNTETHER_OUT_ANIMATION: u32 = 14861;
const P3_PARRY_ANIMATION: u32 = 14869;
const P3_INSOLENCE_LINE: &str = "Insolence...";

const P3_VOID_SPOT_ANIM: u32 = 4302;
const P3_PARRY_IN_SPOT_ANIM: u32 = 4325;
const P3_PARRY_SPOT_ANIM: u32 = 4326;
const P3_PARRY_OUT_SPOT_ANIM: u32 = 4327;
const P3_SLASH_SPOT_ANIM: u32 = 4335;
const P3_INSOLENCE_SPOT_ANIM: u32 = 4336;
const P3_PARRY_DEBRIS_SPOT_ANIM: u32 = 4346;
const P3_PARRY_SPOT_ANIM_DELAYS: [(u32, Ticks); 3] = [
    (P3_PARRY_IN_SPOT_ANIM, Ticks(1)),
    (P3_PARRY_SPOT_ANIM, Ticks(2)),
    (P3_PARRY_OUT_SPOT_ANIM, Ticks(2)),
];

const P4_ATTACK_ANIMATION: u32 = 14844;

const P4_MELEE_SPOT_ANIM: u32 = 4328;
const P4_MAGE_SPOT_ANIM: u32 = 4329;
const P4_RANGE_SPOT_ANIM: u32 = 4330;

const CENSER_SPOT_ANIMS: [(u32, OcellusCenser); 4] = [
    (4341, OcellusCenser::Zarosian),
    (4342, OcellusCenser::Bandosian),
    (4343, OcellusCenser::Saradomin),
    (4344, OcellusCenser::Armadylean),
];

const P1_END_ANIMATION: u32 = 14814;
const P1_END_LINE: &str = "You... will disappear...";
const P1_END_HP_THRESHOLD: u16 = 9;
const P2_END_ANIMATION: u32 = 14878;
const P3_QUADRANT_END_ANIMATION: u32 = 14859;
const P3_QUADRANT_TRANSITION_ANIMATIONS: [u32; 3] = [P3_QUADRANT_END_ANIMATION, 14860, 14862];

const ORANGE_PORTAL_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62684);
const PURPLE_PORTAL_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62685);
const BANDOSIAN_CENSER_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62693);
const BANDOSIAN_CENSER_INACTIVE_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62694);
const ARMADYLEAN_CENSER_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62695);
const ARMADYLEAN_CENSER_INACTIVE_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62696);
const ZAROSIAN_CENSER_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62697);
const ZAROSIAN_CENSER_INACTIVE_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62698);
const SARADOMIN_CENSER_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62699);
const SARADOMIN_CENSER_INACTIVE_OBJECT: ObjectDef = ObjectDef(object_update::Type::Game, 62700);
const VOID_OBJECT: ObjectDef = ObjectDef(object_update::Type::Ground, 62701);
const DEBRIS_OBJECT: ObjectDef = ObjectDef(object_update::Type::Ground, 62702);
const CRACKS_OBJECTS: [ObjectDef; 3] = [
    ObjectDef(object_update::Type::Ground, 62703),
    ObjectDef(object_update::Type::Ground, 62704),
    ObjectDef(object_update::Type::Ground, 62705),
];

const OBJECTS: [(ObjectKind, &[ObjectDef]); 11] = [
    (
        ObjectKind::OcellusBandosianCenser,
        &[BANDOSIAN_CENSER_OBJECT],
    ),
    (
        ObjectKind::OcellusBandosianCenserInactive,
        &[BANDOSIAN_CENSER_INACTIVE_OBJECT],
    ),
    (
        ObjectKind::OcellusArmadyleanCenser,
        &[ARMADYLEAN_CENSER_OBJECT],
    ),
    (
        ObjectKind::OcellusArmadyleanCenserInactive,
        &[ARMADYLEAN_CENSER_INACTIVE_OBJECT],
    ),
    (ObjectKind::OcellusZarosianCenser, &[ZAROSIAN_CENSER_OBJECT]),
    (
        ObjectKind::OcellusZarosianCenserInactive,
        &[ZAROSIAN_CENSER_INACTIVE_OBJECT],
    ),
    (
        ObjectKind::OcellusSaradominCenser,
        &[SARADOMIN_CENSER_OBJECT],
    ),
    (
        ObjectKind::OcellusSaradominCenserInactive,
        &[SARADOMIN_CENSER_INACTIVE_OBJECT],
    ),
    (ObjectKind::OcellusVoid, &[VOID_OBJECT]),
    (ObjectKind::OcellusDebris, &[DEBRIS_OBJECT]),
    (ObjectKind::OcellusCrack, &CRACKS_OBJECTS),
];

const CENSER_OBJECTS: [(ObjectDef, ObjectDef, OcellusCenser); 4] = [
    (
        BANDOSIAN_CENSER_INACTIVE_OBJECT,
        BANDOSIAN_CENSER_OBJECT,
        OcellusCenser::Bandosian,
    ),
    (
        ARMADYLEAN_CENSER_INACTIVE_OBJECT,
        ARMADYLEAN_CENSER_OBJECT,
        OcellusCenser::Armadylean,
    ),
    (
        ZAROSIAN_CENSER_INACTIVE_OBJECT,
        ZAROSIAN_CENSER_OBJECT,
        OcellusCenser::Zarosian,
    ),
    (
        SARADOMIN_CENSER_INACTIVE_OBJECT,
        SARADOMIN_CENSER_OBJECT,
        OcellusCenser::Saradomin,
    ),
];

const ARENA_CENTER: Point = Point(4127, 5673);
const PORTALS_PER_ARM: u8 = 6;

const P1_END_TICKS_BEFORE_TRANSITION: Ticks = Ticks(3);
const P2_PORTAL_LAUNCH_DELAY: Ticks = Ticks(4);
const P2_PORTALS_FINAL_ROUND_LAUNCH_DELAY: Ticks = Ticks(9);
const P2_TO_P3_TRANSITION_TICKS: Ticks = Ticks(8);
const P3_QUADRANT_TRANSITION_TICKS: Ticks = Ticks(17);
const P3_UNTETHER_FIRST_POOL_DELAY: Ticks = Ticks(6);
const P3_UNTETHER_POOL_DELAY: Ticks = Ticks(4);
const P3_UNTETHER_POOL_INTERVAL: Ticks = Ticks(4);
const P3_UNTETHER_POOL_ROUNDS: u8 = 4;
const P4_SETUP_TICKS: Ticks = Ticks(3);
const CENSER_DEACTIVATION_TICKS: Ticks = Ticks(2);

// Spotanims that render the star floor during P4, one per quadrant of the room.
const P4_RANGED_START_ANIMS: [u32; 4] = [4349, 4355, 4361, 4367];
const P4_MELEE_START_ANIMS: [u32; 4] = [4352, 4358, 4364, 4370];

// end constants

impl OcellusProperties {
    fn initial(phase: OcellusPhase, tick: Tick) -> Option<Self> {
        match phase {
            OcellusPhase::P1 => Some(Self::P1 { charge: None }),
            OcellusPhase::P2 => Some(Self::P2),
            OcellusPhase::P3QuadrantStart(quadrant) => Some(Self::P3(quadrant)),
            OcellusPhase::P4 => Some(Self::P4(OcellusP4::Ranged(tick + P4_SETUP_TICKS))),
            OcellusPhase::P1End | OcellusPhase::P2End | OcellusPhase::P3QuadrantEnd(_) => None,
        }
    }
}

enum Decision {
    Event(EventKind),
    Properties(OcellusProperties),
    Objects(ObjectKind, Vec<Point>),
}

#[derive(Default)]
struct Signals {
    first_phase: Option<OcellusPhase>,
    p1_end_line_tick: Option<Tick>,
    p1_end_animation_tick: Option<Tick>,
    p2_start_tick: Option<Tick>,
    p2_quadrant_changes: Vec<Tick>,
    p2_end_animation_tick: Option<Tick>,
    p3_npc_first_tick: Option<Tick>,
    p3_quadrants: Vec<P3Quadrant>,
    p4_cycle: Vec<OcellusP4>,
}

struct P3Quadrant {
    start_tick: Tick,
    end_tick: Option<Tick>,
    quadrant: Option<OcellusQuadrant>,
}

struct P1Vine {
    point: Point,
    end_spot_anim: u32,
    start_tick: Tick,
}

fn quadrant_of(position: Point) -> Option<Direction> {
    if position.distance(ARENA_CENTER) <= 1 {
        return None;
    }
    let north = position.1 > ARENA_CENTER.1;
    let east = position.0 > ARENA_CENTER.0;
    Some(match (north, east) {
        (true, true) => Direction::Northeast,
        (true, false) => Direction::Northwest,
        (false, true) => Direction::Southeast,
        (false, false) => Direction::Southwest,
    })
}

fn portal_index(point: Point) -> Option<u8> {
    let distance = if point.1 == ARENA_CENTER.1 {
        point.0.abs_diff(ARENA_CENTER.0)
    } else {
        point.1.abs_diff(ARENA_CENTER.1)
    };
    u8::try_from(distance.saturating_sub(1) / 2).ok()
}

/// Returns whether P2 portals launched projectiles on tick `state`.
fn portals_fired(state: &TickState, previous: Option<&TickState>) -> bool {
    // Invisible "lane" NPCs spawn to fire projectiles from portals.
    let has_lane = |s: &TickState| s.npcs.values().any(|npc| npc.id == npc::id::OCELLUS_LANE);
    has_lane(state) && !previous.is_some_and(has_lane)
}

/// Returns the position, in portal indices, of the safe portals in a P2 round,
/// by scanning for portal objects.
/// Returns `None` for the last (post-teleport) round.
fn safe_area_from_objects(state: &TickState, quadrant: Direction) -> Option<Coords> {
    let east = matches!(quadrant, Direction::Northeast | Direction::Southeast);
    let north = matches!(quadrant, Direction::Northeast | Direction::Northwest);
    let orange_portals = state.raw_objects.get(ORANGE_PORTAL_OBJECT)?;
    let horizontal_portal = orange_portals
        .iter()
        .find(|point| point.1 == ARENA_CENTER.1 && (point.0 > ARENA_CENTER.0) == east)?;
    let vertical_portal = orange_portals
        .iter()
        .find(|point| point.0 == ARENA_CENTER.0 && (point.1 > ARENA_CENTER.1) == north)?;
    Some(Coords(
        portal_index(*horizontal_portal)?,
        portal_index(*vertical_portal)?,
    ))
}

/// Returns the position, in portal indices, of the safe portals in a P2 round,
/// by scanning for "Lane" NPCs.
/// Returns `None` for the last (post-teleport) round.
fn safe_area_from_lanes(state: &TickState) -> Option<Coords> {
    let mut horizontal_lane_indices = BTreeSet::new();
    let mut vertical_lane_indices = BTreeSet::new();
    for npc in state.npcs.values() {
        if npc.id != npc::id::OCELLUS_LANE {
            continue;
        }
        let point = npc.position.point;
        let lane_indices = if point.1 == ARENA_CENTER.1 {
            &mut horizontal_lane_indices
        } else {
            &mut vertical_lane_indices
        };
        lane_indices.extend(portal_index(point));
    }

    let safe_x = (0..PORTALS_PER_ARM).find(|index| !horizontal_lane_indices.contains(index));
    let safe_y = (0..PORTALS_PER_ARM).find(|index| !vertical_lane_indices.contains(index));
    safe_x.zip(safe_y).map(|(x, y)| Coords(x, y))
}

/// Returns the current P3 quadrant by counting void pools.
fn quadrant_from_voids(state: &TickState, ocellus_quadrant: Direction) -> OcellusQuadrant {
    // Void pools spawn near the start of each quadrant and are mirrored in all
    // four. Once a quadrant is destroyed, its pools disappear, so counting the
    // number of remaining quadrants with pools gives the current number.
    let void_quadrants = state
        .raw_objects
        .get(VOID_OBJECT)
        .into_iter()
        .flatten()
        .filter_map(|&point| quadrant_of(point))
        .collect::<BTreeSet<_>>();
    let other_void_quadrants = void_quadrants
        .iter()
        .filter(|&&quadrant| quadrant != ocellus_quadrant)
        .count();

    if void_quadrants.is_empty() {
        return OcellusQuadrant::First;
    }
    match other_void_quadrants {
        0 => OcellusQuadrant::Fourth,
        1 => OcellusQuadrant::Third,
        2 => OcellusQuadrant::Second,
        _ => OcellusQuadrant::First,
    }
}

fn is_p2(state: &TickState) -> bool {
    state
        .npcs
        .values()
        .any(|npc| npc.id == npc::id::OCELLUS_BLADE_HITBOX)
}

fn phase_on_tick(
    ctx: &InterpretContext,
    state: &TickState,
    ocellus: &NpcState,
    ocellus_raw: &RawNpc,
    ocellus_vars: &HitpointsVarbits,
) -> Option<OcellusPhase> {
    if is_p2(state) {
        return Some(OcellusPhase::P2);
    }

    if !npc::is_ocellus(ocellus.id) {
        return None;
    }

    // Ocellus changes to P2 form a few ticks before P2 proper begins, and to
    // P3 form before jumping to the first quadrant. Count both of these as
    // their previous phases.
    if ocellus.id == npc::id::OCELLUS_P1 || ocellus.id == npc::id::OCELLUS_P2 {
        return Some(OcellusPhase::P1);
    }
    let Some(ocellus_quadrant) = quadrant_of(ocellus.position.center()) else {
        return Some(OcellusPhase::P2);
    };

    let quadrant = quadrant_on_tick(ctx, state, ocellus_quadrant, ocellus_raw, ocellus_vars)?;
    if quadrant == OcellusQuadrant::Fourth {
        Some(OcellusPhase::P4)
    } else {
        Some(OcellusPhase::P3QuadrantStart(quadrant))
    }
}

fn quadrant_on_tick(
    ctx: &InterpretContext,
    state: &TickState,
    ocellus_quadrant: Direction,
    ocellus_raw: &RawNpc,
    ocellus_vars: &HitpointsVarbits,
) -> Option<OcellusQuadrant> {
    if ctx.config_version >= MECHANICS_V1_CONFIG_VERSION {
        return Some(quadrant_from_voids(state, ocellus_quadrant));
    }

    // If Ocellus is transitioning to a new quadrant, the current one has
    // just finished with its HP around the threshold to begin the next one.
    // Otherwise, assume the current quadrant based on HP quarter.
    let hitpoints = ocellus_vars.read(&state.vars)?;
    Some(
        match (is_transitioning(ocellus_raw), hitpoints.percentage()) {
            (true, percentage) if percentage > 55.0 => OcellusQuadrant::First,
            (true, percentage) if percentage > 30.0 => OcellusQuadrant::Second,
            (true, _) => OcellusQuadrant::Third,
            (false, percentage) if percentage > 75.0 => OcellusQuadrant::First,
            (false, percentage) if percentage > 50.0 => OcellusQuadrant::Second,
            (false, percentage) if percentage > 25.0 => OcellusQuadrant::Third,
            (false, _) => OcellusQuadrant::Fourth,
        },
    )
}

fn is_transitioning(ocellus_raw: &RawNpc) -> bool {
    ocellus_raw
        .animation_id
        .is_some_and(|id| P3_QUADRANT_TRANSITION_ANIMATIONS.contains(&id))
}

struct ParryState {
    expected_hits: u8,
    current_hits: u8,
    latest_hit: Option<Tick>,
}

impl ParryState {
    fn hits_in_quadrant(quadrant: OcellusQuadrant) -> u8 {
        match quadrant {
            OcellusQuadrant::First => 2,
            OcellusQuadrant::Second => 3,
            OcellusQuadrant::Third => 4,
            OcellusQuadrant::Fourth => 0,
        }
    }

    fn quadrant(&self) -> OcellusQuadrant {
        match self.expected_hits {
            2 => OcellusQuadrant::First,
            3 => OcellusQuadrant::Second,
            4 => OcellusQuadrant::Third,
            _ => OcellusQuadrant::Fourth,
        }
    }
}

enum P3MultiAttack {
    Parry(ParryState),
    Insolence,
    Untether { pool_rounds: u8 },
}

struct P1State {
    vines: Vec<P1Vine>,
    charge: Option<u8>,
}

struct P3State {
    quadrant: OcellusQuadrant,
    active_attack: Option<(Tick, P3MultiAttack)>,
}

enum PhaseState {
    P1(P1State),
    P2,
    P3(P3State),
    P4,
}

impl PhaseState {
    fn initial(phase: OcellusPhase) -> Self {
        match phase {
            OcellusPhase::P1 | OcellusPhase::P1End => Self::P1(P1State {
                vines: Vec::new(),
                charge: None,
            }),
            OcellusPhase::P2 | OcellusPhase::P2End => Self::P2,
            OcellusPhase::P3QuadrantStart(quadrant) | OcellusPhase::P3QuadrantEnd(quadrant) => {
                Self::P3(P3State {
                    quadrant,
                    active_attack: None,
                })
            }
            OcellusPhase::P4 => Self::P4,
        }
    }

    fn enter(self, phase: OcellusPhase) -> Self {
        match phase {
            OcellusPhase::P1End | OcellusPhase::P2End | OcellusPhase::P3QuadrantEnd(_) => self,
            OcellusPhase::P1
            | OcellusPhase::P2
            | OcellusPhase::P3QuadrantStart(_)
            | OcellusPhase::P4 => Self::initial(phase),
        }
    }
}

pub(super) struct OcellusInterpreter<'a> {
    ctx: &'a InterpretContext,
    varbits: HitpointsVarbits,
    room_id: RoomId,
    decisions: Vec<(Tick, Decision)>,
    used_censers: BTreeSet<OcellusCenser>,
}

impl<'a> OcellusInterpreter<'a> {
    pub(super) fn new(ctx: &'a InterpretContext, recording: &Recording) -> Option<Self> {
        let room_id = recording.states().find_map(|(_, state)| {
            state
                .npcs
                .iter()
                .find_map(|(id, npc)| npc::is_ocellus(npc.id).then_some(*id))
        })?;

        Some(Self {
            ctx,
            varbits: HitpointsVarbits::new(room_id, HITPOINTS_VARBIT, MAX_HITPOINTS_VARBIT),
            room_id,
            decisions: Vec::new(),
            used_censers: BTreeSet::new(),
        })
    }

    fn collect_signals(&self, recording: &Recording) -> Signals {
        let mut signals = Signals::default();
        let mut first_phase_from_p2_form = false;
        let mut previous_quadrant = None;
        let mut marker_room_id = None;

        for (tick, state) in recording.states() {
            if signals.p2_start_tick.is_none() && is_p2(state) {
                signals.p2_start_tick = Some(tick);
            }

            if portals_fired(state, recording.get_state(tick.pred()))
                && safe_area_from_lanes(state).is_none()
            {
                signals.p2_quadrant_changes.push(tick);
            }

            Self::collect_p4_cycle(&mut signals, &mut marker_room_id, tick, state);

            let Some((ocellus, raw)) = state.generic_npc(self.room_id) else {
                continue;
            };
            let animation = raw.animation(tick);

            if signals.first_phase.is_none() {
                signals.first_phase = phase_on_tick(self.ctx, state, ocellus, raw, &self.varbits);
                first_phase_from_p2_form = ocellus.id == npc::id::OCELLUS_P2 && !is_p2(state);
            }

            match ocellus.id {
                npc::id::OCELLUS_P1 => {
                    let has_p1_end_line = raw.overhead_text.as_deref() == Some(P1_END_LINE);
                    let within_threshold = self
                        .varbits
                        .read(&state.vars)
                        .is_some_and(|hitpoints| hitpoints.current <= P1_END_HP_THRESHOLD);
                    if signals.p1_end_line_tick.is_none() && has_p1_end_line && within_threshold {
                        signals.p1_end_line_tick = Some(tick);
                    }

                    if signals.p1_end_animation_tick.is_none()
                        && animation == Some(P1_END_ANIMATION)
                    {
                        signals.p1_end_animation_tick = Some(tick);
                    }
                }
                npc::id::OCELLUS_P2 if animation == Some(P2_END_ANIMATION) => {
                    signals.p2_end_animation_tick.get_or_insert(tick);
                }
                npc::id::OCELLUS_P3 => {
                    signals.p3_npc_first_tick.get_or_insert(tick);

                    if let Some(quadrant) = quadrant_of(ocellus.position.center()) {
                        if previous_quadrant != Some(quadrant) {
                            signals.p3_quadrants.push(P3Quadrant {
                                start_tick: tick,
                                end_tick: None,
                                quadrant: None,
                            });
                        }
                        previous_quadrant = Some(quadrant);

                        if let Some(current) = signals.p3_quadrants.last_mut() {
                            if current.end_tick.is_none()
                                && animation == Some(P3_QUADRANT_END_ANIMATION)
                            {
                                current.end_tick = Some(tick);
                            }
                            if current.quadrant.is_none() && is_transitioning(raw) {
                                current.quadrant =
                                    quadrant_on_tick(self.ctx, state, quadrant, raw, &self.varbits);
                            }
                        }
                    }
                }
                _ => {}
            }
        }

        // The state of the room looks identical at both right before the start
        // and the end of P2. Retroactively correct the phase if no other signs
        // of P2 were found.
        if first_phase_from_p2_form
            && signals.p3_npc_first_tick.is_some_and(|p3_tick| {
                signals
                    .p2_start_tick
                    .is_none_or(|p2_tick| p3_tick < p2_tick)
            })
        {
            signals.first_phase = Some(OcellusPhase::P2);
        }

        signals
    }

    fn collect_p4_cycle(
        signals: &mut Signals,
        marker_room_id: &mut Option<RoomId>,
        tick: Tick,
        state: &TickState,
    ) {
        *marker_room_id = marker_room_id.or_else(|| {
            state
                .npcs
                .iter()
                .find_map(|(&id, npc)| (npc.id == npc::id::OCELLUS_ENRAGE_MARKER).then_some(id))
        });
        let Some(marker) = marker_room_id.and_then(|room_id| state.raw_npcs.get(&room_id)) else {
            return;
        };
        let p4 = marker.spot_anims.iter().find_map(|anim| {
            if P4_RANGED_START_ANIMS.contains(anim) {
                Some(OcellusP4::Ranged(tick))
            } else if P4_MELEE_START_ANIMS.contains(anim) {
                Some(OcellusP4::Melee(tick))
            } else {
                None
            }
        });

        // An occasional artifact at the end of the fight plays the
        // existing spotanim a second time on the last tick. Ignore it.
        let is_duplicate = signals.p4_cycle.last().is_some_and(
            |&(OcellusP4::Ranged(start) | OcellusP4::Melee(start))| start == tick.pred(),
        );
        if !is_duplicate {
            signals.p4_cycle.extend(p4);
        }
    }

    fn push_attack(&mut self, tick: Tick, attack: NpcAttack, target: Option<Actor>) {
        self.decisions.push((
            tick,
            Decision::Event(EventKind::NpcAttack(NpcAttacked {
                npc: self.room_id,
                attack,
                target,
            })),
        ));
    }

    fn decide_phases(&self, recording: &Recording, signals: &Signals) -> Vec<(Tick, OcellusPhase)> {
        let Some(first_phase) = signals.first_phase else {
            return Vec::new();
        };
        let mut phases = vec![(Tick(0), first_phase)];

        if first_phase == OcellusPhase::P1 {
            // If the P1 end text is not observed directly, fall back to the
            // tick at a fixed offset prior to the transition animation starting.
            let fallback_end_tick = signals.p1_end_animation_tick.map(|animation_tick| {
                let mut end_tick = animation_tick - P1_END_TICKS_BEFORE_TRANSITION;

                // Ocellus teleports to the center of the arena when P1 ends if
                // not already there, which takes 4 extra ticks.
                let at_arena_center = recording
                    .get_state(end_tick - Ticks(1))
                    .and_then(|state| state.npcs.get(&self.room_id))
                    .is_some_and(|ocellus| ocellus.position == Rect::around(ARENA_CENTER, 1));
                if !at_arena_center {
                    end_tick -= Ticks(4);
                }
                end_tick
            });
            let p1_end_tick = signals.p1_end_line_tick.or(fallback_end_tick);
            if let Some(tick) = p1_end_tick
                && tick > Tick(0)
            {
                phases.push((tick, OcellusPhase::P1End));
            }

            if let Some(tick) = signals.p2_start_tick {
                phases.push((tick, OcellusPhase::P2));
            }
        }

        let p2_end_tick = signals.p2_end_animation_tick.or_else(|| {
            signals
                .p3_npc_first_tick
                .map(|tick| tick - P2_TO_P3_TRANSITION_TICKS)
        });
        if let Some(tick) = p2_end_tick
            && tick > Tick(0)
        {
            phases.push((tick, OcellusPhase::P2End));
        }

        let mut expected_quadrant = match first_phase {
            OcellusPhase::P3QuadrantStart(quadrant) => quadrant,
            OcellusPhase::P4 => OcellusQuadrant::Fourth,
            _ => OcellusQuadrant::First,
        };
        let mut p3_quadrants = signals.p3_quadrants.iter().peekable();
        while let Some(p3_quadrant) = p3_quadrants.next() {
            let quadrant = p3_quadrant.quadrant.unwrap_or(expected_quadrant);
            let start_tick = p3_quadrant.start_tick;

            if quadrant == OcellusQuadrant::Fourth {
                if start_tick > Tick(0) {
                    phases.push((start_tick.succ(), OcellusPhase::P4));
                }
                break;
            }

            if start_tick > Tick(0) {
                phases.push((start_tick, OcellusPhase::P3QuadrantStart(quadrant)));
            }

            let end_tick = p3_quadrant.end_tick.or_else(|| {
                p3_quadrants.peek().map(|next_p3_quadrant| {
                    next_p3_quadrant.start_tick - P3_QUADRANT_TRANSITION_TICKS
                })
            });
            if let Some(tick) = end_tick
                && tick > Tick(0)
            {
                phases.push((tick, OcellusPhase::P3QuadrantEnd(quadrant)));
            }

            expected_quadrant = match quadrant {
                OcellusQuadrant::First => OcellusQuadrant::Second,
                OcellusQuadrant::Second => OcellusQuadrant::Third,
                OcellusQuadrant::Third | OcellusQuadrant::Fourth => OcellusQuadrant::Fourth,
            };
        }

        phases
    }

    fn decide_p1(
        &mut self,
        p1_state: &mut P1State,
        tick: Tick,
        state: &TickState,
        previous: Option<&TickState>,
        p1_end_tick: Option<Tick>,
    ) {
        let charge = state
            .vars
            .varbits
            .get(&CHARGE_VARBIT)
            .and_then(|&charge| u8::try_from(charge).ok());
        if charge != p1_state.charge {
            p1_state.charge = charge;
            self.decisions
                .push((tick, Decision::Properties(OcellusProperties::P1 { charge })));
        }

        for &(start_spot_anim, end_spot_anim, direction) in &P1_VINE_SPOT_ANIMS {
            for spot_anim in state.raw_spot_anims.get(start_spot_anim) {
                if let Some(point) = spot_anim.tile() {
                    self.decisions.push((
                        spot_anim.draw_tick,
                        Decision::Event(EventKind::OcellusVine(OcellusVine { point, direction })),
                    ));
                    p1_state.vines.push(P1Vine {
                        point,
                        end_spot_anim,
                        start_tick: spot_anim.draw_tick,
                    });
                }
            }
        }

        p1_state.vines.retain(|vine| {
            let end_spot_anim =
                state
                    .raw_spot_anims
                    .get(vine.end_spot_anim)
                    .iter()
                    .find(|spot_anim| {
                        spot_anim.tile() == Some(vine.point)
                            && spot_anim.draw_tick > vine.start_tick
                    });
            let Some(end_spot_anim) = end_spot_anim else {
                return true;
            };
            self.push_attack(end_spot_anim.draw_tick, NpcAttack::TfaOcellusP1Vine, None);
            false
        });

        let Some((_, raw)) = state.generic_npc(self.room_id) else {
            return;
        };

        if state.raw_spot_anims.contains(P1_SLAM_SPOT_ANIMS) {
            self.push_attack(tick, NpcAttack::TfaOcellusP1Slam, None);
        }

        match raw.animation(tick) {
            Some(P1_SLAM_ANIMATION) => {
                if self.ctx.config_version < MECHANICS_V1_CONFIG_VERSION
                    && p1_end_tick.is_none_or(|end_tick| tick.succ() < end_tick)
                {
                    self.push_attack(tick.succ(), NpcAttack::TfaOcellusP1Slam, None);
                }
                return;
            }
            Some(P1_UNLEASH_ANIMATION) => {
                self.push_attack(tick, NpcAttack::TfaOcellusP1Unleash, None);
                return;
            }
            _ => {}
        }

        let auto = if self.ctx.config_version >= MECHANICS_V1_CONFIG_VERSION {
            state
                .raw_projectiles
                .iter()
                .find_map(|projectile| match projectile.id {
                    P1_MAGE_PROJECTILE => Some(NpcAttack::TfaOcellusP1Mage),
                    P1_RANGE_PROJECTILE => Some(NpcAttack::TfaOcellusP1Range),
                    _ => None,
                })
        } else {
            let prev_spot_anims = previous
                .and_then(|previous| previous.generic_npc(self.room_id))
                .map_or(&[][..], |(_, prev)| prev.spot_anims.as_slice());
            if raw.spot_anims.contains(&P1_MAGE_SPOT_ANIM)
                && !prev_spot_anims.contains(&P1_MAGE_SPOT_ANIM)
            {
                Some(NpcAttack::TfaOcellusP1Mage)
            } else if raw.spot_anims.contains(&P1_RANGE_SPOT_ANIM)
                && !prev_spot_anims.contains(&P1_RANGE_SPOT_ANIM)
            {
                Some(NpcAttack::TfaOcellusP1Range)
            } else {
                None
            }
        };

        if let Some(attack) = auto {
            self.push_attack(tick, attack, None);
        }
    }

    fn decide_p2(
        &mut self,
        tick: Tick,
        state: &TickState,
        previous: Option<&TickState>,
        signals: &Signals,
        last_tick: Tick,
    ) {
        for pools in state
            .raw_spot_anims
            .get(P2_POOL_SPOT_ANIM)
            .chunk_by(|a, b| a.draw_tick == b.draw_tick)
        {
            let pool = &pools[0];
            let points = pools
                .iter()
                .filter_map(RawSpotAnim::tile)
                .collect::<Vec<_>>();
            for pool_tick in pool.draw_tick.0..pool.end_tick.0 {
                self.decisions.push((
                    Tick(pool_tick),
                    Decision::Objects(ObjectKind::OcellusPool, points.clone()),
                ));
            }
        }

        for teleports in state
            .raw_spot_anims
            .get(P2_TELEPORT_SPOT_ANIM)
            .chunk_by(|a, b| a.draw_tick == b.draw_tick)
        {
            let teleport = &teleports[0];
            let points = teleports
                .iter()
                .filter_map(RawSpotAnim::tile)
                .collect::<Vec<_>>();
            let end_tick = signals
                .p2_quadrant_changes
                .iter()
                .copied()
                .find(|&change_tick| change_tick > teleport.draw_tick)
                .unwrap_or(last_tick);
            for teleport_tick in teleport.draw_tick.through(end_tick) {
                self.decisions.push((
                    teleport_tick,
                    Decision::Objects(ObjectKind::OcellusTeleport, points.clone()),
                ));
            }
        }

        let portals_fired = portals_fired(state, previous);
        if portals_fired {
            self.push_attack(tick, NpcAttack::TfaOcellusP2Portals, None);
        }

        if self.ctx.config_version >= MECHANICS_V1_CONFIG_VERSION {
            let portals = state.raw_objects.get(PURPLE_PORTAL_OBJECT);
            let previous_portals =
                previous.and_then(|previous| previous.raw_objects.get(PURPLE_PORTAL_OBJECT));
            if portals.is_some_and(|portals| !portals.is_empty()) && portals != previous_portals {
                let players_quadrant = state
                    .players
                    .iter()
                    .find_map(|(_, player)| quadrant_of(player.position));
                if let Some(quadrant) = players_quadrant {
                    self.decisions.push((
                        tick,
                        Decision::Event(EventKind::OcellusPortals {
                            safe_area: safe_area_from_objects(state, quadrant),
                        }),
                    ));
                }
            }
        } else if portals_fired {
            // On earlier config versions, the portal objects themselves are not
            // recorded, so the location of the safe portals has to be determined
            // retroactively from when they fire projectiles.
            let safe_area = safe_area_from_lanes(state);
            let launch_delay = if safe_area.is_some() {
                P2_PORTAL_LAUNCH_DELAY
            } else {
                P2_PORTALS_FINAL_ROUND_LAUNCH_DELAY
            };
            self.decisions.push((
                tick - launch_delay,
                Decision::Event(EventKind::OcellusPortals { safe_area }),
            ));
        }
    }

    fn decide_p3(
        &mut self,
        p3_state: &mut P3State,
        tick: Tick,
        state: &TickState,
        previous: Option<&TickState>,
        party: &[Rsn],
    ) {
        let mut void_targets = state
            .raw_spot_anims
            .get(P3_VOID_SPOT_ANIM)
            .iter()
            .filter_map(|spot_anim| match &spot_anim.placement {
                SpotAnimPlacement::Actor(RawActor::Player(name)) => {
                    PartyIndex::resolve(party, name)
                }
                SpotAnimPlacement::Actor(RawActor::Npc(_)) | SpotAnimPlacement::Tile(_) => None,
            })
            .collect::<Vec<_>>();
        if !void_targets.is_empty() {
            void_targets.sort_unstable();
            self.decisions
                .push((tick, Decision::Event(EventKind::OcellusVoids(void_targets))));
        }

        self.decide_p3_slash(tick, state);

        let Some((_, raw)) = state.generic_npc(self.room_id) else {
            return;
        };
        let previous_raw = previous
            .and_then(|previous| previous.generic_npc(self.room_id))
            .map(|(_, previous_raw)| previous_raw);

        if raw.overhead_text.as_deref() == Some(P3_INSOLENCE_LINE)
            && !matches!(p3_state.active_attack, Some((_, P3MultiAttack::Insolence)))
        {
            p3_state.active_attack = Some((tick, P3MultiAttack::Insolence));
        }

        let resolve_target = |raw: &RawNpc| match &raw.target {
            Some(RawActor::Player(name)) => PartyIndex::resolve(party, name).map(Actor::Player),
            _ => None,
        };

        match raw.animation(tick) {
            Some(P3_MELEE_ANIMATION) => {
                self.push_attack(tick, NpcAttack::TfaOcellusP3Melee, resolve_target(raw));
                p3_state.active_attack = None;
            }
            Some(P3_MAGE_ANIMATION) => {
                self.push_attack(tick, NpcAttack::TfaOcellusP3Mage, resolve_target(raw));
                p3_state.active_attack = None;
            }
            Some(P3_SLASH_ANIMATION) => {
                // The damage tick for the slash is the one after its animation.
                self.push_attack(
                    tick.succ(),
                    NpcAttack::TfaOcellusP3Slash,
                    previous_raw.and_then(resolve_target),
                );
                p3_state.active_attack = None;
            }
            Some(P3_PARRY_ANIMATION) => {
                p3_state.active_attack = Some((
                    tick,
                    P3MultiAttack::Parry(ParryState {
                        expected_hits: ParryState::hits_in_quadrant(p3_state.quadrant),
                        current_hits: 0,
                        latest_hit: None,
                    }),
                ));
            }
            Some(P3_UNTETHER_ANIMATION) => {
                self.push_attack(tick, NpcAttack::TfaOcellusP3Untether, None);
                p3_state.active_attack = Some((tick, P3MultiAttack::Untether { pool_rounds: 0 }));
            }
            Some(P3_UNTETHER_OUT_ANIMATION) => {
                self.push_attack(tick, NpcAttack::TfaOcellusP3UntetherOut, None);
                self.push_attack(tick.succ(), NpcAttack::TfaOcellusP3UntetherUnder, None);
                p3_state.active_attack = None;
            }
            _ => {}
        }

        if let Some((start, active_attack)) = &mut p3_state.active_attack {
            match active_attack {
                P3MultiAttack::Parry(parry_state) => {
                    self.decide_parry(parry_state, tick, state, raw, previous_raw);
                    if parry_state.current_hits == parry_state.expected_hits {
                        p3_state.active_attack = None;
                    }
                }
                P3MultiAttack::Insolence => {
                    if raw.target.is_some() {
                        p3_state.active_attack = None;
                    }
                }
                P3MultiAttack::Untether { pool_rounds } => {
                    self.decide_untether(pool_rounds, *start, tick, state);
                }
            }
        }
    }

    fn decide_p4(&mut self, tick: Tick, state: &TickState) {
        let Some((_, raw)) = state.generic_npc(self.room_id) else {
            return;
        };
        if raw.animation(tick) != Some(P4_ATTACK_ANIMATION) {
            return;
        }

        let attack = raw
            .spot_anims
            .iter()
            .find_map(|&spot_anim| match spot_anim {
                P4_MAGE_SPOT_ANIM => Some(NpcAttack::TfaOcellusP4Mage),
                P4_RANGE_SPOT_ANIM => Some(NpcAttack::TfaOcellusP4Range),
                P4_MELEE_SPOT_ANIM => Some(NpcAttack::TfaOcellusP4Melee),
                _ => None,
            });
        if let Some(attack) = attack {
            self.push_attack(tick, attack, None);
        }
    }

    fn decide_p3_slash(&mut self, tick: Tick, state: &TickState) {
        if state.raw_spot_anims.contains([P3_INSOLENCE_SPOT_ANIM]) {
            self.push_attack(tick, NpcAttack::TfaOcellusP3Insolence, None);
            let tiles = state
                .raw_spot_anims
                .tiles_of([P3_INSOLENCE_SPOT_ANIM])
                .collect();
            self.decisions.push((
                tick,
                Decision::Event(EventKind::OcellusSlash {
                    tiles,
                    insolence: true,
                }),
            ));
            return;
        }

        if state.raw_spot_anims.contains([P3_SLASH_SPOT_ANIM]) {
            let tiles = state
                .raw_spot_anims
                .tiles_of([P3_SLASH_SPOT_ANIM])
                .collect();
            self.decisions.push((
                tick,
                Decision::Event(EventKind::OcellusSlash {
                    tiles,
                    insolence: false,
                }),
            ));
        }
    }

    fn decide_parry(
        &mut self,
        parry_state: &mut ParryState,
        tick: Tick,
        state: &TickState,
        raw: &RawNpc,
        previous_raw: Option<&RawNpc>,
    ) {
        let config_version = self.ctx.config_version;
        let mut push_hit = |parry_state: &mut ParryState, hit_tick: Tick| {
            if parry_state.latest_hit == Some(hit_tick) {
                return;
            }
            parry_state.current_hits += 1;
            parry_state.latest_hit = Some(hit_tick);
            self.push_attack(hit_tick, NpcAttack::TfaOcellusP3Parry, None);
        };

        if config_version >= MECHANICS_V3_CONFIG_VERSION {
            for (spot_anim_id, hit_delay) in P3_PARRY_SPOT_ANIM_DELAYS {
                if state.raw_spot_anims.contains([spot_anim_id]) {
                    push_hit(parry_state, tick + hit_delay);
                }
            }
            return;
        }

        for (spot_anim_id, hit_delay) in P3_PARRY_SPOT_ANIM_DELAYS {
            let appeared = raw.spot_anims.contains(&spot_anim_id)
                && !previous_raw
                    .is_some_and(|previous_raw| previous_raw.spot_anims.contains(&spot_anim_id));
            if appeared {
                push_hit(parry_state, tick + hit_delay);
            }
        }

        // The second parry in a set of 3 plays the same spot anim as the first.
        // On config versions that don't send them through spot anim events,
        // this cannot be identified directly, so use the debris it drops instead.
        // If the debris isn't recorded, fall back to the 3t attack speed.
        if parry_state.quadrant() == OcellusQuadrant::Third {
            if state.raw_spot_anims.contains([P3_PARRY_DEBRIS_SPOT_ANIM]) {
                push_hit(parry_state, tick + Ticks(2));
            }

            if parry_state.current_hits == 2 && parry_state.latest_hit == Some(tick - Ticks(3)) {
                push_hit(parry_state, tick);
            }
        }
    }

    fn decide_untether(
        &mut self,
        pool_rounds: &mut u8,
        start: Tick,
        tick: Tick,
        state: &TickState,
    ) {
        if self.ctx.config_version < MECHANICS_V1_CONFIG_VERSION {
            while *pool_rounds < P3_UNTETHER_POOL_ROUNDS {
                let pool_draw_tick = start
                    + P3_UNTETHER_FIRST_POOL_DELAY
                    + P3_UNTETHER_POOL_INTERVAL * u32::from(*pool_rounds);
                if pool_draw_tick > tick {
                    break;
                }
                *pool_rounds += 1;
                self.push_attack(
                    pool_draw_tick + P3_UNTETHER_POOL_DELAY,
                    NpcAttack::TfaOcellusP3UntetherPool,
                    None,
                );
            }
            return;
        }

        for pools in state
            .raw_spot_anims
            .get(P2_POOL_SPOT_ANIM)
            .chunk_by(|a, b| a.draw_tick == b.draw_tick)
        {
            if *pool_rounds == P3_UNTETHER_POOL_ROUNDS {
                return;
            }
            *pool_rounds += 1;
            let pool = &pools[0];
            let points = pools
                .iter()
                .filter_map(RawSpotAnim::tile)
                .collect::<Vec<_>>();
            for pool_tick in pool.draw_tick.0..pool.end_tick.0 {
                self.decisions.push((
                    Tick(pool_tick),
                    Decision::Objects(ObjectKind::OcellusPool, points.clone()),
                ));
            }
            self.push_attack(
                pool.draw_tick + P3_UNTETHER_POOL_DELAY,
                NpcAttack::TfaOcellusP3UntetherPool,
                None,
            );
        }
    }

    fn decide_censers(&mut self, tick: Tick, state: &TickState, previous: Option<&TickState>) {
        for (glow, censer) in CENSER_SPOT_ANIMS {
            if self.used_censers.contains(&censer) {
                continue;
            }

            let glow_tick = if self.ctx.config_version >= MECHANICS_V2_CONFIG_VERSION {
                state.raw_spot_anims.contains([glow]).then_some(tick)
            } else {
                state
                    .raw_players
                    .values()
                    .any(|player| player.spot_anims.contains(&glow))
                    .then_some(tick)
            };
            if let Some(glow_tick) = glow_tick {
                self.used_censers.insert(censer);
                self.decisions
                    .push((glow_tick, Decision::Event(EventKind::OcellusCenser(censer))));
            }
        }

        for (inactive, active, censer) in CENSER_OBJECTS {
            if self.used_censers.contains(&censer) {
                continue;
            }

            let was_active =
                previous.is_some_and(|previous| previous.raw_objects.get(active).is_some());
            let is_inactive = state.raw_objects.get(inactive).is_some();
            if was_active && is_inactive {
                self.used_censers.insert(censer);
                self.decisions.push((
                    tick - CENSER_DEACTIVATION_TICKS,
                    Decision::Event(EventKind::OcellusCenser(censer)),
                ));
            }
        }
    }
}

impl Interpreter for OcellusInterpreter<'_> {
    fn decide(&mut self, recording: &Recording) {
        for (tick, state) in recording.states() {
            self.varbits.decide(tick, state);
        }

        let signals = self.collect_signals(recording);

        let phases = self.decide_phases(recording, &signals);
        let p1_end_tick = phases
            .iter()
            .find_map(|&(start, phase)| (phase == OcellusPhase::P1End).then_some(start));
        let mut phases = phases.into_iter().peekable();
        let Some(&(_, first_phase)) = phases.peek() else {
            return;
        };

        let mut phase_state = PhaseState::initial(first_phase);
        for (tick, state) in recording.states() {
            while let Some((start, phase)) = phases.next_if(|&(start, _)| start <= tick) {
                self.decisions
                    .push((start, Decision::Event(EventKind::OcellusPhase(phase))));
                phase_state = phase_state.enter(phase);
            }

            let previous = recording.get_state(tick.pred());
            match &mut phase_state {
                PhaseState::P1(p1_state) => {
                    self.decide_p1(p1_state, tick, state, previous, p1_end_tick);
                }
                PhaseState::P2 => {
                    self.decide_p2(tick, state, previous, &signals, recording.last_tick());
                }
                PhaseState::P3(p3_state) => {
                    self.decide_p3(p3_state, tick, state, previous, recording.party());
                }
                PhaseState::P4 => {
                    self.decide_p4(tick, state);
                }
            }
            self.decide_censers(tick, state, previous);
        }

        for p4 in signals.p4_cycle {
            let (OcellusP4::Ranged(tick) | OcellusP4::Melee(tick)) = p4;
            self.decisions
                .push((tick, Decision::Properties(OcellusProperties::P4(p4))));
        }

        self.decisions.sort_by_key(|&(tick, _)| tick);
    }

    fn apply(self, recording: &mut Recording) -> Option<Tick> {
        let mut decisions = self.decisions.into_iter().peekable();
        let mut properties = None;
        let mut changed = None;

        for (tick, state) in recording.states_mut() {
            state.objects.clear(ObjectKind::OcellusTeleport);
            state.objects.clear(ObjectKind::OcellusPool);

            let mut added = Vec::new();
            while let Some((decision_tick, decision)) =
                decisions.next_if(|&(decided, _)| decided <= tick)
            {
                match decision {
                    Decision::Event(kind) => {
                        if let EventKind::OcellusPhase(phase) = kind
                            && let Some(initial_properties) =
                                OcellusProperties::initial(phase, decision_tick)
                        {
                            properties = Some(NpcProperties::Ocellus(initial_properties));
                        }
                        added.push(Event::recorded(self.ctx.client_id, kind));
                    }
                    Decision::Properties(decided) => {
                        properties = Some(NpcProperties::Ocellus(decided));
                    }
                    Decision::Objects(kind, points) => {
                        if decision_tick == tick {
                            state
                                .objects
                                .insert(kind, Source::Client(self.ctx.client_id), points);
                        }
                    }
                }
            }

            let removed = state
                .events
                .extract_if(.., |event| match &event.kind {
                    EventKind::OcellusPhase(_)
                    | EventKind::OcellusVine(_)
                    | EventKind::OcellusCenser(_)
                    | EventKind::OcellusPortals { .. }
                    | EventKind::OcellusSlash { .. }
                    | EventKind::OcellusVoids(_) => true,
                    EventKind::NpcAttack(attack) => attack.npc == self.room_id,
                    _ => false,
                })
                .collect::<Vec<_>>();
            if removed != added {
                changed.get_or_insert(tick);
            }
            state.events.extend(added);

            for &(kind, defs) in &OBJECTS {
                state.objects.clear(kind);
                for &def in defs {
                    if let Some(points) = state.raw_objects.get(def) {
                        state.objects.insert(
                            kind,
                            Source::Client(self.ctx.client_id),
                            points.iter().copied(),
                        );
                    }
                }
            }

            let Some(ocellus) = state.npcs.get_mut(&self.room_id) else {
                continue;
            };
            if ocellus.properties != properties {
                changed.get_or_insert(tick);
                ocellus.properties.clone_from(&properties);
            }
            if let Some(hitpoints) = self.varbits.hitpoints(tick, &state.vars)
                && ocellus.hitpoints != hitpoints
            {
                changed.get_or_insert(tick);
                ocellus.hitpoints = hitpoints;
            }
        }
        changed
    }
}
