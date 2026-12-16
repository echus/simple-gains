// Hash routes, so the system back button stays inside the installed app.

// A workout's link is its day, and its number in that day from the second one on, earliest
// first: #/2026-11-29, #/2026-11-29/2 (see dayNumbers)
export type Route =
  | { screen: 'list' }
  | { screen: 'workout'; date: string; n: number }
  | { screen: 'exercises' }
  | { screen: 'exercise'; id: string }
  | { screen: 'import' }
  | { screen: 'plan'; block: string | null } // block: one block open, 'new' for a new one
  | { screen: 'saved'; id: string } // a workout to repeat (a template in the code)
  | { screen: 'calendar' }
  | { screen: 'archived'; kind: 'workouts' | 'blocks' }
  | { screen: 'settings' };

function parseRoute(hash: string): Route {
  const workout = hash.match(/^#\/(\d{4}-\d{2}-\d{2})(?:\/(\d+))?$/);
  if (workout) return { screen: 'workout', date: workout[1], n: Number(workout[2] ?? 1) };
  if (hash === '#/import') return { screen: 'import' };
  if (hash === '#/calendar') return { screen: 'calendar' };
  const archived = hash.match(/^#\/archived(?:\/(workouts|blocks))?$/);
  if (archived) return { screen: 'archived', kind: archived[1] === 'blocks' ? 'blocks' : 'workouts' };
  if (hash === '#/settings') return { screen: 'settings' };
  // #/blocks from before the page was Plan. Ids are ULIDs, but one made by hand may have dashes
  const plan = hash.match(/^#\/(?:plan|blocks)(?:\/([\w-]+))?$/);
  if (plan) return { screen: 'plan', block: plan[1] ?? null };
  const saved = hash.match(/^#\/w\/([\w-]+)$/);
  if (saved) return { screen: 'saved', id: saved[1] };
  if (hash === '#/e') return { screen: 'exercises' };
  const exercise = hash.match(/^#\/e\/([a-z0-9_]+)$/);
  if (exercise) return { screen: 'exercise', id: exercise[1] };
  return { screen: 'list' };
}

export const workoutPath = (date: string, n: number) => (n > 1 ? `#/${date}/${n}` : `#/${date}`);
export const listPath = '#/';
export const importPath = '#/import';
export const planPath = (block?: string) => (block ? `#/plan/${block}` : '#/plan');
export const savedPath = (id: string) => `#/w/${id}`;
export const exercisesPath = '#/e';
export const exercisePath = (id: string) => `#/e/${id}`;
export const calendarPath = '#/calendar';
export const archivedPath = (kind: 'workouts' | 'blocks') => `#/archived/${kind}`;
export const settingsPath = '#/settings';

const state = $state({ route: parseRoute(location.hash) });

addEventListener('hashchange', () => {
  state.route = parseRoute(location.hash);
});

export const router = {
  get route() {
    return state.route;
  },
};

/**
 * Points the link at the workout on screen, as its number in the day changes with its start time,
 * so a reload opens it again. Not once the screen is being left.
 */
export function relink(path: string) {
  if (state.route.screen !== 'workout' || parseRoute(location.hash).screen !== 'workout') return;
  if (location.hash !== path) history.replaceState(history.state, '', path);
}

/** Goes to a screen. Sets the route at once: hashchange comes a moment later. */
export function go(path: string) {
  location.hash = path;
  state.route = parseRoute(path);
}
