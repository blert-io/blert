use crate::proto::event::object_update;
use crate::tick::Tick;
use crate::world::SOTETSEG_OVERWORLD_MAZE;
use crate::{ObjectKind, Recording, Source};

use super::{InterpretContext, Interpreter, ObjectDef};

const MAZE_TILE: ObjectDef = ObjectDef(object_update::Type::Ground, 33035);

pub(super) struct SotetsegInterpreter<'a> {
    ctx: &'a InterpretContext,
}

impl<'a> SotetsegInterpreter<'a> {
    pub(super) fn new(ctx: &'a InterpretContext) -> Self {
        Self { ctx }
    }
}

impl Interpreter for SotetsegInterpreter<'_> {
    fn apply(self, recording: &mut Recording) -> Option<Tick> {
        for (_, state) in recording.states_mut() {
            state.objects.clear(ObjectKind::SoteMazeTiles);
            if let Some(points) = state.raw_objects.get(MAZE_TILE) {
                state.objects.insert(
                    ObjectKind::SoteMazeTiles,
                    Source::Client(self.ctx.client_id),
                    points
                        .iter()
                        .copied()
                        .filter(|&point| SOTETSEG_OVERWORLD_MAZE.contains(point)),
                );
            }
        }
        None
    }
}
