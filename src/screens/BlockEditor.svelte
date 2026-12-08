<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { go, planPath } from '$lib/ui/routes.svelte';
  import { planTab } from '$lib/ui/plan-tab.svelte';
  import { showToast } from '$lib/ui/toast.svelte';
  import * as ui from '$lib/ui/icons';
  import { adoptSources, archiveBlock, blockEnd, deleteBlock, saveBlock } from '$lib/workouts/blocks';
  import { localDate } from '$lib/workouts/dates';
  import { listSaved, type SavedSummary } from '$lib/workouts/saved';
  import { dayDrag } from '$lib/ui/gestures/day-drag';
  import { tick } from 'svelte';

  // One block to make or change: a run of weeks, the same each week - on some weekdays a
  // workout, the others rest. Saving plans its sessions from today to its end (see
  // workouts/blocks.ts). id: 'new' makes one
  let { id }: { id: string } = $props();

  // Monday first, in the browser's language. 2024-01-01 was a Monday
  const WEEKDAYS = Array.from({ length: 7 }, (_, i) => ({
    weekday: i + 1,
    long: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }),
    short: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }),
  }));

  // The block being changed: a copy, written only on Save. days: each workout in the week and
  // its day, in the order added. Its dates are not here - Plan's Active block box sets them
  interface Placed {
    key: number;
    from: string;
    weekday: number;
  }
  interface Draft {
    name: string;
    days: Placed[];
  }
  let draft = $state<Draft | null>(null);
  let stored = $state.raw<Block | undefined>(undefined); // as saved, for the ⋮ menu's questions
  let missing = $state(false);
  let sources = $state.raw<SavedSummary[]>([]);

  /** What the editor starts from: the block, or a new one. */
  function draftOf(block: Block | undefined): Draft {
    return {
      name: block?.name ?? '',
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
      stored = block;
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
    if (menuOpen && menu && !e.composedPath().includes(menu)) closeMenu();
  }

  function onkeydown(e: KeyboardEvent) {
    if (adding !== null && e.key === 'Escape') adding = null;
    if (menuOpen && e.key === 'Escape') closeMenu();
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
      // Its dates as they are now: a new block is inactive, 4 weeks, until it's put in the box
      const block = id === 'new' ? undefined : await db.blocks.get(id);
      await saveBlock({ id: block?.id, name: draft.name, start: block?.start ?? '', weeks: block?.weeks ?? 4, days });
      planTab.current = 'blocks';
      go(planPath());
    } finally {
      saving = false;
    }
  }

  // The ⋮ menu, beside Save: Archive and Delete, for a block saved already. Delete always asks
  // first, as the screen goes with it. Archive asks for an active block - its planned sessions go -
  // and offers Undo on a toast
  let menuOpen = $state(false);
  let confirming = $state<'archive' | 'delete' | null>(null);
  let menu = $state<HTMLElement>();
  const running = $derived(!!stored?.start && blockEnd(stored) >= localDate(new Date()));

  function closeMenu() {
    menuOpen = false;
    confirming = null;
  }

  async function archive() {
    if (running && confirming !== 'archive') return void (confirming = 'archive');
    closeMenu();
    // Kept apart: once the screen goes, its id goes with it
    const block = await db.blocks.get(id);
    if (!block) return;
    await archiveBlock(block.id, true);
    planTab.current = 'blocks';
    go(planPath());
    showToast({ text: `Archived ${block.name}`, action: { label: 'Undo', run: () => archiveBlock(block.id, false, new Date(), block.start) } });
  }

  async function removeBlock() {
    if (confirming !== 'delete') return void (confirming = 'delete');
    closeMenu();
    await deleteBlock(id);
    planTab.current = 'blocks';
    go(planPath());
  }

</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<main>
  {#if missing}
    <p class="gone">No block here. It may have been deleted.</p>
  {:else if draft}
    <!-- Enter in a field ends the edit there. Only Save saves and leaves. The keys are the
         fields', caught where they all pass -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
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
        {#if id !== 'new'}
          <div class="more" bind:this={menu}>
            <button type="button" class="icon-button" aria-label="More for block" title="More" aria-expanded={menuOpen} onclick={() => (menuOpen ? closeMenu() : (menuOpen = true))}
              ><Icon svg={ui.more} size={18} /></button
            >
            {#if menuOpen}
              <div class="menu-panel" role="menu" aria-label="More for block">
                <button type="button" class="menu-item" class:warn={confirming === 'archive'} role="menuitem" onclick={archive}
                  ><span class="icon"><Icon svg={ui.archive} size={16} /></span>{confirming === 'archive' ? 'Archive? Its planned sessions go' : 'Archive block'}</button
                >
                <button type="button" class="menu-item danger" role="menuitem" onclick={removeBlock}
                  ><span class="icon"><Icon svg={ui.trash} size={16} /></span>{confirming === 'delete' ? 'Delete block and its planned sessions?' : 'Delete block'}</button
                >
              </div>
            {/if}
          </div>
        {/if}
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
      </div>
    </form>
  {/if}
</main>

<style>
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

  /* The ⋮ beside Save and its menu, as on the workout editor */
  .more {
    position: relative;
    margin-right: -10px;
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 44px;
    padding: 0;
    border: none;
    border-radius: var(--radius);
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
    max-width: min(300px, calc(100vw - 48px));
  }

  .menu-panel .menu-item {
    white-space: normal;
  }

  .menu-item.danger,
  .menu-item.danger .icon {
    color: var(--danger);
  }
</style>
