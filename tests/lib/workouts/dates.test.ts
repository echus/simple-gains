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
