<script lang="ts">
  import Icon from './Icon.svelte';
  import { addMonths, monthCells, monthLabel, weekdayLabels } from '$lib/workouts/calendar';
  import * as ui from '$lib/ui/icons';

  // A month of days, as the done history in Dumb Tasks: the days with a workout filled in the
  // done green, today marked with a dot. A day with a workout picks it; the month pill shows the
  // whole month again. The arrows step back to the first month with a workout, and on to this one
  interface Props {
    month: string; // YYYY-MM
    picked: string | null; // a day, or null for the whole month
    counts: Map<string, number>; // workouts on each day
    first: string; // the first month to step back to
    today: string; // YYYY-MM-DD
    total: number; // workouts in the month
    show: (month: string, day: string | null) => void;
  }

  let { month, picked, counts, first, today, total, show }: Props = $props();

  const weekdays = weekdayLabels();
  const thisMonth = $derived(today.slice(0, 7));
  const dayLabel = (day: string) =>
    new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
</script>

<div class="calendar">
  <div class="nav">
    <button class="arrow" aria-label="Previous month" disabled={month <= first} onclick={() => show(addMonths(month, -1), null)}>
      <Icon svg={ui.caretLeft} size={16} />
    </button>
    <!-- The month, with its total, lists the whole month: raised like a switch's chosen option
         while it's what shows -->
    <button
      class="month"
      aria-pressed={picked === null}
      aria-label="Show every workout in {monthLabel(month)}"
      onclick={() => show(month, null)}
      >{monthLabel(month)}<span class="sum">{total}</span></button
    >
    <button class="arrow" aria-label="Next month" disabled={month >= thisMonth} onclick={() => show(addMonths(month, 1), null)}>
      <Icon svg={ui.caretRight} size={16} />
    </button>
  </div>

  <div class="grid">
    {#each weekdays as weekday, i (i)}
      <span class="weekday" aria-hidden="true">{weekday}</span>
    {/each}
    {#each monthCells(month) as day, i (day ?? `blank-${i}`)}
      {#if day === null}
        <span></span>
      {:else if counts.get(day)}
        {@const n = counts.get(day)!}
        <button
          class="day worked"
          class:today={day === today}
          class:picked={day === picked}
          aria-pressed={day === picked}
          aria-label="{n} {n === 1 ? 'workout' : 'workouts'} on {dayLabel(day)}{day === today ? ', today' : ''}"
          onclick={() => show(month, day === picked ? null : day)}>{Number(day.slice(8))}</button
        >
      {:else}
        <span class="day" class:today={day === today} class:later={day > today}>{Number(day.slice(8))}</span>
      {/if}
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

  /* A pill, raised (as .action and the switch's chosen option, app.css) while the whole month
     shows; flat once a day is picked */
  .month {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 6px 14px;
    border: none;
    border-radius: 999px;
    background: none;
    color: var(--text);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.95rem;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
  }

  .month:hover {
    background: var(--tint-focus);
  }

  .month[aria-pressed='true'] {
    background: var(--raised);
    box-shadow:
      0 0 0 1px var(--glow-ring),
      0 1px 2px rgb(0 0 0 / 0.15);
  }

  .sum {
    color: var(--muted);
    font-family: var(--font-body);
    font-size: 0.85em;
    font-variant-numeric: tabular-nums;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 4px;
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

  /* The day shown in the list: a ring in the tick's green */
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
