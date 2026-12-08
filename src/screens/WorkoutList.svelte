<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import OtherWorkoutMenu from '../components/OtherWorkoutMenu.svelte';
  import WeekStrip from '../components/WeekStrip.svelte';
  import { addDays, formatDate, formatDuration, localDate, mondayOf } from '$lib/workouts/dates';
  import { dayNumbers, listWorkouts, loadWorkout, workoutLength, workoutState, type LoadedWorkout, type WorkoutSummary } from '$lib/workouts/workouts';
  import { startSession } from '$lib/ui/start';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { isSample, removeSamples } from '$lib/workouts/samples';
  import { go, planPath, savedPath, workoutPath } from '$lib/ui/routes.svelte';
  import { blockWeek } from '$lib/workouts/blocks';
  import { byLastDone, listSaved, newSaved, sourceOf, upNext, type SavedSummary } from '$lib/workouts/saved';
  import { plural } from '$lib/ui/words';
  import * as ui from '$lib/ui/icons';

  // Today, with one thing to do: the session planned for today, or the one going, as a card with
  // one big button. With nothing planned, the workouts to start as rows. Under it Other workout,
  // for something else. Then this week, and the last session done

  // Undefined until the first read
  let workouts = $state.raw<WorkoutSummary[] | undefined>(undefined);
  $effect(() => watch(listWorkouts, (read) => (workouts = read)));
  let blocks = $state.raw<Block[]>([]);
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read.filter((b) => !b.archived))));
  let saved = $state.raw<SavedSummary[]>([]);
  $effect(() => watch(listSaved, (read) => (saved = read.filter((s) => !s.workout.archived))));

  // A session ends two hours after its last change, with no write to say so
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });

  const today = $derived(localDate(new Date(now)));
  const running = $derived(blocks.filter((b) => blockWeek(b, today)));
  const numbers = $derived(dayNumbers((workouts ?? []).map((w) => w.workout)));
  const linkOf = (w: WorkoutSummary) => workoutPath(w.workout.date, numbers.get(w.workout.id) ?? 1);

  const todays = $derived((workouts ?? []).filter((w) => w.workout.date === today));
  // The main card: a session going, else one planned for today
  const live = $derived(todays.find((w) => ['going', 'paused'].includes(workoutState(w.workout, now))));
  const planned = $derived(todays.find((w) => workoutState(w.workout, now) === 'planned'));
  const hero = $derived(live ?? planned);
  const doneToday = $derived(todays.filter((w) => w !== live && !w.workout.planned));

  // No block and nothing planned: the workout due in a rotation (see upNext)
  const next = $derived(!hero && !running.length && !doneToday.length ? upNext(saved, today) : undefined);

  // Sample sessions from a first visit, until the user starts one of their own
  const samples = $derived((workouts ?? []).some((w) => isSample(w.workout)));
  const ownSessions = $derived((workouts ?? []).filter((w) => !isSample(w.workout)));
  const firstUse = $derived(!ownSessions.length && !saved.length);

  // What the main card shows: the hero's exercises with their sets, or the next workout's
  const shownId = $derived(hero?.workout.id ?? next?.workout.id);
  let details = $state.raw<LoadedWorkout | undefined>(undefined);
  $effect(() => {
    const id = shownId;
    if (!id) return void (details = undefined);
    return watch(() => loadWorkout(id), (read) => (details = read));
  });

  const blockLine = $derived.by(() => {
    const block = hero?.workout.blockId ? blocks.find((b) => b.id === hero.workout.blockId) : running[0];
    const week = block && blockWeek(block, today);
    return block && week ? `${block.name} · week ${week} of ${block.weeks}` : '';
  });

  // The other workouts to start: the running block's, each with its first day in the week. With
  // no block, the ones done most lately
  const WEEKDAY = (n: number) => new Date(2024, 0, n).toLocaleDateString(undefined, { weekday: 'short' }); // 2024-01-01 was a Monday
  const heroSource = $derived(hero ? sourceOf(hero.workout) : next?.workout.id);
  const choices = $derived.by(() => {
    if (running.length) {
      const seen = new Map<string, number>();
      for (const day of running.flatMap((b) => b.days).sort((a, b) => a.weekday - b.weekday)) if (!seen.has(day.from)) seen.set(day.from, day.weekday);
      return [...seen]
        .filter(([id]) => id !== heroSource && saved.some((s) => s.workout.id === id))
        .map(([id, weekday]) => ({ id, name: saved.find((s) => s.workout.id === id)?.workout.name || 'Workout', meta: WEEKDAY(weekday) }));
    }
    return [...saved]
      .sort(byLastDone)
      .filter((s) => s.workout.id !== heroSource)
      .slice(0, 3)
      .map((s) => ({ id: s.workout.id, name: s.workout.name || 'Workout', meta: s.lastDone ? formatDate(s.lastDone) : '' }));
  });
  // With nothing planned, the workouts as rows to start, the ones done most lately first
  const rows = $derived([...saved].sort(byLastDone).slice(0, 3));

  // The newest session done, not the one going - the user's own over the samples. Not when
  // today's done ones show as the main card already
  const lastSession = $derived.by(() => {
    const done = (workouts ?? []).filter((w) => !w.workout.planned && w !== live && w.workout.date <= today);
    const last = done.find((w) => !isSample(w.workout)) ?? done[0];
    return last && !(!hero && !next && doneToday.includes(last)) ? last : undefined;
  });

  // This week, Monday first
  const week = $derived.by(() => {
    const monday = mondayOf(today);
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      const on = (workouts ?? []).filter((w) => w.workout.date === date);
      const d = new Date(`${date}T12:00`);
      return {
        date,
        letter: d.toLocaleDateString(undefined, { weekday: 'narrow' }),
        long: d.toLocaleDateString(undefined, { weekday: 'long' }),
        state: on.some((w) => !w.workout.planned) ? ('done' as const) : on.length ? ('planned' as const) : ('rest' as const),
        today: date === today,
      };
    });
  });

  // "Monday 7 Dec"
  const dayTitle = $derived.by(() => {
    const day = new Date(`${today}T12:00`);
    return { weekday: day.toLocaleDateString(undefined, { weekday: 'long' }), date: day.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) };
  });

  const setCount = (sets: { done: boolean }[], going: boolean) => (going ? `${sets.filter((s) => s.done).length}/${sets.length} sets` : plural(sets.length, 'set'));

  const startWorkout = (savedId: string) => startSession(savedId);
  const startEmpty = () => startSession();

  async function newSavedWorkout() {
    go(savedPath(await newSaved()));
  }
