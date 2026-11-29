<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { dayParts, formatDuration, formatMonth } from '$lib/workouts/dates';
  import { listWorkouts, newWorkout, workoutLength, workoutState, type WorkoutSummary } from '$lib/workouts/workouts';
  import { watch } from '$lib/ui/live';
  import { go, workoutPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';

  // Every workout, newest first, grouped by month. Each shows its name first, its day in a small
  // calendar block at the left, its exercises under the name, and its length - or, while it
  // hasn't ended, a green dot that it's in progress

  // Undefined until the first read
  let workouts = $state.raw<WorkoutSummary[] | undefined>(undefined);
  $effect(() => watch(listWorkouts, (read) => (workouts = read)));

  // For "In progress": a workout ends two hours after its last change, with no write to say so
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });

  // Newest first already, so each month's workouts follow on from each other
  const months = $derived.by(() => {
    const out: { month: string; workouts: WorkoutSummary[] }[] = [];
    for (const summary of workouts ?? []) {
      const month = formatMonth(summary.workout.date);
      if (out.at(-1)?.month === month) out.at(-1)!.workouts.push(summary);
      else out.push({ month, workouts: [summary] });
    }
    return out;
  });

  async function start() {
    go(workoutPath(await newWorkout()));
  }
</script>

<main>
  <div class="top">
    <button class="action new" onclick={start}><Icon svg={ui.plus} size={12} />New workout</button>
  </div>

  {#each months as { month, workouts: inMonth } (month)}
    <section aria-label={month}>
      <h2>{month}</h2>
      <ul class="sheet" aria-label="Workouts">
        {#each inMonth as { workout, exerciseNames } (workout.id)}
          {@const day = dayParts(workout.date)}
          {@const going = workoutState(workout, now) !== 'ended'}
          <li>
            <a href={workoutPath(workout.id)}>
              <span class="day" aria-hidden="true">
                <span class="weekday">{day.weekday}</span>
                <span class="date">{day.day}</span>
              </span>
              <span class="body">
                <span class="line">
                  <span class="name">{workout.name || 'Workout'}</span>
                  {#if going}
                    <span class="state"><span class="dot" aria-hidden="true"></span>In progress</span>
                  {:else}
                    <span class="length">{formatDuration(workoutLength(workout, now))}</span>
                  {/if}
                </span>
                {#if exerciseNames.length}
                  <span class="exercises">{exerciseNames.join(', ')}</span>
                {/if}
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/each}

  {#if workouts?.length === 0}
    <p class="empty">No workouts yet.</p>
  {/if}
</main>

<style>
  main {
    flex: 1;
    padding: 8px 0 64px;
  }

  .top {
    display: flex;
    margin-bottom: 20px;
  }

  /* A pill (.action, app.css), as Add exercise */
  .new {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  section + section {
    margin-top: 20px;
  }

  /* The month, plain above its sheet, as the bucket names in Dumb Tasks */
  h2 {
    margin: 0;
    padding: 0 2px 8px;
    color: var(--muted);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.95rem;
    font-weight: 500;
  }

  /* A white sheet with a thin border, as the workout screen's */
  .sheet {
    overflow: clip;
    margin: 0;
    padding: 0;
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius);
    background: var(--surface);
    list-style: none;
  }

  li + li {
    border-top: 1px solid var(--hairline);
  }

  a {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px;
    color: inherit;
    text-decoration: none;
  }

  /* The same tint as the keyboard's focus (app.css) */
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
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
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
    gap: 12px;
  }

  /* The workout's name leads */
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1rem;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .length {
    flex: none;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  /* In progress: the done green, with a dot that breathes so it reads as live */
  .state {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--done);
    font-weight: 500;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--done);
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

  .empty {
    margin: 0 2px;
    color: var(--muted);
  }
</style>
