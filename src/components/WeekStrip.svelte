<script lang="ts">
  import { calendarPath } from '$lib/ui/routes.svelte';

  // This week on Today, Monday first: a circle a day - mint with a tick once a session is done,
  // a dashed ring while one is only planned, a dark ring round today, a small dot for rest. The
  // whole card opens the month's calendar
  interface Day {
    date: string;
    letter: string;
    long: string;
    state: 'done' | 'planned' | 'rest';
    today: boolean;
  }
  let { days }: { days: Day[] } = $props();

  const WORDS = { done: 'done', planned: 'planned', rest: 'nothing' } as const;
  const summary = $derived(days.map((d) => `${d.long} ${WORDS[d.state]}`).join(', '));
</script>

<a class="card week" href={calendarPath}>
  <span class="head"><span class="title">This week</span><span class="more">Calendar ›</span></span>
  <span class="days" role="img" aria-label={summary}>
    {#each days as day (day.date)}
      <span class="day" class:today={day.today}>
        <span class="letter">{day.letter}</span>
        <span class="mark {day.state}">
          {#if day.state === 'done'}
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"
              ><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg
            >
          {:else if day.state === 'rest'}
            <span class="dot"></span>
          {/if}
        </span>
      </span>
    {/each}
  </span>
</a>

<style>
  .week {
    display: grid;
    gap: 10px;
    padding: 14px 16px 16px;
    color: inherit;
    text-decoration: none;
  }

  .week:hover {
    background: color-mix(in srgb, var(--text) 3%, var(--surface));
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .title {
    font-weight: 600;
  }

  .more {
    color: var(--muted);
    font-size: 0.875rem;
  }

  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 4px;
  }

  .day {
    display: grid;
    justify-items: center;
    gap: 6px;
  }

  .letter {
    color: var(--muted);
    font-size: 0.75rem;
  }

  .today .letter {
    color: var(--text);
    font-weight: 600;
  }

  .mark {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
  }

  .mark.done {
    background: var(--done);
    color: var(--on-done);
  }

  .mark.planned {
    border: 1.5px dashed var(--border-strong);
  }

  .today .mark {
    box-shadow: 0 0 0 2px var(--text);
  }

  .today .mark.planned {
    border-color: transparent;
  }

  .dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--icon-quiet);
  }
</style>
