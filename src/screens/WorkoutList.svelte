<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import MonthCalendar from '../components/MonthCalendar.svelte';
  import { monthLabel, monthOf } from '$lib/workouts/calendar';
  import { dayParts, formatDuration, localDate } from '$lib/workouts/dates';
  import {
    dayNumbers,
    listWorkouts,
    newWorkout,
    planWorkout,
    placeInDay,
    workoutLength,
    workoutState,
    type WorkoutSummary,
  } from '$lib/workouts/workouts';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { isSample, removeSamples } from '$lib/workouts/samples';
  import { shown } from '$lib/ui/calendar.svelte';
  import { blocksPath, exercisesPath, go, workoutPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';

  // A month's calendar, and under it that month's workouts, newest first - or one day's, picked
  // on the calendar. Each shows its name first with its length beside it - or, while it hasn't
  // ended, a green dot that it's in progress - its exercises under the name, and its day in a
  // small calendar block at the right

  // Undefined until the first read
  let workouts = $state.raw<WorkoutSummary[] | undefined>(undefined);
  $effect(() => watch(listWorkouts, (read) => (workouts = read)));
  let blocks = $state.raw<Block[]>([]);
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read)));

  // For "In progress": a workout ends two hours after its last change, with no write to say so
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });

  const today = $derived(localDate(new Date(now)));
  const month = $derived(shown.month ?? monthOf(today));
  const inMonth = $derived((workouts ?? []).filter((w) => monthOf(w.workout.date) === month));
  const listed = $derived(shown.day ? inMonth.filter((w) => w.workout.date === shown.day) : inMonth);

  // Workouts on each day of the month, for the calendar, and the days with only planned ones
  const counts = $derived.by(() => {
    const out = new Map<string, number>();
    for (const { workout } of inMonth) out.set(workout.date, (out.get(workout.date) ?? 0) + 1);
    return out;
  });
  const plannedDays = $derived.by(() => {
    const done = new Set(inMonth.filter((w) => !w.workout.planned).map((w) => w.workout.date));
    return new Set(inMonth.filter((w) => w.workout.planned && !done.has(w.workout.date)).map((w) => w.workout.date));
  });

  // For each workout's link: its date, and its number in the day from the second one on
  const numbers = $derived(dayNumbers((workouts ?? []).map((w) => w.workout)));

  // Back as far as the first workout (newest first, so the last one)
  const first = $derived(workouts?.length ? monthOf(workouts.at(-1)!.workout.date) : monthOf(today));

  function show(m: string) {
    shown.month = m === monthOf(today) ? null : m;
    shown.day = null;
  }

  // A day lists just its workouts, until the same day again or "Whole month"
  function pickDay(day: string) {
    shown.day = shown.day === day ? null : day;
  }

  // "Thu, Nov 26"
  const shortDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  // "13 workouts in November", "1 workout on Thu, Nov 26"
  const heading = $derived.by(() => {
    const n = listed.length;
    const what = n === 1 ? 'workout' : 'workouts';
    if (!shown.day) return { n, words: `${what} in ${monthLabel(month)}` };
    // Short, so "Whole month" fits beside it on a phone
    return { n, words: `${what} on ${shortDay(shown.day)}` };
  });

  // A later day picked: the button plans a workout on it, rather than starting one today
  const planning = $derived(shown.day && shown.day > today ? shown.day : null);

  // Sample workouts from a first visit, until the user starts one of their own
  const samples = $derived((workouts ?? []).some((w) => isSample(w.workout)));

  async function start() {
    if (samples) await removeSamples();
    const place = (await placeInDay(planning ? await planWorkout(planning) : await newWorkout()))!;
    go(workoutPath(place.date, place.n));
  }
</script>

<main>
  {#if workouts}
    <MonthCalendar {month} picked={shown.day} {counts} {plannedDays} {blocks} {first} {today} {show} pick={pickDay} />

    <!-- The eye goes to the number; the words after are quieter -->
    <div class="listed">
      <h2 id="listed"><span class="n">{heading.n}</span> {heading.words}</h2>
      {#if shown.day}<button class="text-button" onclick={() => (shown.day = null)}>Whole month</button>{/if}
    </div>
    {#if samples}
      <p class="samples">Sample workouts to look around. They go when you start your own. <button class="text-button" onclick={removeSamples}>Remove now</button></p>
    {/if}
    <!-- At the top of the list, where the new workout will show - newest first. Beside it the
         blocks, which plan workouts ahead, and every exercise's history -->
    <div class="actions">
      <button class="action new" onclick={start}
        ><Icon svg={ui.plus} size={14} />{planning ? `Plan a workout on ${shortDay(planning)}` : 'New workout'}</button
      >
      <a class="action" href={blocksPath()}>Blocks</a>
      <a class="action" href={exercisesPath}>Exercises</a>
    </div>
    {#if listed.length}
      <ul class="cards" aria-label="Workouts">
        {#each listed as { workout, exerciseNames } (workout.id)}
          {@const day = dayParts(workout.date)}
          {@const state = workoutState(workout, now)}
          {@const going = state === 'going' || state === 'paused'}
          <li class="card">
            <a href={workoutPath(workout.date, numbers.get(workout.id) ?? 1)}>
              <span class="body">
                <span class="line">
                  <span class="name">{workout.name || 'Workout'}</span>
                  {#if going}
                    <span class="state"><span class="dot" aria-hidden="true"></span>In progress</span>
                  {:else if state === 'planned'}
                    <span class="length">Planned</span>
                  {:else if state === 'missed'}
                    <span class="length">Missed</span>
                  {:else}
                    <span class="length">{formatDuration(workoutLength(workout, now))}</span>
                  {/if}
                </span>
                {#if exerciseNames.length}
                  <span class="exercises">{exerciseNames.join(', ')}</span>
                {/if}
              </span>
              <span class="day" aria-hidden="true">
                <span class="weekday">{day.weekday}</span>
                <span class="date">{day.day}</span>
              </span>
            </a>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}

</main>

<style>
  main {
    flex: 1;
    padding: 16px 0 64px;
  }

  /* New workout leads: a pill (.action, app.css) as Add exercise, a size up so it is easy to
     find. Blocks and Exercises sit at the row's right, as plain pills in grey */
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 4px 0 14px;
  }

  .new {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin-right: auto;
    padding: 10px 20px;
    font-size: 1rem;
  }

  .actions a {
    color: var(--muted);
    text-decoration: none;
  }

  /* Over the list: how many, and when. Plain above its sheet, as the bucket names in Dumb Tasks */
  h2 {
    margin: 0;
    padding: 0;
    color: var(--muted);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.95rem;
    font-weight: 500;
  }

  .n {
    color: var(--text);
  }

  /* The line over the list, with "Whole month" at its right while one day shows */
  .listed {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 20px 2px 8px;
  }

  /* Over the list, quiet: the samples are not the user's */
  .samples {
    margin: 0 0 10px;
    padding: 0 2px;
    color: var(--muted);
    font-size: 0.9rem;
  }

  /* Each workout on a card of its own, with a little room between, so the list is easy to scan */
  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr); /* a long line of exercises shortens, not widens the card */
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    overflow: clip;
  }

  .cards a {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px;
    color: inherit;
    text-decoration: none;
  }

  /* The same tint as the keyboard's focus (app.css) */
  .cards a:hover {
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
    gap: 10px;
  }

  /* The workout's name leads, its length or state just after it */
  .name {
    flex: 0 1 auto;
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
