// Which half of Plan shows: the workouts, or the blocks that schedule them. Kept while the app is
// open, so coming back from an editor leaves it where it was.
export const planTab = $state({ current: 'workouts' as 'workouts' | 'blocks' });
