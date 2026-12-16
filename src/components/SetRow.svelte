<script lang="ts">
  import { tick } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { swipeToDelete } from '$lib/ui/gestures/swipe-delete';
  import { units } from '$lib/unit-setting.svelte';
  import { distanceShown, distanceStored, fromShown, toShown, type DistanceUnit } from '$lib/units';
  import Icon from './Icon.svelte';
  import { endTyping, isLeavingForUndo } from '$lib/workouts/undo.svelte';
  import {
    deleteSet,
    formatNumber,
    formatReps,
    formatTime,
    parseDistance,
    parseReps,
    parseRepsGoal,
    parseTime,
    parseWeight,
    startTyping,
    setDone,
    tickIfFilled,
    updateSet,
    updateSetAndBelow,
    type SetField,
  } from '$lib/workouts/sets';
  import type { WorkoutSet } from '$lib/types';
  import { afterPress } from '$lib/ui/pointer';
  import * as ui from '$lib/ui/icons';

  // One set: its number (tap for warm-up), weight, reps and done. For cardio, time and distance
  // in place of weight and reps, and a tap on the number marks an easy part. A done set shows
  // its values as plain text: a double-click (or double tap) makes them fields again, until
  // Enter or a tap elsewhere
  interface Props {
    set: WorkoutSet;
    label: string;
    exercise: string;
    cardio?: boolean;
    /** In a template: no tick, and reps can be a range to aim for - "10-12". */
    plan?: boolean;
    distanceUnit?: DistanceUnit; // cardio's: km or miles, or metres or yards for a swim
    /** The set being done: the first in its exercise not done yet. */
    current?: boolean;
    /** Runs a change through the session's undo history (see ExerciseCard). */
    change: (action: () => Promise<unknown>, typing?: string | null) => Promise<unknown>;
  }

  let { set, label, exercise, cardio = false, plan = false, distanceUnit = 'km', current = false, change }: Props = $props();

  const easyName = $derived(cardio ? 'Easy' : 'Warm-up');
  const name = $derived(label === 'W' ? easyName : `Set ${label}`);
  // Under the SET head: the number, or W for a warm-up (E for an easy part)
  const shownLabel = $derived(label === 'W' ? (cardio ? 'E' : 'W') : label);

  // Weights are kept in kg and distances in metres, and shown and typed in the units picked in
  // the menu (units.ts)
  const unit = $derived(units.value);

  /** One of the row's two fields: how it's typed, kept and shown. */
  type RepsGoal = Pick<WorkoutSet, 'reps' | 'repsMin' | 'repsMax'>;
  type Typed = number | RepsGoal;
  interface Field {
    key: SetField;
    aria: string;
    placeholder: string;
    inputmode: 'decimal' | 'numeric' | 'text';
    parse: (text: string) => Typed | null | undefined; // as typed, in the unit shown
    keep: (typed: Typed | null) => Partial<WorkoutSet>; // the changes to store
    shown: (set: WorkoutSet) => string;
    format: (typed: Typed) => string; // a typed value as it will show
  }
  const asNumber = (typed: Typed | null) => typed as number | null;

  const fields = $derived<[Field, Field]>(
    cardio
      ? [
          {
            key: 'seconds',
            aria: 'time',
            placeholder: '0m',
            inputmode: 'text', // letters too: "1h 30m", "30 mins"
            parse: parseTime,
            keep: (n) => ({ seconds: asNumber(n) }),
            shown: (s) => formatTime(s.seconds),
            format: (n) => formatTime(n as number),
          },
          {
            key: 'distance',
            aria: `distance in ${distanceUnit}`,
            placeholder: '–',
            inputmode: 'decimal',
            parse: parseDistance,
            keep: (n) => ({ distance: distanceStored(asNumber(n), distanceUnit) }),
            shown: (s) => formatNumber(distanceShown(s.distance, distanceUnit)),
            format: (n) => formatNumber(n as number),
          },
        ]
      : [
          {
            key: 'weight',
            aria: `weight in ${unit}`,
            placeholder: '–',
            inputmode: 'decimal',
            parse: parseWeight,
            keep: (n) => ({ weight: fromShown(asNumber(n), unit) }),
            shown: (s) => formatNumber(toShown(s.weight, unit)),
            format: (n) => formatNumber(n as number),
          },
          plan
            ? {
                // A number or a range: the keypad has no dash, so the full keyboard
                key: 'reps',
                aria: 'reps',
                placeholder: '–',
                inputmode: 'text',
                parse: parseRepsGoal,
                keep: (goal) => (goal as RepsGoal | null) ?? { reps: null, repsMin: null, repsMax: null },
                shown: formatReps,
                format: (goal) => formatReps(goal as RepsGoal),
              }
            : {
                // A planned copy's range shows until the reps done are typed
                key: 'reps',
                aria: 'reps',
                placeholder: set.reps == null && set.repsMin != null ? formatReps(set) : '–',
                inputmode: 'numeric',
                parse: parseReps,
                keep: (n) => ({ reps: asNumber(n) }),
                shown: (s) => formatNumber(s.reps),
                format: (n) => formatNumber(n as number),
              },
        ],
  );

  // What's typed in each field while it has focus. The database's copy shows otherwise: a
  // write that lands after the next key press would undo that key, and "62." would read back
  // as "62"
  let drafts = $state<Partial<Record<SetField, string | null>>>({});

  // A time field empties as it gets focus, its time grey behind: plain digits fill from the right
  // (see parseTime), so a time is typed afresh. Left without a key pressed, it keeps its time
  let typedIn = $state(false);

  function type(f: Field, e: Event) {
    typedIn = true;
    touched[f.key] = true;
    drafts[f.key] = (e.currentTarget as HTMLInputElement).value;
    const typed = f.parse(drafts[f.key]!);
    if (typed !== undefined) {
      const changes = f.keep(typed);
      change(() => updateSetAndBelow(set.id, changes), `sets:${set.id}:${f.key}`);
    }
  }

  // Leaving a field keeps what was typed until the database has it - edits wait their turn (see
  // undo.svelte.ts). Dropped at once, the field would flick back to the old value, and a tick
  // pressed straight after typing would turn disabled under the finger. It goes once the stored
  // value changes (the write, or an undo) or already matches, and after a second at most
  let focused = $state<SetField | null>(null);
  let leftAt: Partial<Record<SetField, number | null | undefined>> = {};
  $effect(() => {
    for (const f of fields) {
      const draft = drafts[f.key];
      if (focused === f.key || draft == null) continue;
      const typed = f.parse(draft);
      if (typed === undefined || set[f.key] !== leftAt[f.key] || (typed !== null && f.format(typed) === f.shown(set)) || (typed === null && f.shown(set) === ''))
        drafts[f.key] = null;
    }
  });

  function leave() {
    if (!typedIn && drafts.seconds === '') drafts.seconds = null;
    focused = null;
    leftAt = Object.fromEntries(fields.map((f) => [f.key, set[f.key]]));
    setTimeout(() => {
      for (const f of fields) if (focused !== f.key) drafts[f.key] = null;
    }, 1_000);
  }

  // A field's text is selected as it gets focus, so what's typed takes its place. Pressed, it's
  // selected on the click instead: the press puts the caret down after the focus, which would
  // clear it. A press in a field that already has focus moves the caret as usual - but a tap in
  // Chrome on Android leaves selected text selected, so there the caret goes to the end
  let pressed: { key: SetField; first: boolean } | null = null;
  function selectOnClick(f: Field, e: MouseEvent) {
    const input = e.currentTarget as HTMLInputElement;
    const end = input.value.length;
    if (pressed?.key === f.key) {
      if (pressed.first) input.select();
      else if (e.detail === 1 && input.selectionStart === 0 && input.selectionEnd === end) input.setSelectionRange(end, end);
    }
    pressed = null;
  }

  // A set can be ticked once it has a weight and reps - or for cardio a time or a distance: as
  // typed, while the write is on its way
  const has = (f: Field) => {
    const draft = drafts[f.key];
    const untouched = draft == null || (f.key === 'seconds' && draft === '' && !typedIn);
    return untouched ? set[f.key] != null : f.parse(draft) != null;
  };
  // Or with no reps typed but a range to aim for: the tick takes the top of the range
  const aimsForRange = () => !cardio && set.reps == null && set.repsMax != null && !drafts.reps;
  const canTick = $derived(set.done || (cardio ? has(fields[0]) || has(fields[1]) : has(fields[0]) && (has(fields[1]) || aimsForRange())));

  // Ticking it done pops the tick, as ticking a task off in Dumb Tasks
  let popping = $state(false);

  function toggleDone() {
    // As it is on the click: edits wait their turn (see undo.svelte.ts), and by then it may differ
    markDone(!set.done);
  }

  // The time it's ticked is kept for the rest timer (see Workout)
  function markDone(done: boolean) {
    popping = done;
    editing = false;
    touched = {};
    const at = new Date().toISOString();
    change(() => setDone(set.id, done, at));
  }

  // Reps typed in on this visit and the row left: it ticks itself, its weight as it stands - a
  // weight often stays the same from set to set. For cardio both its time and distance must be
  // typed. Not on a key press - "1" on the way to "12" isn't done. Values that came from the set
  // above or the plan don't count. A tap in the row (the tick, the other field) isn't leaving it: Safari gives no
  // focus to a tapped button, so the tap is told by its pointerdown, which comes before the blur
  let touched = $state<Partial<Record<SetField, boolean>>>({});
  let pressedAt = 0;
  function autoTick() {
    if (plan || set.done || editing || isLeavingForUndo() || Date.now() - pressedAt < 800) return;
    if (!(cardio ? fields.every((f) => touched[f.key]) : touched.reps) || !canTick) return;
    touched = {};
    // A press elsewhere - Add set, say - gets its click before the tick folds the card under it.
    // That click may be Undo: the tick goes by the set as stored once the edits before it are in
    const keys = fields.map((f) => f.key);
    afterPress(() => {
      change(() => tickIfFilled(set.id, keys, new Date().toISOString())).then((ticked) => {
        if (ticked) popping = true;
      });
    });
  }

  // A done set being changed: it stays done, with its fields back until focus leaves the row
  let editing = $state(false);
  const showFields = $derived(!set.done || editing);
  let row = $state<HTMLLIElement>();

  async function editFrom(key: SetField) {
    editing = true;
    await tick();
    row?.querySelector<HTMLInputElement>(`input.${key}`)?.focus();
  }

  // Two taps or clicks close together. Counted here, as Safari on iPhone may send no dblclick
  // for plain text
  let lastTap = 0;
  function tapped(key: SetField) {
    const now = Date.now();
    if (now - lastTap < 350) {
      lastTap = 0;
      editFrom(key);
    } else lastTap = now;
  }

  function leaveRow(e: FocusEvent) {
    if (row?.contains(e.relatedTarget as Node | null)) return;
    if (editing) editing = false;
    else autoTick();
  }

  // What a field shows
  const textOf = (f: Field) => drafts[f.key] ?? f.shown(set);

  // Swiped away: the row slides off, then the gap it leaves closes (see swipe-delete.ts).
  // Deleted any other way, it just goes
  const remove = () => change(() => deleteSet(set.id));

  function closeGap(node: HTMLElement) {
    if (!node.classList.contains('swiped') || matchMedia('(prefers-reduced-motion: reduce)').matches) return { duration: 0 };
    const height = node.offsetHeight;
    return { duration: 200, easing: cubicOut, css: (t: number) => `height: ${t * height}px; opacity: ${t}; overflow: hidden` };
  }

  // Enter moves on to the second field, and from there closes the keypad. In a done set being
  // changed it's finished at once
  function next(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    const input = e.currentTarget as HTMLInputElement;
    const second = row?.querySelector<HTMLInputElement>(`input.${fields[1].key}`);
    if (second && second !== input && !editing) second.focus();
    else input.blur();
  }
