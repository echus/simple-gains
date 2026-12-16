import { arrange, gapTop, landed, pitchOf, rowsIn, slotAt, unarrange } from './drag-layout';
import { DragPreview } from './drag-preview';
import { scrollNearEdge } from './drag-scroll';

// Dragging a row to a new spot in its list, by mouse or touch: the row lifts off and the
// others part to show where it will land. Adapted from the task drag in Dumb Tasks. The
// browser's own drag and drop isn't used: it doesn't work reliably with touch, and it can't
// show the rows making room. This file has the drag itself, from press to drop; drag-layout.ts
// works out where the row lands and makes room, drag-preview.ts draws the copy that follows
// the pointer, and drag-scroll.ts scrolls.

const HOLD_MS = 200; // press this long to pick a row up by touch
const FIELD_HOLD_MS = 350; // ...or in a text field by mouse, longer than a slow click to type in it
const SLOP = 8; // moving further than this first means scrolling (touch) or dragging (mouse)
const SETTLE_MS = 180; // a dropped row gliding into place (as .drag-preview.settling)

export interface SortableOptions {
  /** Where in a row it's picked up from. */
  handle: string;
  /** Parts of the handle it isn't picked up from: a list of its own, say. */
  skip?: string;
  /** Writes the move: the row's id, and the id of the row it lands before (null: the end). */
  move: (id: string, beforeId: string | null) => Promise<unknown>;
  /**
   * Runs once a row is picked up, before its copy is made: to fold the cards, say. Resolves
   * once the page shows the new state, which may still be animating.
   */
  lift?: () => Promise<void>;
  /**
   * How long the rows keep changing size after `lift`. The copy follows the pointer meanwhile,
   * the page scrolls to keep the row where it was, and the rows part once it's over.
   */
  liftMs?: number;
  /** Parts of the row the copy leaves out: what `lift` hides, while it's still on its way out. */
  copyWithout?: string;
  /** Runs once the row has landed. */
  drop?: () => void;
}

function swallow(e: Event) {
  e.stopPropagation();
  e.preventDefault();
}

/** One drag at a time in all the lists, until its row has settled into place. */
let busy = false;

/** A row is picked up or settling: a swipe on it stops (see swipe-delete.ts). */
export const isDragging = () => busy;

/**
 * A list whose rows can be dragged by their handle with a mouse, or held then dragged with a
 * finger. The rows part to show where it will land, and near the top or bottom of the screen
 * the page scrolls.
 */
