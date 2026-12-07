// What the home page's calendar shows: a month, and under it either one day's workouts or the
// whole month's - always one of the two. Kept while the app is open, so coming back from a
// workout leaves it where it was. month null: this month. day null: today. whole: the month
// listed, with no day picked.
export const shown = $state({ month: null as string | null, day: null as string | null, whole: false });
