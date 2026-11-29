// Which exercises show last time's sets, by item id: each card its own, kept while the app is
// open. Shut to start - the sets start from last time, so it's for looking back once they've
// changed (see ExerciseCard)
export const lastTimeShown = $state<Record<string, boolean>>({});
