import { formatDate } from '../workouts/dates';

// Small helpers for the words the screens show.

/** "1 set", "3 sets". */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What other blocks did to make way for one made active: "Hypertrophy now ends Sun 13 Dec". */
export const madeWayText = (moved: { name: string; end?: string }[]) =>
  moved.map((m) => (m.end ? `${m.name} now ends ${formatDate(m.end)}` : `${m.name} made inactive`)).join('. ');
