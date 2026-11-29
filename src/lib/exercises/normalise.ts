// A typed exercise name as an alias key, so names written differently meet: case, spacing,
// punctuation, equipment shorthand, plurals and filler words don't count. Lift names such as
// "RDL" are aliases, not shorthand - they stay out of here (see built-in.ts).

/** Words written short: equipment, and "assist" for assisted. */
const SHORTHAND: Record<string, string> = {
  db: 'dumbbell',
  dbs: 'dumbbell',
  bb: 'barbell',
  kb: 'kettlebell',
  kbs: 'kettlebell',
  ez: 'ez bar',
  assist: 'assisted',
};

/** Words that carry nothing. */
const FILLER = new Set(['with', 'the', 'a', 'an', 'on', 'using', 'of', 'and', 'in']);

/** A word in the singular: "curls" → "curl", "presses" → "press", "flies" → "fly". */
function singular(word: string): string {
  if (word.length <= 2) return word;
  if (/(ss|us|is)$/.test(word)) return word; // "press", "biceps" keeps its s below
  if (/sses$/.test(word)) return word.slice(0, -2);
  if (/(ch|sh|x)es$/.test(word)) return word.slice(0, -2);
  if (/ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/s$/.test(word)) return word.slice(0, -1);
  return word;
}

/** "  Bench  Press" → "bench press", "DB curls" → "dumbbell curl", "T-bar rows" → "t bar row". */
export function normalise(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .toLowerCase()
    .replace(/['’]/g, '') // "farmer's" → "farmers"
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    // "EZ curl" → "ez bar curl", but "EZ-bar curl" has its bar already
    .flatMap((w, i, words) => (w === 'ez' && words[i + 1] === 'bar' ? w : (SHORTHAND[w] ?? w)).split(' '))
    .map(singular)
    .filter((w) => !FILLER.has(w))
    .join(' ');
}

/** A key with no spaces, so "pull up", "pull-up" and "pullup" meet. */
export const squashed = (key: string) => key.replace(/ /g, '');