</script>

<li
  class:done={set.done}
  class:current
  class:plan
  class:later={!plan && !set.done && !current}
  class:warmup={set.isWarmup}
  data-id={set.id}
  bind:this={row}
  onfocusout={leaveRow}
  onpointerdown={(e) => {
    if (!(e.target instanceof HTMLInputElement)) pressedAt = Date.now();
  }}
  use:swipeToDelete={remove}
  out:closeGap
>
  <!-- Under the row, shown as it's swiped away on a touch screen -->
  <span class="swipe-strip" aria-hidden="true"><Icon svg={ui.trash} size={16} />Delete</span>

  <div class="row">
    <button
      class="label"
      aria-label="{name} of {exercise}. {cardio
        ? set.isWarmup
          ? 'Make it a harder part'
          : 'Make it an easy part'
        : set.isWarmup
          ? 'Make it a working set'
          : 'Make it a warm-up'}"
      title={cardio
        ? set.isWarmup
          ? 'Easy: tap for a harder part'
          : 'Tap for an easy part'
        : set.isWarmup
          ? 'Warm-up: tap for a working set'
          : 'Tap for a warm-up'}
      onclick={() => {
        const isWarmup = !set.isWarmup; // as on the click
        change(() => updateSet(set.id, { isWarmup }));
      }}>{shownLabel}</button
    >

    <!-- Fields and done text share one layout: the number centred in its column, its unit in
         the head over it, so nothing moves when a set is ticked -->
    {#each fields as f, i (f.key)}
      {#if showFields}
        <label class="field" class:first={i === 0} class:second={i === 1}>
          <input
            class={f.key}
            aria-label="{name} {f.aria}"
            placeholder={f.key === 'seconds' && focused === 'seconds' ? f.shown(set) || f.placeholder : f.placeholder}
            inputmode={f.inputmode}
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint={i === 0 ? 'next' : 'done'}
            value={textOf(f)}
            oninput={(e) => type(f, e)}
            onfocus={(e) => {
              endTyping();
              focused = f.key;
              typedIn = false;
              drafts[f.key] = f.key === 'seconds' ? '' : f.shown(set);
              startTyping(set.id, f.key);
              if (pressed?.key !== f.key) e.currentTarget.select();
            }}
            onpointerdown={() => (pressed = { key: f.key, first: focused !== f.key })}
            onpointercancel={() => (pressed = null)}
            onclick={(e) => selectOnClick(f, e)}
            onblur={() => {
              if (pressed?.key === f.key) pressed = null; // not the field pressed next: its press comes before this
              leave();
            }}
            onkeydown={next}
          />
        </label>
      {:else}
        {@const text = f.shown(set) || '–'}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span
          class="field shown"
          class:first={i === 0}
          class:second={i === 1}
          class:fresh={popping}
          aria-label="{name} {f.aria.split(' ')[0]}"
          title="Double-click to change"
          onpointerup={() => tapped(f.key)}
          ><span class="number">{text}</span></span
        >
      {/if}
    {/each}

    <!-- A mouse deletes with this, just left of the tick. A finger swipes the row away -->
    <button class="delete" aria-label="Delete {name.toLowerCase()} of {exercise}" onclick={remove}
      ><Icon svg={ui.x} size={12} /></button
    >

    {#if plan}
      <span class="tick-space" aria-hidden="true"></span>
    {:else}
    <button
      class="tick"
      aria-label="{name} done"
      aria-pressed={set.done}
      disabled={!canTick}
      title={canTick ? undefined : cardio ? 'Enter the time or distance first' : 'Enter the weight and reps first'}
      class:popping
      onanimationend={() => (popping = false)}
      onclick={toggleDone}><Icon svg={ui.check} size={14} /></button
    >
    {/if}
  </div>
</li>

<style>
  /* A finger swiping sideways is left to swipe-delete.ts. The li is the drag's row and holds
     the swipe's strip; .row is what shows and slides */
  li {
    position: relative;
    border-radius: 12px;
    -webkit-touch-callout: none;
    touch-action: pan-y pinch-zoom;
  }

  .row {
    display: grid;
    grid-template-columns: var(--cols);
    gap: var(--col-gap);
    align-items: center;
    min-height: 52px;
    padding: 0 8px;
    border-radius: 12px;
    font-size: 1.15rem;
  }

  /* Done: a row of the done green */
  li.done .row {
    background: var(--fill-done);
  }

  /* The set being done: a quiet grey row, its fields white to type in */
  li.current .row {
    background: var(--fill-current);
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
    border-radius: 12px;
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
    transition: var(--tint-in);
  }

  /* The row covers the strip till it slides */
  li:global(.swiping):not(.done) .row {
    background: var(--surface);
  }

  .label {
    height: 40px;
    padding: 0;
    text-align: center;
    white-space: nowrap;
    border: none;
    border-radius: 10px;
    background: none;
    color: var(--muted);
    font-size: 0.95rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  /* A light tint over whatever is behind, the done green too, not a grey box */
  .label:hover {
    background: var(--tint-focus);
  }

  /* The number centred in its column, the whole column the field, so a tap anywhere in it
     lands in it. Fields and done text alike */
  .field {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: text;
  }

  input,
  .number {
    width: 100%;
    min-width: 0;
    height: 40px;
    padding: 0;
    line-height: 40px;
    text-align: center;
  }

  input {
    border: none;
    border-radius: 10px;
    background: none;
    font: inherit;
    font-size: max(16px, 1em); /* no zoom on focus on a phone */
    caret-color: var(--accent);
    outline: none;
  }

  /* In a workout (a plan): grey boxes to type the numbers to aim for in */
  li.plan input {
    background: var(--fill-quiet);
  }

  li.plan .row {
    min-height: 48px;
  }

  /* Sets still to come in a session: the planned numbers grey until it's their turn */
  li.later input {
    color: var(--muted);
  }

  /* The set being done: white boxes to type in */
  li.current input {
    background: var(--surface);
    box-shadow: inset 0 0 0 1px var(--hairline-strong);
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
    width: 40px;
    height: 40px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: none;
    box-shadow: inset 0 0 0 2px var(--hairline-strong);
    color: var(--border-strong);
    cursor: pointer;
  }

  /* The set being done: its tick ringed in the done green, the next thing to press */
  li.current .tick:not([aria-pressed='true']) {
    background: var(--surface);
    box-shadow: inset 0 0 0 2px var(--done-ink);
    color: var(--done-ink);
  }

  .tick:hover:not(:disabled, [aria-pressed='true']) {
    box-shadow: inset 0 0 0 1px var(--accent);
    color: var(--text);
  }

  /* Not yet: the set needs its weight and reps */
  .tick:disabled {
    opacity: 0.4;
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
