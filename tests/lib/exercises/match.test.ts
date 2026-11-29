import { describe, expect, it } from 'vitest';
import { builtInCatalog, matchIn, oneSlip, resolveIn, score } from '$lib/exercises/match';
import { normalise } from '$lib/exercises/normalise';
import { BUILT_IN } from '$lib/exercises/built-in';
import { EXAMPLES } from './name-examples';

describe('normalise', () => {
  it.each([
    ['  Bench  Press', 'bench press'],
    ['T-bar row', 't bar row'],
    ['DB curl', 'dumbbell curl'],
    ['BB row', 'barbell row'],
    ['KB swing', 'kettlebell swing'],
    ['curls', 'curl'],
    ['presses', 'press'],
    ['flies', 'fly'],
    ['crunches', 'crunch'],
    ['row with dumbbells', 'row dumbbell'],
    ["Farmer's walk", 'farmer walk'],
    ['RDL', 'rdl'],
    ['EZ-bar curl', 'ez bar curl'],
    ['EZ curl', 'ez bar curl'],
    ['push ups', 'push up'],
  ])('%s → %s', (name, key) => expect(normalise(name)).toBe(key));
});

describe('oneSlip', () => {
  it('is a letter missing, added or two swapped - not one changed', () => {
    expect(oneSlip('squat', 'squatt')).toBe(true);
    expect(oneSlip('romanian', 'romanain')).toBe(true);
    expect(oneSlip('abduction', 'adduction')).toBe(false);
    expect(oneSlip('pushdown', 'pulldown')).toBe(false);
  });
});

describe('score', () => {
  it('is 2 × matched words / all words, in any order, the last word also as a start', () => {
    expect(score('bench press', 'bench press')).toBe(1);
    expect(score('press bench', 'bench press')).toBe(1);
    expect(score('bench pr', 'bench press')).toBe(1);
    expect(score('bench', 'incline bench press')).toBe(0.5);
    expect(score('pull up', 'pullup')).toBe(1);
  });
});

describe('built-in exercises', () => {
  it('have unique ids and names that meet no other exercise word for word', () => {
    expect(new Set(BUILT_IN.map((e) => e.id)).size).toBe(BUILT_IN.length);
    const owner = new Map<string, string>();
    for (const e of BUILT_IN)
      for (const name of [e.displayName, ...e.aliases]) {
        const key = normalise(name);
        expect(owner.get(key) ?? e.id, `"${name}" is also another exercise's`).toBe(e.id);
        owner.set(key, e.id);
      }
  });
});

describe('name examples', () => {
  const catalog = builtInCatalog();

  it.each(EXAMPLES)('%s → %s (%s)', (typed, id, mode) => {
    const { candidates, strong } = matchIn(typed, catalog);
    if (mode === 'auto') expect(strong?.exercise.id).toBe(id);
    else {
      // Never a wrong exercise unseen
      expect(strong?.exercise.id).toBeUndefined();
      if (id) expect(candidates.slice(0, 3).map((c) => c.exercise.id)).toContain(id);
    }
  });

  it('has the right exercise in the top 3 for at least 95% of them', () => {
    const withId = EXAMPLES.filter(([, id]) => id);
    const found = withId.filter(([typed, id]) =>
      matchIn(typed, catalog)
        .candidates.slice(0, 3)
        .some((c) => c.exercise.id === id),
    );
    expect(found.length / withId.length).toBeGreaterThanOrEqual(0.95);
  });
});

describe('resolveIn', () => {
  const catalog = builtInCatalog();
  const resolve = (name: string, logged: string[] = []) => resolveIn(name, catalog, new Set(logged));

  it('takes a known name without asking', () => {
    expect(resolve('Squat')).toEqual({ kind: 'exercise', exerciseId: 'barbell_back_squat' });
    expect(resolve('db shoulder press')).toMatchObject({ kind: 'exercise', exerciseId: 'dumbbell_shoulder_press' });
  });

  it('gives an unclear name an exercise of its own', () => {
    expect(resolve('shoulder press')).toEqual({ kind: 'own' });
    expect(resolve('shoulder press', ['barbell_back_squat'])).toEqual({ kind: 'own' });
  });

  it("doesn't ask about exercises that only share a word, or an alias", () => {
    // Overhead press has the alias "barbell shoulder press"; the others share "press"
    const logged = ['overhead_press', 'leg_press', 'barbell_bench_press', 'push_press', 'machine_chest_press'];
    expect(resolve('shoulder press', logged)).toEqual({ kind: 'own' });
    expect(resolve('cable thing', ['seated_cable_row', 'cable_curl'])).toEqual({ kind: 'own' });
  });

  it('asks, never decides, when a likely exercise has been logged - even only one', () => {
    const one = resolve('shoulder press', ['dumbbell_shoulder_press']);
    expect(one.kind === 'ask' && one.options.map((e) => e.id)).toEqual(['dumbbell_shoulder_press']);
    const r = resolve('shoulder press', ['dumbbell_shoulder_press', 'machine_shoulder_press']);
    expect(r.kind).toBe('ask');
    expect(r.kind === 'ask' && r.options.map((e) => e.id).sort()).toEqual(['dumbbell_shoulder_press', 'machine_shoulder_press']);
  });

  it('reads "assist" as assisted', () => {
    expect(normalise('assist pullup')).toBe(normalise('assisted pullup'));
  });
});
