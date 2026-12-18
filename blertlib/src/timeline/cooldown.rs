//! Attack cooldown tracking and validation for players.

use std::collections::VecDeque;

use crate::actor::{Actor, NpcProperties, OcellusP4, OcellusProperties, PartyIndex};
use crate::event::{EventKind, PlayerAttacked};
use crate::tick::{Tick, Ticks};
use crate::{CombatStyle, PlayerAttack, Stage, item, npc};

use super::TickState;

/// Tracks the cooldowns of players in a party.
pub struct PlayerCooldowns {
    stage: Stage,
    players: Vec<PlayerCooldown>,
}

#[derive(Clone)]
struct PlayerCooldown {
    off_cooldown_tick: Tick,
    recent_attacks: VecDeque<(Tick, PlayerAttacked)>,
    buffs: Vec<Buff>,
}

impl PlayerCooldown {
    const RECENT_ATTACKS: usize = 4;
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Buff {
    VoidRift,
    Censer(CombatStyle, Tick),
    OcellusP4(OcellusP4),
}

impl Buff {
    const CENSER_BUFF_DURATION: Ticks = Ticks(10);
    const CENSER_BUFFED_COOLDOWN: Ticks = Ticks(4);
    const OCELLUS_P4_BUFFED_COOLDOWN: Ticks = Ticks(2);

    fn attack_checks_cooldown(self, _attack: PlayerAttack) -> bool {
        match self {
            Self::VoidRift => false,
            Self::Censer(..) | Self::OcellusP4(_) => true,
        }
    }

    /// Attempts to apply the effects of this buff onto an attack performed by a
    /// player, returning `true` if the buff has been consumed.
    fn apply(self, tick: Tick, attack: &PlayerAttacked, cooldown: &mut Ticks) -> bool {
        match self {
            Self::VoidRift => true,
            Self::Censer(style, start) => {
                let is_expired = tick - start >= Self::CENSER_BUFF_DURATION;
                let is_buffed_attack = attack.attack.style() == Some(style);
                if is_buffed_attack && !is_expired {
                    *cooldown = (*cooldown).min(Self::CENSER_BUFFED_COOLDOWN);
                }
                is_expired || is_buffed_attack
            }
            Self::OcellusP4(p4) => {
                let is_expired = !p4.attacks_ignore_cooldown(tick);
                let is_buffed_attack =
                    p4.attacks_ignore_cooldown(tick + Self::OCELLUS_P4_BUFFED_COOLDOWN);
                if is_buffed_attack {
                    *cooldown = (*cooldown).min(Self::OCELLUS_P4_BUFFED_COOLDOWN);
                }
                is_expired
            }
        }
    }
}

impl PlayerCooldowns {
    /// Creates a new `PlayerCooldowns` for a party of `size`.
    #[must_use]
    pub fn new(stage: Stage, party_size: usize) -> Self {
        Self {
            stage,
            players: vec![
                PlayerCooldown {
                    off_cooldown_tick: Tick(0),
                    recent_attacks: VecDeque::with_capacity(PlayerCooldown::RECENT_ATTACKS),
                    buffs: Vec::new(),
                };
                party_size
            ],
        }
    }

    /// Observes the state of the world on the given tick.
    /// Must be called before processing any attacks for the tick.
    pub fn observe(&mut self, tick: Tick, state: &TickState) {
        if self.stage == Stage::TfaOcellus {
            self.observe_ocellus(tick, state);
        }
    }

    fn observe_ocellus(&mut self, tick: Tick, state: &TickState) {
        for event in &state.events {
            match event.kind {
                EventKind::NpcDying(room_id) => {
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
                            player.buffs.push(Buff::VoidRift);
                        }
                    }
                }
                EventKind::OcellusCenser(censer) => {
                    let Some(style) = censer.style() else {
                        continue;
                    };
                    for player in &mut self.players {
                        player.buffs.push(Buff::Censer(style, tick));
                    }
                }
                _ => {}
            }
        }

        let p4_cycle = state.npcs.values().find_map(|npc| match &npc.properties {
            Some(NpcProperties::Ocellus(OcellusProperties::P4(p4_cycle))) => Some(*p4_cycle),
            _ => None,
        });
        if let Some(p4_cycle) = p4_cycle
            && p4_cycle.attacks_ignore_cooldown(tick)
        {
            let buff = Buff::OcellusP4(p4_cycle);
            for player in &mut self.players {
                if !player.buffs.contains(&buff) {
                    player.buffs.push(buff);
                }
            }
        }
    }

    /// Returns `true` if `attack` can be performed on the given tick.
    #[must_use]
    pub fn can_attack(&self, tick: Tick, state: &TickState, attack: &PlayerAttacked) -> bool {
        let player = &self.players[attack.player.as_usize()];
        if tick >= player.off_cooldown_tick
            || player
                .buffs
                .iter()
                .any(|buff| !buff.attack_checks_cooldown(attack.attack))
        {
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
        player
            .buffs
            .retain(|buff| !buff.apply(tick, attack, &mut cooldown));

        if let Some(Actor::Npc(room_id)) = attack.target
            && let Some(target) = state.npcs.get(&room_id)
            && !target.attack_applies_cooldown(attack.attack)
        {
            return;
        }

        player.off_cooldown_tick = tick + cooldown;
    }

    /// Returns the tick on which `player` will be off cooldown.
    #[must_use]
    pub fn off_cooldown_tick(&self, player: PartyIndex) -> Tick {
        self.players[player.as_usize()].off_cooldown_tick
    }
}
