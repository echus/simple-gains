<script lang="ts">
  import { slide } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import SetRow from './SetRow.svelte';
  import TextField from './TextField.svelte';
  import { deleteItem, renameItem, updateItemNotes } from '$lib/workouts/items';
  import { edit, isLeavingForUndo } from '$lib/workouts/undo.svelte';
  import { addSet, setItemUnit, setLabels } from '$lib/workouts/sets';
  import type { WorkoutItem, WorkoutSet } from '$lib/types';
  import * as ui from '$lib/ui/icons';

  // One exercise in a workout: its name, its note, its sets and a row to add a set. The ⋮ menu
  // beside the caret has delete; the caret folds it down to its name and a count of sets done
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

  // The exercise's unit: its sets keep their own, but switch together. Shown by the first
  const unit = $derived(sets[0]?.unit ?? 'kg');
  const UNITS = [
    { value: 'kg', label: 'Metric' },
    { value: 'lb', label: 'Imperial' },
  ] as const;

  // The ⋮ menu: shut by a click outside it or Escape, and when the exercise folds
  let menuOpen = $state(false);
  let menu = $state<HTMLElement>();
  $effect(() => {
    if (collapsed) menuOpen = false;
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
          <!-- As the app menu: the unit switch on top, then compact rows. Undo brings a deleted
               exercise back. The switch changes every set's unit and keeps its numbers -->
          <div class="menu-panel panel" role="menu" aria-label="More for {called}">
            <div class="unit-row">
              <div class="switch" role="group" aria-label="Units for {called}">
                {#each UNITS as option (option.value)}
                  <button
                    aria-pressed={unit === option.value}
                    onclick={() => unit !== option.value && change(() => setItemUnit(item.id, option.value))}
                    >{option.label}</button
                  >
                {/each}
              </div>
            </div>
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

      <!-- Add set at the left: a copy of the last set -->
      <div class="foot">
        <button class="action add-set" aria-label="Add set to {called}" onclick={() => change(() => addSet(item.id))}
          ><Icon svg={ui.plus} size={12} />Add set</button
        >
      </div>
    </div>
  {/if}
</li>

<style>
  /* One exercise on the workout's sheet, under a hairline, as between the rows of a list in
     Dumb Tasks */
  .card {
    position: relative;
    padding: 4px 8px 16px; /* room at the foot, so one exercise stands apart from the next */
    border-top: 1px solid var(--hairline);

    /* The set row's columns: handle (build step 2), set number,
       weight, reps, done, and on a computer the delete × */
    --cols: 4px 68px minmax(0, 1fr) minmax(0, 1fr) 36px;
    --col-gap: 4px;
  }

  /* A mouse gets the × on each set, where there's room for it */
  @media (hover: hover) and (min-width: 420px) {
    .card {
      --cols: 4px 68px minmax(0, 1fr) minmax(0, 1fr) 36px 24px;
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
    font-weight: 500;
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

  /* Add set at the left, in line with the name */
  .foot {
    display: flex;
    align-items: center;
    margin: 12px 0 0 4px;
  }

  /* A pill (.action, app.css), as the buttons in Dumb Tasks' menus */
  .add-set {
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

  .unit-row {
    padding: 6px;
  }

  /* A hairline between the switch and the rows, as in the app menu */
  .panel > :global(* + *) {
    margin-top: 4px;
    padding-top: 4px;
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
