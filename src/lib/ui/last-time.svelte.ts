// Whether last time's sets show under each exercise: one switch for every card, kept while the
// app is open. Shut to start - the sets start from last time, so it's for looking back once
// they've changed (see ExerciseCard)
export const lastTimeShown = $state({ open: false });
