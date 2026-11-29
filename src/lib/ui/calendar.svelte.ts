// What the workout list's calendar shows: a month, and maybe one day in it. Kept while the app
// is open, so coming back from a workout leaves it where it was. null: this month.
export const shown = $state({ month: null as string | null, day: null as string | null });
