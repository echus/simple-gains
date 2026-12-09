<script lang="ts">
  import CalendarHead from './CalendarHead.svelte';
  import DayCell from './DayCell.svelte';
  import TodayChip from './TodayChip.svelte';
  import { addMonths, monthLabel, monthWeeks, weekdayLabels, type DayInfo } from '$lib/workouts/calendar';
  import { blockEnd, blockWeek } from '$lib/workouts/blocks';
  import { formatDate } from '$lib/workouts/dates';
  import { planPath } from '$lib/ui/routes.svelte';
  import type { Block } from '$lib/types';

  // A month of days in whole weeks, each day as on This week (see DayCell), the days of the
  // months either side faded. A day lists just its sessions (see Calendar). The arrows step
  // back to the first month with a session, and on a year ahead. Away from today - another
  // day, month or the whole month listed - a Today chip beside them picks today again. A line
  // under the month names each training block in it
  interface Props {
    month: string; // YYYY-MM
    picked: string | null; // the day listed on its own - none while the whole month is
    info: Map<string, DayInfo>; // the days with sessions
    blocks: Block[];
    first: string; // the first month to step back to
    today: string; // YYYY-MM-DD
    listed: boolean; // the whole month's sessions listed under it
    show: (month: string) => void;
    pick: (day: string) => void;
    list: () => void; // the month's name tapped: its sessions listed
  }

  let { month, picked, info, blocks, first, today, listed, show, pick, list }: Props = $props();

  const weekdays = weekdayLabels();
  const lastMonth = $derived(addMonths(today.slice(0, 7), 12));

  // The blocks with a day in this month, earliest first
  const shownBlocks = $derived(
    blocks
      .filter((b) => b.start && b.start <= `${month}-31` && blockEnd(b) >= `${month}-01`)
      .toSorted((a, b) => (a.start < b.start ? -1 : 1)),
  );

  // "Hypertrophy · week 3 of 8" while it runs, when it starts or ended otherwise
  function blockLine(b: Block): string {
    const week = blockWeek(b, today);
    if (week) return `week ${week} of ${b.weeks}`;
    if (b.start > today) return `starts ${formatDate(b.start)}, ${b.weeks} ${b.weeks === 1 ? 'week' : 'weeks'}`;
    return `ended ${formatDate(blockEnd(b))}`;
  }
</script>

<CalendarHead unit="month" canBack={month > first} canOn={month < lastMonth} back={() => show(addMonths(month, -1))} on={() => show(addMonths(month, 1))}>
  {#snippet title()}
    <!-- The month's name lists the whole month -->
    <button class="month" aria-label="Show every session in {monthLabel(month)}" aria-pressed={listed} onclick={list}>{monthLabel(month)}</button>
  {/snippet}
  {#snippet extra()}
    {#if picked !== today}<TodayChip onclick={() => pick(today)} />{/if}
  {/snippet}
</CalendarHead>

<div class="grid">
  {#each weekdays as weekday, i (i)}
    <span class="weekday" aria-hidden="true">{weekday}</span>
  {/each}
  {#each monthWeeks(month) as { day, inMonth } (day)}
    <DayCell {day} info={info.get(day)} {today} picked={day === picked} outside={!inMonth} {pick} />
  {/each}
</div>

{#if shownBlocks.length}
  <ul class="blocks" aria-label="Blocks">
    {#each shownBlocks as b (b.id)}
      <li>
        <a href={planPath(b.id)}><span class="block-name">{b.name}</span> · {blockLine(b)}</a>
      </li>
    {/each}
  </ul>
{/if}

<style>
  /* The month's name as the head's title: words, with a tint while its sessions are listed */
  .month {
    margin-left: -8px;
    padding: 4px 8px;
    border: none;
    border-radius: 999px;
    background: none;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }

  .month:hover,
  .month[aria-pressed='true'] {
    background: var(--tint-focus);
  }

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

  /* Under the month, quiet: the name in ink and its week in grey. Each opens its block */
  .blocks {
    display: grid;
    gap: 2px;
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
    text-align: center;
  }

  .blocks a {
    display: block;
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.85rem;
    text-decoration: none;
  }

  .blocks a:hover {
    color: var(--text);
  }

  .block-name {
    color: var(--text);
    font-weight: 500;
  }
</style>
