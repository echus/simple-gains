<script lang="ts">
  import { slide } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import ExercisePicker from './ExercisePicker.svelte';
  import SetRow from './SetRow.svelte';
  import { findMatches, type Candidate } from '$lib/exercises/match';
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
  const clean = (name: string | null) => name?.trim().replace(/\s+/g, ' ') ?? '';
  const typedName = $derived(clean(nameDraft));

  // While a new name is typed: the exercises it may be (see match.ts), for the picker under it.
  // The active row is the strong match if there is one, and otherwise Create - Enter, or leaving
  // the field, takes it. Nothing unsure is taken without being picked
  let candidates = $state.raw<Candidate[]>([]);
  let shownFor = ''; // the name the candidates are for
  let active = $state(0);
  const picking = $derived(nameDraft !== null && typedName !== '' && typedName !== item.nameAsTyped);
  let lookup = 0;
  $effect(() => {
    const typed = typedName;
    if (!picking) return;
    const mine = ++lookup;
    findMatches(typed).then((m) => {
      if (mine !== lookup) return; // typed on since
      // Looked up again for the same name (the workout redrew): the row moved to stays
      const again = shownFor === typed && active <= m.candidates.length;
      candidates = m.candidates;
      shownFor = typed;
      if (!again) active = m.strong ? m.candidates.indexOf(m.strong) : m.candidates.length;
    });
  });

  /** Gives the exercise the typed name, with the picker's row `row` (candidates.length: Create). */
  function take(typed: string, row: number) {
    const c = candidates[row];
    if (!c) return change(() => renameItem(item.id, typed));
    // An exact name keeps what was typed. Otherwise the card shows the exercise's own name, and
    // the typed one becomes its alias, an exact match next time
    if (c.exact) change(() => renameItem(item.id, typed, { exerciseId: c.exercise.id }));
    else change(() => renameItem(item.id, c.exercise.displayName, { exerciseId: c.exercise.id, alias: typed }));
  }

  /**
   * Enter, or a row tapped: that row, and the field is left. Enter before the list has caught up
   * with the last letter typed takes what leaving would - the list shown was for another name.
   */
  function pickRow(row: number, input: HTMLInputElement | null) {
    const typed = typedName;
    nameDraft = null; // so leaving the field doesn't take a row again
    if (typed && typed !== item.nameAsTyped) {
      if (shownFor === typed) take(typed, row);
      else takeBest(typed);
    }
    input?.blur();
  }

  /** The strong match for a name, or else an exercise of its own. */
  async function takeBest(typed: string) {
    const m = await findMatches(typed);
    candidates = m.candidates;
    shownFor = typed;
    take(typed, m.strong ? m.candidates.indexOf(m.strong) : m.candidates.length);
  }

  /** Leaving the field takes the active row - the strong match, or Create. */
  function saveName() {
    const typed = typedName;
    nameDraft = null;
    if (isLeavingForUndo()) return; // undo wins over a name not yet saved
    if (typed && typed !== item.nameAsTyped) takeBest(typed);
  }

  let nameField = $state<HTMLInputElement>();

  function nameKeys(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    const rows = candidates.length + 1;
    if (e.key === 'ArrowDown' && picking) {
      e.preventDefault();
      active = (active + 1) % rows;
    } else if (e.key === 'ArrowUp' && picking) {
      e.preventDefault();
      active = (active + rows - 1) % rows;
    } else if (e.key === 'Enter') {
      if (picking) pickRow(active, e.currentTarget);
      else e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      nameDraft = null;
      e.currentTarget.blur();
    }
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
        bind:this={nameField}
        role="combobox"
        aria-label="Exercise name"
        aria-autocomplete="list"
        aria-expanded={picking}
        aria-controls="pick-{item.id}"
        aria-activedescendant={picking ? `pick-${item.id}-${active}` : undefined}
        placeholder="Exercise name"
        autocomplete="off"
        autocapitalize="sentences"
        enterkeyhint="done"
        value={nameDraft ?? item.nameAsTyped}
        onfocus={() => (nameDraft = item.nameAsTyped)}
        oninput={(e) => (nameDraft = e.currentTarget.value)}
        onblur={saveName}
        onkeydown={nameKeys}
      />
      {#if picking}
        <ExercisePicker
          id="pick-{item.id}"
          typed={typedName}
          {candidates}
          {active}
          pick={(row) => pickRow(row, nameField ?? null)}
        />
      {/if}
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
          <!-- Two soft chips at the right: the best set, and the switch for last time's sets -->
          <div class="chips">
            <span class="chip best" title="On {formatDate(last.best.date)}"
              ><span class="chip-label">Best</span>{best.reps} × {best.weight}</span
            >
            <button
              class="chip toggle"
              aria-expanded={!!lastTimeShown[item.id]}
              aria-controls="last-{item.id}"
              onclick={() => (lastTimeShown[item.id] = !lastTimeShown[item.id])}
              >Last time<Icon svg={ui.caretDown} size={10} /></button
            >
          </div>
        {/if}
      </div>

      <!-- Last time's sets in a tinted box under the foot, with its day: a row each, reps
           first, lined up on the × -->
      {#if last && lastTimeShown[item.id]}
        <div class="past" id="last-{item.id}" transition:slide={{ duration: MOTION }}>
          <p class="caption">Last time · {formatDate(last.date)}</p>
          <div class="last">
            {#each lastRows as row, i (i)}
              <span class="reps" style:grid-row={i + 1}>{row.reps}</span>
              <span class="times" style:grid-row={i + 1}>×</span>
              <span class="weight" style:grid-row={i + 1}>{row.weight}</span>
            {/each}
          </div>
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
    position: relative; /* for the picker under the name */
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
    /* The body font, as the number before it, a little bold */
    font-weight: 500;
    text-overflow: ellipsis;
    caret-color: var(--accent);
    outline: none;
  }


  /* Typed text in ink; the empty field's "Add note" stays grey */
  .note {
    margin: 0 0 6px 4px;
    color: var(--text);
  }

  /* Two soft pills at the foot's right, a tint over the card (the done green too) rather than
     the raised Add set */
  .chips {
    display: flex;
    gap: 4px;
    margin: 0 0 0 auto;
    padding-left: 4px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 4px 8px;
    border: none;
    border-radius: 999px;
    background: var(--fill-quiet);
    color: var(--text);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* The words in grey and a little bold: "Best", and the Last time switch. The best set's numbers
     are ink */
  .chip-label,
  .toggle {
    color: var(--muted);
    font-weight: 500;
  }

  .chip-label {
    margin-right: 2px;
  }

  .toggle {
    cursor: pointer;
  }

  .toggle:hover,
  .toggle[aria-expanded='true'] {
    background: color-mix(in srgb, var(--muted) 22%, transparent);
  }

  /* The caret turns up while open */
  .toggle :global(.glyph) {
    color: var(--muted);
    transition: transform 150ms;
  }

  .toggle[aria-expanded='true'] :global(.glyph) {
    transform: rotate(180deg);
  }

  /* Last time's sets: a tinted box under the foot, its day at the top. Its text further in on a
     wider screen, where the box is wide and the rows short */
  .past {
    margin: 12px 4px 0; /* as far from Add set as the card's foot is below it */
    padding: 8px 12px 10px;
    border-radius: 10px;
    background: var(--fill-quiet);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
  }

  @media (min-width: 480px) {
    .past {
      padding-left: 18px;
    }
  }

  .caption {
    margin: 0 0 4px;
    color: var(--muted);
  }

  /* Reps right aligned, the ×, then the weight, so the rows line up on the × */
  .last {
    display: grid;
    grid-template-columns: auto auto 1fr;
    align-items: baseline;
    column-gap: 5px;
    row-gap: 2px;
    white-space: nowrap;
  }

  .reps {
    grid-column: 1;
    justify-self: end;
  }

  .times {
    grid-column: 2;
    color: var(--muted);
  }

  .weight {
    grid-column: 3;
  }

  .sets {
    display: grid;
    gap: 4px; /* room between the pills of done sets */
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Add set at the left, in line with the name */
  /* The chips go under Add set on a screen too narrow for both */
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    row-gap: 8px;
    margin: 12px 0 0 4px;
  }

  /* A pill (.action, app.css), as the buttons in Dumb Tasks' menus */
  /* A little narrower than other pills, so the chips fit beside it on a 360 px phone */
  .add-set {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding-inline: 12px;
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
