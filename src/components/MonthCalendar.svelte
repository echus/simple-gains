<script lang="ts">
  import Icon from './Icon.svelte';
  import { addMonths, monthCells, monthLabel, weekdayLabels } from '$lib/workouts/calendar';
  import { blockEnd, blockWeek } from '$lib/workouts/blocks';
  import { formatDate } from '$lib/workouts/dates';
  import { blocksPath } from '$lib/ui/routes.svelte';
  import type { Block } from '$lib/types';
  import * as ui from '$lib/ui/icons';

  // A month of days, as the done history in Dumb Tasks: the days with a workout filled in the
  // done green, days with only planned ones outlined, today marked with a dot. A workout day,
  // or any day from today on, lists just that day (see WorkoutList) - a later one to plan a
  // workout on. The arrows step back to the first month with a workout, and on a year ahead.
  // A training block's weeks have a thin band under them, and a line under the month names it
  interface Props {
    month: string; // YYYY-MM
    picked: string | null; // the day listed on its own, if one is
    counts: Map<string, number>; // workouts on each day
    plannedDays: Set<string>; // the days with only planned workouts
    blocks: Block[];
    first: string; // the first month to step back to
    today: string; // YYYY-MM-DD
    show: (month: string) => void;
    pick: (day: string) => void;
  }

  let { month, picked, counts, plannedDays, blocks, first, today, show, pick }: Props = $props();

  const weekdays = weekdayLabels();
  const lastMonth = $derived(addMonths(today.slice(0, 7), 12));
  const dayLabel = (day: string) =>
    new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  // The blocks with a day in this month, earliest first
  const shownBlocks = $derived(
    blocks
      .filter((b) => b.start <= `${month}-31` && blockEnd(b) >= `${month}-01`)
      .toSorted((a, b) => (a.start < b.start ? -1 : 1)),
  );
  const inBlock = (day: string) => shownBlocks.some((b) => blockWeek(b, day) !== null);

  // "Hypertrophy · week 3 of 8" while it runs, when it starts or ended otherwise
  function blockLine(b: Block): string {
    const week = blockWeek(b, today);
    if (week) return `week ${week} of ${b.weeks}`;
    if (b.start > today) return `starts ${formatDate(b.start)}, ${b.weeks} ${b.weeks === 1 ? 'week' : 'weeks'}`;
    return `ended ${formatDate(blockEnd(b))}`;
  }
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
          class:block={inBlock(day)}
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
          class:block={inBlock(day)}
          class:today={day === today}
          class:later={day > today}
          class:picked={day === picked}
          aria-pressed={day === picked}
          aria-label="Nothing on {dayLabel(day)}{day === today ? ', today' : ''}"
          onclick={() => pick(day)}>{Number(day.slice(8))}</button
        >
      {:else}
        <span class="day" class:block={inBlock(day)} class:today={day === today}>{Number(day.slice(8))}</span>
      {/if}
    {/each}
  </div>

  {#if shownBlocks.length}
    <ul class="blocks" aria-label="Blocks">
      {#each shownBlocks as b (b.id)}
        <li>
          <a href={blocksPath(b.id)}
            ><span class="band" aria-hidden="true"></span><span class="block-text"
              ><span class="block-name">{b.name}</span> · {blockLine(b)}</span
            ></a
          >
        </li>
      {/each}
    </ul>
  {/if}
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

  /* A day in a training block: a thin band in the gap under it. Blocks run Monday to Sunday,
     so the band spans the week's row, rounded at its ends */
  .block::before {
    content: '';
    position: absolute;
    right: calc(var(--gap) / -2);
    bottom: -3px;
    left: calc(var(--gap) / -2);
    height: 2px;
    background: var(--block);
  }

  .grid > :nth-child(7n + 1).block::before {
    left: 3px;
    border-radius: 2px 0 0 2px;
  }

  .grid > :nth-child(7n).block::before {
    right: 3px;
    border-radius: 0 2px 2px 0;
  }

  .blocks {
    display: grid;
    gap: 2px;
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
  }

  .blocks a {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 0.85rem;
    text-decoration: none;
  }

  .blocks a:hover {
    color: var(--text);
  }

  .block-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .block-name {
    color: var(--text);
    font-weight: 500;
  }

  .band {
    flex: none;
    width: 14px;
    height: 3px;
    border-radius: 2px;
    background: var(--block);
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
