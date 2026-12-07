<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { units } from '$lib/unit-setting.svelte';
  import { toShown } from '$lib/units';
  import { watch } from '$lib/ui/live';
  import { exercisePath } from '$lib/ui/routes.svelte';
  import { addDays, localDate } from '$lib/workouts/dates';
  import { loggedExercises, type Logged } from '$lib/workouts/history';
  import { setRow } from '$lib/workouts/last-time';
  import { formatNumber } from '$lib/workouts/sets';
  import * as ui from '$lib/ui/icons';

  // Progress: every exercise logged, the latest done first, found by name. Each shows its best
  // set, and a small line of its best set over the last eight weeks with how far it has moved.
  // Each opens its history

  let exercises = $state.raw<Logged[] | undefined>(undefined);
  $effect(() => watch(loggedExercises, (read) => (exercises = read)));

  let query = $state('');
  const typed = $derived(query.trim().toLowerCase());
  const shown = $derived((exercises ?? []).filter((e) => !typed || e.name.toLowerCase().includes(typed)));

  const since = addDays(localDate(new Date()), -56);

  /** The best set, or just the reps with no weight: "8 × 72.5 kg", "6 reps". */
  function bestOf(e: Logged): string {
    if (!e.best) return '';
    if (!e.best.weight) return `${e.best.reps} reps`;
    const row = setRow(e.best, units.value);
    return `${row.reps} × ${row.weight}`;
  }

  /** The last eight weeks' best weights as a line, and how far they moved: "+5 kg", "Same". */
  function trendOf(e: Logged) {
    const recent = e.bests.filter((b) => b.date >= since && b.weight > 0);
    if (recent.length < 2) return null;
    const values = recent.map((b) => toShown(b.weight, units.value)!);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const points = values.map((v, i) => `${(i / (values.length - 1)) * 52 + 2},${hi === lo ? 10 : 18 - ((v - lo) / (hi - lo)) * 16}`).join(' ');
    const change = values.at(-1)! - values[0];
    const words = change === 0 ? 'Same' : `${change > 0 ? '+' : '−'}${formatNumber(Math.abs(change))} ${units.value}`;
    return { points, words, way: change > 0 ? 'up' : change < 0 ? 'down' : 'flat' };
  }
</script>

<main>
  {#if exercises?.length}
    <label class="search">
      <Icon svg={ui.search} size={16} />
      <input aria-label="Search exercises" placeholder="Search exercises" autocomplete="off" bind:value={query} />
    </label>

    <section aria-labelledby="recent">
      <div class="heads"><h2 class="group-label" id="recent">Recent</h2><span class="group-label">Best set · 8 weeks</span></div>
      <ul class="card rows" aria-label="Exercises">
        {#each shown as e (e.exerciseId)}
          {@const trend = trendOf(e)}
          <li>
            <a href={exercisePath(e.exerciseId)}>
              <span class="body"><span class="name">{e.name}</span><span class="best">{bestOf(e)}</span></span>
              {#if trend}
                <span class="trend {trend.way}">
                  <svg width="56" height="20" viewBox="0 0 56 20" aria-hidden="true"><polyline points={trend.points}></polyline></svg>
                  <span>{trend.words}</span>
                </span>
              {/if}
            </a>
          </li>
        {:else}
          <li class="none">No exercise called “{query.trim()}”</li>
        {/each}
      </ul>
    </section>
  {:else if exercises}
    <p class="empty">Exercises show here once they're in a session, each with its progress.</p>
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

  .search {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 0 14px;
    border-radius: 12px;
    background: var(--fill-quiet);
    color: var(--muted);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: none;
    color: var(--text);
    font-size: 16px;
  }

  section {
    display: grid;
    gap: 8px;
  }

  .heads {
    display: flex;
    justify-content: space-between;
  }

  a {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 64px;
    padding: 10px 16px;
    color: inherit;
    text-decoration: none;
  }

  a:hover {
    background: var(--tint-focus);
  }

  .body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }

  .name {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .best {
    color: var(--muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }

  /* A small line of the last eight weeks, and how far it moved under it */
  .trend {
    flex: none;
    display: grid;
    justify-items: end;
    gap: 2px;
    color: var(--muted);
    font-size: 0.8rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .trend.up {
    color: var(--done-ink);
  }

  .trend.down {
    color: #c2410c;
  }

  polyline {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .none,
  .empty {
    margin: 0;
    padding: 14px 16px;
    color: var(--muted);
  }
</style>
