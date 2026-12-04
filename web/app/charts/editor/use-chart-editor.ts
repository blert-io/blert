import { BlertChartFormat } from '@blert/bcf';
import { useCallback, useEffect, useReducer, useState } from 'react';

import { useSettingsContext } from '@/components/settings-provider';
import { useSetting } from '@/utils/user-settings';

import {
  EditorAction,
  EditorState,
  HotbarSlots,
  initialState,
  reduce,
} from './editor-state';

export type ChartEditor = {
  dispatch: (action: EditorAction) => void;
  lastAction: EditorAction | null;
  state: EditorState;
  update: (
    mutate: (bcf: BlertChartFormat) => BlertChartFormat,
    coalesce?: string,
  ) => void;
};

export function useChartEditor(bcf: BlertChartFormat): ChartEditor {
  const [state, dispatchToReducer] = useReducer(reduce, bcf, initialState);
  const [lastAction, setLastAction] = useState<EditorAction | null>(null);

  const dispatch = useCallback((action: EditorAction) => {
    setLastAction(action);
    dispatchToReducer(action);
  }, []);

  const { isLoading } = useSettingsContext();
  const [savedSlots, saveSlots] = useSetting<HotbarSlots>({
    key: 'chart-editor.hotbar',
    defaultValue: state.slots,
  });

  useEffect(() => {
    if (!isLoading && !state.slotsLoaded) {
      dispatch({ type: 'set-slots', slots: savedSlots });
    }
  }, [dispatch, isLoading, savedSlots, state.slotsLoaded]);

  useEffect(() => {
    if (state.slotsLoaded && state.slots !== savedSlots) {
      saveSlots(state.slots);
    }
  }, [saveSlots, savedSlots, state.slots, state.slotsLoaded]);

  const update = useCallback(
    (mutate: (bcf: BlertChartFormat) => BlertChartFormat, coalesce?: string) =>
      dispatch({ type: 'update', mutate, coalesce, at: Date.now() }),
    [dispatch],
  );

  return { dispatch, lastAction, state, update };
}
