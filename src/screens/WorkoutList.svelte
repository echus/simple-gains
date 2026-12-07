<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import MonthCalendar from '../components/MonthCalendar.svelte';
  import { monthLabel, monthOf } from '$lib/workouts/calendar';
  import { dayParts, formatDuration, localDate } from '$lib/workouts/dates';
  import {
    dayNumbers,
    listWorkouts,
    newWorkout,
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
  import { go, planPath, workoutPath } from '$lib/ui/routes.svelte';
  import { blockWeek, planFromSaved } from '$lib/workouts/blocks';
  import { listSaved, type SavedSummary } from '$lib/workouts/saved';
  import * as ui from '$lib/ui/icons';

  // Today first: the blocks running and their week, today's workouts, and the buttons to start
  // or plan. Then a month's calendar. Under it one day's workouts - today until another day is
  // picked - or the whole month's, newest first. Each shows its name first with its length beside it - or, while it hasn't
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
  // The day picked on the calendar - today until another is - or none while the whole month is listed
  const picked = $derived(shown.whole ? null : (shown.day ?? today));
  const listed = $derived(picked ? inMonth.filter((w) => w.workout.date === picked) : inMonth);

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

  // Back to this month: today picked again. Another month: listed whole
  function show(m: string) {
    shown.month = m === monthOf(today) ? null : m;
    shown.day = null;
    shown.whole = m !== monthOf(today);
  }

  // A day lists just its workouts, until another day, the month's name or "Whole month"
  function pickDay(day: string) {
    shown.day = day === today ? null : day;
    shown.whole = false;
  }

  function listMonth() {
    shown.whole = true;
  }

  // Today: the blocks running and their week, and today's workouts
  const running = $derived(blocks.filter((b) => blockWeek(b, today)));
  // Planned first - what's still to do - then any under way, then the done ones
  const RANK = { planned: 0, going: 1, paused: 1, ended: 2, missed: 2 } as const;
  const todays = $derived(
    (workouts ?? []).filter((w) => w.workout.date === today).sort((a, b) => RANK[workoutState(a.workout, now)] - RANK[workoutState(b.workout, now)]),
  );

  // "Thu, Nov 26"
  const shortDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  // "13 workouts in November", "1 workout on Thu, Nov 26", "1 planned workout on Mon, Dec 7",
  // "No workouts on Tue, Dec 8" - planned when every one listed is
  const heading = $derived.by(() => {
    const n = listed.length;
    const planned = n > 0 && listed.every((w) => w.workout.planned);
    const what = n === 1 ? 'workout' : 'workouts';
    const count = n || 'No';
    if (!picked) return { n: count, planned, words: `${what} in ${monthLabel(month)}` };
    // Short, so "Whole month" fits beside it on a phone
    return { n: count, planned, words: `${what} on ${shortDay(picked)}` };
  });

  // Sample workouts from a first visit, until the user starts one of their own
  const samples = $derived((workouts ?? []).some((w) => isSample(w.workout)));

  // The templates, for the caret beside New workout: a copy of one, planned for today, starts
  // on its first change as a block's copy does
  let templates = $state.raw<SavedSummary[]>([]);
  $effect(() => watch(listSaved, (read) => (templates = read)));
  let picking = $state(false);
  let picker = $state<HTMLElement>();

  // While a block runs, its templates come first, in the week's order, and the rest wait behind
  // "More templates" until it's tapped. With no block running, every template shows
  const ofBlocks = $derived.by(() => {
    const ids = [...new Set(running.flatMap((b) => [...b.days].sort((x, y) => x.weekday - y.weekday).map((d) => d.from)))];
    return ids.map((id) => templates.find((t) => t.workout.id === id)).filter((t) => !!t);
  });
  const others = $derived(templates.filter((t) => !ofBlocks.includes(t)));
  let showOthers = $state(false);
  $effect(() => {
    if (!picking) showOthers = false;
  });

  async function start(template?: string) {
    picking = false;
    if (samples) await removeSamples();
    const place = (await placeInDay(template ? await planFromSaved(template) : await newWorkout()))!;
    go(workoutPath(place.date, place.n));
  }

  function onwindowclick(e: MouseEvent) {
    if (picking && picker && !e.composedPath().includes(picker)) picking = false;
  }

  function onkeydown(e: KeyboardEvent) {
    if (picking && e.key === 'Escape') picking = false;
  }
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

{#snippet template({ workout, exerciseNames }: SavedSummary)}
  <button class="menu-item" role="menuitem" onclick={() => start(workout.id)}>
    <span class="template-name">{workout.name || 'Workout template'}</span>
    {#if exerciseNames.length}<span class="template-exercises">{exerciseNames.join(', ')}</span>{/if}
  </button>
{/snippet}

{#snippet card({ workout, exerciseNames }: WorkoutSummary, leaf: boolean)}
  {@const day = dayParts(workout.date)}
  {@const state = workoutState(workout, now)}
  {@const going = state === 'going' || state === 'paused'}
  <!-- In Today, a done workout takes a wash of the done green, apart from one still to do -->
  <!-- Planned or missed - never done - a dashed outline, as its day on the calendar -->
  <li class="card" class:complete={!leaf && state === 'ended'} class:planned={state === 'planned' || state === 'missed'}>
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
          {:else if !leaf}
            <span class="state">Done · {formatDuration(workoutLength(workout, now))}</span>
          {:else}
            <span class="length">{formatDuration(workoutLength(workout, now))}</span>
          {/if}
        </span>
        {#if exerciseNames.length}
          <span class="exercises">{exerciseNames.join(', ')}</span>
        {/if}
      </span>
      {#if !leaf && (state === 'planned' || going)}
        <span class="go">{going ? 'Continue' : 'Start'}<Icon svg={ui.caretRight} size={12} /></span>
      {/if}
      {#if leaf}
        <span class="day" aria-hidden="true">
          <span class="weekday">{day.weekday}</span>
          <span class="date">{day.day}</span>
        </span>
      {/if}
    </a>
  </li>
{/snippet}

<main>
  {#if workouts}
    <!-- Two boxes, for two different things. Today: something to do now - New workout, and
         under it, joined to it in the same box, today's workouts to start or go on with. Then
         the calendar, to look back over the workouts done and ahead at the ones planned, with
         the day or month picked listed under it. Plan and Exercises are in the tab bar -->
    <section class="today box" aria-labelledby="today">
      <div class="today-head">
        <h2 id="today">Today <span class="today-date">{shortDay(today)}</span></h2>
        {#each running as b (b.id)}
          <a class="running" href={planPath(b.id)}><span class="block-name">{b.name}</span> · week {blockWeek(b, today)} of {b.weeks}</a>
        {/each}
      </div>
      <!-- The same whatever today holds. It always starts a workout today, whatever day is
           picked below. With templates made, a caret at its right lists them, to start one -->
      <div class="start" bind:this={picker}>
        <div class="action split">
          <button class="new" onclick={() => start()}><Icon svg={ui.plus} size={14} />New workout</button>
          {#if templates.length}
            <button class="caret" aria-label="Start from a workout template" title="Start from a workout template" aria-expanded={picking} onclick={() => (picking = !picking)}
              ><Icon svg={ui.caretDown} size={14} /></button
            >
          {/if}
        </div>
        {#if picking}
          <div class="menu-panel templates" role="menu" aria-label="Workout templates">
            {#each ofBlocks as t (t.workout.id)}
              {@render template(t)}
            {/each}
            {#if ofBlocks.length && others.length}
              {#if showOthers}
                <hr />
                {#each others as t (t.workout.id)}
                  {@render template(t)}
                {/each}
              {:else}
                <button class="menu-item more" role="menuitem" aria-expanded="false" onclick={() => (showOthers = true)}
                  >More templates<Icon svg={ui.caretDown} size={12} /></button
                >
              {/if}
            {:else}
              {#each others as t (t.workout.id)}
                {@render template(t)}
              {/each}
            {/if}
          </div>
        {/if}
      </div>
      {#if todays.length}
        <ul class="cards" aria-label="Today">
          {#each todays as summary (summary.workout.id)}
            {@render card(summary, false)}
          {/each}
        </ul>
      {:else if running.length}
        <p class="rest">Rest day</p>
      {/if}
      {#if samples}
        <p class="samples">These are sample workouts to show how the app works. Tap a day on the calendar to see one. They are deleted when you start your first workout. <button class="text-button" onclick={removeSamples}>Delete them now</button></p>
      {/if}
    </section>

    <section class="browse box" aria-label="Calendar">
      <MonthCalendar
        {month}
        {picked}
        {counts}
        {plannedDays}
        blocks={blocks.filter((b) => !running.includes(b))}
        {first}
        {today}
        listed={shown.whole}
        {show}
        pick={pickDay}
        list={listMonth}
      />

      <!-- A day's workouts, or the month's. The eye goes to the number; the words after are quieter -->
      <div class="listed">
          <h2 id="listed"><span class="n">{heading.n}</span> {#if heading.planned}<span class="planned-word">planned</span>{' '}{/if}{heading.words}</h2>
          {#if picked}<button class="text-button" onclick={listMonth}>Whole month</button>{/if}
        </div>
        {#if listed.length}
          <ul class="cards" aria-label="Workouts">
            {#each listed as summary (summary.workout.id)}
              {@render card(summary, true)}
            {/each}
          </ul>
        {/if}
    </section>
  {/if}

</main>

<style>
  main {
    flex: 1;
    padding: 16px 0 64px;
  }

  /* A box each for Today and the calendar: the sheet's colour and faint edge on the page */
  .box {
    padding: 12px;
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius-float);
    background: var(--surface);
  }

  .box + .box {
    margin-top: 16px;
  }

  /* Today's heading with the blocks running at its right, New workout, and today's workouts
     just under it - one group */
  .today {
    display: grid;
    gap: 8px;
  }

  .today-date {
    margin-left: 4px;
    color: var(--muted);
    font-weight: 400;
  }

  .today-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 0 2px;
  }

  .today-head h2 {
    color: var(--text);
  }

  .running {
    color: var(--muted);
    font-size: 0.9rem;
    text-decoration: none;
  }

  .block-name {
    color: var(--text);
    font-weight: 500;
  }

  .rest {
    margin: 0;
    padding: 0 2px;
    color: var(--muted);
  }

  /* New workout across the page: a pill (.action, app.css), the same whatever today holds. With
     templates, a caret at its right past a faint line, its menu under the pill */
  .start {
    position: relative;
  }

  .split {
    display: flex;
    padding: 0;
  }

  .split > button {
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .new {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 10px 16px;
    font-size: 1rem;
  }

  .split > .caret {
    flex: none;
    display: inline-grid;
    place-items: center;
    padding: 0 16px;
    border-left: 1px solid var(--glow-ring);
    color: var(--muted);
  }

  .split > .caret:hover,
  .split > .caret[aria-expanded='true'] {
    color: var(--accent);
  }

  /* As wide as the pill, each template's exercises quiet under its name */
  .templates {
    left: 0;
    display: grid;
    max-height: 60vh;
    overflow-y: auto;
    padding: 4px;
  }

  .templates .menu-item {
    display: grid;
    gap: 1px;
    padding: 8px 10px;
  }

  /* The rest, behind a quiet row at the foot */
  .templates .more {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .templates hr {
    width: calc(100% - 20px);
    margin: 4px auto;
    border: none;
    border-top: 1px solid var(--hairline);
  }

  .template-name {
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
  }

  .template-exercises {
    overflow: hidden;
    color: var(--muted);
    font-size: 0.85rem;
    text-overflow: ellipsis;
  }

  .card.complete {
    background: var(--fill-complete);
  }

  /* On today's card: what a tap on it does */
  .go {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--muted);
    font-size: 0.9rem;
    font-weight: 500;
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
    padding: 20px 2px 8px;
  }

  /* Over the list, quiet: the samples are not the user's */
  .samples {
    margin: 0;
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
