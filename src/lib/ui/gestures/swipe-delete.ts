import { isDragging } from './drag-and-drop';

// Swiping a set to the left on a touch screen deletes it, as tasks in Dumb Tasks. The row
// slides with the finger over a red strip that says delete. Let go past PAST of the row's
// width, or flick it, and the row slides off and the set goes - undo brings it back.
// Anything less springs back. It shares the row with dragging (drag-and-drop.ts): holding the
// label still first picks the set up, and moving up or down first scrolls. Only sets swipe -
// an exercise or a workout is too much to lose to a stray swipe.

const SLOP = 8; // as drag-and-drop.ts: moving further than this decides what the touch is
const SIDEWAYS = 1.5; // how much more sideways than up or down a move must be to swipe
const EDGE = 20; // px: a touch this close to the screen's side is the browser's back or forward
const PAST = 0.4; // of the row's width
const FLICK = -0.6; // px a millisecond: a quick flick deletes from a shorter swipe
const FLICK_MIN = 40; // px, so a short twitch doesn't
const SLIDE_MS = 180;

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `ondelete` deletes the set, once its row has slid off. The row slides `.row` in the li. */
export function swipeToDelete(node: HTMLElement, ondelete: () => Promise<unknown>) {
  let remove = ondelete;
  let tracking = false; // a touch that can still become a swipe
  let swiping = false;
  let armed = false; // far enough that letting go deletes
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let lastX = 0;
  let lastT = 0;
  let speed = 0; // px a millisecond, negative to the left

  const row = () => node.querySelector<HTMLElement>('.row')!;
  const past = () => -dx >= node.offsetWidth * PAST;

  function slide(to: string, ms: number) {
    const style = row().style;
    style.transition = ms && !reduceMotion() ? `translate ${ms}ms ease-out` : '';
    style.translate = to;
  }

  function onTouchStart(e: TouchEvent) {
    // Not in a field being typed in: that's for the caret
    const on = e.target as Element;
    const x = e.touches[0]?.clientX ?? 0;
    tracking =
      e.touches.length === 1 &&
      !isDragging() &&
      on.closest('input') !== document.activeElement &&
      x > EDGE &&
      x < window.innerWidth - EDGE;
    if (!tracking) return;
    swiping = armed = false;
    dx = speed = 0;
    startX = lastX = x;
    startY = e.touches[0].clientY;
    lastT = e.timeStamp;
  }

  function onTouchMove(e: TouchEvent) {
    if (!tracking) return;
    if (isDragging()) return end(); // held still and picked up: a drag
    const t = e.touches[0];
    const x = t.clientX - startX;
    const y = t.clientY - startY;
    if (!swiping) {
      if (Math.hypot(x, y) <= SLOP) return;
      // Anything but a clear move to the left is a scroll
      if (x >= 0 || -x < Math.abs(y) * SIDEWAYS) return end();
      swiping = true;
      node.classList.add('swiping');
    }
    e.preventDefault(); // the page doesn't scroll as the row slides
    if (e.timeStamp > lastT) speed = (t.clientX - lastX) / (e.timeStamp - lastT);
    lastX = t.clientX;
    lastT = e.timeStamp;
    dx = Math.min(0, x);
    slide(`${dx}px`, 0);
    if (past() !== armed) {
      armed = !armed;
      node.classList.toggle('armed', armed);
      if (armed) navigator.vibrate?.(10);
    }
  }

  async function onTouchEnd(e: TouchEvent) {
    if (!swiping) return end();
    e.preventDefault(); // no click afterwards, so nothing under the finger is ticked or toggled
    const flicked = speed <= FLICK && -dx >= FLICK_MIN;
    end();
    if (!past() && !flicked) return springBack();
    node.classList.add('swiped'); // closes its gap as it goes (see SetRow)
    slide('-100%', SLIDE_MS);
    await new Promise((r) => setTimeout(r, reduceMotion() ? 0 : SLIDE_MS));
    try {
      await remove();
    } catch (err) {
      node.classList.remove('swiped');
      springBack();
      throw err;
    }
  }

  /** The strip stays under the row till it's back in place. */
  function springBack() {
    slide('0px', SLIDE_MS);
    node.classList.remove('armed');
    setTimeout(() => swiping || node.classList.remove('swiping'), reduceMotion() ? 0 : SLIDE_MS);
  }

  function end() {
    tracking = swiping = false;
  }

  function onTouchCancel() {
    if (swiping) springBack();
    end();
  }

  node.addEventListener('touchstart', onTouchStart, { passive: true });
  node.addEventListener('touchmove', onTouchMove, { passive: false });
  node.addEventListener('touchend', onTouchEnd);
  node.addEventListener('touchcancel', onTouchCancel);
  return {
    update(next: () => Promise<unknown>) {
      remove = next;
    },
    destroy() {
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchCancel);
    },
  };
}
