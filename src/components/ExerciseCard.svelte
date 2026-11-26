<script lang="ts">
  import { slide } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import SetRow from './SetRow.svelte';
  import TextField from './TextField.svelte';
  import { deleteItem, renameItem, updateItemNotes } from '$lib/workouts/items';
  import { edit, isLeavingForUndo } from '$lib/workouts/undo.svelte';
  import { addSet, setLabels } from '$lib/workouts/sets';
  import type { WorkoutItem, WorkoutSet } from '$lib/types';
  import * as ui from '$lib/ui/icons';

  // One exercise in a workout: its name, its note, its sets, then a row to add a set and
  // delete it. The caret folds it down to its name and a count of sets done
  let { item, sets }: { item: WorkoutItem; sets: WorkoutSet[] } = $props();

  // For the buttons' labels: one just added has no name yet
  const called = $derived(item.nameAsTyped || 'new exercise');

  const labels = $derived(setLabels(sets));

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
  const doneCount = $derived(sets.filter((s) => s.done).length);
  const MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150;

  // Every change goes through the workout's undo history
  const change = <T,>(action: () => Promise<T>, typing: string | null = null) => edit(item.workoutId, action, typing);
</script>

<li class="card" aria-label={called} data-item={item.id}>
  <div class="head">
    <div class="title">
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
    {#if collapsed}
      <span class="summary">{doneCount}/{sets.length} done</span>
    {/if}
    <button
      class="fold"
      class:closed={collapsed}
      aria-label="{collapsed ? 'Show' : 'Hide'} sets of {called}"
      aria-expanded={!collapsed}
      onclick={() => (collapsed = !collapsed)}><Icon svg={ui.caretDown} size={14} /></button
    >
  </div>

  {#if !collapsed}
    <div class="body" transition:slide={{ duration: MOTION }}>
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


      <ul class="sets" aria-label="Sets of {called}">
        {#each sets as set, i (set.id)}
          <SetRow {set} label={labels[i]} exercise={called} {change} />
        {/each}
      </ul>

      <!-- Add set in the middle: a copy of the last set. Delete at the right: undo brings it back -->
      <div class="foot">
        <button class="add-set" aria-label="Add set to {called}" onclick={() => change(() => addSet(item.id))}
          ><Icon svg={ui.plus} size={14} />Add set</button
        >
        <button class="delete" aria-label="Delete {called}" title="Delete exercise" onclick={() => change(() => deleteItem(item.id))}>
          <Icon svg={ui.trash} size={16} />
        </button>
      </div>
    </div>
  {/if}
</li>

<style>
  /* One exercise on the workout's sheet, under a faint line: the page colour, as between the
     rows of a list in Dumb Tasks */
  .card {
    position: relative;
    padding: 4px 8px 8px;
    border-top: 1px solid var(--bg);

    /* The set row's columns: handle (build step 2), set number,
       weight, reps, done, and on a computer the delete × */
    --cols: 4px 52px minmax(0, 1fr) minmax(0, 1fr) 36px;
    --col-gap: 4px;
  }

  /* A mouse gets the × on each set, where there's room for it */
  @media (hover: hover) and (min-width: 420px) {
    .card {
      --cols: 4px 52px minmax(0, 1fr) minmax(0, 1fr) 36px 24px;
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
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 1em;
    font-weight: 600;
  }

  /* Reads as the card's title: a field only once tapped, with just the caret to show it */
  .name {
    width: 100%;
    padding: 4px 0;
    border: none;
    border-radius: var(--radius);
    background: none;
    font-weight: inherit;
    text-overflow: ellipsis;
    caret-color: var(--accent);
    outline: none;
  }


  /* Typed text in ink; the empty field's "Add note" stays grey */
  .note {
    margin: 0 0 6px 4px;
    color: var(--text);
  }

  .sets {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Add set in the middle of the row, delete at its right */
  .foot {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    margin-top: 4px;
  }

  .add-set {
    grid-column: 2;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    border: none;
    border-radius: var(--radius);
    background: none;
    color: var(--muted);
    font-weight: 600;
    cursor: pointer;
  }

  .add-set:hover {
    background: var(--fill-quiet);
    color: var(--text);
  }

  /* Small and grey, at the right under the ticks */
  .delete {
    grid-column: 3;
    justify-self: end;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: var(--radius);
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .delete:hover {
    background: var(--fill-quiet);
    color: var(--text);
  }
</style>
