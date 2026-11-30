// What the home page's calendar shows: a month, and maybe one day in it. Kept while the app is
// open, so coming back from a workout leaves it where it was. month null: this month. The list
// under it shows only once asked for: a day picked, or the whole month (`listed`).
export const shown = $state({ month: null as string | null, day: null as string | null, listed: false });
