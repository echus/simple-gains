<script lang="ts">
  import Icon from './Icon.svelte';
  import { addMonths, monthCells, monthLabel, weekdayLabels } from '$lib/workouts/calendar';
  import * as ui from '$lib/ui/icons';

  // A month of days, as the done history in Dumb Tasks: the days with a workout filled in the
  // done green, today marked with a dot. A workout day opens its workout (see WorkoutList). At
  // the end of each week, how many workouts it had. The arrows step back to the first month with
  // a workout, and on to this one
  interface Props {
    month: string; // YYYY-MM
    picked: string | null; // a day with more than one workout, listed on its own
    counts: Map<string, number>; // workouts on each day
    first: string; // the first month to step back to
    today: string; // YYYY-MM-DD
    total: number; // workouts in the month
    show: (month: string) => void;
    open: (day: string) => void;
  }

  let { month, picked, counts, first, today, total, show, open }: Props = $props();

  const weekdays = weekdayLabels();
  const thisMonth = $derived(today.slice(0, 7));
  const dayLabel = (day: string) =>
    new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  // The month in rows of seven, the last filled out with blanks
  const weeks = $derived.by(() => {
    const cells = monthCells(month);
    while (cells.length % 7) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  });
  const weekTotal = (week: (string | null)[]) => week.reduce((sum, day) => sum + (day ? (counts.get(day) ?? 0) : 0), 0);
</script>

<div class="calendar">
  <div class="nav">
    <button class="arrow" aria-label="Previous month" disabled={month <= first} onclick={() => show(addMonths(month, -1))}>
      <Icon svg={ui.caretLeft} size={16} />
    </button>
    <h2 class="month">{monthLabel(month)}<span class="sum">{total}</span></h2>
    <button class="arrow" aria-label="Next month" disabled={month >= thisMonth} onclick={() => show(addMonths(month, 1))}>
      <Icon svg={ui.caretRight} size={16} />
    </button>
  </div>

  <div class="grid">
    {#each weekdays as weekday, i (i)}
      <span class="weekday" aria-hidden="true">{weekday}</span>
    {/each}
    <span aria-hidden="true"></span>
    {#each weeks as week, w (w)}
      {#each week as day, i (day ?? `blank-${w}-${i}`)}
        {#if day === null}
          <span></span>
        {:else if counts.get(day)}
          {@const n = counts.get(day)!}
          <button
            class="day worked"
            class:today={day === today}
            class:picked={day === picked}
            aria-label={n === 1
              ? `Open the workout on ${dayLabel(day)}`
              : `${n} workouts on ${dayLabel(day)}`}
            onclick={() => open(day)}>{Number(day.slice(8))}</button
          >
        {:else}
          <span class="day" class:today={day === today} class:later={day > today}>{Number(day.slice(8))}</span>
        {/if}
      {/each}
      <!-- The week's workouts: there to read, not to tap -->
      {@const n = weekTotal(week)}
      <span class="week" aria-label="{n} {n === 1 ? 'workout' : 'workouts'} that week">{n || ''}</span>
    {/each}
  </div>
</div>

<style>
  /* On the sheet's own white, with its thin border */
  .calendar {
    padding: 12px 12px 14px;
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .arrow {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: none;
    border-radius: var(--radius); /* for the focus tint */
    background: none;
    color: var(--ink-faded);
    cursor: pointer;
  }

  .arrow:hover {
    color: var(--accent);
  }

  /* Before the first workout, or after this month: nothing there */
  .arrow:disabled {
    visibility: hidden;
  }

  /* The month and its count, between the arrows */
  .month {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    color: var(--text);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.95rem;
    font-weight: 500;
    white-space: nowrap;
  }

  .sum {
    color: var(--muted);
    font-family: var(--font-body);
    font-size: 0.85em;
    font-variant-numeric: tabular-nums;
  }

  /* Seven days, then the week's count in a narrow column */
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr) 22px;
    gap: 4px;
  }

  .week {
    display: grid;
    place-items: center;
    color: var(--done);
    font-size: 0.8rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .weekday {
    padding-bottom: 2px;
    color: var(--muted);
    font-size: 0.75rem;
    text-align: center;
  }

  /* A day: just its date, quiet. Fixed height, so the month doesn't grow tall on a computer */
  .day {
    position: relative;
    display: grid;
    place-items: center;
    height: 36px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  /* Still to come this month: fainter */
  .later {
    color: var(--icon-quiet);
    opacity: 0.6;
  }

  /* A day with a workout: the done green wash, the date in ink */
  .worked {
    background: var(--fill-done);
    color: var(--text);
    font-weight: 500;
    cursor: pointer;
  }

  @media (hover: hover) {
    .worked:not(.picked):hover {
      box-shadow: inset 0 0 0 1px var(--done);
    }
  }

  /* A day with more than one workout, listed on its own: a ring in the tick's green */
  .picked {
    box-shadow: inset 0 0 0 2px var(--done);
  }

  /* Today: a dot under the date */
  .today::after {
    content: '';
    position: absolute;
    bottom: 4px;
    left: 50%;
    width: 4px;
    height: 4px;
    margin-left: -2px;
    border-radius: 50%;
    background: currentColor;
  }
</style>
