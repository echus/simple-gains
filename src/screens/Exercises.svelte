<script lang="ts">
  import { REGIONS, type Region } from '$lib/exercises/region';
  import { units } from '$lib/unit-setting.svelte';
  import { watch } from '$lib/ui/live';
  import { exercisePath } from '$lib/ui/routes.svelte';
  import { plural } from '$lib/ui/words';
  import { formatDate } from '$lib/workouts/dates';
  import { loggedExercises, type Logged } from '$lib/workouts/history';
  import { setRow } from '$lib/workouts/last-time';

  // Every exercise logged, a section for each part of the body, the latest done first in each.
  // Each opens its history. One that can't be told goes under Other (see region.ts)

  let exercises = $state.raw<Logged[] | undefined>(undefined);
  $effect(() => watch(loggedExercises, (read) => (exercises = read)));

  const TITLES: Record<Region | 'other', string> = { upper: 'Upper', lower: 'Lower', core: 'Core', cardio: 'Cardio', other: 'Other' };
  // Only the groups with something in them
  const groups = $derived(
    [...REGIONS, 'other' as const]
      .map((region) => ({ region, list: (exercises ?? []).filter((e) => (e.region ?? 'other') === region) }))
      .filter((g) => g.list.length),
  );
</script>

<main>
  {#if groups.length}
    <!-- A section for each part of the body, as Today's: its heading, then its exercises -->
    {#each groups as group (group.region)}
      <section class="section" aria-labelledby="group-{group.region}">
        <h2 id="group-{group.region}">{TITLES[group.region]}</h2>
        <ul class="cards" aria-label={TITLES[group.region]}>
          {#each group.list as e (e.exerciseId)}
            <li class="card">
              <a href={exercisePath(e.exerciseId)}>
                <span class="line">
                  <span class="name">{e.name}</span>
                  {#if e.best}
                    {@const row = setRow(e.best, units.value)}
                    <span class="best"
                      ><span class="label">Best</span><span class="reps">{row.reps}</span><span class="times">×</span><span>{row.weight}</span></span
                    >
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
    <h2>Exercises</h2>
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
    font-size: 0.95rem;
    font-weight: 500;
  }

  /* A section for each group, as Today's: its heading, then its cards */
  .section {
    display: grid;
    gap: 10px;
    margin-bottom: 20px;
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

  /* Columns of the same width on every card, so the bests line up as in a table: "Best", the
     reps to the right, ×, then the weight to the left. Wider ones push their card's out */
  .best {
    flex: none;
    display: grid;
    grid-template-columns: auto minmax(2ch, auto) auto minmax(8ch, auto);
    align-items: baseline;
    font-size: 0.9em;
    font-variant-numeric: tabular-nums;
  }

  .label {
    margin-right: 8px;
    color: var(--muted);
  }

  .reps {
    text-align: end;
  }

  .times {
    padding: 0 0.35em;
  }

  .detail {
    color: var(--muted);
    font-size: 0.9em;
  }
</style>
