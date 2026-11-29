// Hash routes, so the system back button stays inside the installed app.

// A workout's link is its day, and its number in that day from the second one on, earliest
// first: #/2026-11-29, #/2026-11-29/2 (see dayNumber)
export type Route = { screen: 'list' } | { screen: 'workout'; date: string; n: number } | { screen: 'import' };

export function parseRoute(hash: string): Route {
  const workout = hash.match(/^#\/(\d{4}-\d{2}-\d{2})(?:\/(\d+))?$/);
  if (workout) return { screen: 'workout', date: workout[1], n: Number(workout[2] ?? 1) };
  if (hash === '#/import') return { screen: 'import' };
  return { screen: 'list' };
}

export const workoutPath = (date: string, n: number) => (n > 1 ? `#/${date}/${n}` : `#/${date}`);
export const listPath = '#/';
export const importPath = '#/import';

const state = $state({ route: parseRoute(location.hash) });

addEventListener('hashchange', () => {
  state.route = parseRoute(location.hash);
});

export const router = {
  get route() {
    return state.route;
  },
};

/** Goes to a screen. Sets the route at once: hashchange comes a moment later. */
export function go(path: string) {
  location.hash = path;
  state.route = parseRoute(path);
}
