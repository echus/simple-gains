<script lang="ts">
  import { onDestroy } from 'svelte';
  import AddExercise from '../components/AddExercise.svelte';
  import ExerciseCard from '../components/ExerciseCard.svelte';
  import Icon from '../components/Icon.svelte';
  import TextField from '../components/TextField.svelte';
  import { formatDate, formatElapsed, formatTime } from '$lib/workouts/dates';
  import { clearHistory, edit } from '$lib/workouts/undo.svelte';
  import {
    deleteWorkout,
    dropIfEmpty,
    loadWorkout,
    updateWorkout,
    workoutLength,
    workoutState,
    type LoadedWorkout,
  } from '$lib/workouts/workouts';
  import { watch } from '$lib/ui/live';
  import { sortable } from '$lib/ui/drag-and-drop';
  import { exerciseDrag, FOLD_MS } from '$lib/ui/drag.svelte';
  import { moveItem } from '$lib/workouts/items';
  import { tick } from 'svelte';
  import { go, listPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';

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

  // The ⋮ menu: Delete workout. Undo can't bring a whole workout back, as the screen goes with
  // it, so the first press asks
  let menuOpen = $state(false);
  let confirming = $state(false);
  let menu = $state<HTMLElement>();

  function onwindowclick(e: MouseEvent) {
    if (menuOpen && menu && !e.composedPath().includes(menu)) closeMenu();
  }

  function onkeydown(e: KeyboardEvent) {
    if (menuOpen && e.key === 'Escape') closeMenu();
  }

  function closeMenu() {
    menuOpen = false;
    confirming = false;
  }

  async function remove() {
    if (!confirming) return void (confirming = true);
    closeMenu();
    await deleteWorkout(id);
    go(listPath);
  }
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<main>
  {#if loaded === null}
    <p class="gone">This workout is not on this device.</p>
  {:else if loaded}
    {@const { workout, items } = loaded}
    {@const state = workoutState(workout, now)}
    <!-- The workout's details straight on the page, as the calendar, then each exercise on a
         panel of its own, as the workouts in the list -->
    <div class="workout">
      <!-- The workout's own details at the top. The name and
           its note on the left; the date and start time and, level with the note, the timer on
           the right. The timer ticks while the workout is going, and stands on its length once
           it pauses or ends (see workouts.ts) -->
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
        <div class="more" bind:this={menu}>
          <button class="icon-button" aria-label="More for workout" title="More" aria-expanded={menuOpen} onclick={() => (menuOpen ? closeMenu() : (menuOpen = true))}
            ><Icon svg={ui.more} size={16} /></button
          >
          {#if menuOpen}
            <!-- As the exercise's ⋮ menu -->
            <div class="menu-panel panel" role="menu" aria-label="More for workout">
              <button class="item" class:danger={confirming} role="menuitem" onclick={remove}
                ><span class="icon"><Icon svg={ui.trash} size={14} /></span>{confirming ? 'Delete this workout?' : 'Delete workout'}</button
              >
            </div>
          {/if}
        </div>
        <div class="notes">
          <TextField
            multiline
            label="Workout note"
            placeholder="Add a workout note"
            value={workout.notes}
            save={(notes) => edit(id, () => updateWorkout(id, { notes }), `workouts:${id}:notes`)}
          />
        </div>
        <!-- Planned and not started: says so in place of the timer. Its first change on its day
             starts it (see markActivity) -->
        {#if state === 'planned' || state === 'missed'}
          <p class="timer planned" aria-label="Workout time">{state === 'planned' ? 'Planned' : 'Missed'}</p>
        {:else}
          <p
            class="timer {state}"
            aria-label="Workout time"
            title={state === 'going' ? undefined : state === 'paused' ? 'Paused: no change for 10 minutes' : 'Ended'}
          >
            {formatElapsed(workoutLength(workout, now))}
          </p>
        {/if}
      </header>

      <!-- An exercise is dragged by its name. It lifts off at once, as the cards fold so each
           is one row -->
      <ul
        class="items"
        aria-label="Exercises"
        use:sortable={{
          handle: '.head .name, .head .number',
          move: (moved, before) => edit(id, () => moveItem(moved, before)),
          lift: async () => {
            exerciseDrag.folding = true;
            await tick();
          },
          liftMs: FOLD_MS + 40, // and the folded parts gone
          copyWithout: '.body',
          drop: () => (exerciseDrag.folding = false),
        }}
      >
        {#each items as { item, sets }, i (item.id)}
          <ExerciseCard {item} {sets} number={i + 1} />
        {/each}
      </ul>

      <AddExercise workoutId={id} />
    </div>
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

  /* Two rows: name and date, then note and timer. The name and note take the room left. In
     line with the panels' text below */
  .head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: baseline;
    gap: 6px 12px;
    padding: 16px 12px 18px;
  }

  .head :global(.workout-name) {
    padding: 0;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1rem; /* below the brand's 1.25rem */
    font-weight: 500;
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
    font-weight: 500;
  }

  /* The note runs under the date too, clear of the timer at its right */
  .notes {
    grid-row: 2;
    grid-column: 1 / -1;
    padding-right: 4.5em;
  }

  .timer {
    grid-row: 2;
    grid-column: 2 / -1;
    color: var(--muted);
  }

  /* Standing still: fainter, so it doesn't look stuck while ticking */
  .timer.paused {
    color: var(--icon-quiet);
  }

  /* The ⋮ after the date, as on each exercise. Pulled in, so the date keeps its place */
  .more {
    position: relative;
    align-self: center;
    margin: -10px -10px -10px -6px;
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: 28px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: var(--radius);
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .icon-button:hover,
  .icon-button[aria-expanded='true'] {
    color: var(--text);
  }

  .panel {
    padding: 4px;
    width: max-content;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border: none;
    border-radius: calc(var(--radius-float) - 4px);
    background: none;
    color: var(--text);
    font-size: 0.9rem;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }

  .item:hover {
    background: var(--tint-focus);
  }

  .item .icon {
    display: inline-grid;
    color: var(--muted);
  }

  .item.danger,
  .item.danger .icon {
    color: var(--danger);
  }

  /* The panels with a little room between, so each exercise is easy to tell apart */
  .items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }


</style>
