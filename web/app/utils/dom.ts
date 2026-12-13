/**
 * Returns `true` if the event target is an editable form control or
 * contentEditable element where global keyboard shortcuts should be suppressed.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (target === null) {
    return false;
  }
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
