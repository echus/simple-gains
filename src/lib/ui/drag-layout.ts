// Where a dragged row would land in its list, and the rows parting to show it (see
// drag-and-drop.ts). A list is a ul, and its rows are its own li children with a data-id - a
// card's set list inside an exercise row doesn't count as rows of the exercise list.

export const rowsIn = (ul: HTMLElement) => [...ul.querySelectorAll<HTMLElement>(':scope > li[data-id]')];

/** A row's top within its list. Offsets ignore transforms, so it's where the row sits unshifted. */
const topIn = (ul: HTMLElement, li: HTMLElement) => li.offsetTop - ul.offsetTop;

/** How many of the list's other rows end up above a dragged row whose middle is at `y`. */
export function slotAt(ul: HTMLElement, source: HTMLElement, y: number): number {
  const top = ul.getBoundingClientRect().top;
  return rowsIn(ul).filter((li) => li !== source && top + topIn(ul, li) + li.offsetHeight / 2 < y).length;
}

/** How far the k-th of the other rows slides to open a gap at slot `to`, the row's own spot `from`. */
function shiftFor(k: number, from: number, to: number, height: number): number {
  if (k >= from && k < to) return -height; // up into the spot the row left
  if (k < from && k >= to) return height; // down, out of the gap's way
  return 0;
}

/** The list's gap between rows. */
const gapIn = (ul: HTMLElement) => parseFloat(getComputedStyle(ul).rowGap) || 0;

/** The space a row takes in its list: its height and the gap after it. */
export function pitchOf(ul: HTMLElement, li: HTMLElement): number {
  return li.offsetHeight + gapIn(ul);
}

/** Slides the other rows so there's a gap the dragged row's size at `slot`, and nowhere else. */
export function arrange(ul: HTMLElement, source: HTMLElement, slot: number, pitch: number) {
  const rows = rowsIn(ul);
  const from = rows.indexOf(source);
  rows
    .filter((li) => li !== source)
    .forEach((li, k) => {
      const shift = shiftFor(k, from, slot, pitch);
      li.style.transform = shift ? `translateY(${shift}px)` : '';
    });
}

export function unarrange(ul: HTMLElement) {
  for (const li of rowsIn(ul)) li.style.transform = '';
}

/** Where on screen the gap at `slot` starts. */
export function gapTop(ul: HTMLElement, source: HTMLElement, slot: number, pitch: number): number {
  const rows = rowsIn(ul);
  const own = rows.indexOf(source);
  const others = rows.filter((li) => li !== source);
  const top = ul.getBoundingClientRect().top;
  if (slot === 0) return top + topIn(ul, rows[0]); // where the first row sits
  const above = others[slot - 1];
  return top + topIn(ul, above) + shiftFor(slot - 1, own, slot, pitch) + above.offsetHeight + gapIn(ul);
}

/** Resolves in an animation frame, before it's drawn, once the moved row shows at its slot. */
export function landed(ul: HTMLElement, id: string, slot: number): Promise<void> {
  return new Promise((resolve) => {
    let frames = 60; // or give up after about a second
    const check = () => {
      const there = rowsIn(ul).findIndex((li) => li.dataset.id === id) === slot;
      if (there || --frames === 0) resolve();
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}
