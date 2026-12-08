<script lang="ts">
  import CalendarHead from './CalendarHead.svelte';
  import DayCell from './DayCell.svelte';
  import Icon from './Icon.svelte';
  import { weekdayLabels, type DayInfo } from '$lib/workouts/calendar';
  import { addDays, mondayOf } from '$lib/workouts/dates';
  import { calendarPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';

  // A week on Today, Monday first, as a row of the month's calendar (see DayCell). A day picked
  // shows its sessions under it (see WorkoutList). The arrows step a week back or on, keeping
  // the weekday, as far as the calendar's months go. Away from today, a Today chip beside them
  // picks today again. Calendar opens the month on the day picked
  interface Props {
    picked: string;
    today: string;
    info: Map<string, DayInfo>;
    first: string; // the first day to step back to
    last: string; // the last
    pick: (day: string) => void;
  }
  let { picked, today, info, first, last, pick }: Props = $props();

  const weekdays = weekdayLabels();
  const monday = $derived(mondayOf(picked));
  const days = $derived(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));

  // "This week", "Last week", "Next week", else its days: "30 Nov – 6 Dec"
  const heading = $derived.by(() => {
    const weeks = Math.round((Date.parse(`${monday}T12:00`) - Date.parse(`${mondayOf(today)}T12:00`)) / (7 * 864e5));
    if (weeks === 0) return 'This week';
    if (weeks === -1) return 'Last week';
    if (weeks === 1) return 'Next week';
    const short = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    return `${short(monday)} – ${short(days[6])}`;
  });
</script>

<section class="card week" aria-label="Week">
  <CalendarHead unit="week" canBack={monday > mondayOf(first)} canOn={days[6] < last} back={() => pick(addDays(picked, -7))} on={() => pick(addDays(picked, 7))}>
    {#snippet title()}{heading}{/snippet}
    {#snippet extra()}
      {#if picked !== today}<button class="today" onclick={() => pick(today)}><Icon svg={ui.undo} size={14} />Today</button>{/if}
    {/snippet}
  </CalendarHead>
  <div class="grid">
    {#each weekdays as weekday, i (i)}
      <span class="weekday" aria-hidden="true">{weekday}</span>
    {/each}
    {#each days as day (day)}
      <DayCell {day} info={info.get(day)} {today} picked={day === picked} {pick} />
    {/each}
  </div>
  <!-- Picks the day again, so the calendar leaves a month it was left on for the day's -->
  <a class="calendar" href={calendarPath} onclick={() => pick(picked)}>View calendar ›</a>
</section>

<style>
  .week {
    display: grid;
    padding: 8px 12px 4px 16px;
  }

  /* Back to today: a grey chip, where the arrows that went away are */
  .today {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 32px;
    padding: 0 12px;
    border: none;
    border-radius: 999px;
    background: var(--fill-quiet);
    color: var(--text);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
  }

  .today:hover {
    background: color-mix(in srgb, var(--muted) 18%, transparent);
  }

  /* At the foot, on the right */
  .calendar {
    justify-self: end;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 6px;
    color: var(--muted);
    font-size: 0.875rem;
    text-decoration: none;
  }

  .calendar:hover {
    color: var(--text);
  }

  /* The month's grid, one row of it */
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px 4px;
  }

  .weekday {
    padding-bottom: 2px;
    color: var(--muted);
    font-size: 0.75rem;
    text-align: center;
  }
</style>