</script>

{#snippet exerciseList(going: boolean)}
  {#if details?.items.some((i) => i.item.nameAsTyped)}
    <ul class="exercises" aria-label="Exercises">
      {#each details.items.filter((i) => i.item.nameAsTyped) as { item, sets } (item.id)}
        <li><span>{item.nameAsTyped}</span><span class="count">{setCount(sets, going)}</span></li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet sessionCard(w: WorkoutSummary, prefix: string)}
  {@const missed = workoutState(w.workout, now) === 'missed'}
  {@const length = workoutLength(w.workout, now)}
  <a class="card session" href={linkOf(w)}>
    <span class="tick" class:missed aria-hidden="true">
      {#if !missed}<Icon svg={ui.check} size={16} />{/if}
    </span>
    <span class="session-body">
      <span class="session-name">{w.workout.name || 'Session'}</span>
      <span class="session-meta"
        >{prefix || (w.workout.date === today ? 'Today' : w.workout.date === addDays(today, -1) ? 'Yesterday' : formatDate(w.workout.date))}{missed
          ? ' · Missed'
          : length === null
            ? ''
            : ` · ${formatDuration(length)}`}</span
      >
    </span>
    <span class="chevron" aria-hidden="true">›</span>
  </a>
{/snippet}

<main>
  {#if workouts}
    <p class="day-title"><strong>{dayTitle.weekday}</strong> {dayTitle.date}</p>

    {#if hero}
      {@const going = hero === live}
      <!-- The one thing to do: the session planned or going, with one big button. A tap anywhere
           on the card is a tap on it -->
      <section class="card hero whole" aria-labelledby="hero-name">
        <div class="hero-head">
          {#if going}
            <span class="line live"><span class="dot" aria-hidden="true"></span>In progress</span>
          {:else if blockLine}
            <span class="line">{blockLine}</span>
          {/if}
          <h2 id="hero-name">{hero.workout.name || 'Session'}</h2>
        </div>
        {@render exerciseList(going)}
        <a class="primary" href={linkOf(hero)}><Icon svg={ui.play} size={14} />{going ? 'Continue' : 'Start'} {hero.workout.name || 'session'}</a>
      </section>
      <OtherWorkoutMenu {choices} pick={startWorkout} empty={startEmpty} />
    {:else if next}
      <!-- No block: the workout due next in a rotation -->
      <section class="card hero" aria-labelledby="hero-name">
        <div class="hero-head">
          <span class="line">Up next · last done {formatDate(next.lastDone!)}</span>
          <h2 id="hero-name">{next.workout.name || 'Workout'}</h2>
        </div>
        {@render exerciseList(false)}
        <button class="primary" onclick={() => startWorkout(next.workout.id)}><Icon svg={ui.play} size={14} />Start {next.workout.name || 'workout'}</button>
      </section>
      <OtherWorkoutMenu {choices} pick={startWorkout} empty={startEmpty} />
    {:else if doneToday.length}
      <!-- Done for the day: today's sessions, and something more if wanted -->
      <section class="stack" aria-label="Done today">
        {#each doneToday as w (w.workout.id)}
          {@render sessionCard(w, 'Today')}
        {/each}
      </section>
      <OtherWorkoutMenu {choices} pick={startWorkout} empty={startEmpty} />
    {:else if firstUse}
      <section class="card hero" aria-labelledby="hero-name">
        <h2 id="hero-name">No sessions yet</h2>
        <button class="primary" onclick={startEmpty}><Icon svg={ui.play} size={14} />Start a session</button>
        <button class="secondary" onclick={newSavedWorkout}><Icon svg={ui.plus} size={14} />New planned workout</button>
      </section>
    {:else}
      <!-- Nothing planned: the workouts are the choice, one tap each. Starting empty is a small
           link under them -->
      <section class="card hero" aria-labelledby="hero-name">
        <div class="hero-head">
          {#if running.length}<span class="line">{running[0].name} · rest day</span>{/if}
          <h2 id="hero-name">Nothing planned</h2>
        </div>
        <ul class="starts" aria-label="Workouts">
          {#each rows as s (s.workout.id)}
            <li>
              <span class="start-name"
                >{s.workout.name || 'Workout'}<span class="start-meta">{s.lastDone ? `Last done ${formatDate(s.lastDone)}` : 'Not done yet'}</span></span
              >
              <button class="play" aria-label="Start {s.workout.name || 'workout'}" onclick={() => startWorkout(s.workout.id)}><Icon svg={ui.play} size={13} /></button>
            </li>
          {/each}
          <li><a class="all" href={planPath()}>All workouts</a></li>
        </ul>
      </section>
      <button class="text-link" onclick={startEmpty}><Icon svg={ui.plus} size={14} />Start empty</button>
    {/if}

    {#if samples}
      <p class="samples">
        These are sample sessions to show how the app works. Tap a day on the calendar to see one. They are deleted when you start your first session.
        <button class="text-button" onclick={removeSamples}>Delete them now</button>
      </p>
    {/if}

    {#if !firstUse || samples}
      <WeekStrip days={week} />
    {/if}

    {#if lastSession}
      <section class="stack" aria-labelledby="last-session">
        <h2 class="group-label" id="last-session">Last session</h2>
        {@render sessionCard(lastSession, '')}
      </section>
    {/if}
  {/if}
</main>

<style>
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 0 0 32px;
  }

  .day-title {
    margin: 0 4px -6px;
    color: var(--muted);
  }

  .day-title strong {
    color: var(--text);
    font-weight: 600;
  }

  .hero {
    display: grid;
    gap: 14px;
    padding: 20px;
  }

  /* The button's link covers the whole card */
  .hero.whole {
    position: relative;
    cursor: pointer;
  }

  .hero.whole .primary::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-card);
  }

  .hero.whole:has(.primary:hover) {
    background: color-mix(in srgb, var(--text) 3%, var(--surface));
  }

  .hero-head {
    display: grid;
    gap: 2px;
  }

  .line {
    color: var(--muted);
    font-size: 0.875rem;
  }

  .line.live {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--done-ink);
    font-weight: 500;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--done-ink);
  }

  .hero h2 {
    margin: 0;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1.85rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .exercises {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .exercises li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }

  .count {
    flex: none;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  /* With nothing planned: a row a workout, its last day under its name, a mint play button */
  .starts {
    display: flex;
    flex-direction: column;
    margin: -4px 0 -10px;
    padding: 0;
    list-style: none;
  }

  .starts li {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 56px;
  }

  .starts li + li {
    border-top: 1px solid var(--hairline);
  }

  .start-name {
    flex: 1;
    min-width: 0;
    display: grid;
    font-weight: 500;
  }

  .start-meta {
    color: var(--muted);
    font-size: 0.875rem;
    font-weight: 400;
  }

  .play {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--action);
    color: var(--on-action);
    cursor: pointer;
  }

  .all {
    display: flex;
    align-items: center;
    min-height: 48px;
    width: 100%;
    color: var(--muted);
    font-weight: 500;
    text-decoration: none;
  }

  .all:hover {
    color: var(--text);
  }

  .text-link {
    align-self: center;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    margin-top: -8px;
    padding: 0 8px;
    border: none;
    background: none;
    color: var(--muted);
    font-weight: 500;
    cursor: pointer;
  }

  .text-link:hover {
    color: var(--text);
  }

  .samples {
    margin: 0;
    padding: 0 4px;
    color: var(--muted);
    font-size: 0.875rem;
  }

  .stack {
    display: grid;
    gap: 8px;
  }

  /* A session done: a tick, its name, its day and length */
  .session {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    color: inherit;
    text-decoration: none;
  }

  .session:hover {
    background: color-mix(in srgb, var(--text) 3%, var(--surface));
  }

  .tick {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--fill-done);
    color: var(--done-ink);
  }

  .tick.missed {
    border: 1.5px dashed var(--border-strong);
    background: none;
  }

  .session-body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }

  .session-name {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .session-meta {
    color: var(--muted);
    font-size: 0.875rem;
  }

  .chevron {
    color: var(--icon-quiet);
    font-size: 1.3rem;
  }
</style>
