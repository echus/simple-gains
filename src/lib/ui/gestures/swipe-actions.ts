// Swiping a row to the left on a touch screen shows buttons under it at its right: Archive and
// Delete on Plan's lists. A long swipe, past LONG of the row's width, runs the first action at
// once - only ever one that can be undone (archive). A dangerous one (delete) needs its button
// tapped twice: the first tap asks. A tap anywhere else closes the row. The row's `.row` is what
// slides; the li holds the buttons. As swipe-delete.ts, a move up or down first is a scroll.

const SLOP = 8;
const SIDEWAYS = 1.5;
const EDGE = 20; // px: a touch this close to the screen's side is the browser's back or forward
const LONG = 0.6; // of the row's width
const BUTTON = 88; // px, each button's width
const SLIDE_MS = 180;

export interface SwipeAction {
  label: string;
  danger?: boolean; // red, and asks on the first tap
  ask?: boolean; // asks on the first tap, not red
  long?: boolean; // a long swipe runs it
  run: () => unknown;
}

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function swipeActions(node: HTMLElement, options: { actions: SwipeAction[] }) {
  let actions = options.actions;
  let tracking = false;
  let swiping = false;
  let open = false;
  let startX = 0;
  let startY = 0;
  let base = 0; // where the row was when the touch began: 0, or open
  let dx = 0;

  node.classList.add('swipeable');
  const strip = document.createElement('span');
  strip.className = 'swipe-buttons';
  strip.setAttribute('aria-hidden', 'true');
  node.prepend(strip);

  function build() {
    strip.replaceChildren(
      ...actions.map((action) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.tabIndex = -1; // the ⋮ menus have the same for a keyboard
        button.textContent = action.label;
        button.className = action.danger ? 'danger' : '';
        button.style.width = `${BUTTON}px`;
        button.addEventListener('click', async () => {
          if ((action.danger || action.ask) && !button.classList.contains('asking')) {
            button.classList.add('asking');
            button.textContent = `${action.label}?`;
            return;
          }
          close();
          await action.run();
        });
        return button;
      }),
    );
  }
  build();

  const row = () => node.querySelector<HTMLElement>('.row')!;
  const width = () => actions.length * BUTTON;

  function slide(to: number, ms: number) {
    const style = row().style;
    style.transition = ms && !reduceMotion() ? `translate ${ms}ms ease-out` : '';
    style.translate = `${to}px`;
  }

  function close() {
    open = false;
    slide(0, SLIDE_MS);
    for (const b of strip.querySelectorAll('.asking')) b.classList.remove('asking');
    build();
    setTimeout(() => open || node.classList.remove('swiping'), reduceMotion() ? 0 : SLIDE_MS);
    document.removeEventListener('touchstart', onOutside, true);
  }

  function onOutside(e: TouchEvent) {
    if (!node.contains(e.target as Node)) close();
  }

  function onTouchStart(e: TouchEvent) {
    const x = e.touches[0]?.clientX ?? 0;
    tracking = e.touches.length === 1 && x > EDGE && x < window.innerWidth - EDGE && !strip.contains(e.target as Node);
    if (!tracking) return;
    swiping = false;
    startX = x;
    startY = e.touches[0].clientY;
    base = open ? -width() : 0;
    dx = base;
  }

  function onTouchMove(e: TouchEvent) {
    if (!tracking) return;
    const t = e.touches[0];
    const x = t.clientX - startX;
    const y = t.clientY - startY;
    if (!swiping) {
      if (Math.hypot(x, y) <= SLOP) return;
      if (Math.abs(x) < Math.abs(y) * SIDEWAYS || (!open && x > 0)) return void (tracking = false);
      swiping = true;
      node.classList.add('swiping');
    }
    e.preventDefault();
    dx = Math.min(0, Math.max(-node.offsetWidth, base + x));
    slide(dx, 0);
  }

  async function onTouchEnd(e: TouchEvent) {
    if (!swiping) return void (tracking = false);
    e.preventDefault(); // no click on the row underneath
    tracking = swiping = false;
    const first = actions[0];
    if (first?.long && -dx >= node.offsetWidth * LONG) {
      slide(-node.offsetWidth, SLIDE_MS);
      await new Promise((r) => setTimeout(r, reduceMotion() ? 0 : SLIDE_MS));
      await first.run();
      slide(0, 0);
      node.classList.remove('swiping');
      open = false;
      return;
    }
    if (-dx >= width() / 2) {
      open = true;
      slide(-width(), SLIDE_MS);
      document.addEventListener('touchstart', onOutside, true);
    } else close();
  }

  node.addEventListener('touchstart', onTouchStart, { passive: true });
  node.addEventListener('touchmove', onTouchMove, { passive: false });
  node.addEventListener('touchend', onTouchEnd);
  return {
    update(next: { actions: SwipeAction[] }) {
      actions = next.actions;
      build();
    },
    destroy() {
      document.removeEventListener('touchstart', onOutside, true);
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      strip.remove();
    },
  };
}
