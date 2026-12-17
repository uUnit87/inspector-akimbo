// App-wide events, so services can tell open screens that something changed.
// Events: 'voice' { findingId, added? } - dictation queued / recognised / failed; 'voice-idle' - the queue is empty;
//         'draft' { findingId } - a machine translation was saved.
const target = new EventTarget();

export const emit = (name, detail) => target.dispatchEvent(new CustomEvent(name, { detail }));

/** Returns a function that removes the listener. */
export function on(name, fn) {
  const wrapped = (e) => fn(e.detail);
  target.addEventListener(name, wrapped);
  return () => target.removeEventListener(name, wrapped);
}
