// Scrolling the page while a row is dragged near the top or bottom of the screen (see
// drag-and-drop.ts)

const EDGE = 56; // this close to the top or bottom of the screen scrolls
const MAX_SPEED = 14; // scrolling right at the edge, in px per frame

/** Scroll speed for a pointer at `y`: faster the closer it is to the top or bottom. */
function edgeSpeed(y: number): number {
  const bottom = window.innerHeight;
  let speed = 0;
  if (y < EDGE) speed = -MAX_SPEED * (1 - y / EDGE);
  else if (y > bottom - EDGE) speed = MAX_SPEED * Math.min(1, 1 - (bottom - y) / EDGE);
  return Math.sign(speed) * Math.ceil(Math.abs(speed)); // whole pixels, or the page may not move
}

/** One frame's scroll for a pointer at `y`. Returns whether it scrolled, so the rows under it moved. */
export function scrollNearEdge(y: number): boolean {
  const speed = edgeSpeed(y);
  if (!speed) return false;
  const before = window.scrollY;
  window.scrollBy(0, speed);
  return window.scrollY !== before;
}
