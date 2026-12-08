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
  import { byStrength, cardioRows, cardioTotals, isFilled, lastTime, lastTimeRows, setRow, type LastTime } from '$lib/workouts/last-time';
  import { exercisePath } from '$lib/ui/routes.svelte';
  import { formatElapsed } from '$lib/workouts/dates';
  import { tick } from 'svelte';
  import { units } from '$lib/unit-setting.svelte';
  import { exerciseDrag, FOLD_MS } from '$lib/ui/gestures/drag.svelte';
  import type { Exercise, WorkoutItem, WorkoutSet } from '$lib/types';
  import * as ui from '$lib/ui/icons';

  // One exercise in a session: its name, last time in one grey line, its sets under column
  // heads, and Add set. The ⋮ menu has history, a note and delete. Only one is open at a time
  // in a session (see Workout): the others fold to one line - a done one pale green with its
  // sets and top set, one to come with its count of sets - and a tap opens one
  // plan: in a template - its sets are what to aim for, never ticked, every card open
  // rest: milliseconds since the session's last tick, for the open card while it's going
  interface Props {
    item: WorkoutItem;
    sets: WorkoutSet[];
    open?: boolean;
    plan?: boolean;
    rest?: number | null;
    onopen?: () => void;
  }
  let { item, sets, open = true, plan = false, rest = null, onopen }: Props = $props();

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

  // Last time's sets in one grey line under the name: "8 × 60 kg, 3 sets of 6 × 62.5 kg"
  const lastLine = $derived(
    !last
      ? ''
      : cardio
        ? cardioRows(last.sets, distanceUnit)
            .map((r) => (r.count ? `${r.count} × ${r.text}` : r.text))
            .join(', ')
        : lastTimeRows(last.sets, units.value)
            .map((r) => `${r.reps} × ${r.weight}`)
            .join(', '),
  );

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

  // Every card folds while an exercise is dragged, and opens again after
  const folded = $derived(!open || exerciseDrag.folding);
  const doneCount = $derived(sets.filter((s) => s.done).length);
  // Every set done: folded, it's a pale green line with a tick
  const complete = $derived(!plan && sets.length > 0 && doneCount === sets.length);
  // The set being done: the first not done yet
  const current = $derived(plan ? undefined : sets.find((s) => !s.done)?.id);
  // Folded and done: its sets and the strongest of them - "4 sets · 8 × 72.5 kg"
  const summary = $derived.by(() => {
    const counted = plan ? sets.length : doneCount;
    const what = plan || complete ? `${counted} ${counted === 1 ? 'set' : 'sets'}` : `${doneCount}/${sets.length} sets`;
    if (cardio || !complete) return complete && totals ? totals : what;
    const top = sets.filter((s) => s.done && !s.isWarmup && isFilled(s, false)).sort(byStrength).at(-1);
    if (!top) return what;
    const row = setRow(top, units.value);
    return `${what} · ${row.reps} × ${row.weight}`;
  });

  // The column heads over the sets, once: the units named here, not on each row
  const heads = $derived(cardio ? ['Time', distanceUnit] : [units.value, 'Reps']);

  // The note shows once it has something, or once Add note is picked in the menu
  let noting = $state(false);
  const showNote = $derived(noting || !!item.notes);
  async function addNote() {
    menuOpen = false;
    noting = true;
    await tick();
    document.querySelector<HTMLTextAreaElement>(`[data-item="${item.id}"] .note textarea`)?.focus();
  }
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

