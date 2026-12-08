<script lang="ts">
  import MonthCalendar from '../components/MonthCalendar.svelte';
  import { monthLabel, monthOf } from '$lib/workouts/calendar';
  import { dayParts, formatDuration, localDate } from '$lib/workouts/dates';
  import { dayNumbers, listWorkouts, workoutLength, workoutState, type WorkoutSummary } from '$lib/workouts/workouts';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { shown } from '$lib/ui/calendar.svelte';
  import { workoutPath } from '$lib/ui/routes.svelte';

  // A month's calendar, from This week on Today, to look back over the sessions done and ahead
  // at the ones planned. Under it one day's sessions - today until another day is picked - or
  // the whole month's, newest first. Each shows its name with its length beside it - or "In
  // progress", "Planned", "Missed" - its exercises under the name, and its day at the right

  // Undefined until the first read
  let workouts = $state.raw<WorkoutSummary[] | undefined>(undefined);
  $effect(() => watch(listWorkouts, (read) => (workouts = read)));
  let blocks = $state.raw<Block[]>([]);
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read.filter((b) => !b.archived))));

  // For "In progress": a session ends two hours after its last change, with no write to say so
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });

  const today = $derived(localDate(new Date(now)));
  const month = $derived(shown.month ?? monthOf(today));
  const inMonth = $derived((workouts ?? []).filter((w) => monthOf(w.workout.date) === month));
  // The day picked - today until another is - or none while the whole month is listed
  const picked = $derived(shown.whole ? null : (shown.day ?? today));
  const listed = $derived(picked ? inMonth.filter((w) => w.workout.date === picked) : inMonth);

  // Sessions on each day of the month, for the calendar, and the days with only planned ones
  const counts = $derived.by(() => {
    const out = new Map<string, number>();
    for (const { workout } of inMonth) out.set(workout.date, (out.get(workout.date) ?? 0) + 1);
    return out;
  });
  const plannedDays = $derived.by(() => {
    const done = new Set(inMonth.filter((w) => !w.workout.planned).map((w) => w.workout.date));
    return new Set(inMonth.filter((w) => w.workout.planned && !done.has(w.workout.date)).map((w) => w.workout.date));
  });

  // For each session's link: its date, and its number in the day from the second one on
  const numbers = $derived(dayNumbers((workouts ?? []).map((w) => w.workout)));

  // Back as far as the first session (newest first, so the last one)
  const first = $derived(workouts?.length ? monthOf(workouts.at(-1)!.workout.date) : monthOf(today));

  // Back to this month: today picked again. Another month: listed whole
  function show(m: string) {
    shown.month = m === monthOf(today) ? null : m;
    shown.day = null;
    shown.whole = m !== monthOf(today);
  }

  // A day lists just its sessions, until another day, the month's name or "Whole month"
  function pickDay(day: string) {
    shown.day = day === today ? null : day;
    shown.whole = false;
  }

  function listMonth() {
    shown.whole = true;
  }

  // "Thu, Nov 26"
  const shortDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  // "13 sessions in November", "1 session on Thu, Nov 26", "1 planned session on Mon, Dec 7",
  // "No sessions on Tue, Dec 8" - planned when every one listed is
  const heading = $derived.by(() => {
    const n = listed.length;
    const planned = n > 0 && listed.every((w) => w.workout.planned);
    const what = n === 1 ? 'session' : 'sessions';
    const count = n || 'No';
    if (!picked) return { n: count, planned, words: `${what} in ${monthLabel(month)}` };
    // Short, so "Whole month" fits beside it on a phone
    return { n: count, planned, words: `${what} on ${shortDay(picked)}` };
  });
</script>

<main>
  {#if workouts}
    <section class="card month" aria-label="Calendar">
      <MonthCalendar
        {month}
        {picked}
        {counts}
        {plannedDays}
        {blocks}
        {first}
        {today}
        listed={shown.whole}
        {show}
        pick={pickDay}
        list={listMonth}
      />
    </section>

    <!-- A day's sessions, or the month's. The eye goes to the number; the words after are quieter -->
    <div class="listed">
      <h2><span class="n">{heading.n}</span> {#if heading.planned}<span class="planned-word">planned</span>{' '}{/if}{heading.words}</h2>
      {#if picked}<button class="text-button" onclick={listMonth}>Whole month</button>{/if}
    </div>
    {#if listed.length}
      <ul class="cards" aria-label="Sessions">
        {#each listed as { workout, exerciseNames } (workout.id)}
          {@const day = dayParts(workout.date)}
          {@const state = workoutState(workout, now)}
          <!-- Planned or missed - never done - a dashed outline, as its day on the calendar -->
          <li class="card" class:planned={state === 'planned' || state === 'missed'}>
            <a href={workoutPath(workout.date, numbers.get(workout.id) ?? 1)}>
              <span class="body">
                <span class="line">
                  <span class="name">{workout.name || 'Session'}</span>
                  {#if state === 'going' || state === 'paused'}
                    <span class="state"><span class="dot" aria-hidden="true"></span>In progress</span>
                  {:else if state === 'planned'}
                    <span class="length">Planned</span>
                  {:else if state === 'missed'}
                    <span class="length">Missed</span>
                  {:else}
                    {@const length = workoutLength(workout, now)}
                    {#if length !== null}<span class="length">{formatDuration(length)}</span>{/if}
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
    padding: 4px 0 64px;
  }

  .month {
    padding: 14px 12px 16px;
  }

  h2 {
    margin: 0;
    color: var(--muted);
    font-size: 0.95rem;
    font-weight: 400;
  }

  .n {
    color: var(--text);
    font-weight: 500;
  }

  /* "planned" in the line over the list: in ink, in a dashed pill as its days and cards */
  .planned-word {
    padding: 0 6px;
    border: 1px dashed var(--border-strong);
    border-radius: 999px;
    color: var(--text);
  }

  /* The line over the list, with "Whole month" at its right while one day shows */
  .listed {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 20px 4px 10px;
  }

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
    padding: 12px 16px;
    color: inherit;
    text-decoration: none;
  }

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
