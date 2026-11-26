<script lang="ts">
  import { onDestroy } from 'svelte';
  import AddExercise from '../components/AddExercise.svelte';
  import ExerciseCard from '../components/ExerciseCard.svelte';
  import TextField from '../components/TextField.svelte';
  import { formatDate, formatElapsed, formatTime } from '$lib/workouts/dates';
  import { clearHistory, edit } from '$lib/workouts/undo.svelte';
  import {
    dropIfEmpty,
    finishWorkout,
    loadWorkout,
    updateWorkout,
    type LoadedWorkout,
  } from '$lib/workouts/workouts';
  import { watch } from '$lib/ui/live';
  import { go, listPath } from '$lib/ui/routes.svelte';

  // One workout: logging it and editing it later are the same screen
  let { id }: { id: string } = $props();

  // Undefined until the first read, null once it's gone (deleted, or a link to nothing)
  let loaded = $state.raw<LoadedWorkout | null | undefined>(undefined);
  $effect(() => watch(() => loadWorkout(id), (read) => (loaded = read ?? null)));

  // The clock for the timer, which shows seconds so it's clear it's running
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1_000);
    return () => clearInterval(timer);
  });

  // Undo and redo cover this workout only, while it's open
  clearHistory();

  // Left with nothing in it: it goes, so stray taps on New don't fill the list
  onDestroy(() => {
    clearHistory();
    dropIfEmpty(id);
  });

  async function finish() {
    await finishWorkout(id);
    go(listPath);
  }
</script>

<main>
  {#if loaded === null}
    <p class="gone">This workout is not on this device.</p>
  {:else if loaded}
    {@const { workout, items } = loaded}
    <!-- The whole workout on one white sheet, its exercises split by faint lines -->
    <div class="sheet">
      <!-- The workout's own details, on a faint grey band at the top of the sheet. The name and
           its note on the left; the date and start time and, level with the note, the timer on
           the right. The timer runs until the workout is finished -->
      <header class="head">
        <TextField
          wrap
          class="workout-name"
          label="Workout name"
          placeholder="Workout name"
          value={workout.name}
          save={(name) => edit(id, () => updateWorkout(id, { name }), `workouts:${id}:name`)}
        />
        <p class="started">
          {formatDate(workout.date)}{#if workout.time}{' · '}{formatTime(workout.time)}{/if}
        </p>
        <div class="notes">
          <TextField
            multiline
            label="Workout note"
            placeholder="Add a workout note"
            value={workout.notes}
            save={(notes) => edit(id, () => updateWorkout(id, { notes }), `workouts:${id}:notes`)}
          />
        </div>
        {#if !workout.finishedAt}
          <p class="timer" aria-label="Time since the start">{formatElapsed(now - Date.parse(workout.createdAt))}</p>
        {/if}
      </header>

      <ul class="items" aria-label="Exercises">
        {#each items as { item, sets } (item.id)}
          <ExerciseCard {item} {sets} />
        {/each}
      </ul>

      <AddExercise workoutId={id} autofocus={items.length === 0} />
    </div>

    {#if !workout.finishedAt}
      <button class="finish" onclick={finish}>Finish workout</button>
    {/if}
  {/if}
</main>

<style>
  main {
    flex: 1;
    padding: 0 0 64px;
  }

  .gone {
    color: var(--muted);
  }

  /* Two rows: name and date, then note and timer. The name and note take the room left */
  .head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 6px 12px;
    padding: 12px 12px 10px;
    background: var(--fill-head);
  }

  .head :global(.workout-name) {
    padding: 0;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1rem; /* below the brand's 1.25rem */
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 22px;
  }

  .head p {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .started {
    color: var(--muted);
    font-weight: 600;
  }

  /* The note runs under the date too, clear of the timer at its right */
  .notes {
    grid-row: 2;
    grid-column: 1 / -1;
    padding-right: 4.5em;
  }

  .timer {
    grid-row: 2;
    grid-column: 2;
    color: var(--muted);
  }

  /* A white sheet on the page, as the lists in Dumb Tasks */
  .sheet {
    position: relative;
    overflow: clip;
    margin-top: 8px;
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: 0 0 10px var(--glow);
  }

  /* The sheet's thin edge, drawn on top so the grey band and the rows don't cover it */
  .sheet::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 2;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px var(--glow-ring);
    pointer-events: none;
  }

  .items {
    margin: 0;
    padding: 0;
    list-style: none;
  }


  /* Filled in ink: the one big action on the screen */
  .finish {
    display: block;
    width: 100%;
    margin-top: 20px;
    padding: 12px;
    border: none;
    border-radius: var(--radius);
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
    cursor: pointer;
  }
</style>
