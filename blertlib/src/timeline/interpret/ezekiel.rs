use std::collections::{BTreeMap, BTreeSet};

use crate::actor::{Actor, PartyIndex, Rsn};
use crate::event::{Event, EventKind, EzekielLightning, NpcAttacked};
use crate::tick::{Tick, Ticks};
use crate::timeline::{ConfigVersion, RawActor};
use crate::{NpcAttack, ObjectKind, Point, Recording, Source, TickState, npc};

use super::{HitpointsVarbits, InterpretContext, Interpreter, SPOT_ANIMS_PLUGIN_VERSION};

const HITPOINTS_VARBIT: u32 = 6099;
const MAX_HITPOINTS_VARBIT: u32 = 6100;

const MELEE_ANIMATION: u32 = 14685;
const MAGE_ANIMATION: u32 = 14686;
const BLAST_ANIMATION: u32 = 14687;
const WEAKENED_ANIMATION: u32 = 14691;

const DUST_SPOT_ANIM: u32 = 4394;
const MAGE_SPOT_ANIM: u32 = 4167;

const BLAST_FIRST_HIT_DELAY: Ticks = Ticks(3);
const BLAST_SECOND_HIT_DELAY: Ticks = Ticks(5);

const STAR_EXPLOSION_SPAWN_SPOT_ANIM: u32 = 4170;
const STAR_EXPLOSION_MARKER_SPOT_ANIM: u32 = 4171;
const STAR_EXPLOSION_SPOT_ANIM: u32 = 4172;
const STAR_EXPLOSION_CONFIG_VERSION: ConfigVersion = ConfigVersion(8);

const STRIKE_WARNING_SPOT_ANIMS: [(u32, NpcAttack); 3] = [
    (4182, NpcAttack::TfaEzekielStrikeMiddle),
    (4190, NpcAttack::TfaEzekielStrikeLeft),
    (4194, NpcAttack::TfaEzekielStrikeRight),
];
const STRIKE_DELAY: Ticks = Ticks(4);

pub(super) struct EzekielInterpreter<'a> {
    ctx: &'a InterpretContext,
    varbits: HitpointsVarbits,
    strikes: BTreeMap<Tick, NpcAttack>,
    events: BTreeMap<Tick, Vec<EventKind>>,
    blast_tiles: BTreeMap<Tick, Vec<Point>>,
}

impl<'a> EzekielInterpreter<'a> {
    pub(super) fn new(ctx: &'a InterpretContext, recording: &Recording) -> Option<Self> {
        let room_id = recording.states().find_map(|(_, state)| {
            state
                .npcs
                .iter()
                .find_map(|(&room_id, npc)| (npc.id == npc::id::EZEKIEL).then_some(room_id))
        })?;

        Some(Self {
            ctx,
            varbits: HitpointsVarbits::new(room_id, HITPOINTS_VARBIT, MAX_HITPOINTS_VARBIT),
            strikes: BTreeMap::new(),
            events: BTreeMap::new(),
            blast_tiles: BTreeMap::new(),
        })
    }

    fn decide_attacks(
        &mut self,
        tick: Tick,
        state: &TickState,
        previous_state: Option<&TickState>,
        party: &[Rsn],
    ) {
        let room_id = self.varbits.room_id;
        let Some((_, raw)) = state.generic_npc(room_id) else {
            return;
        };

        let mut push_attack = |tick, attack, target| {
            self.events
                .entry(tick)
                .or_default()
                .push(EventKind::NpcAttack(NpcAttacked {
                    npc: room_id,
                    attack,
                    target,
                }));
        };
        let resolve_target = |target: Option<&RawActor>| match target {
            Some(RawActor::Player(name)) => PartyIndex::resolve(party, name).map(Actor::Player),
            _ => None,
        };
        let target = resolve_target(raw.target.as_ref());

        let records_star_explosions = self.ctx.plugin_version >= SPOT_ANIMS_PLUGIN_VERSION
            && self.ctx.config_version >= STAR_EXPLOSION_CONFIG_VERSION;

        match raw.animation(tick) {
            Some(MELEE_ANIMATION) => push_attack(tick, NpcAttack::TfaEzekielMelee, target),
            Some(MAGE_ANIMATION) => push_attack(tick, NpcAttack::TfaEzekielMage, target),
            Some(BLAST_ANIMATION) if !records_star_explosions => {
                push_attack(
                    tick + BLAST_FIRST_HIT_DELAY,
                    NpcAttack::TfaEzekielBlast,
                    None,
                );
                push_attack(
                    tick + BLAST_SECOND_HIT_DELAY,
                    NpcAttack::TfaEzekielBlast,
                    None,
                );
            }
            Some(WEAKENED_ANIMATION) => {
                let previous_raw =
                    previous_state.and_then(|previous_state| previous_state.raw_npcs.get(&room_id));
                let target = previous_raw
                    .and_then(|previous_raw| resolve_target(previous_raw.target.as_ref()));
                let dust_appeared = !state.raw_spot_anims.get(DUST_SPOT_ANIM).is_empty();
                let mage_appeared = raw.spot_anims.contains(&MAGE_SPOT_ANIM)
                    && previous_raw.is_some_and(|previous_raw| {
                        !previous_raw.spot_anims.contains(&MAGE_SPOT_ANIM)
                    });
                if dust_appeared {
                    push_attack(tick, NpcAttack::TfaEzekielMelee, target);
                } else if mage_appeared {
                    push_attack(tick, NpcAttack::TfaEzekielMage, target);
                }
            }
            _ => {}
        }

        let explosion_marker = state.raw_spot_anims.get(STAR_EXPLOSION_MARKER_SPOT_ANIM);
        if let Some(marker) = explosion_marker.first() {
            push_attack(marker.draw_tick, NpcAttack::TfaEzekielBlast, None);
        }
        let explosion = state.raw_spot_anims.get(STAR_EXPLOSION_SPOT_ANIM);
        if let Some(explosion) = explosion.first() {
            push_attack(
                explosion.draw_tick + Ticks(1),
                NpcAttack::TfaEzekielBlast,
                None,
            );
        }

        let sword_launched = state.npcs.iter().any(|(room_id, sword)| {
            sword.id == npc::id::EZEKIEL_ANIMATED_SWORD
                && previous_state
                    .and_then(|previous_state| previous_state.npcs.get(room_id))
                    .is_some_and(|previous_sword| {
                        previous_sword.position.point != sword.position.point
                    })
        });
        if sword_launched {
            push_attack(tick, NpcAttack::TfaEzekielSword, None);
        }

        if let Some(strike) = self.strikes.remove(&tick)
            && self
                .varbits
                .hitpoints(tick, &state.vars)
                .is_none_or(|hitpoints| hitpoints.current > 0)
        {
            push_attack(tick, strike, None);
        }
    }

