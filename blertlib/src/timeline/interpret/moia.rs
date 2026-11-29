use std::collections::BTreeMap;

use crate::actor::{Actor, PartyIndex, Rsn};
use crate::event::{Event, EventKind, NpcAttacked};
use crate::tick::Tick;
use crate::timeline::RawActor;
use crate::{NpcAttack, Recording, SkillLevel, TickState, npc};

use super::{HitpointsVarbits, InterpretContext, Interpreter};

const HITPOINTS_VARBIT: u32 = 6099;
const MAX_HITPOINTS_VARBIT: u32 = 6100;

const PROJECTILE_ANIMATION: u32 = 14785;
const INFECTION_ANIMATION: u32 = 14786;

const RANGE_PROJECTILE: u32 = 4214;
const MAGE_PROJECTILE: u32 = 4213;
const INFECTION_PROJECTILE: u32 = 4218;

const EXPLOSION_SPOT_ANIM: u32 = 4222;

pub(super) struct MoiaInterpreter<'a> {
    ctx: &'a InterpretContext,
    varbits: HitpointsVarbits,
    attacks: BTreeMap<Tick, Vec<NpcAttacked>>,
}

impl<'a> MoiaInterpreter<'a> {
    pub(super) fn new(ctx: &'a InterpretContext, recording: &Recording) -> Option<Self> {
        let room_id = recording.states().find_map(|(_, state)| {
            state
                .npcs
                .iter()
                .find_map(|(&room_id, npc)| (npc.id == npc::id::MOIA).then_some(room_id))
        })?;

        Some(Self {
            ctx,
            varbits: HitpointsVarbits::new(room_id, HITPOINTS_VARBIT, MAX_HITPOINTS_VARBIT),
            attacks: BTreeMap::new(),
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
        if Self::has_explosion_spot_anim(state)
            && !previous_state.is_some_and(Self::has_explosion_spot_anim)
        {
            self.attacks.entry(tick).or_default().push(NpcAttacked {
                npc: room_id,
                attack: NpcAttack::TfaMoiaExplosion,
                target: None,
            });
            return;
        }

        let Some((_, raw)) = state.generic_npc(room_id) else {
            return;
        };
        let has_projectile = |id| {
            state
                .raw_projectiles
                .iter()
                .any(|projectile| projectile.id == id)
        };

        let (attack, target) = match raw.animation(tick) {
            Some(PROJECTILE_ANIMATION) if has_projectile(RANGE_PROJECTILE) => {
                (NpcAttack::TfaMoiaRange, None)
            }
            Some(PROJECTILE_ANIMATION) if has_projectile(MAGE_PROJECTILE) => {
                (NpcAttack::TfaMoiaMage, None)
            }
            Some(INFECTION_ANIMATION) => {
                let projectile = state
                    .raw_projectiles
                    .iter()
                    .find(|projectile| projectile.id == INFECTION_PROJECTILE);
                let target = match projectile.and_then(|projectile| projectile.target.as_ref()) {
                    Some(RawActor::Player(name)) => {
                        PartyIndex::resolve(party, name).map(Actor::Player)
                    }
                    _ => None,
                };
                (NpcAttack::TfaMoiaInfection, target)
            }
            _ => return,
        };
        self.attacks.entry(tick).or_default().push(NpcAttacked {
            npc: room_id,
            attack,
            target,
        });
    }

    fn has_explosion_spot_anim(state: &TickState) -> bool {
        state.npcs.iter().any(|(room_id, npc)| {
            npc.id == npc::id::UNDEAD_BINDER
                && state
                    .raw_npcs
                    .get(room_id)
                    .is_some_and(|raw| raw.spot_anims.contains(&EXPLOSION_SPOT_ANIM))
        })
    }
}

impl Interpreter for MoiaInterpreter<'_> {
    fn decide(&mut self, recording: &Recording) {
        let mut previous_state = None;
        for (tick, state) in recording.states() {
            self.varbits.decide(tick, state);
            self.decide_attacks(tick, state, previous_state, recording.party());
            previous_state = Some(state);
        }
    }

    fn apply(mut self, recording: &mut Recording) -> Option<Tick> {
        let room_id = self.varbits.room_id;
        let mut changed = None;
        let mut last_hitpoints: Option<SkillLevel> = None;
        for (tick, state) in recording.states_mut() {
            if last_hitpoints.is_some_and(|hitpoints| hitpoints.current > 0) {
                state.events.retain(|event| {
                    !matches!(&event.kind, EventKind::NpcDeath(death) if death.npc == room_id)
                });
            }

            let removed = state
                .events
                .extract_if(.., |event| {
                    matches!(&event.kind, EventKind::NpcAttack(attack) if attack.npc == room_id)
                })
                .collect::<Vec<_>>();
            let added = self
                .attacks
                .remove(&tick)
                .into_iter()
                .flatten()
                .map(|attack| Event::recorded(self.ctx.client_id, EventKind::NpcAttack(attack)))
                .collect::<Vec<_>>();
            if removed != added {
                changed.get_or_insert(tick);
            }
            state.events.extend(added);

            let Some(moia) = state.npcs.get_mut(&room_id) else {
                continue;
            };
            if let Some(hitpoints) = self.varbits.hitpoints(tick, &state.vars) {
                if moia.hitpoints != hitpoints {
                    changed.get_or_insert(tick);
                }
                moia.hitpoints = hitpoints;
            }
            last_hitpoints = Some(moia.hitpoints);
        }
        changed
    }
}
