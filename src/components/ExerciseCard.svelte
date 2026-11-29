<script lang="ts">
  import { slide } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import SetRow from './SetRow.svelte';
  import TextField from './TextField.svelte';
  import { deleteItem, renameItem, updateItemNotes } from '$lib/workouts/items';
  import { edit, isLeavingForUndo } from '$lib/workouts/undo.svelte';
  import { addSet, moveSet, setLabels } from '$lib/workouts/sets';
  import { sortable } from '$lib/ui/drag-and-drop';
  import { watch } from '$lib/ui/live';
  import { formatDate } from '$lib/workouts/dates';
  import { lastTime, lastTimeRows, setRow, type LastTime } from '$lib/workouts/last-time';
  import { lastTimeShown } from '$lib/ui/last-time.svelte';
  import { units } from '$lib/settings.svelte';
  import { exerciseDrag, FOLD_MS } from '$lib/ui/drag.svelte';
  import type { WorkoutItem, WorkoutSet } from '$lib/types';
  import * as ui from '$lib/ui/icons';

  // One exercise in a workout: its name, its note, its sets and a row to add a set. The ⋮ menu
  // beside the caret has delete; the caret folds it down to its name and a count of sets done
  // number: its place in the workout, from 1
  let { item, sets, number }: { item: WorkoutItem; sets: WorkoutSet[]; number: number } = $props();

  // For the buttons' labels: one just added has no name yet
  const called = $derived(item.nameAsTyped || 'new exercise');

  const labels = $derived(setLabels(sets));

  // What it was done with the last time before this workout (see last-time.ts). Read again when
  // the exercise changes, or a set in another workout is ticked
  let last = $state.raw<LastTime | null>(null);
  $effect(() => {
    const { exerciseId, workoutId } = item;
    return watch(() => lastTime(exerciseId, workoutId), (read) => (last = read));
  });

  // At the foot: the best set before this workout on one line, always. Last time's sets behind
  // a tap, a row each - the sets start from them, so they're for looking back
  const lastRows = $derived(last ? lastTimeRows(last.sets, units.value) : []);
  const best = $derived(last ? setRow(last.best.set, units.value) : null);

  // The name saves when the field is left or on Enter, not on each key press: each name
  // points to an exercise, and the letters on the way would make exercises of their own
  let nameDraft = $state<string | null>(null);

  function saveName() {
    const typed = nameDraft?.trim().replace(/\s+/g, ' ');
    nameDraft = null;
    if (isLeavingForUndo()) return; // undo wins over a name not yet saved
    if (typed && typed !== item.nameAsTyped) change(() => renameItem(item.id, typed));
  }

  // Folded: kept while the workout is open, not saved
  let collapsed = $state(false);
  // Every card folds while an exercise is dragged, and opens again after, unless folded before
  const folded = $derived(collapsed || exerciseDrag.folding);
  const doneCount = $derived(sets.filter((s) => s.done).length);
  // Every set done: the card takes a light wash of the done green
  const complete = $derived(sets.length > 0 && doneCount === sets.length);
  const MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150;

  // The ⋮ menu: shut by a click outside it or Escape, and when the exercise folds
  let menuOpen = $state(false);
  let menu = $state<HTMLElement>();
  $effect(() => {
    if (folded) menuOpen = false;
  });

  function onwindowclick(e: MouseEvent) {
    if (menuOpen && menu && !e.composedPath().includes(menu)) menuOpen = false;
  }

  function onkeydown(e: KeyboardEvent) {
    if (menuOpen && e.key === 'Escape') menuOpen = false;
  }

  // Every change goes through the workout's undo history
  const change = <T,>(action: () => Promise<T>, typing: string | null = null) => edit(item.workoutId, action, typing);
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<li class="card" class:complete class:folded aria-label={called} data-item={item.id} data-id={item.id}>
  <div class="head">
    <div class="title">
      <!-- Its place in the workout: shown, not edited. A handle too, as the name -->
      <span class="number" aria-hidden="true">{number}.</span>
      <input
        class="name"
        aria-label="Exercise name"
        placeholder="Exercise name"
        autocomplete="off"
        autocapitalize="sentences"
        enterkeyhint="done"
        value={nameDraft ?? item.nameAsTyped}
        onfocus={() => (nameDraft = item.nameAsTyped)}
        oninput={(e) => (nameDraft = e.currentTarget.value)}
        onblur={saveName}
        onkeydown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            nameDraft = null;
            e.currentTarget.blur();
          }
        }}
      />
    </div>
    {#if folded}
      <span class="summary">{doneCount}/{sets.length} sets done</span>
    {:else}
      <div class="more" bind:this={menu}>
        <button
          class="icon-button"
          aria-label="More for {called}"
          title="More"
          aria-expanded={menuOpen}
          onclick={() => (menuOpen = !menuOpen)}><Icon svg={ui.more} size={16} /></button
        >
        {#if menuOpen}
          <!-- As the app menu: a panel with compact rows. Undo brings a deleted exercise back -->
          <div class="menu-panel panel" role="menu" aria-label="More for {called}">
            <button
              class="item"
              role="menuitem"
              onclick={() => {
                menuOpen = false;
                change(() => deleteItem(item.id));
              }}><span class="icon"><Icon svg={ui.trash} size={14} /></span>Delete exercise</button
            >
          </div>
        {/if}
      </div>
    {/if}
    <button
      class="fold"
      class:closed={folded}
      aria-label="{collapsed ? 'Show' : 'Hide'} sets of {called}"
      aria-expanded={!collapsed}
      onclick={() => (collapsed = !collapsed)}><Icon svg={ui.caretDown} size={14} /></button
    >
  </div>

  {#if !folded}
    <!-- Folding for an exercise drag takes as long as the drag waits for it (see Workout) -->
    <div class="body" transition:slide={{ duration: exerciseDrag.folding ? FOLD_MS : MOTION }}>
      <!-- Always there: grey "Add note" until something is written -->
      <div class="note">
        <TextField
          multiline
          label="Note for {called}"
          placeholder="Add note"
          value={item.notes}
          save={(notes) => change(() => updateItemNotes(item.id, notes), `items:${item.id}:notes`)}
        />
      </div>

      <!-- A set is dragged from anywhere on its row, within its own exercise -->
      <ul
        class="sets"
        aria-label="Sets of {called}"
        use:sortable={{ handle: 'li > .row', move: (moved, before) => change(() => moveSet(moved, before)) }}
      >
        {#each sets as set, i (set.id)}
          <SetRow {set} label={labels[i]} exercise={called} {change} />
        {/each}
      </ul>

      <!-- Add set at the left: a copy of the last set -->
      <!-- Add set at the left. Last time at the right, out of the way of the sets: the sets
           start from it, so it's for looking back once they've changed -->
      <div class="foot">
        <button class="action add-set" aria-label="Add set to {called}" onclick={() => change(() => addSet(item.id))}
          ><Icon svg={ui.plus} size={12} />Add set</button
        >
        {#if last && best}
          <!-- The best set, and under it the switch for last time's sets -->
          <div class="history">
            <span class="best" title="On {formatDate(last.best.date)}"
              ><span class="best-label">Best</span><span class="num">{best.reps}</span> × <span class="num"
                >{best.weight}</span
              ></span
            >
            <button
              class="toggle"
              aria-expanded={lastTimeShown.open}
              aria-controls="last-{item.id}"
              onclick={() => (lastTimeShown.open = !lastTimeShown.open)}>Last time</button
            >
          </div>
        {/if}
      </div>

      <!-- Last time's sets, a row each, reps first, lined up on the × -->
      {#if last && lastTimeShown.open}
        <div class="last" id="last-{item.id}" title="On {formatDate(last.date)}" transition:slide={{ duration: MOTION }}>
          {#each lastRows as row, i (i)}
            <span class="reps" style:grid-row={i + 1}>{row.reps}</span>
            <span class="times" style:grid-row={i + 1}>×</span>
            <span class="weight" style:grid-row={i + 1}>{row.weight}</span>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</li>

<style>
  /* A panel of its own, white with a thin border, as the workouts in the list */
  .card {
    position: relative;
    padding: 4px 8px 12px;
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius);
    background: var(--surface);

    /* The set row's columns: handle (build step 2), set number, weight, reps, on a computer
       the delete ×, and done */
    --cols: 4px 76px minmax(0, 1fr) minmax(0, 1fr) 36px;
    --col-gap: 4px;
  }

  /* Every set done: a lighter green than the done pills, fading in as the last is ticked */
  .card {
    transition: background-color 250ms ease;
  }

  .card.complete {
    background: var(--fill-complete);
  }

  /* Folded: just the name row */
  .card.folded {
    padding-bottom: 4px;
  }

  /* A mouse gets the × on each set, where there's room for it */
  @media (hover: hover) and (min-width: 420px) {
    .card {
      --cols: 4px 76px minmax(0, 1fr) minmax(0, 1fr) 24px 36px;
    }
  }

  .head {
    display: flex;
    align-items: center;
    gap: 2px;
    min-height: 40px;
    padding-left: 4px;
  }

  .summary {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* As the done rows' caret in Dumb Tasks: down when open, turned to point right when folded */
  .fold {
    display: grid;
    place-items: center;
    width: 32px;
    height: 36px;
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    cursor: pointer;
    transition: transform 150ms;
  }

  .fold:hover {
    color: var(--text);
  }

  .fold.closed {
    transform: rotate(-90deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .fold {
      transition: none;
    }
  }

  .title {
    display: flex;
    align-items: baseline;
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 1em;
    font-weight: 500;
  }

  /* Grey, so the name still leads */
  .number {
    flex: none;
    min-width: 1.4em;
    margin-right: 4px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    cursor: default;
    user-select: none;
  }

  /* Reads as the card's title: a field only once tapped, with just the caret to show it */
  .name {
    flex: 1;
    min-width: 0;
    width: 100%;
    padding: 4px 0;
    border: none;
    border-radius: var(--radius);
    background: none;
    /* As the workout's name: Inter Display at 500. The body font has no 500, so it showed 400 */
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-weight: 500;
    letter-spacing: -0.01em;
    text-overflow: ellipsis;
    caret-color: var(--accent);
    outline: none;
  }


  /* Typed text in ink; the empty field's "Add note" stays grey */
  .note {
    margin: 0 0 6px 4px;
    color: var(--text);
  }

  /* At the foot's right, small and grey: the best set, and the Last time switch under it */
  .history {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    margin: 0 4px 0 auto;
    padding-left: 12px;
    color: var(--muted);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* Quiet words, as "Whole month" over the workout list */
  .toggle {
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    font-size: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .toggle:hover,
  .toggle[aria-expanded='true'] {
    color: var(--text);
  }

  .num {
    color: var(--text);
  }

  /* Room between the word and the set */
  .best-label {
    margin-right: 8px;
  }

  /* Last time's sets under the foot, at the right: reps right aligned, the ×, then the weight,
     so the rows line up on the × */
  .last {
    display: grid;
    grid-template-columns: auto auto auto;
    justify-content: end;
    align-items: baseline;
    column-gap: 4px;
    margin: 8px 4px 0 0;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .reps {
    grid-column: 1;
    justify-self: end;
    color: var(--text);
  }

  .times {
    grid-column: 2;
  }

  .weight {
    grid-column: 3;
    color: var(--text);
  }

  .sets {
    display: grid;
    gap: 4px; /* room between the pills of done sets */
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Add set at the left, in line with the name */
  .foot {
    display: flex;
    align-items: center;
    margin: 12px 0 0 4px;
  }

  /* A pill (.action, app.css), as the buttons in Dumb Tasks' menus */
  .add-set {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .more {
    position: relative;
  }

  /* Like the caret beside it */
  .icon-button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 36px;
    padding: 0;
    border: none;
    border-radius: var(--radius); /* for the focus tint */
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .icon-button:hover,
  .icon-button[aria-expanded='true'] {
    color: var(--text);
  }

  /* The app menu's panel (app.css), against the ⋮ button */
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
    border-radius: calc(var(--radius-float) - 4px); /* inside the menu's corner and padding */
    background: none;
    color: var(--text);
    font-size: 0.9rem;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }

  /* The same tint as the keyboard's focus (app.css) */
  .item:hover {
    background: var(--tint-focus);
  }

  .item .icon {
    display: inline-grid;
    color: var(--muted);
  }
</style>
