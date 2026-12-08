<script lang="ts">
  import { dayParts, formatDuration } from '$lib/workouts/dates';
  import { workoutLength, workoutState, type WorkoutSummary } from '$lib/workouts/workouts';

  // A session in a day's or a month's list, on the calendar and under This week: its name with
  // its length beside it - or "In progress", "Planned", "Missed" - its exercises under the name,
  // and its day at the right. Planned or missed - never done - it has a dashed outline, as its day
  let { summary, href, now }: { summary: WorkoutSummary; href: string; now: number } = $props();

  const workout = $derived(summary.workout);
  const day = $derived(dayParts(workout.date));
  const state = $derived(workoutState(workout, now));
  const length = $derived(workoutLength(workout, now));
</script>

<li class="card" class:planned={state === 'planned' || state === 'missed'}>
  <a {href}>
    <span class="body">
      <span class="line">
        <span class="name">{workout.name || 'Session'}</span>
        {#if state === 'going' || state === 'paused'}
          <span class="state"><span class="dot" aria-hidden="true"></span>In progress</span>
        {:else if state === 'planned'}
          <span class="length">Planned</span>
        {:else if state === 'missed'}
          <span class="length">Missed</span>
        {:else if length !== null}
          <span class="length">{formatDuration(length)}</span>
        {/if}
      </span>
      {#if summary.exerciseNames.length}
        <span class="exercises">{summary.exerciseNames.join(', ')}</span>
      {/if}
    </span>
    <span class="day" aria-hidden="true">
      <span class="weekday">{day.weekday}</span>
      <span class="date">{day.day}</span>
    </span>
  </a>
</li>

<style>
  li {
    overflow: clip;
  }

  a {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 16px;
    color: inherit;
    text-decoration: none;
  }

  a:hover {
    background: var(--tint-focus);
  }

  /* A small calendar leaf: the weekday over the day of the month */
  .day {
    flex: none;
    display: grid;
    justify-items: center;
    width: 36px;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }

  .weekday {
    color: var(--muted);
    font-size: 0.75rem;
  }

  .date {
    font-size: 1.25rem;
    font-weight: 500;
  }

  .body {
    flex: 1;
    min-width: 0;
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .length {
    flex: none;
    color: var(--muted);
    font-size: 0.9em;
    font-variant-numeric: tabular-nums;
  }

  /* In progress: the done green, with a dot that breathes so it reads as live */
  .state {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--done-ink);
    font-size: 0.9em;
    font-weight: 500;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--done-ink);
    animation: breathe 2s ease-in-out infinite;
  }

  @keyframes breathe {
    50% {
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dot {
      animation: none;
    }
  }

  .exercises {
    display: block;
    margin-top: 2px;
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
