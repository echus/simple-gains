<script lang="ts">
  import { REGIONS, type Region } from '$lib/exercises/region';
  import { units } from '$lib/unit-setting.svelte';
  import { watch } from '$lib/ui/live';
  import { exercisePath } from '$lib/ui/routes.svelte';
  import { plural } from '$lib/ui/words';
  import { formatDate } from '$lib/workouts/dates';
  import { loggedExercises, type Logged } from '$lib/workouts/history';
  import { setRow } from '$lib/workouts/last-time';

  // Every exercise logged, in groups by the part of the body it works, the latest done first in
  // each. Each opens its history. One that can't be told goes under Other (see region.ts)

  let exercises = $state.raw<Logged[] | undefined>(undefined);
  $effect(() => watch(loggedExercises, (read) => (exercises = read)));

  const TITLES: Record<Region | 'other', string> = { upper: 'Upper body', lower: 'Lower body', core: 'Core', other: 'Other' };
  const groups = $derived(
    [...REGIONS, 'other' as const]
      .map((region) => ({ region, list: (exercises ?? []).filter((e) => (e.region ?? 'other') === region) }))
      .filter((g) => g.list.length),
  );
</script>

<main>
  <h2>Exercises</h2>
  {#if exercises?.length}
    {#each groups as group (group.region)}
      <section aria-labelledby="group-{group.region}">
        <h3 id="group-{group.region}">{TITLES[group.region]}</h3>
        <ul class="cards" aria-label={TITLES[group.region]}>
          {#each group.list as e (e.exerciseId)}
            <li class="card">
              <a href={exercisePath(e.exerciseId)}>
                <span class="line">
                  <span class="name">{e.name}</span>
                  {#if e.best}
                    {@const row = setRow(e.best, units.value)}
                    <span class="best"><span class="label">Best</span>{row.reps} × {row.weight}</span>
                  {/if}
                </span>
                <span class="detail">{plural(e.sessions, 'session')} · last on {formatDate(e.last)}</span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  {:else if exercises}
    <p class="empty">Exercises show here once they're in a workout, each with its history.</p>
  {/if}
</main>

<style>
  main {
    flex: 1;
    display: grid;
    align-content: start;
    gap: 8px;
    padding: 16px 0 64px;
  }

  h2 {
    margin: 0;
    padding: 0 2px;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1rem;
    font-weight: 500;
  }

  /* Over each group, quiet: as the line over the workouts on the list */
  h3 {
    margin: 0;
    padding: 12px 2px 8px;
    color: var(--muted);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.95rem;
    font-weight: 500;
  }

  .empty {
    margin: 0;
    padding: 0 2px;
    color: var(--muted);
  }

  /* As the workout cards on the list */
  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    overflow: clip;
  }

  a {
    display: grid;
    gap: 2px;
    padding: 12px;
    color: inherit;
    text-decoration: none;
  }

  a:hover {
    background: var(--tint-focus);
  }

  .line {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* As the Best chip on a workout's exercise, without the chip */
  .best {
    flex: none;
    font-size: 0.9em;
    font-variant-numeric: tabular-nums;
  }

  .label {
    margin-right: 5px;
    color: var(--muted);
  }

  .detail {
    color: var(--muted);
    font-size: 0.9em;
  }
</style>
