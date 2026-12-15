// The keys of a dialog's one-line fields: Enter in one sends the dialog, as its
// send button does. Pure, so npm test runs it under node.

/** True when a key press in a one-line field sends its dialog: Enter alone,
 *  not while an input method is composing a character and not while the
 *  dialog is already sending. */
export function sendsOnEnter(e: { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; isComposing?: boolean; repeat?: boolean }, busy: boolean): boolean {
  if (busy || e.repeat || e.key !== 'Enter') return false;
  return !(e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing);
}
