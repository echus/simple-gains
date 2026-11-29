import { db } from '../db';
import type { Exercise } from '../types';
import { BUILT_IN } from './built-in';
import { normalise, squashed } from './normalise';

// Finding the exercise for a typed name: an exact alias first, then fuzzy scores against every
// name each exercise goes by. See SPEC "Matching" for the rules and thresholds.

export interface Candidate {
  exercise: Exercise;
  score: number; // 0 to 1, for the order of the list
  whole: number; // the same with whole words only - a word's start alone counts for nothing
  exact: boolean; // an alias or a name, word for word
}

export interface Matches {
  candidates: Candidate[]; // best first, up to 8
  strong: Candidate | null; // the one to take without asking, if any
}

/** Everything a name can match: the exercises, and each name an exercise goes by as a key. */
export interface Catalog {
  exercises: Map<string, Exercise>;
  names: { exerciseId: string; key: string }[];
  aliases: Map<string, string>; // the user's saved aliases, key → exercise id
}

export const STRONG = 0.85; // this score or more, and LEAD ahead of the next exercise
export const LEAD = 0.15;
export const LISTED = 0.5; // below this, listed only when nothing scores higher
const MAX = 8;

/** True when two words are one slip apart: a letter missing or added, or two swapped. */
export function oneSlip(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    // Two neighbours swapped, and nothing else: a changed letter is not a slip
    const diff = [...a].flatMap((c, i) => (c === b[i] ? [] : [i]));
    return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < long.length; i++) if (long.slice(0, i) + long.slice(i + 1) === short) return true;
  return false;
}

/** A typed word against a word of a name: the same word, or one slip apart. */
function wholeMatch(typed: string, word: string): boolean {
  return typed === word || (typed.length >= 5 && word.length >= 5 && oneSlip(typed, word));
}

/**
 * A typed word as the start of a word of a name: from 2 letters for the last word, still being
 * typed ("bench pr"), and from 3 for the others ("lat raise"). It orders the list, and is never
 * enough to take an exercise unasked - "abs" is the start of "abductor"
 */
function startMatch(typed: string, word: string, last: boolean): boolean {
  return typed.length >= (last ? 2 : 3) && word.startsWith(typed);
}

/** 2 × matched words / (typed words + name words), counting matches found by `matches`. */
function scoreWith(typed: string[], words: string[], matches: (t: string, w: string, last: boolean) => boolean): number {
  const used = new Set<number>();
  let matched = 0;
  typed.forEach((t, i) => {
    const j = words.findIndex((w, k) => !used.has(k) && matches(t, w, i === typed.length - 1));
    if (j >= 0) {
      used.add(j);
      matched++;
    }
  });
  return (2 * matched) / (typed.length + words.length);
}

/**
 * How well a typed key fits a name's key, 0 to 1: 2 × matched words / (typed words + name
 * words). Word order doesn't count. `whole` counts whole words only (see startMatch).
 */
export function scores(typedKey: string, key: string): { score: number; whole: number } {
  if (!typedKey || !key) return { score: 0, whole: 0 };
  if (typedKey === key || squashed(typedKey) === squashed(key)) return { score: 1, whole: 1 };
  const typed = typedKey.split(' ');
  const words = key.split(' ');
  return {
    score: scoreWith(typed, words, (t, w, last) => wholeMatch(t, w) || startMatch(t, w, last)),
    whole: scoreWith(typed, words, wholeMatch),
  };
}

/** The score for the list's order (see scores). */
export const score = (typedKey: string, key: string) => scores(typedKey, key).score;

/** The exercises for a typed name, best first, from a catalog. */
export function matchIn(name: string, catalog: Catalog): Matches {
  const key = normalise(name);
  if (!key) return { candidates: [], strong: null };

  // An alias the user saved, or a name word for word, is taken at once
  const aliased = catalog.aliases.get(key) ?? catalog.aliases.get(squashed(key));
  const best = new Map<string, Candidate>();
  const offer = (exerciseId: string, s: { score: number; whole: number }, exact: boolean) => {
    const exercise = catalog.exercises.get(exerciseId);
    if (!exercise) return;
    const had = best.get(exerciseId);
    best.set(exerciseId, {
      exercise,
      score: Math.max(s.score, had?.score ?? 0),
      whole: Math.max(s.whole, had?.whole ?? 0),
      exact: exact || !!had?.exact,
    });
  };
  if (aliased) offer(aliased, { score: 1, whole: 1 }, true);
  for (const n of catalog.names) {
    const s = scores(key, n.key);
    // Exact only word for word: a name still being typed ("bench pr") can score 1 too
    if (s.score > 0) offer(n.exerciseId, s, key === n.key || squashed(key) === squashed(n.key));
  }

  let candidates = [...best.values()].sort(
    (a, b) => b.score - a.score || Number(b.exact) - Number(a.exact) || a.exercise.displayName.length - b.exercise.displayName.length,
  );
  if (candidates.some((c) => c.score >= LISTED)) candidates = candidates.filter((c) => c.score >= LISTED);
  candidates = candidates.slice(0, MAX);

  // A saved alias wins outright, and so does one exercise's name or alias word for word.
  // Otherwise the best on whole words is taken only well ahead of the next
  const exact = candidates.filter((c) => c.exact);
  const [first, second] = [...candidates].sort((a, b) => b.whole - a.whole);
  const strong = aliased
    ? (candidates.find((c) => c.exercise.id === aliased) ?? null)
    : exact.length === 1
      ? exact[0]
      : first && !exact.length && first.whole >= STRONG && first.whole - (second?.whole ?? 0) >= LEAD
        ? first
        : null;
  return { candidates, strong };
}

