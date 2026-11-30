// Dragging a workout in a block's week from one day to another, with a mouse or a finger. The
// tile follows the pointer and the day under it is marked; letting go moves it there. Left and
// right arrows move it a day at a time, for a keyboard. Days are elements with data-weekday. A
// press that doesn't move is a tap - its click goes on as usual; after a drag it doesn't.

export interface DayDragOptions {
  weekday: number;
  /** The day under the pointer as it moves, null off the week. */
  over: (weekday: number | null) => void;
  move: (weekday: number) => void;
}

const START = 4; // px the pointer moves before it's a drag, not a tap

function dayAt(x: number, y: number, chip: HTMLElement): number | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (chip.contains(el)) continue;
    const day = (el as HTMLElement).closest<HTMLElement>('[data-weekday]');
    if (day) return Number(day.dataset.weekday);
  }
  return null;
}

export function dayDrag(chip: HTMLElement, initial: DayDragOptions) {
  let options = initial;
  let start: { x: number; y: number; id: number } | null = null;
  let dragging = false;

  function down(e: PointerEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return; // its × removes it
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    chip.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!dragging && Math.hypot(dx, dy) < START) return;
    dragging = true;
    chip.classList.add('dragging');
    chip.style.transform = `translate(${dx}px, ${dy}px)`;
    options.over(dayAt(e.clientX, e.clientY, chip));
  }

  function up(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return;
    const day = dragging ? dayAt(e.clientX, e.clientY, chip) : null;
    if (dragging) chip.addEventListener('click', (c) => c.stopImmediatePropagation(), { capture: true, once: true });
    end();
    if (day !== null && day !== options.weekday) options.move(day);
  }

  function end() {
    start = null;
    dragging = false;
    chip.classList.remove('dragging');
    chip.style.transform = '';
    options.over(null);
  }

  function key(e: KeyboardEvent) {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step || e.target !== chip) return;
    e.preventDefault();
    const day = options.weekday + step;
    if (day >= 1 && day <= 7) options.move(day);
  }

  chip.addEventListener('pointerdown', down);
  chip.addEventListener('pointermove', move);
  chip.addEventListener('pointerup', up);
  chip.addEventListener('pointercancel', end);
  chip.addEventListener('keydown', key);
  return {
    update(next: DayDragOptions) {
      options = next;
    },
    destroy() {
      chip.removeEventListener('pointerdown', down);
      chip.removeEventListener('pointermove', move);
      chip.removeEventListener('pointerup', up);
      chip.removeEventListener('pointercancel', end);
      chip.removeEventListener('keydown', key);
    },
  };
}
