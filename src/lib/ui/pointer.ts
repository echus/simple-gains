// Whether a finger or mouse button is down anywhere on the page, and a way to wait for the
// press to end. A field's blur comes at the press, its click at the lift - a change made
// between them can move or remove what was pressed

const state = { down: false };
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => (state.down = true), true);
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => (state.down = false), true);
}

/** Runs `fn` now, or once the press going on has had its click. */
export function afterPress(fn: () => void) {
  if (!state.down) return fn();
  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    window.removeEventListener('click', run, true);
    setTimeout(fn, 0); // after the click's own handler
  };
  window.addEventListener('click', run, true);
  // A press with no click - a scroll, a drag: not long after the lift
  window.addEventListener('pointerup', () => setTimeout(run, 400), { once: true, capture: true });
  window.addEventListener('pointercancel', run, { once: true, capture: true });
}
