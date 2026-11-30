<script lang="ts">
  import { slide } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import SetRow from './SetRow.svelte';
  import TextField from './TextField.svelte';
  import { questionFor, resolveName } from '$lib/exercises/match';
  import { distanceUnitOf, isCardio } from '$lib/exercises/region';
  import { deleteItem, renameItem, tidyName, updateItemNotes } from '$lib/workouts/items';
  import { edit, isLeavingForUndo } from '$lib/workouts/undo.svelte';
  import { addSet, moveSet, setLabels } from '$lib/workouts/sets';
  import { sortable } from '$lib/ui/gestures/drag-and-drop';
  import { watch } from '$lib/ui/live';
  import { formatDate } from '$lib/workouts/dates';
  import { cardioRows, cardioTotals, lastTime, lastTimeRows, setRow, type LastTime } from '$lib/workouts/last-time';
  import { lastTimeShown } from '$lib/ui/last-time.svelte';
  import { exercisePath } from '$lib/ui/routes.svelte';
  import { units } from '$lib/unit-setting.svelte';
  import { exerciseDrag, FOLD_MS } from '$lib/ui/gestures/drag.svelte';
  import type { Exercise, WorkoutItem, WorkoutSet } from '$lib/types';
  import * as ui from '$lib/ui/icons';

  // One exercise in a workout: its name, its note, its sets and a row to add a set. The ⋮ menu
  // beside the caret has delete; the caret folds it down to its name and a count of sets done
  // number: its place in the workout, from 1
  // plan: in a saved workout - its sets are what to aim for, never ticked
  let { item, sets, number, plan = false }: { item: WorkoutItem; sets: WorkoutSet[]; number: number; plan?: boolean } = $props();

  // For the buttons' labels: one just added has no name yet
  const called = $derived(item.nameAsTyped || 'new exercise');

  const labels = $derived(setLabels(sets));

  // Cardio is logged with time and distance, its easy parts marked as a lift's warm-ups are, and
  // added up under its sets (see last-time.ts)
  const cardio = $derived(isCardio(item.exerciseId));
  const distanceUnit = $derived(distanceUnitOf(item.exerciseId, units.value));
  const totals = $derived(cardio ? cardioTotals(sets, distanceUnit) : '');

  // What it was done with the last time before this workout (see last-time.ts). Read again when
  // the exercise changes, or a set in another workout is ticked
  let last = $state.raw<LastTime | null>(null);
  $effect(() => {
    const { exerciseId, workoutId } = item;
    return watch(() => lastTime(exerciseId, workoutId), (read) => (last = read));
  });

  // At the foot: the best set before this workout on one line, always. Last time's sets behind
  // a tap, a row each - the sets start from them, so they're for looking back
  const lastRows = $derived(
    !last ? [] : cardio ? cardioRows(last.sets, distanceUnit).map((r) => ({ reps: r.count, weight: r.text })) : lastTimeRows(last.sets, units.value),
  );
  const best = $derived(last?.best ? setRow(last.best.set, units.value) : null);

  // The name saves when the field is left or on Enter, not on each key press: each name
  // points to an exercise, and the letters on the way would make exercises of their own
  let nameDraft = $state<string | null>(null);
  const clean = (name: string | null) => tidyName(name ?? '');
  const typedName = $derived(clean(nameDraft));

  // A new name is matched without asking (see resolveName): a known exercise, or one of its own.
  // The card shows the name as typed either way
  async function saveName() {
    const typed = typedName;
    nameDraft = null;
    if (isLeavingForUndo()) return; // undo wins over a name not yet saved
    if (!typed || typed === item.nameAsTyped) return;
    const r = await resolveName(typed, item.workoutId);
    if (r.kind === 'exercise') change(() => renameItem(item.id, typed, { exerciseId: r.exerciseId }));
    else change(() => renameItem(item.id, typed));
  }

  // Asked only when the name looks like one or more exercises already logged: is it one of them?
  // The answer is saved as the name's alias, so it's never asked again
  let question = $state.raw<Exercise[] | null>(null);
  $effect(() => {
    const { nameAsTyped, workoutId, exerciseId } = item;
    let current = true;
    if (nameAsTyped && exerciseId) questionFor(nameAsTyped, workoutId, exerciseId).then((q) => current && (question = q));
    else question = null;
    return () => (current = false);
  });

  // "No, it's its own" changes no row of the workout, so nothing redraws the card: the question
  // goes here. The saved alias keeps it gone
  function answer(exerciseId: string) {
    question = null;
    const name = item.nameAsTyped; // as on the click
    change(() => renameItem(item.id, name, { exerciseId, alias: name }));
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
            {#if item.exerciseId}
              <a class="menu-item" role="menuitem" href={exercisePath(item.exerciseId)}
                ><span class="icon"><Icon svg={ui.chart} size={14} /></span>History</a
              >
            {/if}
            <button
              class="menu-item"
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

  <!-- Only when the name looks like an exercise already logged: is it that one? Nothing waits
       on it - sets go on being logged, under an exercise of its own until it's answered -->
  {#if question}
    <div class="ask" role="group" aria-label="Which exercise is {item.nameAsTyped}?">
      {#if question.length === 1}
        <p>Is “{item.nameAsTyped}” the same exercise as {question[0].displayName}?</p>
        <div class="answers">
          <button class="action answer" onclick={() => answer(question![0].id)}>Yes</button>
          <button class="action answer" onclick={() => answer(item.exerciseId)}>No, it's its own</button>
        </div>
      {:else}
        <p>
          “{item.nameAsTyped}” could be {question.length === 2 ? 'either of two' : `one of ${question.length}`} exercises
          you've logged. Which is it?
        </p>
        <div class="answers">
          {#each question as option (option.id)}
            <button class="action answer" onclick={() => answer(option.id)}>{option.displayName}</button>
          {/each}
          <button class="action answer" onclick={() => answer(item.exerciseId)}>Neither, it's its own</button>
        </div>
      {/if}
    </div>
  {/if}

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
          <SetRow {set} label={labels[i]} exercise={called} {cardio} {plan} {distanceUnit} {change} />
        {/each}
      </ul>

      {#if totals}
        <p class="totals" aria-label="Done of {called}">{totals}</p>
      {/if}

      <!-- Add set at the left, a copy of the last set. Last time at the right, out of the way of the sets: the sets
           start from it, so it's for looking back once they've changed -->
      <div class="foot">
        <button class="action add-set" aria-label="Add set to {called}" onclick={() => change(() => addSet(item.id, cardio))}
          ><Icon svg={ui.plus} size={12} />Add set</button
        >
        {#if last}
          <!-- Two soft chips at the right: the best set, and the switch for last time's sets.
               Cardio has no best -->
          <div class="chips">
            <!-- Opens the exercise's history -->
            {#if best}
              <a class="chip best" href={exercisePath(item.exerciseId)} title="On {formatDate(last.best!.date)} - see history"
                ><span class="chip-label">Best</span>{best.reps} × {best.weight}</a
              >
            {/if}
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
              <span class="times" style:grid-row={i + 1}>{row.reps ? '×' : ''}</span>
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

    /* The set row's columns: set number, weight, reps, on a computer the delete ×, and done */
    --cols: 76px minmax(0, 1fr) minmax(0, 1fr) 36px;
    --col-gap: 4px;
  }

  /* Every set done: a lighter green than the done pills, fading in as the last is ticked */
  .card {
    transition: background-color 250ms ease;
  }

  /* Held: the tint as on any row (see li.pressing in app.css), which this rule would override */
  .card:global(.pressing) {
    transition:
      background-color 250ms ease,
      var(--tint-in);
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
      --cols: 76px minmax(0, 1fr) minmax(0, 1fr) 24px 36px;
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

  a.chip {
    text-decoration: none;
  }

  a.chip:hover {
    background: color-mix(in srgb, var(--muted) 22%, transparent);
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

  /* The question about a name: a tinted box under it, as last time's, the answers as small pills */
  .ask {
    margin: 4px 4px 10px;
    padding: 10px 12px 12px;
    border-radius: 10px;
    background: var(--fill-quiet);
    font-size: 0.85rem;
  }

  .ask p {
    margin: 0 0 8px;
  }

  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .answer {
    padding: 5px 12px;
    font-size: 0.8rem;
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

  /* Cardio's done parts added up, quiet under its sets, in line with their labels */
  .totals {
    margin: 6px 0 0;
    padding: 0 16px;
    color: var(--muted);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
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




</style>
