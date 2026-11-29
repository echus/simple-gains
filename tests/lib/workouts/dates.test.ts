import { describe, expect, it } from 'vitest';
import { formatElapsed, formatTime, localDate, localTime } from '$lib/workouts/dates';

const MIN = 60_000;

describe('formatElapsed', () => {
  it.each([
    [0, '0:00'],
    [5_999, '0:05'],
    [MIN, '1:00'],
    [20 * MIN + 41_000, '20:41'],
    [60 * MIN, '1:00:00'],
    [62 * MIN + 5_000, '1:02:05'],
  ])('shows %i ms as %j', (ms, text) => {
    expect(formatElapsed(ms)).toBe(text);
  });

  it('shows 0 for a start a moment ahead, as a clock that is a little off gives', () => {
    expect(formatElapsed(-5_000)).toBe('0:00');
  });
});

describe('formatTime', () => {
  it("shows the time in the browser's own style", () => {
    const expected = new Date(2000, 0, 1, 18, 5).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    expect(formatTime('18:05')).toBe(expected);
  });
});

describe('localDate and localTime', () => {
  it('use local time', () => {
    const at = new Date(2026, 0, 2, 3, 4);
    expect(localDate(at)).toBe('2026-01-02');
    expect(localTime(at)).toBe('03:04');
  });
});

describe('list dates', () => {
  it('names the month, with the year only when it is not this one', async () => {
    const { formatMonth } = await import('$lib/workouts/dates');
    const now = new Date(2026, 10, 29);
    const month = (date: Date, opts: Intl.DateTimeFormatOptions) => date.toLocaleDateString(undefined, opts);
    expect(formatMonth('2026-11-26', now)).toBe(month(new Date(2026, 10, 26), { month: 'long' }));
    expect(formatMonth('2025-12-01', now)).toBe(month(new Date(2025, 11, 1), { month: 'long', year: 'numeric' }));
  });

  it('splits a day into weekday and day of the month', async () => {
    const { dayParts } = await import('$lib/workouts/dates');
    expect(dayParts('2026-11-26').day).toBe('26');
    expect(dayParts('2026-11-26').weekday).toBe(new Date(2026, 10, 26).toLocaleDateString(undefined, { weekday: 'short' }));
  });

  it('gives a length in whole minutes', async () => {
    const { formatDuration } = await import('$lib/workouts/dates');
    expect(formatDuration(59_000)).toBe('0 min');
    expect(formatDuration(52 * MIN + 30_000)).toBe('52 min');
    expect(formatDuration(60 * MIN)).toBe('1 h');
    expect(formatDuration(65 * MIN)).toBe('1 h 5 min');
  });
});