/** The built-in exercises as a catalog, with each one's name and aliases as keys. */
export function builtInCatalog(): Catalog {
  return {
    exercises: new Map(BUILT_IN.map((e) => [e.id, e])),
    names: BUILT_IN.flatMap((e) => [e.displayName, ...e.aliases].map((n) => ({ exerciseId: e.id, key: normalise(n) }))),
    aliases: new Map(),
  };
}

/** Everything on this device: the built-in exercises, the custom ones and the saved aliases. */
export async function loadCatalog(): Promise<Catalog> {
  const catalog = builtInCatalog();
  for (const e of await db.exercises.toArray()) {
    catalog.exercises.set(e.id, e);
    catalog.names.push({ exerciseId: e.id, key: normalise(e.displayName) });
  }
  for (const a of await db.aliases.toArray()) catalog.aliases.set(a.name, a.exerciseId);
  return catalog;
}

/**
 * What a typed name is, decided without asking:
 *   exercise - a known one: a saved alias, a name word for word, or a strong match
 *   own      - an exercise of its own, by that name
 *   ask      - an exercise of its own for now, but it may be a logged exercise whose name has
 *              every typed word and more ("shoulder press": Dumbbell shoulder press): the user
 *              says if it's one of them. A word in common ("press": Leg press) is not enough.
 *              History never decides alone - "shoulder press" may mean the machine when only
 *              the dumbbell one has been logged
 */
export type Resolution = { kind: 'exercise'; exerciseId: string } | { kind: 'own' } | { kind: 'ask'; options: Exercise[] };

/** True when a name has every typed word and more: a more exact name for the same lift. */
function narrows(typed: string[], key: string): boolean {
  const words = key.split(' ');
  return words.length > typed.length && typed.every((t) => words.some((w) => wholeMatch(t, w)));
}

/** Resolves a name against a catalog, `logged` being the exercises in the user's other workouts. */
export function resolveIn(name: string, catalog: Catalog, logged: Set<string>): Resolution {
  const { candidates, strong } = matchIn(name, catalog);
  if (strong) return { kind: 'exercise', exerciseId: strong.exercise.id };
  const words = normalise(name).split(' ');
  const known = candidates.filter((c) => logged.has(c.exercise.id) && narrows(words, normalise(c.exercise.displayName)));
  return known.length ? { kind: 'ask', options: known.map((c) => c.exercise) } : { kind: 'own' };
}

/** The exercises in every workout but `workoutId`. */
async function loggedExercises(workoutId: string): Promise<Set<string>> {
  const items = await db.items.toArray();
  return new Set(items.filter((i) => i.workoutId !== workoutId && i.exerciseId).map((i) => i.exerciseId));
}

/** What a name typed in a workout is (see resolveIn). */
export async function resolveName(name: string, workoutId: string): Promise<Resolution> {
  return resolveIn(name, await loadCatalog(), await loggedExercises(workoutId));
}

/**
 * The question to put to the user about an exercise's name, if any: the logged exercises it may
 * be, when it was given an exercise of its own (see Resolution). None once the name has an alias
 * - an answer saves one.
 */
export async function questionFor(name: string, workoutId: string, exerciseId: string): Promise<Exercise[] | null> {
  const catalog = await loadCatalog();
  const key = normalise(name);
  if (!key || catalog.aliases.has(key)) return null;
  const own = catalog.exercises.get(exerciseId);
  if (!own?.isCustom || normalise(own.displayName) !== key) return null;
  // Asked as if this exercise of its own weren't there yet
  catalog.names = catalog.names.filter((n) => n.exerciseId !== exerciseId);
  const logged = await loggedExercises(workoutId);
  logged.delete(exerciseId);
  const r = resolveIn(name, catalog, logged);
  return r.kind === 'ask' ? r.options : null;
}
