<script module lang="ts">
  import type { Region } from '$lib/exercises/region';

  // The tab picked, kept while the app is open: back from an exercise's history comes back to it
  const picked = $state<{ group: Region | 'other' | null }>({ group: null });
</script>

<script lang="ts">
  import { REGIONS } from '$lib/exercises/region';
  import { units } from '$lib/unit-setting.svelte';
  import { watch } from '$lib/ui/live';
  import { exercisePath } from '$lib/ui/routes.svelte';
  import { plural } from '$lib/ui/words';
  import { formatDate } from '$lib/workouts/dates';
  import { loggedExercises, type Logged } from '$lib/workouts/history';
  import { setRow } from '$lib/workouts/last-time';

  // Every exercise logged, a tab for each part of the body, the latest done first in each.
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
  const shown = $derived(groups.find((g) => g.region === picked.group) ?? groups[0]);
</script>

<main>
  <h2>Exercises</h2>
  {#if shown}
    {#if groups.length > 1}
      <div class="switch" role="tablist" aria-label="Part of the body">
        {#each groups as group (group.region)}
          <button role="tab" aria-selected={group === shown} aria-controls="exercises" onclick={() => (picked.group = group.region)}
            >{TITLES[group.region]}</button
          >
        {/each}
      </div>
    {/if}
    <div id="exercises" role="tabpanel">
      <ul class="cards" aria-label={TITLES[shown.region]}>
        {#each shown.list as e (e.exerciseId)}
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
    </div>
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

  /* The tabs (.switch, app.css) across the page, a little apart from the title and the list */
  .switch {
    margin: 4px 0;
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
