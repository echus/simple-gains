import { describe, expect, it } from 'vitest';
import { addMonths, dayInfo, dayLabel, monthCells, monthLabel, monthOf, monthWeeks, weekdayLabels } from '$lib/workouts/calendar';

describe('calendar', () => {
  it('steps months across years', () => {
    expect(addMonths('2026-11', 1)).toBe('2026-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthOf('2026-11-26')).toBe('2026-11');
  });

  it('lays a month out in weeks from Monday', () => {
    const cells = monthCells('2026-11'); // 1 November 2026 is a Sunday
    expect(cells.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(cells.at(-1)).toBe('2026-11-30');
    expect(cells.filter(Boolean)).toHaveLength(30);
    expect(monthCells('2026-02').filter(Boolean)).toHaveLength(28);
  });

  it('fills the weeks at either end with the days of the months beside it', () => {
    const weeks = monthWeeks('2026-11'); // Monday 26 October to Sunday 6 December
    expect(weeks).toHaveLength(42);
    expect(weeks[0]).toEqual({ day: '2026-10-26', inMonth: false });
    expect(weeks[6]).toEqual({ day: '2026-11-01', inMonth: true });
    expect(weeks.at(-1)).toEqual({ day: '2026-12-06', inMonth: false });
    expect(weeks.filter((w) => w.inMonth)).toHaveLength(30);
    expect(monthWeeks('2027-02')).toHaveLength(28); // 1 February 2027 is a Monday
  });

  it('marks a day done once one session on it is, else planned', () => {
    const info = dayInfo([
      { date: '2026-11-26', planned: true },
      { date: '2026-11-26' },
      { date: '2026-11-27', planned: true },
    ]);
    expect(info.get('2026-11-26')).toEqual({ n: 2, state: 'done' });
    expect(info.get('2026-11-27')).toEqual({ n: 1, state: 'planned' });
    expect(dayLabel('2026-11-27', info.get('2026-11-27'), '2026-11-27')).toMatch(/^1 planned session on .+, today$/);
    expect(dayLabel('2026-11-28', undefined, '2026-11-27')).toMatch(/^Nothing on /);
  });

  it('names seven weekdays and the month', () => {
    expect(weekdayLabels()).toHaveLength(7);
    const now = new Date(2026, 10, 29);
    expect(monthLabel('2026-11', now)).toBe(new Date(2026, 10, 1).toLocaleDateString(undefined, { month: 'long' }));
    expect(monthLabel('2025-12', now)).toContain('2025');
  });
});