    fn decide_lightning(&mut self, tick: Tick, state: &TickState) {
        let warning_ticks = STRIKE_WARNING_SPOT_ANIMS
            .iter()
            .flat_map(|&(id, _)| state.raw_spot_anims.get(id))
            .map(|warning| warning.draw_tick)
            .collect::<BTreeSet<_>>();
        let mut strikes = Vec::new();
        for warning_tick in warning_ticks {
            let mut missing = STRIKE_WARNING_SPOT_ANIMS.iter().filter(|&&(id, _)| {
                state
                    .raw_spot_anims
                    .get(id)
                    .iter()
                    .all(|warning| warning.draw_tick != warning_tick)
            });
            if let (Some(&(_, strike)), None) = (missing.next(), missing.next()) {
                self.strikes.insert(warning_tick + STRIKE_DELAY, strike);
                strikes.push(strike);
            }
        }

        let lightning = match strikes[..] {
            [
                NpcAttack::TfaEzekielStrikeLeft,
                NpcAttack::TfaEzekielStrikeMiddle,
                NpcAttack::TfaEzekielStrikeRight,
            ] => EzekielLightning::LeftMiddleRight,
            [
                NpcAttack::TfaEzekielStrikeMiddle,
                NpcAttack::TfaEzekielStrikeLeft,
                NpcAttack::TfaEzekielStrikeRight,
            ] => EzekielLightning::MiddleLeftRight,
            [
                NpcAttack::TfaEzekielStrikeMiddle,
                NpcAttack::TfaEzekielStrikeRight,
                NpcAttack::TfaEzekielStrikeLeft,
            ] => EzekielLightning::MiddleRightLeft,
            [
                NpcAttack::TfaEzekielStrikeRight,
                NpcAttack::TfaEzekielStrikeMiddle,
                NpcAttack::TfaEzekielStrikeLeft,
            ] => EzekielLightning::RightMiddleLeft,
            _ => return,
        };
        self.events
            .entry(tick)
            .or_default()
            .push(EventKind::EzekielLightning(lightning));
    }
}

impl Interpreter for EzekielInterpreter<'_> {
    fn decide(&mut self, recording: &Recording) {
        for (tick, state) in recording.states() {
            let previous_state = recording.get_state(tick.pred());
            self.varbits.decide(tick, state);
            self.decide_lightning(tick, state);
            self.decide_attacks(tick, state, previous_state, recording.party());

            let star_explosions = [
                STAR_EXPLOSION_SPAWN_SPOT_ANIM,
                STAR_EXPLOSION_MARKER_SPOT_ANIM,
                STAR_EXPLOSION_SPOT_ANIM,
            ]
            .into_iter()
            .flat_map(|id| state.raw_spot_anims.get(id));
            for star_explosion in star_explosions {
                let Some(point) = star_explosion.tile() else {
                    continue;
                };
                for blast_tick in star_explosion.draw_tick.0..star_explosion.end_tick.0 {
                    self.blast_tiles
                        .entry(Tick(blast_tick))
                        .or_default()
                        .push(point);
                }
            }
        }
    }

    fn apply(mut self, recording: &mut Recording) -> Option<Tick> {
        let room_id = self.varbits.room_id;
        let mut changed = None;
        for (tick, state) in recording.states_mut() {
            let removed = state
                .events
                .extract_if(.., |event| match &event.kind {
                    EventKind::NpcAttack(attack) => attack.npc == room_id,
                    EventKind::EzekielLightning(_) => true,
                    _ => false,
                })
                .collect::<Vec<_>>();
            let added = self
                .events
                .remove(&tick)
                .into_iter()
                .flatten()
                .map(|kind| Event::recorded(self.ctx.client_id, kind))
                .collect::<Vec<_>>();
            if removed != added {
                changed.get_or_insert(tick);
            }
            state.events.extend(added);

            state.objects.clear(ObjectKind::EzekielBlast);
            state.objects.insert(
                ObjectKind::EzekielBlast,
                Source::Client(self.ctx.client_id),
                self.blast_tiles.remove(&tick).into_iter().flatten(),
            );

            state.objects.clear(ObjectKind::EzekielDust);
            state.objects.insert(
                ObjectKind::EzekielDust,
                Source::Client(self.ctx.client_id),
                state.raw_spot_anims.tiles_of([DUST_SPOT_ANIM]),
            );

            let Some(ezekiel) = state.npcs.get_mut(&room_id) else {
                continue;
            };
            if let Some(hitpoints) = self.varbits.hitpoints(tick, &state.vars) {
                if ezekiel.hitpoints != hitpoints {
                    changed.get_or_insert(tick);
                }
                ezekiel.hitpoints = hitpoints;
            }
        }
        changed
    }
}