<li class="card" class:complete class:folded class:plan aria-label={called} data-item={item.id} data-id={item.id}>
  {#if folded && !exerciseDrag.folding}
    <!-- Folded: one line to open it - a tick once it's done -->
    <button class="line" aria-label="Open {called}" onclick={() => onopen?.()}>
      <span class="line-name">{called}</span>
      <span class="summary">{summary}</span>
      {#if complete}<span class="done-tick" aria-hidden="true"><Icon svg={ui.check} size={13} /></span>{/if}
    </button>
  {:else}
    <div class="head">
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
      {#if folded}
        <span class="summary">{summary}</span>
      {:else}
        {#if rest !== null && current}
          <!-- Rest since the last tick, while a set is still to do -->
          <p class="rest" aria-label="Rest {formatElapsed(rest)}" title="Rest since the last set"><Icon svg={ui.timer} size={14} />{formatElapsed(rest)}</p>
        {/if}
        <div class="more" bind:this={menu}>
          <button class="icon-button" aria-label="More for {called}" title="More" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}
            ><Icon svg={ui.more} size={18} /></button
          >
          {#if menuOpen}
            <!-- Undo brings a deleted exercise back -->
            <div class="menu-panel" role="menu" aria-label="More for {called}">
              {#if item.exerciseId}
                <a class="menu-item" role="menuitem" href={exercisePath(item.exerciseId)}><span class="icon"><Icon svg={ui.chart} size={16} /></span>History</a>
              {/if}
              {#if !showNote}
                <button class="menu-item" role="menuitem" onclick={addNote}><span class="icon"><Icon svg={ui.note} size={16} /></span>Add note</button>
              {/if}
              <button
                class="menu-item"
                role="menuitem"
                onclick={() => {
                  menuOpen = false;
                  change(() => deleteItem(item.id));
                }}><span class="icon"><Icon svg={ui.trash} size={16} /></span>Delete exercise</button
              >
            </div>
          {/if}
        </div>
      {/if}
    </div>

    {#if lastLine && !folded}
      <p class="last-line"><span class="last-label">Last time</span> · {lastLine}</p>
    {/if}
  {/if}

  <!-- Only when the name looks like an exercise already logged: is it that one? Nothing waits
       on it - sets go on being logged, under an exercise of its own until it's answered -->
  {#if question && !folded}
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
      {#if showNote}
        <div class="note">
          <TextField
            multiline
            label="Note for {called}"
            placeholder="Note"
            value={item.notes}
            save={(notes) => change(() => updateItemNotes(item.id, notes), `items:${item.id}:notes`)}
          />
        </div>
      {/if}

      {#if sets.length}
        <div class="heads" aria-hidden="true"><span>Set</span><span>{heads[0]}</span><span>{heads[1]}</span></div>
      {/if}

      <!-- A set is dragged from anywhere on its row, within its own exercise -->
      <ul
        class="sets"
        aria-label="Sets of {called}"
        use:sortable={{ handle: 'li > .row', move: (moved, before) => change(() => moveSet(moved, before)) }}
      >
        {#each sets as set, i (set.id)}
          <SetRow {set} label={labels[i]} exercise={called} {cardio} {plan} {distanceUnit} current={set.id === current} {change} />
        {/each}
      </ul>

      {#if totals}
        <p class="totals" aria-label="Done of {called}">{totals}</p>
      {/if}

      <button class="add-set" aria-label="Add set to {called}" onclick={() => change(() => addSet(item.id, cardio))}><Icon svg={ui.plus} size={13} />Add set</button>
    </div>
  {/if}
</li>

<style>
  /* A card of its own. The set row's columns: set number, the two numbers, on a computer the
     delete ×, and done - the same in the heads over them */
  .card {
    position: relative;
    padding: 14px 12px 8px;
    transition: background-color 250ms ease;

    --cols: 40px minmax(0, 1fr) minmax(0, 1fr) 40px;
    --col-gap: 6px;
  }

  /* Held: the tint as on any row (see li.pressing in app.css), which this rule would override */
  .card:global(.pressing) {
    transition:
      background-color 250ms ease,
      var(--tint-in);
  }

  /* A mouse gets the × on each set, where there's room for it */
  @media (hover: hover) and (min-width: 420px) {
    .card {
      --cols: 40px minmax(0, 1fr) minmax(0, 1fr) 24px 40px;
    }
  }

  /* Folded: just its line */
  .card.folded {
    padding: 0;
  }

  /* Folded and done: pale green, no edge */
  .card.folded.complete {
    border-color: transparent;
    background: var(--fill-complete);
  }

  .line {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 54px;
    padding: 0 16px;
    border: none;
    border-radius: inherit;
    background: none;
    color: var(--text);
    font-size: 1rem;
    text-align: left;
    cursor: pointer;
  }

  .line:hover {
    background: var(--tint-focus);
  }

  /* At the end of the line, under the sets' ticks when open */
  .done-tick {
    display: grid;
    place-items: center;
    flex: none;
    width: 26px;
    height: 26px;
    margin-right: 11px;
    border-radius: 50%;
    background: var(--done);
    color: var(--on-done);
  }

  .line-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .summary {
    flex: none;
    color: var(--muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .complete .summary {
    color: var(--done-ink);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 40px;
    padding-left: 4px;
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
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1.3rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    text-overflow: ellipsis;
    caret-color: var(--accent);
    outline: none;
  }

  .plan .name {
    font-size: 1.1rem;
  }

  .head .summary {
    padding-right: 4px;
  }

  /* Rest since the last tick: quiet, counting up */
  .rest {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 4px;
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .last-line {
    margin: 0 0 10px 4px;
    color: var(--muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }

  .note {
    margin: 0 0 8px 4px;
    color: var(--text);
  }

  /* SET, KG, REPS once over the sets, in the sets' columns */
  .heads {
    display: grid;
    grid-template-columns: var(--cols);
    gap: var(--col-gap);
    padding: 0 8px 2px;
    color: var(--muted);
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-align: center;
    text-transform: uppercase;
  }

  .sets {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Cardio's done parts added up, quiet under its sets */
  .totals {
    margin: 6px 0 0;
    padding: 0 12px;
    color: var(--muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }

  /* Quiet words with a plus, under the sets */
  .add-set {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    margin-top: 2px;
    padding: 0 8px;
    border: none;
    background: none;
    color: var(--muted);
    font-size: 0.95rem;
    font-weight: 500;
    cursor: pointer;
  }

  .add-set:hover {
    color: var(--text);
  }

  /* The question about a name: a tinted box under it, the answers as small pills */
  .ask {
    margin: 4px 4px 10px;
    padding: 10px 12px 12px;
    border-radius: 10px;
    background: var(--fill-quiet);
    font-size: 0.875rem;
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

  .more {
    position: relative;
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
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

  .menu-panel {
    width: max-content;
  }
</style>
