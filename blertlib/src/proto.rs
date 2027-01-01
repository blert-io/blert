//! Generated proto bindings.

// Disable lints for generated code.
#![allow(
    clippy::deprecated_attributes_without_since,
    clippy::doc_markdown,
    clippy::must_use_candidate,
    clippy::too_many_lines
)]

include!(concat!(env!("OUT_DIR"), "/blert.rs"));

mod definitions {
    // Distinct attacks routinely share a cooldown.
    #![allow(clippy::match_same_arms)]
    include!(concat!(env!("OUT_DIR"), "/attack_definitions.rs"));
    include!(concat!(env!("OUT_DIR"), "/spell_definitions.rs"));
}

impl From<crate::Point> for Coords {
    fn from(p: crate::Point) -> Coords {
        Coords {
            x: i32::from(p.0),
            y: i32::from(p.1),
        }
    }
}

impl TryFrom<Coords> for crate::Point {
    type Error = std::num::TryFromIntError;

    fn try_from(c: Coords) -> Result<crate::Point, Self::Error> {
        Ok(crate::Point(u16::try_from(c.x)?, u16::try_from(c.y)?))
    }
}

impl From<crate::Coords> for Coords {
    fn from(c: crate::Coords) -> Coords {
        Coords {
            x: i32::from(c.0),
            y: i32::from(c.1),
        }
    }
}

impl TryFrom<Coords> for crate::Coords {
    type Error = std::num::TryFromIntError;

    fn try_from(c: Coords) -> Result<crate::Coords, Self::Error> {
        Ok(crate::Coords(u8::try_from(c.x)?, u8::try_from(c.y)?))
    }
}

impl PlayerAttack {
    pub fn cooldown(self) -> crate::Ticks {
        // Every constructible `PlayerAttack` has a defined cooldown.
        crate::Ticks(definitions::cooldown(self as i32).unwrap_or(0))
    }

    /// Returns the attack's combat style.
    pub fn style(self) -> Option<crate::CombatStyle> {
        definitions::style(self as i32)
    }

    pub fn has_class(self, class: crate::AttackClass) -> bool {
        definitions::classes(self as i32).contains(&class)
    }
}

impl PlayerSpell {
    /// Returns whether the spell is cast on a target.
    pub fn is_targeted(self) -> bool {
        definitions::is_targeted(self as i32)
    }

    pub fn stall_ticks(self) -> Option<crate::Ticks> {
        definitions::stall_ticks(self as i32).map(crate::Ticks)
    }
}

impl event::tfa_ocellus_censer::Censer {
    pub const ALL: [Self; 4] = [
        Self::Bandosian,
        Self::Armadylean,
        Self::Zarosian,
        Self::Saradomin,
    ];

    pub fn object_kind(self) -> crate::ObjectKind {
        match self {
            Self::Bandosian => crate::ObjectKind::OcellusBandosianCenser,
            Self::Armadylean => crate::ObjectKind::OcellusArmadyleanCenser,
            Self::Zarosian => crate::ObjectKind::OcellusZarosianCenser,
            Self::Saradomin => crate::ObjectKind::OcellusSaradominCenser,
        }
    }

    pub fn inactive_object_kind(self) -> crate::ObjectKind {
        match self {
            Self::Bandosian => crate::ObjectKind::OcellusBandosianCenserInactive,
            Self::Armadylean => crate::ObjectKind::OcellusArmadyleanCenserInactive,
            Self::Zarosian => crate::ObjectKind::OcellusZarosianCenserInactive,
            Self::Saradomin => crate::ObjectKind::OcellusSaradominCenserInactive,
        }
    }

    pub fn style(self) -> Option<crate::CombatStyle> {
        match self {
            Self::Bandosian => Some(crate::CombatStyle::Melee),
            Self::Armadylean => Some(crate::CombatStyle::Ranged),
            Self::Zarosian | Self::Saradomin => None,
        }
    }
}

impl TryFrom<crate::Slot> for event::player::EquipmentSlot {
    type Error = prost::UnknownEnumValue;

    fn try_from(value: crate::Slot) -> Result<Self, Self::Error> {
        Self::try_from(i32::from(value.0))
    }
}

impl From<event::attack_style::Style> for crate::CombatStyle {
    fn from(style: event::attack_style::Style) -> Self {
        match style {
            event::attack_style::Style::Melee => Self::Melee,
            event::attack_style::Style::Range => Self::Ranged,
            event::attack_style::Style::Mage => Self::Magic,
        }
    }
}

impl From<event::npc::nylo::Style> for crate::CombatStyle {
    fn from(style: event::npc::nylo::Style) -> Self {
        match style {
            event::npc::nylo::Style::Melee => Self::Melee,
            event::npc::nylo::Style::Range => Self::Ranged,
            event::npc::nylo::Style::Mage => Self::Magic,
        }
    }
}

impl From<crate::CombatStyle> for event::attack_style::Style {
    fn from(style: crate::CombatStyle) -> Self {
        match style {
            crate::CombatStyle::Melee => Self::Melee,
            crate::CombatStyle::Ranged => Self::Range,
            crate::CombatStyle::Magic => Self::Mage,
        }
    }
}

impl From<crate::CombatStyle> for event::npc::nylo::Style {
    fn from(style: crate::CombatStyle) -> Self {
        match style {
            crate::CombatStyle::Melee => Self::Melee,
            crate::CombatStyle::Ranged => Self::Range,
            crate::CombatStyle::Magic => Self::Mage,
        }
    }
}

impl From<crate::Direction> for event::tfa_ocellus_vine::Direction {
    fn from(direction: crate::Direction) -> Self {
        match direction {
            crate::Direction::North => Self::North,
            crate::Direction::Northeast => Self::Northeast,
            crate::Direction::East => Self::East,
            crate::Direction::Southeast => Self::Southeast,
            crate::Direction::South => Self::South,
            crate::Direction::Southwest => Self::Southwest,
            crate::Direction::West => Self::West,
            crate::Direction::Northwest => Self::Northwest,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stage_deserializes_from_proto_number() {
        assert_eq!(
            serde_json::from_str::<Stage>("15").unwrap(),
            Stage::TobVerzik
        );
        assert!(serde_json::from_str::<Stage>("9").is_err());
    }
}
