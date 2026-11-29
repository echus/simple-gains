<script lang="ts">
  import Chart, { type Point } from '../components/Chart.svelte';
  import { units } from '$lib/settings.svelte';
  import { watch } from '$lib/ui/live';
  import { go, workoutPath } from '$lib/ui/routes.svelte';
  import { formatDate } from '$lib/workouts/dates';
  import { counts, exerciseHistory, type History } from '$lib/workouts/history';
  import { estimatedMax, setRow } from '$lib/workouts/last-time';
  import { formatNumber } from '$lib/workouts/sets';
  import { placeInDay } from '$lib/workouts/workouts';
  import { toShown } from '$lib/units';
  import type { WorkoutSet } from '$lib/types';

  // One exercise's history: its best set, a chart over time, and every session newest first.
  // A session opens its workout. Warm-ups and sets never ticked are grey (see SPEC "History")

  let { id }: { id: string } = $props();

  let history = $state.raw<History | undefined>(undefined);
  $effect(() => watch(() => exerciseHistory(id), (read) => (history = read)));

  const sessions = $derived(history?.sessions ?? []);
  const name = $derived(history?.exercise?.displayName ?? sessions[0]?.names[0] ?? 'Exercise');
  const unit = $derived(units.value);

  // The best set of all: the highest estimated one-rep max, as "Best" on a workout's exercise
  const best = $derived.by(() => {
    let top: { set: WorkoutSet; date: string } | null = null;
    for (const s of sessions)
      for (const set of s.sets.filter(counts))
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
  const points = $derived.by((): Point[] =>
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
      <section class="panel" aria-label="Chart">
        {#if !assisted}
          <div class="switch" role="group" aria-label="Chart shows">
            <button aria-pressed={measure === 'best'} onclick={() => (measure = 'best')}>Best set</button>
            <button aria-pressed={measure === 'max'} onclick={() => (measure = 'max')}>Est. 1RM</button>
          </div>
        {/if}
        <Chart {points} {unit} label={shown === 'best' ? 'Best set each session' : 'Estimated one-rep max each session'} />
      </section>
    {/if}

    {#if sessions.length}
      <ul class="sessions" aria-label="Sessions">
        {#each sessions as s (s.workout.id)}
          <li>
            <button class="session" onclick={() => open(s.workout.id)}>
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
                    >{#if set.isWarmup}<span class="warm">Warm up</span>{/if}{set.reps ?? '–'} × {weight(set)}</span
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
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius);
    background: var(--surface);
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
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius);
    background: var(--surface);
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
