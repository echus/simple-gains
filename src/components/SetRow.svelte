<script lang="ts">
  import { tick } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { swipeToDelete } from '$lib/ui/gestures/swipe-delete';
  import { units } from '$lib/unit-setting.svelte';
  import { fromShown, toShown } from '$lib/units';
  import Icon from './Icon.svelte';
  import { endTyping } from '$lib/workouts/undo.svelte';
  import { deleteSet, formatNumber, parseReps, parseWeight, startTyping, updateSet, updateSetAndBelow } from '$lib/workouts/sets';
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

  // The weight is kept in kg, and shown and typed in the unit picked in the menu (units.ts)
  const unit = $derived(units.value);
  const shownWeight = $derived(formatNumber(toShown(set.weight, unit)));

  function typeWeight(e: Event) {
    weightDraft = (e.currentTarget as HTMLInputElement).value;
    const typed = parseWeight(weightDraft);
    if (typed !== undefined) {
      const weight = fromShown(typed, unit);
      change(() => updateSetAndBelow(set.id, { weight }), `sets:${set.id}:weight`);
    }
  }

  function typeReps(e: Event) {
    repsDraft = (e.currentTarget as HTMLInputElement).value;
    const reps = parseReps(repsDraft);
    if (reps !== undefined) change(() => updateSetAndBelow(set.id, { reps }), `sets:${set.id}:reps`);
  }

  // Leaving a field keeps what was typed until the database has it - edits wait their turn (see
  // undo.svelte.ts). Dropped at once, the field would flick back to the old value, and a tick
  // pressed straight after typing would turn disabled under the finger. It goes once the stored
  // value changes (the write, or an undo) or already matches, and after a second at most
  let focused = $state<'weight' | 'reps' | null>(null);
  let leftAt: { weight: number | null; reps: number | null } = { weight: null, reps: null };
  $effect(() => {
    if (focused !== 'weight' && weightDraft !== null) {
      const typed = parseWeight(weightDraft);
      if (typed === undefined || set.weight !== leftAt.weight || formatNumber(typed) === shownWeight) weightDraft = null;
    }
    if (focused !== 'reps' && repsDraft !== null) {
      const typed = parseReps(repsDraft);
      if (typed === undefined || set.reps !== leftAt.reps || typed === set.reps) repsDraft = null;
    }
  });

  function leave() {
    focused = null;
    leftAt = { weight: set.weight, reps: set.reps };
    setTimeout(() => {
      if (focused !== 'weight') weightDraft = null;
      if (focused !== 'reps') repsDraft = null;
    }, 1_000);
  }

  // A set can be ticked once it has a weight and reps: as typed, while the write is on its way
  const typed = (draft: string | null, stored: number | null, parse: (t: string) => number | null | undefined) =>
    draft === null ? stored !== null : parse(draft) != null;
  const canTick = $derived(set.done || (typed(weightDraft, set.weight, parseWeight) && typed(repsDraft, set.reps, parseReps)));

  // Ticking it done pops the tick, as ticking a task off in Dumb Tasks
  let popping = $state(false);

  function toggleDone() {
    // As it is on the click: edits wait their turn (see undo.svelte.ts), and by then it may differ
    const done = !set.done;
    popping = done;
    editing = false;
    change(() => updateSet(set.id, { done }));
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
  const weightText = $derived(weightDraft ?? shownWeight);
  const repsText = $derived(repsDraft ?? formatNumber(set.reps));
  const fit = (text: string) => `${Math.max(text.length, 1) + 0.6}ch`;

  // Swiped away: the row slides off, then the gap it leaves closes (see swipe-delete.ts).
  // Deleted any other way, it just goes
  const remove = () => change(() => deleteSet(set.id));

  function closeGap(node: HTMLElement) {
    if (!node.classList.contains('swiped') || matchMedia('(prefers-reduced-motion: reduce)').matches) return { duration: 0 };
    const height = node.offsetHeight;
    return { duration: 200, easing: cubicOut, css: (t: number) => `height: ${t * height}px; opacity: ${t}; overflow: hidden` };
  }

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

<li
  class:done={set.done}
  class:warmup={set.isWarmup}
  data-id={set.id}
  bind:this={row}
  onfocusout={leaveRow}
  use:swipeToDelete={remove}
  out:closeGap
>
  <!-- Under the row, shown as it's swiped away on a touch screen -->
  <span class="swipe-strip" aria-hidden="true"><Icon svg={ui.trash} size={16} />Delete</span>

  <div class="row">
    <button
      class="label"
      aria-label="{name} of {exercise}. {set.isWarmup ? 'Make it a working set' : 'Make it a warm-up'}"
      title={set.isWarmup ? 'Warm-up: tap for a working set' : 'Tap for a warm-up'}
      onclick={() => {
        const isWarmup = !set.isWarmup; // as on the click
        change(() => updateSet(set.id, { isWarmup }));
      }}>{shownLabel}</button
    >

    <!-- Fields and done text share one layout: the number centred in a box and the unit just
         outside it, so nothing moves when a set is ticked -->
    {#if showFields}
      <label class="field for-weight">
        <input
          class="weight"
          aria-label="{name} weight in {unit}"
          placeholder="–"
          inputmode="decimal"
          autocomplete="off"
          enterkeyhint="next"
          value={weightText}
          style:width={fit(weightText)}
          oninput={typeWeight}
          onfocus={() => {
            endTyping();
            focused = 'weight';
            weightDraft = shownWeight;
            startTyping(set.id, 'weight');
          }}
          onblur={leave}
          onkeydown={next}
        />
        <span class="suffix" aria-hidden="true">{unit}</span>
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
            focused = 'reps';
            repsDraft = formatNumber(set.reps);
            startTyping(set.id, 'reps');
          }}
          onblur={leave}
          onkeydown={next}
        />
        <span class="suffix" aria-hidden="true">reps</span>
      </label>
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="field for-weight shown" class:fresh={popping} aria-label="{name} weight" title="Double-click to change" onpointerup={() => tapped('weight')}
        ><span class="number" style:width={fit(shownWeight || '–')}>{shownWeight || '–'}</span> <span class="suffix">{unit}</span></span
      >
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="field for-reps shown" class:fresh={popping} aria-label="{name} reps" title="Double-click to change" onpointerup={() => tapped('reps')}
        ><span class="number" style:width={fit(formatNumber(set.reps) || '–')}>{formatNumber(set.reps) || '–'}</span> <span class="suffix">reps</span></span
      >
    {/if}

    <!-- A mouse deletes with this, just left of the tick. A finger swipes the row away -->
    <button class="delete" aria-label="Delete {name.toLowerCase()} of {exercise}" onclick={remove}
      ><Icon svg={ui.x} size={12} /></button
    >

    <button
      class="tick"
      aria-label="{name} done"
      aria-pressed={set.done}
      disabled={!canTick}
      title={canTick ? undefined : 'Enter the weight and reps first'}
      class:popping
      onanimationend={() => (popping = false)}
      onclick={toggleDone}><Icon svg={ui.check} size={14} /></button
    >
  </div>
