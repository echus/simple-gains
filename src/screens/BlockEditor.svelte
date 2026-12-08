<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { go, planPath } from '$lib/ui/routes.svelte';
  import { planTab } from '$lib/ui/plan-tab.svelte';
  import { plural } from '$lib/ui/words';
  import * as ui from '$lib/ui/icons';
  import { adoptSources, blockEnd, deleteBlock, saveBlock } from '$lib/workouts/blocks';
  import { addDays, formatDate, localDate, mondayOf } from '$lib/workouts/dates';
  import { listSaved, type SavedSummary } from '$lib/workouts/saved';
  import { dayDrag } from '$lib/ui/gestures/day-drag';
  import { tick } from 'svelte';

  // One block to make or change: a run of weeks, the same each week - on some weekdays a
  // workout, the others rest. Saving plans its sessions from today to its end (see
  // workouts/blocks.ts). id: 'new' makes one
  let { id }: { id: string } = $props();

  const today = localDate(new Date());

  // Monday first, in the browser's language. 2024-01-01 was a Monday
  const WEEKDAYS = Array.from({ length: 7 }, (_, i) => ({
    weekday: i + 1,
    long: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }),
    short: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }),
  }));

  // The block being changed: a copy, written only on Save. days: each workout in the week and
  // its day, in the order added
  interface Placed {
    key: number;
    from: string;
    weekday: number;
  }
  interface Draft {
    name: string;
    active: boolean; // inactive: kept with no start, planning nothing
    start: string;
    weeks: number;
    days: Placed[];
  }
  let draft = $state<Draft | null>(null);
  let missing = $state(false);
  let sources = $state.raw<SavedSummary[]>([]);

  /** What the editor starts from: the block, or a new one from next Monday (today on a Monday). */
  function draftOf(block: Block | undefined): Draft {
    const monday = mondayOf(today);
    return {
      name: block?.name ?? '',
      active: block ? block.start !== '' : true,
      start: block?.start || (monday === today ? today : addDays(monday, 7)),
      weeks: block?.weeks ?? 4,
      days: (block?.days ?? []).map((d, key) => ({ key, from: d.from, weekday: d.weekday })),
    };
  }

  // Blocks from before templates repeat logged sessions: they're turned over first (see
  // adoptSources), so the editor only ever sees workouts
  $effect(() => {
    let current = true;
    (async () => {
      await adoptSources();
      const block = id === 'new' ? undefined : await db.blocks.get(id);
      const list = await listSaved();
      if (!current) return;
      if (id !== 'new' && !block) return void (missing = true);
      sources = list;
      draft = draftOf(block);
    })();
    return () => (current = false);
  });

  let nextKey = 1000;
  const onDay = (weekday: number) => draft?.days.filter((d) => d.weekday === weekday) ?? [];
  const nameOf = (from: string) => sources.find((s) => s.workout.id === from)?.workout.name || 'Workout';

  // The + at a day's end opens a menu of the workouts to put on it - the ones not on it already.
  // The week underneath stays as it is
  let adding = $state<number | null>(null);
  const choices = $derived(adding === null ? [] : sources.filter((s) => !s.workout.archived && !onDay(adding!).some((d) => d.from === s.workout.id)));

  function add(from: string, weekday: number) {
    adding = null;
    if (!draft || onDay(weekday).some((d) => d.from === from)) return;
    draft.days = [...draft.days, { key: nextKey++, from, weekday }];
  }

  function onwindowclick(e: MouseEvent) {
    if (adding !== null && !(e.target as Element).closest?.(`[data-weekday="${adding}"] .adding`)) adding = null;
  }

  function onkeydown(e: KeyboardEvent) {
    if (adding !== null && e.key === 'Escape') adding = null;
  }

  async function moveWorkout(key: number, weekday: number) {
    if (!draft) return;
    const placed = draft.days.find((d) => d.key === key)!;
    // Once a day: planned twice on one day, its copies would be one
    if (draft.days.some((d) => d.key !== key && d.weekday === weekday && d.from === placed.from)) return;
    placed.weekday = weekday;
    // Moved by the keyboard, it keeps the focus in its new day
    const focused = document.activeElement?.closest('[data-key]');
    await tick();
    if (focused) document.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
  }

  function remove(key: number) {
    if (draft) draft.days = draft.days.filter((d) => d.key !== key);
  }

  let over = $state<number | null>(null); // the day a workout is dragged over

  let saving = $state(false);
  async function save() {
    if (!draft) return;
    saving = true;
    try {
      const days = draft.days.map(({ weekday, from }) => ({ weekday, from }));
      await saveBlock({ id: id === 'new' ? undefined : id, name: draft.name, start: draft.active ? draft.start : '', weeks: draft.weeks, days });
      planTab.current = 'blocks';
      go(planPath());
    } finally {
      saving = false;
    }
  }

  // Two presses: the first asks
  let deleting = $state(false);
  async function removeBlock() {
    if (!deleting) return void (deleting = true);
    await deleteBlock(id);
    planTab.current = 'blocks';
    go(planPath());
  }

  const start = $derived(draft ? mondayOf(draft.start || today) : today);
  const weeks = $derived(draft ? Math.max(1, Math.min(52, Math.round(draft.weeks || 1))) : 1);
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<main>
  {#if missing}
    <p class="gone">No block here. It may have been deleted.</p>
  {:else if draft}
    <!-- Enter in a field ends the edit there. Only Save saves and leaves -->
    <form
      onsubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onkeydown={(e) => {
        if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
        e.preventDefault();
        e.target.blur();
      }}
    >
      <div class="top">
        <input class="block-name" aria-label="Block name" placeholder="Block name" autocomplete="off" bind:value={draft.name} />
        <button class="primary small" type="submit" disabled={saving}>Save</button>
      </div>

      <!-- When: active or not, from when and for how long, the end worked out under it -->
      <div class="card rows schedule">
        <div class="row">
          <span>Status</span>
          <!-- One control: a tap anywhere flips it, the thumb slides to the other word -->
          <button type="button" class="toggle" role="switch" aria-checked={draft.active} aria-label="Active" onclick={() => (draft!.active = !draft!.active)}>
            <span class="thumb" aria-hidden="true"></span>
            <span class="word" class:chosen={draft.active}>Active</span>
            <span class="word" class:chosen={!draft.active}>Inactive</span>
          </button>
        </div>
        {#if draft.active}
          <div class="row">
            <span>Starts</span>
            <span class="date"
              >{formatDate(start)}<input
                type="date"
                aria-label="Starts"
                required
                bind:value={draft.start}
                onclick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
              /></span
            >
          </div>
        {/if}
        <div class="row">
          <span class="length"
            >Length{#if draft.active}<span class="ends">Ends {formatDate(blockEnd({ start, weeks }))}</span>{/if}</span
          >
          <span class="weeks">
            <button type="button" class="step" aria-label="Fewer weeks" onclick={() => (draft!.weeks = Math.max(1, weeks - 1))}><Icon svg={ui.minus} size={14} /></button>
            <span class="count" aria-live="polite">{plural(weeks, 'week')}</span>
            <button type="button" class="step" aria-label="More weeks" onclick={() => (draft!.weeks = Math.min(52, weeks + 1))}><Icon svg={ui.plus} size={14} /></button>
          </span>
        </div>
      </div>

      <!-- A row a day: its workouts as pills, a + at its end to add one. A pill is dragged from
           one day to another, or moved with the arrow keys. A training day's name is in ink -->
      <h2 class="group-label">Each week</h2>
      <ul class="card week" aria-label="Week">
        {#each WEEKDAYS as day (day.weekday)}
          {@const placed = onDay(day.weekday)}
          <li class="day" class:over={over === day.weekday} class:trains={placed.length > 0} data-weekday={day.weekday} aria-label={day.long}>
            <span class="day-name">{day.short}</span>
            <span class="slots">
              {#each placed as p (p.key)}
                <span
                  class="chip"
                  role="button"
                  tabindex="0"
                  data-key={p.key}
                  aria-label="{nameOf(p.from)} on {day.long}. Drag or use the arrow keys to move it"
                  use:dayDrag={{ weekday: p.weekday, over: (w) => (over = w), move: (w) => moveWorkout(p.key, w) }}
                  >{nameOf(p.from)}<button type="button" class="remove" aria-label="Take {nameOf(p.from)} off {day.long}" onclick={() => remove(p.key)}
                    ><Icon svg={ui.x} size={10} /></button
                  ></span
                >
              {:else}
                <span class="rest">Rest</span>
              {/each}
            </span>
            <span class="adding">
              <button
                type="button"
                class="add"
                aria-label="Add a workout on {day.long}"
                aria-expanded={adding === day.weekday}
                onclick={() => (adding = adding === day.weekday ? null : day.weekday)}><Icon svg={ui.plus} size={14} /></button
              >
              {#if adding === day.weekday}
                <div class="menu-panel" role="menu" aria-label="Workouts for {day.long}">
                  {#each choices as s (s.workout.id)}
                    <button type="button" class="menu-item" role="menuitem" onclick={() => add(s.workout.id, day.weekday)}>{s.workout.name || 'Workout'}</button>
                  {:else}
                    <p class="none">{sources.length ? 'Every workout is on this day' : 'No workouts yet'}</p>
                  {/each}
                </div>
              {/if}
            </span>
          </li>
        {/each}
      </ul>

      <div class="buttons">
        <a class="text-button" href={planPath()}>Cancel</a>
        {#if id !== 'new'}
          <button class="text-button delete" type="button" onclick={removeBlock} onblur={() => (deleting = false)}
            >{deleting ? 'Delete block and its planned sessions?' : 'Delete block'}</button
          >
        {/if}
      </div>
    </form>
  {/if}
</main>

<style>
  /* The status toggle: a track with both words, a thumb behind the chosen one. Green all over
     while the block is active, grey while not */
  .toggle {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr; /* the same width each, so the thumb fits either */
    padding: 3px;
    border: none;
    border-radius: 999px;
    background: var(--fill-quiet);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 200ms ease-out;
  }

  .toggle[aria-checked='true'] {
    background: var(--fill-done);
  }

  .thumb {
    position: absolute;
    inset: 3px auto 3px 3px;
    width: calc(50% - 3px);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.15);
    translate: 100%;
    transition:
      translate 200ms ease-out,
      background-color 200ms ease-out;
  }

  .toggle[aria-checked='true'] .thumb {
    background: var(--action);
    translate: 0;
  }

  .word {
    position: relative; /* over the thumb */
    padding: 5px 10px;
    color: var(--muted);
    white-space: nowrap;
    transition: color 200ms ease-out;
  }

  .word.chosen {
    color: var(--text);
  }

  .toggle[aria-checked='true'] .word.chosen {
    color: var(--on-action);
  }

  @media (prefers-reduced-motion: reduce) {
    .toggle,
    .thumb,
    .word {
      transition: none;
    }
  }

  main {
    flex: 1;
    padding: 0 0 64px;
  }

  .gone {
    color: var(--muted);
  }

  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr); /* the name field's own width doesn't widen the page */
    gap: 14px;
  }

  .top {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 4px;
  }

  /* The block's name as the page's title */
  .block-name {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: none;
    outline: none;
    background: none;
    color: inherit;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1.9rem;
    font-weight: 600;
    letter-spacing: -0.02em;
  }

  .block-name::placeholder {
    color: var(--icon-quiet);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 56px;
    padding: 0 16px;
  }

  .length {
    display: grid;
  }

  .ends {
    color: var(--muted);
    font-size: 0.875rem;
  }

  .weeks {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .count {
    min-width: 5.5em;
    font-weight: 600;
    text-align: center;
  }

  .step {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: none;
    border-radius: 10px;
    background: var(--fill-quiet);
    color: var(--text);
    cursor: pointer;
  }

  /* The date as a grey field: a tap opens the browser's date picker over it */
  .date {
    position: relative;
    padding: 6px 12px;
    border-radius: 10px;
    background: var(--fill-quiet);
    font-weight: 500;
  }

  .date input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .date input::-webkit-calendar-picker-indicator {
    position: absolute;
    inset: 0;
    width: auto;
    height: auto;
    opacity: 0;
    cursor: pointer;
  }

  /* The week: a row a day */
  .week {
    display: grid;
    margin: 0;
    padding: 0 12px 0 16px;
    list-style: none;
  }

  .day {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    min-height: 52px;
  }

  .day + .day {
    border-top: 1px solid var(--hairline);
  }

  .day.over {
    margin: 0 -12px 0 -16px;
    padding: 0 12px 0 16px;
    background: var(--tint-focus);
  }

  .day-name {
    color: var(--muted);
    font-size: 0.9rem;
  }

  .trains .day-name {
    color: var(--text);
    font-weight: 600;
  }

  .slots {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 0;
  }

  .rest {
    color: var(--icon-quiet);
  }

  /* A workout on a day: held and dragged to another, its × inside */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 32px;
    padding: 0 5px 0 14px;
    border-radius: 999px;
    background: var(--fill-quiet);
    font-weight: 500;
    cursor: grab;
    touch-action: none; /* a finger drags it, not the page */
    user-select: none;
    -webkit-user-select: none;
  }

  .chip:global(.dragging) {
    position: relative;
    z-index: 2;
    background: var(--surface);
    box-shadow: 0 6px 16px rgb(0 0 0 / 0.2);
    cursor: grabbing;
  }

  .remove {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .remove:hover {
    color: var(--text);
  }

  .adding {
    position: relative;
  }

  .add {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--fill-quiet);
    color: var(--muted);
    cursor: pointer;
  }

  .add[aria-expanded='true'] {
    background: var(--text);
    color: var(--bg);
  }

  .menu-panel {
    width: 220px;
    display: grid;
  }

  .none {
    margin: 0;
    padding: 10px 12px;
    color: var(--muted);
  }

  .buttons {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 4px 4px 0;
  }

  .delete {
    margin-left: auto;
    color: var(--danger);
  }
</style>
