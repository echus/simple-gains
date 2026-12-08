// The day picked on This week and on the calendar - one for both, so the calendar opens on the
// day picked in the week and the week on the day picked in the calendar. Kept while the app is
// open, so coming back from a session leaves it where it was, but back on today once the app
// has been away a while. month null: the picked day's month. day null: today. whole: the month
// listed, with no day picked.
export const shown = $state({ month: null as string | null, day: null as string | null, whole: false });

const AWAY = 15 * 60 * 1000;

if (typeof document !== 'undefined') {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > AWAY) showToday();
  });
}

/** Picks a day: it lists on its own, in its own month. */
export function pickDay(day: string, today: string) {
  Object.assign(shown, { month: null, day: day === today ? null : day, whole: false });
}

/** Back on today, as when the app opens. */
export function showToday() {
  Object.assign(shown, { month: null, day: null, whole: false });
}
