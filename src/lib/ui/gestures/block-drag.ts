// Dragging a block from Plan's list into the Active block box, with a mouse or a finger. A mouse
// drags once it moves a little. A finger holds still first (HOLD), so a scroll or a swipe on the
// row stays one. A lifted copy of the row follows the pointer - the list's card clips the row
// itself - and the row fades where it was. The box is the element with data-drop="active-block".
// A press that doesn't become a drag is a tap - its click goes on as usual; after a drag it doesn't.

export interface BlockDragOptions {
  /** The drag is on (true) or over (false), and whether the pointer is over the box. */
  over: (dragging: boolean, onBox: boolean) => void;
  drop: () => void;
}

const START = 4; // px a mouse moves before it's a drag, not a click
const HOLD = 350; // ms a finger holds still before the row lifts
const SLOP = 8; // px a finger may move while it holds

function onBox(x: number, y: number): boolean {
  return document.elementsFromPoint(x, y).some((el) => el.closest('[data-drop="active-block"]'));
}

// Its controls stay controls: a press on them is never a drag
const onControl = (target: EventTarget | null) => !!(target as Element | null)?.closest?.('button, input, .swipe-buttons');

export function blockDrag(row: HTMLElement, initial: BlockDragOptions) {
  let options = initial;
  let start: { x: number; y: number } | null = null;
  let ghost: HTMLElement | null = null;
  let offset = { x: 0, y: 0 };
  let hold = 0;

  function lift(x: number, y: number) {
    const rect = row.getBoundingClientRect();
    offset = { x: x - rect.left, y: y - rect.top };
    ghost = row.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('id');
    ghost.classList.add('block-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { width: `${rect.width}px`, left: `${rect.left}px`, top: `${rect.top}px` });
    document.body.append(ghost);
    row.classList.add('block-lifted');
    options.over(true, false);
  }

  function follow(x: number, y: number) {
    if (!ghost) return;
    ghost.style.left = `${x - offset.x}px`;
    ghost.style.top = `${y - offset.y}px`;
    options.over(true, onBox(x, y));
  }

  function land(x: number, y: number) {
    const dropped = !!ghost && onBox(x, y);
    // The click a drag ends with is no tap: it's dropped, and only that one
    if (ghost) {
      const swallow = (c: Event) => {
        c.preventDefault(); // not the row's link, if it ends where it began
        c.stopImmediatePropagation();
      };
      addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', swallow, { capture: true }));
    }
    end();
    if (dropped) options.drop();
  }

  function end() {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', end);
    clearTimeout(hold);
    start = null;
    ghost?.remove();
    ghost = null;
    row.classList.remove('block-lifted');
    options.over(false, false);
  }

  // A mouse: pointer events, followed over the whole page while the button is down - not taken
  // by the row, so a click still opens the link under it
  function down(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || e.button !== 0 || onControl(e.target)) return;
    e.preventDefault(); // no text selection, no native link drag
    start = { x: e.clientX, y: e.clientY };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', end);
  }

  function move(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || !start) return;
    if (!ghost && Math.hypot(e.clientX - start.x, e.clientY - start.y) < START) return;
    if (!ghost) lift(start.x, start.y);
    follow(e.clientX, e.clientY);
  }

  function up(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || !start) return;
    land(e.clientX, e.clientY);
  }

  // A finger: touch events, so a drag can stop the page scrolling
  function touchStart(e: TouchEvent) {
    if (e.touches.length !== 1 || onControl(e.target)) return;
    const t = e.touches[0];
    start = { x: t.clientX, y: t.clientY };
    hold = window.setTimeout(() => start && lift(start.x, start.y), HOLD);
  }

  function touchMove(e: TouchEvent) {
    if (!start) return;
    const t = e.touches[0];
    if (!ghost) {
      if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > SLOP) end(); // a scroll or a swipe
      return;
    }
    e.preventDefault();
    e.stopPropagation(); // not a swipe on the row
    follow(t.clientX, t.clientY);
  }

  function touchEnd(e: TouchEvent) {
    if (!start) return;
    if (!ghost) return end();
    e.preventDefault(); // no click on the row underneath
    const t = e.changedTouches[0];
    land(t.clientX, t.clientY);
  }

  row.addEventListener('pointerdown', down);
  row.addEventListener('touchstart', touchStart, { passive: true });
  row.addEventListener('touchmove', touchMove, { passive: false, capture: true });
  row.addEventListener('touchend', touchEnd);
  row.addEventListener('touchcancel', end);
  row.addEventListener('contextmenu', (e) => ghost && e.preventDefault()); // a long press's menu
  return {
    update(next: BlockDragOptions) {
      options = next;
    },
    destroy() {
      end();
      row.removeEventListener('pointerdown', down);
      row.removeEventListener('touchstart', touchStart);
      row.removeEventListener('touchmove', touchMove, { capture: true });
      row.removeEventListener('touchend', touchEnd);
      row.removeEventListener('touchcancel', end);
    },
  };
}
