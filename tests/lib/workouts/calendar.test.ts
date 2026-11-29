import { describe, expect, it } from 'vitest';
import { addMonths, monthCells, monthLabel, monthOf, weekdayLabels } from '$lib/workouts/calendar';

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

  it('names seven weekdays and the month', () => {
    expect(weekdayLabels()).toHaveLength(7);
    const now = new Date(2026, 10, 29);
    expect(monthLabel('2026-11', now)).toBe(new Date(2026, 10, 1).toLocaleDateString(undefined, { month: 'long' }));
    expect(monthLabel('2025-12', now)).toContain('2025');
  });
});