</li>

<style>
  /* A finger swiping sideways is left to swipe-delete.ts. The li is the drag's row and holds
     the swipe's strip; .row is what shows and slides */
  li {
    position: relative;
    border-radius: 999px;
    -webkit-touch-callout: none;
    touch-action: pan-y pinch-zoom;
  }

  .row {
    display: grid;
    grid-template-columns: var(--cols);
    gap: var(--col-gap);
    align-items: center;
    min-height: 40px;
    padding-left: 8px;
    border-radius: 999px; /* a pill, so a done row's tick sits in its round end */
  }

  /* Done: a pill of the done green */
  li.done .row {
    background: var(--fill-done);
  }

  /* Deep red, with the word at the right, where the row uncovers it first. A pill, as the row */
  .swipe-strip {
    position: absolute;
    inset: 0;
    display: none;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    padding: 0 16px;
    border-radius: 999px;
    background: var(--danger);
    color: #ffffff;
    font-weight: 500;
    opacity: 0.75;
    transition: opacity 150ms;
  }

  li:global(.swiping) .swipe-strip {
    display: flex;
  }

  /* The row slides off into the pill's round end, not past the sheet's edge */
  li:global(.swiping) {
    overflow: clip;
  }

  /* Far enough that letting go deletes it */
  li:global(.armed) .swipe-strip {
    opacity: 1;
  }

  /* Held: a tint over the row, the done green too, as it's about to lift (see app.css) */
  li:global(.pressing) .row {
    box-shadow: inset 0 0 0 999px var(--tint-focus);
    transition: box-shadow 150ms ease 80ms;
  }

  /* The row covers the strip till it slides */
  li:global(.swiping):not(.done) .row {
    background: var(--surface);
  }

  .label {
    height: 32px;
    padding: 0 8px; /* clear of the hover pill's round ends */
    text-align: center;
    white-space: nowrap;
    border: none;
    border-radius: 999px; /* a pill, as the done row it may sit on */
    background: none;
    color: var(--text);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  /* A light tint over whatever is behind, the done green too, not a grey box */
  .label:hover {
    background: var(--tint-focus);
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

  /* An empty ring, filled green with the tick once done. Right at the row's end, so it sits in
     the round end of a done set's pill */
  .tick {
    display: grid;
    place-items: center;
    justify-self: end;
    width: 32px;
    height: 32px;
    margin-right: 4px;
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

    .row:hover .delete,
    .delete:focus-visible {
      opacity: 1;
    }

    .delete:hover {
      color: var(--text);
    }
  }
</style>
