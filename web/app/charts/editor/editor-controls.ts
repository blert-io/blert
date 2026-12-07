import { createContext, useContext } from 'react';

import { Intent, MenuTarget } from './input';

export type EditorControls = {
  /**
   * Opens the editor's context menu for `target` at point `e`, unless the
   * event was already handled. Ignores text fields.
   */
  openMenu: (target: MenuTarget, e: MouseEvent | React.MouseEvent) => void;
  /** Executes a list of editor intents. */
  runIntents: (intents: Intent[], at: number) => void;
  /** Toggles the editor's keyboard shortcuts. */
  enableShortcuts: (enable: boolean) => void;
};

export const EditorControlsContext = createContext<EditorControls | null>(null);

export function useEditorControls(): EditorControls {
  const controls = useContext(EditorControlsContext);
  if (controls === null) {
    throw new Error('useEditorControls must be used within an editor');
  }
  return controls;
}
