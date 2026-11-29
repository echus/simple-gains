<script lang="ts">
  import Icon from './Icon.svelte';
  import { addMonths, monthCells, monthLabel, weekdayLabels } from '$lib/workouts/calendar';
  import * as ui from '$lib/ui/icons';

  // A month of days, as the done history in Dumb Tasks: the days with a workout filled in the
  // done green, days with only planned ones outlined, today marked with a dot. A workout day,
  // or any day from today on, lists just that day (see WorkoutList) - a later one to plan a
  // workout on. The arrows step back to the first month with a workout, and on a year ahead
  interface Props {
    month: string; // YYYY-MM
    picked: string | null; // the day listed on its own, if one is
    counts: Map<string, number>; // workouts on each day
    plannedDays: Set<string>; // the days with only planned workouts
    first: string; // the first month to step back to
    today: string; // YYYY-MM-DD
    show: (month: string) => void;
    pick: (day: string) => void;
  }

  let { month, picked, counts, plannedDays, first, today, show, pick }: Props = $props();

  const weekdays = weekdayLabels();
  const lastMonth = $derived(addMonths(today.slice(0, 7), 12));
  const dayLabel = (day: string) =>
    new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

</script>

<div class="calendar">
  <div class="nav">
    <button class="arrow" aria-label="Previous month" disabled={month <= first} onclick={() => show(addMonths(month, -1))}>
      <Icon svg={ui.caretLeft} size={16} />
    </button>
    <!-- The month's name lists the whole month, after a day was picked -->
    <h2 class="month-heading">
      <button class="month" aria-label="Show every workout in {monthLabel(month)}" onclick={() => show(month)}
        >{monthLabel(month)}</button
      >
    </h2>
    <button class="arrow" aria-label="Next month" disabled={month >= lastMonth} onclick={() => show(addMonths(month, 1))}>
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
          class:planned={plannedDays.has(day)}
          class:later={day > today && !plannedDays.has(day)}
          class:today={day === today}
          class:picked={day === picked}
          aria-pressed={day === picked}
          aria-label="{n} {plannedDays.has(day) ? 'planned ' : ''}{n === 1 ? 'workout' : 'workouts'} on {dayLabel(day)}{day === today ? ', today' : ''}"
          onclick={() => pick(day)}>{Number(day.slice(8))}</button
        >
      {:else if day >= today}
        <!-- Free to plan a workout on -->
        <button
          class="day free"
          class:today={day === today}
          class:later={day > today}
          class:picked={day === picked}
          aria-pressed={day === picked}
          aria-label="Nothing on {dayLabel(day)}{day === today ? ', today' : ''}"
          onclick={() => pick(day)}>{Number(day.slice(8))}</button
        >
      {:else}
        <span class="day" class:today={day === today}>{Number(day.slice(8))}</span>
      {/if}
    {/each}
  </div>
</div>

<style>
  /* Straight on the page, with no panel: an overview over the list's sheet. The month sits in
     the middle at its own width, so the days stay square and close together on a wide screen */
  .calendar {
    --cell: 40px;
    --gap: 4px;
    display: grid;
    justify-content: center;
    grid-template-columns: min(100%, calc(7 * var(--cell) + 6 * var(--gap)));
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

  .month-heading {
    margin: 0;
  }

  /* The month, between the arrows: words, with a tint under the pointer */
  .month {
    padding: 4px 12px;
    border: none;
    border-radius: 999px;
    background: none;
    color: var(--text);
    cursor: pointer;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.95rem;
    font-weight: 500;
    white-space: nowrap;
  }

  .month:hover {
    background: var(--tint-focus);
  }


  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: var(--gap);
  }

  .weekday {
    padding-bottom: 2px;
    color: var(--muted);
    font-size: 0.75rem;
    text-align: center;
  }

  /* A day: just its date, quiet. Square, at most --cell wide (see .calendar) */
  .day {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 1;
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
    background: var(--fill-day);
    color: var(--text);
    font-weight: 500;
    cursor: pointer;
  }

  @media (hover: hover) {
    .worked:not(.picked):hover {
      box-shadow: inset 0 0 0 1px var(--done-ink);
    }
  }

  /* Only planned: a dashed outline of the done green, no fill - filled once it's done. Dashed, so
     it's not taken for the solid ring of the day picked */
  .worked.planned {
    background: none;
    border: 1.5px dashed var(--done-ink);
  }

  /* A day from today on, free to plan on */
  .free {
    cursor: pointer;
  }

  @media (hover: hover) {
    .free:not(.picked):hover {
      background: var(--tint-focus);
    }
  }

  /* The day listed on its own: a ring in the tick's green */
  .day.picked {
    box-shadow: inset 0 0 0 2px var(--done-ink);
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
