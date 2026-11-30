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

  // One exercise's history: its best set, a chart over time, and every session newest first.
  // A session opens its workout. Warm-ups and sets never ticked are grey (see SPEC "History").
  // Cardio has no best, and its chart is each session's total time or distance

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

  const weight = (s: WorkoutSet) => (s.weight === null ? '–' : `${formatNumber(toShown(s.weight, unit))} ${unit}`);

  async function open(workoutId: string) {
    const place = await placeInDay(workoutId);
    if (place) go(workoutPath(place.date, place.n));
  }
</script>

<main>
  {#if history}
    <header class="head">
      <h2>{name}</h2>
      {#if best}
        {@const row = setRow(best.set, unit)}
        <p class="best" title="On {formatDate(best.date)}">
          <span class="label">Best</span>{row.reps} × {row.weight}
        </p>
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

    {#if sessions.length}
      <ul class="sessions" aria-label="Sessions">
        {#each sessions as s (s.workout.id)}
          <li>
            <button class="card session" onclick={() => open(s.workout.id)}>
              <span class="line">
                <span class="date">{formatDate(s.workout.date)}</span>
                <span class="workout">{s.workout.name}</span>
              </span>
              {#if s.names.some((n) => n !== name)}
                <span class="typed">as “{s.names.join('”, “')}”</span>
              {/if}
              <span class="sets">
                {#each s.sets as set (set.id)}
                  <span class="set" class:quiet={!set.done || set.isWarmup}
                    >{#if set.isWarmup}<span class="warm">{cardio ? 'Easy' : 'Warm up'}</span>{/if}{cardio
                      ? cardioText(set, distanceUnit) || '–'
                      : `${set.reps ?? '–'} × ${weight(set)}`}</span
                  >
                {/each}
              </span>
            </button>
          </li>
        {/each}
      </ul>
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
    gap: 8px;
    padding: 0 0 64px;
  }

  /* Straight on the page, as a workout's details */
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 12px 10px;
  }

  h2 {
    margin: 0;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1rem;
    font-weight: 500;
  }

  .best {
    margin: 0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .label {
    margin-right: 6px;
    color: var(--muted);
    font-weight: 500;
  }

  /* White panels, as the exercises on the workout screen */
  .panel {
    display: grid;
    gap: 10px;
    padding: 12px;
  }

  .switch {
    justify-self: start;
  }

  .sessions {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .session {
    display: grid;
    gap: 4px;
    width: 100%;
    padding: 12px;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .session:hover {
    background: color-mix(in srgb, var(--text) 4%, var(--surface));
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .date {
    font-weight: 500;
  }

  .workout,
  .typed {
    color: var(--muted);
  }

  .sets {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    font-variant-numeric: tabular-nums;
  }

  /* Warm-ups and sets never ticked */
  .quiet {
    color: var(--muted);
  }

  .warm {
    margin-right: 5px;
    font-size: 0.8rem;
  }

  .empty {
    padding: 0 12px;
    color: var(--muted);
  }
</style>
