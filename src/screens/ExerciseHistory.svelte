<script lang="ts">
  import Chart, { type Point } from '../components/Chart.svelte';
  import { distanceUnitOf, isCardio } from '$lib/exercises/region';
  import { units } from '$lib/unit-setting.svelte';
  import { watch } from '$lib/ui/live';
  import { go, workoutPath } from '$lib/ui/routes.svelte';
  import { formatDate } from '$lib/workouts/dates';
  import { isWorkingSet, exerciseHistory, type History } from '$lib/workouts/history';
  import { cardioText, estimatedMax, setRow } from '$lib/workouts/last-time';
  import { formatNumber, formatTime } from '$lib/workouts/sets';
  import { placeInDay } from '$lib/workouts/workouts';
  import { distanceShown, toShown } from '$lib/units';
  import type { WorkoutSet } from '$lib/types';

  // One exercise's progress: its best set and how far it has come, a chart over time, and every
  // session newest first with its top set. A session opens it. Cardio has no best, and its chart
  // is each session's total time or distance

  let { id }: { id: string } = $props();

  let history = $state.raw<History | undefined>(undefined);
  $effect(() => watch(() => exerciseHistory(id), (read) => (history = read)));

  const sessions = $derived(history?.sessions ?? []);
  const name = $derived(history?.exercise?.displayName ?? sessions[0]?.names[0] ?? 'Exercise');
  const unit = $derived(units.value);
  const cardio = $derived(isCardio(id));
  const distanceUnit = $derived(distanceUnitOf(id, unit));

  // The best set of all: the highest estimated one-rep max, as "Best" on a workout's exercise
  const best = $derived.by(() => {
    let top: { set: WorkoutSet; date: string } | null = null;
    for (const s of sessions)
      for (const set of s.sets.filter(isWorkingSet))
        if (!top || estimatedMax(set) > estimatedMax(top.set) || (estimatedMax(set) === estimatedMax(top.set) && set.weight! > top.set.weight!))
          top = { set, date: s.workout.date };
    return top;
  });

  // The chart: best set weight or estimated one-rep max for each session, oldest first. With no
  // weight or assistance (0 or below) the estimate means nothing: best set only
  type Measure = 'best' | 'max';
  let measure = $state<Measure>('best');
  const assisted = $derived(sessions.some((s) => s.best && s.best.weight! <= 0));
  const shown = $derived<Measure>(assisted ? 'best' : measure);
  const liftPoints = $derived.by((): Point[] =>
    sessions
      .filter((s) => s.best)
      .toReversed()
      .map((s) => {
        const row = setRow(s.best!, unit);
        return shown === 'best'
          ? { date: s.workout.date, value: toShown(s.best!.weight, unit)!, label: `best set ${row.reps} × ${row.weight}` }
          : { date: s.workout.date, value: toShown(s.max, unit)!, label: `est. 1RM ${formatNumber(toShown(s.max, unit)!)} ${unit}` };
      }),
  );

  // Cardio: each session's done parts added up, easy ones too - its time in minutes, or its
  // distance. Distance only once two sessions have one, enough for a line
  type Total = 'time' | 'distance';
  let total = $state<Total>('time');
  const sum = (sets: WorkoutSet[], field: 'seconds' | 'distance') => sets.filter((s) => s.done).reduce((t, s) => t + (s[field] ?? 0), 0);
  const hasDistance = $derived(sessions.filter((s) => sum(s.sets, 'distance') > 0).length >= 2);
  const shownTotal = $derived<Total>(hasDistance ? total : 'time');
  const cardioPoints = $derived.by((): Point[] =>
    sessions
      .map((s) => ({ date: s.workout.date, seconds: sum(s.sets, 'seconds'), metres: sum(s.sets, 'distance') }))
      .filter((s) => (shownTotal === 'time' ? s.seconds : s.metres) > 0)
      .toReversed()
      .map((s) =>
        shownTotal === 'time'
          ? { date: s.date, value: Math.round((s.seconds / 60) * 10) / 10, label: `total ${formatTime(s.seconds)}` }
          : { date: s.date, value: distanceShown(s.metres, distanceUnit)!, label: `total ${formatNumber(distanceShown(s.metres, distanceUnit))} ${distanceUnit}` },
      ),
  );
  const points = $derived(cardio ? cardioPoints : liftPoints);

  // How far the best set's weight has come since the first session with one
  const gain = $derived.by(() => {
    const first = sessions.filter((s) => s.best).at(-1);
    if (!best || !first || first.workout.date === best.date || !best.set.weight || best.set.weight <= 0) return null;
    const change = toShown(best.set.weight - first.best!.weight!, unit)!;
    return change > 0 ? { words: `+${formatNumber(change)} ${unit}`, since: formatDate(first.workout.date) } : null;
  });

  // Only sessions with something done, each with its top set: "8 × 72.5 kg", or for cardio its total
  const done = $derived(sessions.filter((s) => s.sets.some((set) => set.done)));
  function topOf(s: (typeof sessions)[number]): string {
    if (cardio) {
      const sets = s.sets.filter((set) => set.done);
      return cardioText({ seconds: sum(sets, 'seconds') || null, distance: sum(sets, 'distance') || null }, distanceUnit);
    }
    if (!s.best) return '';
    if (!s.best.weight) return `${s.best.reps} reps`;
    const row = setRow(s.best, unit);
    return `${row.reps} × ${row.weight}`;
  }
  const countOf = (s: (typeof sessions)[number]) => {
    const n = s.sets.filter((set) => set.done && !set.isWarmup).length;
    return `${n} ${n === 1 ? 'set' : 'sets'}`;
  };

  async function open(workoutId: string) {
    const place = await placeInDay(workoutId);
    if (place) go(workoutPath(place.date, place.n));
  }
