<script lang="ts">
  import MonthCalendar from '../components/MonthCalendar.svelte';
  import SessionCard from '../components/SessionCard.svelte';
  import { dayInfo, monthLabel, monthOf } from '$lib/workouts/calendar';
  import { localDate } from '$lib/workouts/dates';
  import { dayNumbers, listWorkouts, type WorkoutSummary } from '$lib/workouts/workouts';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { pickDay, shown } from '$lib/ui/calendar.svelte';
  import { workoutPath } from '$lib/ui/routes.svelte';

  // A month's calendar, from This week on Today, to look back over the sessions done and ahead
  // at the ones planned. It opens on the day picked in the week. Under it that day's sessions -
  // today until another day is picked - or the whole month's, newest first (see SessionCard)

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
  const month = $derived(shown.month ?? monthOf(shown.day ?? today));
  const inMonth = $derived((workouts ?? []).filter((w) => monthOf(w.workout.date) === month));
  // The day picked - today until another is - or none while the whole month is listed
  const picked = $derived(shown.whole ? null : (shown.day ?? today));
  const listed = $derived(picked ? (workouts ?? []).filter((w) => w.workout.date === picked) : inMonth);

  // Each day's sessions, for the calendar - the days of the months either side too
  const info = $derived(dayInfo((workouts ?? []).map((w) => w.workout)));

  // For each session's link: its date, and its number in the day from the second one on
  const numbers = $derived(dayNumbers((workouts ?? []).map((w) => w.workout)));

  // Back as far as the first session (newest first, so the last one)
  const first = $derived(workouts?.length ? monthOf(workouts.at(-1)!.workout.date) : monthOf(today));

  // Back to this month: today picked again. Another month: listed whole
  function show(m: string) {
    const here = m === monthOf(today);
    Object.assign(shown, { month: here ? null : m, day: null, whole: !here });
  }

  function listMonth() {
    Object.assign(shown, { month, whole: true });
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
      <MonthCalendar {month} {picked} {info} {blocks} {first} {today} listed={shown.whole} {show} pick={(day) => pickDay(day, today)} list={listMonth} />
    </section>

    <!-- A day's sessions, or the month's. The eye goes to the number; the words after are quieter -->
    <div class="listed">
      <h2><span class="n">{heading.n}</span> {#if heading.planned}<span class="planned-word">planned</span>{' '}{/if}{heading.words}</h2>
      {#if picked}<button class="text-button" onclick={listMonth}>Whole month</button>{/if}
    </div>
    {#if listed.length}
      <ul class="cards" aria-label="Sessions">
        {#each listed as summary (summary.workout.id)}
          <SessionCard {summary} {now} href={workoutPath(summary.workout.date, numbers.get(summary.workout.id) ?? 1)} />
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
    padding: 8px 12px 14px 16px;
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
</style>
