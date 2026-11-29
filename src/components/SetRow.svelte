<script lang="ts">
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { endTyping } from '$lib/workouts/undo.svelte';
  import { deleteSet, formatNumber, parseReps, parseWeight, setItemUnit, updateSet, updateSetAndBelow } from '$lib/workouts/sets';
  import type { WorkoutSet } from '$lib/types';
  import * as ui from '$lib/ui/icons';

  // One set: its number (tap for warm-up), weight, reps and done. A done set shows its weight
  // and reps as plain text: a double-click (or double tap) makes them fields again, until Enter
  // or a tap elsewhere
  interface Props {
    set: WorkoutSet;
    label: string;
    exercise: string;
    /** Runs a change through the workout's undo history (see ExerciseCard). */
    change: (action: () => Promise<unknown>, typing?: string | null) => Promise<unknown>;
  }

  let { set, label, exercise, change }: Props = $props();

  const name = $derived(label === 'W' ? 'Warm-up' : `Set ${label}`);
  // Spelled out, to read at a glance
  const shownLabel = $derived(label === 'W' ? 'Warm up' : `Set ${label}`);

  // What's typed in each field while it has focus. The database's copy shows otherwise: a
  // write that lands after the next key press would undo that key, and "62." would read back
  // as "62"
  let weightDraft = $state<string | null>(null);
  let repsDraft = $state<string | null>(null);

  function typeWeight(e: Event) {
    weightDraft = (e.currentTarget as HTMLInputElement).value;
    const weight = parseWeight(weightDraft);
    if (weight !== undefined) change(() => updateSetAndBelow(set.id, { weight }), `sets:${set.id}:weight`);
  }

  function typeReps(e: Event) {
    repsDraft = (e.currentTarget as HTMLInputElement).value;
    const reps = parseReps(repsDraft);
    if (reps !== undefined) change(() => updateSetAndBelow(set.id, { reps }), `sets:${set.id}:reps`);
  }

  // A set can be ticked once it has a weight and reps: as typed, while the write is on its way
  const typed = (draft: string | null, stored: number | null, parse: (t: string) => number | null | undefined) =>
    draft === null ? stored !== null : parse(draft) != null;
  const canTick = $derived(set.done || (typed(weightDraft, set.weight, parseWeight) && typed(repsDraft, set.reps, parseReps)));

  // Ticking it done pops the tick, as ticking a task off in Dumb Tasks
  let popping = $state(false);

  function toggleDone() {
    popping = !set.done;
    editing = false;
    change(() => updateSet(set.id, { done: !set.done }));
  }

  // A done set being changed: it stays done, with its fields back until focus leaves the row
  let editing = $state(false);
  const showFields = $derived(!set.done || editing);
  let row = $state<HTMLLIElement>();

  async function editFrom(field: 'weight' | 'reps') {
    editing = true;
    await tick();
    row?.querySelector<HTMLInputElement>(`input.${field}`)?.focus();
  }

  // Two taps or clicks close together. Counted here, as Safari on iPhone may send no dblclick
  // for plain text
  let lastTap = 0;
  function tapped(field: 'weight' | 'reps') {
    const now = Date.now();
    if (now - lastTap < 350) {
      lastTap = 0;
      editFrom(field);
    } else lastTap = now;
  }

  function leaveRow(e: FocusEvent) {
    if (editing && !row?.contains(e.relatedTarget as Node | null)) editing = false;
  }

  // What each field shows, and a width that fits it: the number sits right by its unit
  const weightText = $derived(weightDraft ?? formatNumber(set.weight));
  const repsText = $derived(repsDraft ?? formatNumber(set.reps));
  const fit = (text: string) => `${Math.max(text.length, 1) + 0.6}ch`;

  // Enter moves on to the reps, and from the reps closes the keypad. In a done set being
  // changed it's finished at once
  function next(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    const input = e.currentTarget as HTMLInputElement;
    const reps = row?.querySelector<HTMLInputElement>('input.reps');
    if (reps && reps !== input && !editing) reps.focus();
    else input.blur();
  }