</script>

<main>
  {#if history}
    <!-- The answer first: the best set, and how far it has come -->
    <header class="head">
      <h1 class="page-title">{name}</h1>
      {#if best}
        {@const row = setRow(best.set, unit)}
        <p class="best">
          <span class="best-set">{best.set.weight ? `${row.reps} × ${row.weight}` : `${row.reps} reps`}</span>
          {#if gain}<span class="gain">{gain.words} since {gain.since}</span>{/if}
        </p>
        <p class="when">Best set, on {formatDate(best.date)}</p>
      {/if}
    </header>

    {#if points.length >= 2}
      <section class="card panel" aria-label="Chart">
        {#if cardio}
          {#if hasDistance}
            <div class="switch" role="group" aria-label="Chart shows">
              <button aria-pressed={shownTotal === 'time'} onclick={() => (total = 'time')}>Total time</button>
              <button aria-pressed={shownTotal === 'distance'} onclick={() => (total = 'distance')}>Total distance</button>
            </div>
          {/if}
          <Chart
            {points}
            unit={shownTotal === 'time' ? 'min' : distanceUnit}
            label={shownTotal === 'time' ? 'Total time each session' : 'Total distance each session'}
          />
        {:else}
          {#if !assisted}
            <div class="switch" role="group" aria-label="Chart shows">
              <button aria-pressed={measure === 'best'} onclick={() => (measure = 'best')}>Best set</button>
              <button aria-pressed={measure === 'max'} onclick={() => (measure = 'max')}>Est. 1RM</button>
            </div>
          {/if}
          <Chart {points} {unit} label={shown === 'best' ? 'Best set each session' : 'Estimated one-rep max each session'} />
        {/if}
      </section>
    {/if}

    {#if done.length}
      <section aria-labelledby="sessions">
        <h2 class="group-label" id="sessions">Sessions</h2>
        <ul class="card rows" aria-label="Sessions">
          {#each done as s (s.workout.id)}
            <li>
              <button class="session" onclick={() => open(s.workout.id)}>
                <span class="side"><span class="date">{formatDate(s.workout.date)}</span><span class="quiet">{s.workout.name}</span></span>
                <span class="side end"><span class="top">{topOf(s)}</span><span class="quiet">{cardio ? '' : countOf(s)}</span></span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <p class="empty">No sessions yet.</p>
    {/if}
  {/if}
</main>

<style>
  main {
    flex: 1;
    display: grid;
    align-content: start;
    gap: 16px;
    padding: 0 0 64px;
  }

  .head {
    display: grid;
    gap: 4px;
    padding: 0 4px;
  }

  .head p {
    margin: 0;
  }

  .best {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    font-variant-numeric: tabular-nums;
  }

  .best-set {
    font-size: 1.4rem;
    font-weight: 600;
  }

  .gain {
    color: var(--done-ink);
    font-weight: 600;
  }

  .when {
    color: var(--muted);
    font-size: 0.875rem;
  }

  .panel {
    display: grid;
    gap: 10px;
    padding: 14px 12px 10px;
  }

  .switch {
    justify-self: start;
  }

  section {
    display: grid;
    gap: 8px;
  }

  .session {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    min-height: 60px;
    padding: 8px 16px;
    border: none;
    background: none;
    color: inherit;
    font-size: 1rem;
    text-align: left;
    cursor: pointer;
  }

  .session:hover {
    background: var(--tint-focus);
  }

  .side {
    min-width: 0;
    display: grid;
  }

  .end {
    flex: none;
    justify-items: end;
    font-variant-numeric: tabular-nums;
  }

  .date,
  .top {
    font-weight: 600;
  }

  .quiet {
    color: var(--muted);
    font-size: 0.875rem;
  }

  .empty {
    padding: 0 4px;
    color: var(--muted);
  }
</style>