export function sortable(ul: HTMLElement, options: SortableOptions) {
  let opts = options;
  let row: HTMLElement | null = null; // the row pressed
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let mouse = false; // this press is a mouse's (it picks up on moving, not holding)
  let field: HTMLInputElement | HTMLTextAreaElement | null = null; // pressed in a text field
  let selecting = false; // ...and moved sideways, so it's selecting text, not dragging
  let mine = false; // the drag is this list's (`busy` may be another's), until its row has settled
  let active = false; // picked up
  let lifting = false; // ...and still folding or measuring
  let preview: DragPreview | null = null;
  let grabY = 0; // how far down the row the pointer is
  let pressedAt = 0; // ...as it was pressed, before any cards folded
  let pitch = 0; // the row's height and the gap after it
  let slot = 0;

  /** The row of this list that `el` is in, if `el` is in its handle. */
  function rowFor(el: EventTarget | null): HTMLElement | null {
    const handle = (el as Element | null)?.closest?.(opts.handle);
    if (!handle || !ul.contains(handle)) return null;
    const skipped = opts.skip ? (el as Element).closest(opts.skip) : null;
    if (skipped && handle.contains(skipped)) return null;
    let li = handle.closest('li');
    while (li && li.parentElement !== ul) li = li.parentElement?.closest('li') ?? null;
    return li?.dataset.id ? li : null;
  }

  async function pickUp() {
    if (!row) return;
    // Leaving a field being typed in saves it, as clicking away would
    if (field && field === document.activeElement) field.blur();
    field = null;
    active = lifting = mine = busy = true;
    if (!mouse) navigator.vibrate?.(10);
    pressedAt = startY - row.getBoundingClientRect().top;
    document.documentElement.classList.add('dragging-row');
    let anchoring = false;
    if (opts.lift) {
      // Keep the row where it was on screen as the rows above it change size. The page keeps
      // its height meanwhile, or it may be too short to scroll that far
      const page = document.documentElement;
      page.style.minHeight = `${page.scrollHeight}px`;
      const before = row.getBoundingClientRect().top;
      const held = row;
      anchoring = true;
      const anchor = () => {
        if (!anchoring) return;
        window.scrollBy(0, held.getBoundingClientRect().top - before);
        requestAnimationFrame(anchor);
      };
      anchor();
      await opts.lift();
      if (!active) return void (anchoring = false);
    }
    lift();
    // The copy follows the pointer at once. The rows part once they've stopped changing size
    if (opts.liftMs) await new Promise((r) => setTimeout(r, opts.liftMs));
    anchoring = false;
    if (!active) return;
    pitch = pitchOf(ul, row!);
    slot = rowsIn(ul).indexOf(row!);
    lifting = false;
    frame = requestAnimationFrame(autoScroll);
    update(lastX, lastY);
  }

  /** A copy of the row lifts off the list and follows the pointer. */
  function lift() {
    const box = row!.getBoundingClientRect();
    // The copy lifts off the row where it is, held where it was pressed. Once cards have
    // folded that may be away from the pointer (the page can't always scroll that far), and
    // the copy glides to it
    preview = new DragPreview(row!, startX - box.left, pressedAt, startX, box.top + pressedAt, opts.copyWithout);
    grabY = preview.grabY;
    preview.glideTo(lastX, lastY);
    // The row itself stays behind, empty, as the gap
    row!.classList.add('drag-source');
  }

  /** Works out where the row would land with the pointer at y, and makes room there. */
  function update(_x: number, y: number) {
    if (!preview) return;
    slot = slotAt(ul, row!, y - grabY + pitch / 2);
    arrange(ul, row!, slot, pitch);
  }

  /** Scrolls while the pointer rests near the top or bottom, making room as rows pass under it. */
  function autoScroll() {
    if (scrollNearEdge(lastY)) update(lastX, lastY);
    frame = requestAnimationFrame(autoScroll);
  }

  /** Glides the copy into its gap, then moves the row there for real. */
  async function settle() {
    const source = row!;
    const id = source.dataset.id!;
    const to = slot;
    preview!.settleAt(source.getBoundingClientRect().left, gapTop(ul, source, to, pitch));
    const others = rowsIn(ul).filter((li) => li !== source);
    const stays = to === rowsIn(ul).indexOf(source);
    try {
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      if (!stays) {
        await opts.move(id, others[to]?.dataset.id ?? null);
        await landed(ul, id, to); // so the rows don't jump back before the list redraws
      }
    } finally {
      reset();
      opts.drop?.();
    }
  }

  /**
   * Back to normal: rows unshifted, the row showing, no copy. Only after a drag of this list's
   * own: an exercise picked up folds its card, whose set list goes while the drag goes on.
   */
  function reset() {
    if (!mine) return;
    unarrange(ul);
    document.documentElement.classList.remove('dragging-row');
    document.documentElement.style.minHeight = '';
    row?.classList.remove('drag-source');
    preview?.remove();
    preview = null;
    row = null;
    mine = busy = false;
  }

  function stop() {
    active = false;
    cancelAnimationFrame(frame);
  }

  /**
   * A press on a handle. A finger picks the row up by holding still; a mouse, by moving, or
   * in a text field by holding still too.
   */
  function press(x: number, y: number, on: EventTarget | null, byMouse: boolean): boolean {
    if (busy) return false;
    const pressed = rowFor(on);
    if (!pressed) return false;
    // In a text field, a mouse picks the row up by holding still too: moving sideways selects
    // text (see moveTo)
    field = (on as Element).closest('input, textarea');
    row = pressed;
    selecting = false;
    mouse = byMouse;
    startX = lastX = x;
    startY = lastY = y;
    if (!mouse || field) {
      // The tint fades in to be full as the row lifts (see li.pressing in app.css)
      const hold = mouse ? FIELD_HOLD_MS : HOLD_MS;
      row.style.setProperty('--hold', `${hold}ms`);
      row.classList.add('pressing');
      timer = setTimeout(pickUp, hold);
    }
    return true;
  }

  /** Before pickup, moving a finger means scrolling, and moving a mouse means dragging. */
  function moveTo(x: number, y: number): boolean {
    if (!row) return false;
    if (!active) {
      const dx = Math.abs(x - startX);
      const dy = Math.abs(y - startY);
      if (selecting) return false;
      if (field && mouse) {
        // In a text field, sideways is selecting text: only a clear move up or down drags.
        // Leaving the field saves it, as clicking away would
        if (dx > SLOP && !selecting) {
          selecting = true;
          clearTimeout(timer);
          row.classList.remove('pressing');
        }
        if (selecting || dy <= 2 * SLOP) return false;
      } else if (Math.hypot(dx, dy) <= SLOP) return false;
      clearTimeout(timer);
      row.classList.remove('pressing');
      if (!mouse) {
        row = null; // a finger moving first is scrolling
        return false;
      }
      lastX = x;
      lastY = y;
      pickUp();
      return true;
    }
    lastX = x;
    lastY = y;
    preview?.follow(x, y);
    if (!lifting) update(x, y);
    return true;
  }

  /** Letting go drops the row, if it was picked up. */
  function release(): boolean {
    clearTimeout(timer);
    row?.classList.remove('pressing');
    if (!active) {
      if (!mine) row = null;
      return false;
    }
    stop();
    if (preview && !lifting) settle();
    else {
      // Let go while the cards were still folding: no move
      reset();
      opts.drop?.();
    }
    return true;
  }

  function cancel() {
    clearTimeout(timer);
    row?.classList.remove('pressing');
    if (!active) {
      if (!mine) row = null;
      return;
    }
    stop();
    reset();
    opts.drop?.();
  }

  // A touch's moves go to the element first touched, even once it's gone from the page (a
  // folded card's body) - so they're heard there, not as they reach the list
  let touched: EventTarget | null = null;

  function onTouchStart(e: TouchEvent) {
    if (e.touches.length !== 1) return cancel();
    if (!press(e.touches[0].clientX, e.touches[0].clientY, e.target, false)) return;
    untouch();
    touched = e.target!;
    touched.addEventListener('touchmove', onTouchMove as EventListener, { passive: false });
    touched.addEventListener('touchend', onTouchEnd as EventListener);
    touched.addEventListener('touchcancel', onTouchCancel);
  }

  function untouch() {
    touched?.removeEventListener('touchmove', onTouchMove as EventListener);
    touched?.removeEventListener('touchend', onTouchEnd as EventListener);
    touched?.removeEventListener('touchcancel', onTouchCancel);
    touched = null;
  }

  function onTouchCancel() {
    untouch();
    cancel();
  }

  function onTouchMove(e: TouchEvent) {
    const t = e.touches[0];
    if (moveTo(t.clientX, t.clientY)) e.preventDefault(); // keep the page from scrolling while dragging
  }

  function onTouchEnd(e: TouchEvent) {
    untouch();
    if (release()) e.preventDefault(); // no click afterwards: no warm-up toggle, no caret
  }

  // Mice go by pointer events. Touches do too, but those stay with the touch events above,
  // which can stop the page scrolling once a drag starts
  function onPointerDown(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (!press(e.clientX, e.clientY, e.target, true)) return;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  function onPointerMove(e: PointerEvent) {
    moveTo(e.clientX, e.clientY);
  }

  function onPointerUp() {
    unlisten();
    if (!release()) return;
    // No click afterwards, so a set label doesn't toggle the warm-up. The click comes straight
    // after this, so stop catching them once it's past
    window.addEventListener('click', swallow, true);
    setTimeout(() => window.removeEventListener('click', swallow, true));
  }

  function onPointerCancel() {
    unlisten();
    cancel();
  }

  function unlisten() {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
  }

  ul.addEventListener('touchstart', onTouchStart, { passive: true });
  ul.addEventListener('pointerdown', onPointerDown);
  return {
    update(next: SortableOptions) {
      opts = next;
    },
    destroy() {
      clearTimeout(timer);
      if (active) stop();
      reset();
      unlisten();
      untouch();
      ul.removeEventListener('touchstart', onTouchStart);
      ul.removeEventListener('pointerdown', onPointerDown);
    },
  };
}