</script>

<li class:done={set.done} class:warmup={set.isWarmup} bind:this={row} onfocusout={leaveRow}>
  <span></span>
  <button
    class="label"
    aria-label="{name} of {exercise}. {set.isWarmup ? 'Make it a working set' : 'Make it a warm-up'}"
    title={set.isWarmup ? 'Warm-up: tap for a working set' : 'Tap for a warm-up'}
    onclick={() => change(() => updateSet(set.id, { isWarmup: !set.isWarmup }))}>{shownLabel}</button
  >

  <!-- Fields and done text share one layout: the number centred in a box and the unit just
       outside it, so nothing moves when a set is ticked -->
  {#if showFields}
    <label class="field for-weight">
      <input
        class="weight"
        aria-label="{name} weight in {set.unit}"
        placeholder="–"
        inputmode="decimal"
        autocomplete="off"
        enterkeyhint="next"
        value={weightText}
        style:width={fit(weightText)}
        oninput={typeWeight}
        onfocus={() => {
          endTyping();
          weightDraft = formatNumber(set.weight);
        }}
        onblur={() => (weightDraft = null)}
        onkeydown={next}
      />
      <!-- The unit switches every set of the exercise between kg and lb, numbers as typed -->
      <button
        class="suffix unit"
        tabindex="-1"
        aria-label="Weights in {set.unit}. Switch to {set.unit === 'kg' ? 'lb' : 'kg'}"
        title="Switch to {set.unit === 'kg' ? 'lb' : 'kg'}"
        onclick={(e) => {
          e.preventDefault(); // a tap on the unit switches it, and doesn't focus the field
          change(() => setItemUnit(set.itemId, set.unit === 'kg' ? 'lb' : 'kg'));
        }}>{set.unit}</button
      >
    </label>

    <label class="field for-reps">
      <input
        class="reps"
        aria-label="{name} reps"
        placeholder="–"
        inputmode="numeric"
        autocomplete="off"
        enterkeyhint="done"
        value={repsText}
        style:width={fit(repsText)}
        oninput={typeReps}
        onfocus={() => {
          endTyping();
          repsDraft = formatNumber(set.reps);
        }}
        onblur={() => (repsDraft = null)}
        onkeydown={next}
      />
      <span class="suffix" aria-hidden="true">reps</span>
    </label>
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <span class="field for-weight shown" class:fresh={popping} aria-label="{name} weight" title="Double-click to change" onpointerup={() => tapped('weight')}
      ><span class="number" style:width={fit(formatNumber(set.weight) || '–')}>{formatNumber(set.weight) || '–'}</span> <span class="suffix">{set.unit}</span></span
    >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <span class="field for-reps shown" class:fresh={popping} aria-label="{name} reps" title="Double-click to change" onpointerup={() => tapped('reps')}
      ><span class="number" style:width={fit(formatNumber(set.reps) || '–')}>{formatNumber(set.reps) || '–'}</span> <span class="suffix">reps</span></span
    >
  {/if}

  <button
    class="tick"
    aria-label="{name} done"
    aria-pressed={set.done}
    disabled={!canTick}
    title={canTick ? undefined : 'Enter the weight and reps first'}
    class:popping
    onanimationend={() => (popping = false)}
    onclick={toggleDone}><Icon svg={ui.check} size={12} /></button
  >

  <!-- A mouse deletes with this; touch gets swipe in build step 2 -->
  <button class="delete" aria-label="Delete {name.toLowerCase()} of {exercise}" onclick={() => change(() => deleteSet(set.id))}
    ><Icon svg={ui.x} size={12} /></button
  >
</li>

<style>
  li {
    display: grid;
    grid-template-columns: var(--cols);
    gap: var(--col-gap);
    align-items: center;
    min-height: 44px;
    border-radius: var(--radius);
  }

  /* Done: a faint green row */
  li.done {
    background: var(--fill-done);
  }

  .label {
    height: 36px;
    padding: 0 4px; /* clear of the hover fill's edges */
    text-align: center;
    white-space: nowrap;
    border: none;
    border-radius: var(--radius);
    background: none;
    color: var(--text);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .label:hover {
    background: var(--fill-quiet);
  }

  /* Smaller, so "Warm up" takes about the room of "Set 1" */
  li.warmup .label {
    font-size: 11px;
    font-weight: 400;
  }

  /* The number and its unit side by side, centred together in the column. The field is as wide
     as its number (see fit), and the whole column is its label, so a tap anywhere in it lands
     in the field. The card's one text size, in fields and done text alike */
  .field {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: text;
  }

  input,
  .number {
    flex: none;
    min-width: 0;
    height: 36px;
    padding: 0;
    line-height: 36px;
    text-align: right;
  }

  input {
    border: none;
    border-radius: var(--radius);
    background: none;
    font: inherit;
    caret-color: var(--accent);
    outline: none;
  }

  /* No outline while typing: the caret shows which field it is */
  input:focus-visible {
    outline: none;
  }

  /* With no box, a blank field shows a faint dash so it can still be found */
  input::placeholder {
    color: var(--icon-quiet);
    font-weight: 400;
    opacity: 1;
  }

  /* Grey, just after the number */
  .suffix {
    flex: none;
    color: var(--muted);
    font-weight: 400;
    text-align: left;
  }

  /* The weight's unit is a switch: dotted, as a hint it does something */
  .unit {
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    font-weight: 400;
    color: var(--muted);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .unit:hover {
    color: var(--text);
  }

  /* More room between the weight and the reps */
  .for-weight {
    margin-right: 4px;
  }

  .for-reps {
    margin-left: 4px;
  }

  /* A done set: the same, as plain text. Double-clicked, it's fields again */
  .field.shown {
    cursor: default;
    touch-action: manipulation; /* a double tap reaches the page, not the zoom */
    user-select: none;
  }

  /* An empty ring; filled in ink with the tick once done */
  .tick {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    margin: auto;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: none;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--border-strong);
    cursor: pointer;
  }

  .tick:hover:not(:disabled, [aria-pressed='true']) {
    box-shadow: inset 0 0 0 1px var(--accent);
    color: var(--text);
  }

  /* Not yet: the set needs its weight and reps */
  .tick:disabled {
    opacity: 0.35;
    cursor: default;
  }

  /* Done: a stronger green than the row's, to go with it */
  .tick[aria-pressed='true'] {
    background: var(--done);
    box-shadow: none;
    color: var(--on-done);
  }

  /* Ticked: the circle fills and pops, and the tick grows into it */
  .tick.popping {
    animation: pop 320ms cubic-bezier(0.3, 1.6, 0.5, 1);
  }

  .tick.popping :global(svg) {
    animation: grow 320ms cubic-bezier(0.3, 1.6, 0.5, 1);
  }

  @keyframes pop {
    0% {
      transform: scale(0.8);
    }
    45% {
      transform: scale(1.2);
    }
  }

  @keyframes grow {
    0% {
      transform: scale(0);
    }
  }

  /* Just ticked: the numbers fade in where the fields were */
  .field.fresh {
    animation: settle 200ms ease-out;
  }

  @keyframes settle {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tick.popping,
    .tick.popping :global(svg),
    .field.fresh {
      animation: none;
    }
  }

  .delete {
    display: none;
  }

  /* Only where there's a real mouse and room for it, and only on the row it's over */
  @media (hover: hover) and (min-width: 420px) {
    .delete {
      display: grid;
      place-items: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border: none;
      background: none;
      color: var(--muted);
      cursor: pointer;
      opacity: 0;
    }

    li:hover .delete,
    .delete:focus-visible {
      opacity: 1;
    }

    .delete:hover {
      color: var(--text);
    }
  }
</style>
