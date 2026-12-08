<script lang="ts">
  import DateChip from '../components/DateChip.svelte';
  import Icon from '../components/Icon.svelte';
  import WeeksChip from '../components/WeeksChip.svelte';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { archivedPath, go, planPath, savedPath } from '$lib/ui/routes.svelte';
  import { startSession } from '$lib/ui/start';
  import { planTab } from '$lib/ui/plan-tab.svelte';
  import { blockDrag } from '$lib/ui/gestures/block-drag';
  import { swipeActions } from '$lib/ui/gestures/swipe-actions';
  import { showToast } from '$lib/ui/toast.svelte';
  import * as ui from '$lib/ui/icons';
  import { madeWayText, plural } from '$lib/ui/words';
  import { adoptSources, archiveBlock, archiveSaved, blockEnd, blockWeek, deleteBlock, deleteSaved, putBlocksBack, saveBlock } from '$lib/workouts/blocks';
  import { formatDate, localDate, mondayOf } from '$lib/workouts/dates';
  import { byLastDone, listSaved, newSaved, type SavedSummary } from '$lib/workouts/saved';
  import { tick } from 'svelte';

  // Planning ahead, in two halves: the workouts - to start any time, or for blocks to repeat -
  // and the blocks. Each half its New button first, then its list: the ones in use first, the
  // rest behind Show more, the archived ones behind a row at the foot of each half

  const today = localDate(new Date());

  // Blocks from before workouts were kept apart repeat logged sessions: they're turned over
  // first (see adoptSources), so the lists only ever see workouts
  adoptSources();

  let saved = $state.raw<SavedSummary[] | undefined>(undefined);
  $effect(() => watch(listSaved, (read) => (saved = read)));
  let blocks = $state.raw<Block[] | undefined>(undefined);
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read)));

  const active = $derived((saved ?? []).filter((s) => !s.workout.archived));
  const archivedCount = $derived(
    planTab.current === 'workouts' ? (saved ?? []).filter((s) => s.workout.archived).length : (blocks ?? []).filter((b) => b.archived).length,
  );
  const running = $derived((blocks ?? []).filter((b) => !b.archived && blockWeek(b, today)));

  // Monday first, in the browser's language. 2024-01-01 was a Monday
  const dayName = (weekday: number, style: 'short' | 'long' = 'short') => new Date(2024, 0, weekday).toLocaleDateString(undefined, { weekday: style });

  // The workouts the running block repeats, in the week's order, each with its days
  const inBlock = $derived.by(() => {
    const days = new Map<string, number[]>();
    for (const d of running.flatMap((b) => b.days).sort((a, b) => a.weekday - b.weekday)) days.set(d.from, [...(days.get(d.from) ?? []), d.weekday]);
    return [...days].map(([id, weekdays]) => ({ s: active.find((s) => s.workout.id === id)!, weekdays })).filter((x) => x.s);
  });

  // Found by name, as typed. Nothing typed: the block's first, then the others by last done
  let query = $state('');
  const typed = $derived(query.trim().toLowerCase());
  const others = $derived([...active].filter((s) => !inBlock.some((x) => x.s === s)).sort(byLastDone));
  const found = $derived(typed ? active.filter((s) => (s.workout.name || 'Workout').toLowerCase().includes(typed)).sort(byLastDone) : []);

  const SHOWN = 5;
  let showAll = $state(false);

  const nameOf = (s: SavedSummary) => s.workout.name || 'Workout';

  const start = (id: string) => startSession(id);

  async function newSavedWorkout() {
    go(savedPath(await newSaved()));
  }

  // Undo puts it back as it was: a workout on its blocks' days, a block on its dates
  async function archive(s: SavedSummary) {
    const blocks = await archiveSaved(s.workout.id, true);
    showToast({ text: `Archived ${nameOf(s)}`, action: { label: 'Undo', run: () => archiveSaved(s.workout.id, false, new Date(), blocks) } });
  }

  async function archiveTheBlock(b: Block) {
    await archiveBlock(b.id, true);
    showToast({ text: `Archived ${b.name}`, action: { label: 'Undo', run: () => archiveBlock(b.id, false, new Date(), b.start) } });
  }

  // A workout a block repeats, or a block with dates: archiving it asks first, so no long swipe
  const inUse = (id: string) => (blocks ?? []).some((b) => !b.archived && b.days.some((d) => d.from === id));

  // The active block, in its box: the one running, else the next to come. One at a time (see
  // makeWay in blocks.ts)
  const current = $derived(
    running[0] ??
      (blocks ?? [])
        .filter((b) => !b.archived && b.start > today)
        .sort((a, b) => a.start.localeCompare(b.start))[0],
  );

  // The other blocks: to come first, then the ones with no dates, then the past ones newest first
  const otherBlocks = $derived(
    (blocks ?? [])
      .filter((b) => !b.archived && b !== current)
      .sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start))),
  );
  const rank = (b: Block) => (b.start > today ? 0 : !b.start ? 1 : 2);
  // A block's week at a glance: Monday to Sunday, the training days green
  const trainingDays = (b: Block) => new Set(b.days.map((d) => d.weekday));
  const WEEK = [1, 2, 3, 4, 5, 6, 7];
  let showAllBlocks = $state(false);

  // The active block's dates and status, changed on Plan - as Save in the editor does. Each
  // works on the block as stored, one after another, so two quick changes both land. A toast
  // says what changed, the blocks that made way too, and Undo puts every block back as it was
  let changing = Promise.resolve();
  function change(id: string, edit: (b: Block) => { fields: Partial<Pick<Block, 'start' | 'weeks'>>; text: string }): Promise<void> {
    return (changing = changing.then(async () => {
      const b = await db.blocks.get(id);
      if (!b) return;
      const before = (await db.blocks.toArray()).filter((x) => !x.archived);
      const { fields, text } = edit(b);
      const { moved } = await saveBlock({ ...b, ...fields }, new Date());
      showToast({ text: [text, madeWayText(moved)].filter(Boolean).join('. '), action: { label: 'Undo', run: () => putBlocksBack(before) } });
    }));
  }

  // Dropped in the box: active from this week, so it runs now
  const activate = (b: Block) => change(b.id, (b) => ({ fields: { start: mondayOf(today) }, text: `${b.name} active from ${formatDate(mondayOf(today))}` }));
  const setStart = (b: Block, date: string) => change(b.id, (b) => ({ fields: { start: date }, text: `${b.name} starts ${formatDate(mondayOf(date))}` }));
  const setWeeks = (b: Block, weeks: number) =>
    change(b.id, (b) => ({ fields: { weeks }, text: `${b.name} runs ${plural(weeks, 'week')}, to ${formatDate(blockEnd({ start: b.start, weeks }))}` }));
  // From a row's ⋮ menu, as the drag does - for a keyboard or a screen reader too: focus follows
  // the block to the box, once the box shows it
  let box = $state<HTMLElement>();
  let following = $state<string | null>(null);
  function activateFromMenu(b: Block) {
    closeRowMenu();
    following = b.id;
    activate(b);
  }
  $effect(() => {
    if (!following || current?.id !== following) return;
    following = null;
    tick().then(() => box?.querySelector<HTMLElement>('.cover')?.focus());
  });

  // A block's ⋮ menu, on its row or on the active block's card: Make active (Make inactive for
  // the active one), Archive, Delete. Drawn over the page, not in the row - the list's card clips
  // what leaves it - so it lies under its ⋮ and closes on a scroll. Delete asks, and so does
  // Archive for the active block, as its planned sessions go
  let rowMenu = $state<{ block: Block; top: number; right: number; button: HTMLElement } | null>(null);
  let asking = $state<'archive' | 'delete' | null>(null);
  let rowMenuPanel = $state<HTMLElement>();

  function openRowMenu(b: Block, button: HTMLElement) {
    if (rowMenu?.block.id === b.id) return closeRowMenu();
    const rect = button.getBoundingClientRect();
    rowMenu = { block: b, top: rect.bottom + 4, right: innerWidth - rect.right, button };
    asking = null;
    tick().then(() => rowMenuPanel?.querySelector('button')?.focus()); // drawn at the page's end: focus takes the keyboard there
  }

  function closeRowMenu() {
    rowMenu = null;
    asking = null;
  }

  function onwindowclick(e: MouseEvent) {
    if (!rowMenu) return;
    const path = e.composedPath();
    if (!path.includes(rowMenuPanel!) && !path.some((el) => (el as Element).classList?.contains('row-more'))) closeRowMenu();
  }

  function archiveFromMenu(b: Block) {
    if (b.id === current?.id && asking !== 'archive') return void (asking = 'archive');
    closeRowMenu();
    archiveTheBlock(b);
  }

  function deleteFromMenu(b: Block) {
    if (asking !== 'delete') return void (asking = 'delete');
    closeRowMenu();
    deleteBlock(b.id);
  }

  function stopFromMenu(b: Block) {
    closeRowMenu();
    stop(b);
  }

  const stop = (b: Block) => change(b.id, (b) => ({ fields: { start: '' }, text: `${b.name} made inactive` }));

  // A block row being dragged, and whether it's over the box
  let dragging = $state(false);
  let overBox = $state(false);
</script>

<svelte:window
  onclick={onwindowclick}
  onscroll={closeRowMenu}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !rowMenu) return;
    rowMenu.button.focus();
    closeRowMenu();
  }}
/>

{#snippet workoutRow(s: SavedSummary, meta: string)}
  <li
    use:swipeActions={{
      actions: [
        { label: 'Archive', long: !inUse(s.workout.id), ask: inUse(s.workout.id), run: () => archive(s) },
        { label: 'Delete', danger: true, run: () => deleteSaved(s.workout.id) },
      ],
    }}
  >
    <div class="row">
      <a class="row-link" href={savedPath(s.workout.id)}><span class="row-name">{nameOf(s)}</span><span class="row-meta">{meta}</span></a>
      <button class="play" aria-label="Start {nameOf(s)}" onclick={() => start(s.workout.id)}><Icon svg={ui.play} size={13} /></button>
    </div>
  </li>
{/snippet}

<main>
  <!-- Two halves: workouts to start any time, and the blocks that schedule them -->
  <div class="switch tabs" role="group" aria-label="Plan">
    <button aria-pressed={planTab.current === 'workouts'} onclick={() => (planTab.current = 'workouts')}>Workouts</button>
    <button aria-pressed={planTab.current === 'blocks'} onclick={() => (planTab.current = 'blocks')}>Blocks</button>
  </div>

  {#if planTab.current === 'workouts'}
    <button class="primary" onclick={newSavedWorkout}><Icon svg={ui.plus} size={16} />New workout</button>

    {#if active.length > 3}
      <label class="search">
        <Icon svg={ui.search} size={16} />
        <input aria-label="Search workouts" placeholder="Search workouts" autocomplete="off" bind:value={query} />
      </label>
    {/if}

    {#if typed}
      <ul class="card rows" aria-label="Workouts found">
        {#each found as s (s.workout.id)}
          {@render workoutRow(s, s.lastDone ? `Last done ${formatDate(s.lastDone)}` : 'Not done yet')}
        {:else}
          <li class="none">No workout called “{query.trim()}”</li>
        {/each}
      </ul>
    {:else}
      {#if inBlock.length}
        <section aria-labelledby="in-block">
          <h2 class="group-label" id="in-block">In current block</h2>
          <ul class="card rows" aria-label="In current block">
            {#each inBlock as { s, weekdays } (s.workout.id)}
              {@render workoutRow(s, weekdays.map((d) => dayName(d)).join(', '))}
            {/each}
          </ul>
        </section>
      {/if}
      {#if others.length}
        <section aria-labelledby="other-workouts">
          <h2 class="group-label" id="other-workouts">{inBlock.length ? 'Other workouts' : 'Workouts'}</h2>
          <ul class="card rows" aria-label={inBlock.length ? 'Other workouts' : 'Workouts'}>
            {#each showAll ? others : others.slice(0, SHOWN) as s (s.workout.id)}
              {@render workoutRow(s, s.lastDone ? `Last done ${formatDate(s.lastDone)}` : 'Not done yet')}
            {/each}
            {#if !showAll && others.length > SHOWN}
              <li><button class="more" onclick={() => (showAll = true)}>Show {others.length - SHOWN} more</button></li>
            {/if}
          </ul>
        </section>
      {/if}
    {/if}
  {:else}
    <a class="primary" href={planPath('new')}><Icon svg={ui.plus} size={16} />New block</a>

    <!-- The active block's box: one block in it at most. A block row dragged here makes it the
         one. Empty, it says so -->
    <section aria-labelledby="active-block">
      <h2 class="group-label" id="active-block">Active block</h2>
      <div bind:this={box} class="card active-box" class:empty={!current} class:target={dragging} class:over={overBox} data-drop="active-block">
        {#if current}
          {@const week = blockWeek(current, today) ?? 0}
          <a class="cover" href={planPath(current.id)} aria-label="Edit {current.name}"></a>
          <span class="block-head"
            ><span class="block-name">{current.name}</span><button
              class="row-more"
              aria-label="More for {current.name}"
              title="More"
              aria-expanded={rowMenu?.block.id === current.id}
              onclick={(e) => openRowMenu(current, e.currentTarget)}><Icon svg={ui.more} size={18} /></button
            ></span
          >
          <span class="block-when"
            >{#if week}<span class="running">Week {week} of {current.weeks}</span>{:else}Not started yet{/if} · ends {formatDate(blockEnd(current))}</span
          >
          <span class="weeks-bar" aria-hidden="true">
            {#each Array.from({ length: current.weeks }, (_, i) => i) as i (i)}
              <span class:past={i < week - 1} class:now={i === week - 1}></span>
            {/each}
          </span>
          <span class="dates"
            ><DateChip value={current.start} label="{current.name} starts" onpick={(date) => setStart(current, date)} /><span class="to">for</span><WeeksChip
              value={current.weeks}
              label="{current.name} weeks"
              onpick={(weeks) => setWeeks(current, weeks)}
            /></span
          >
          <span class="block-days">
            {#each [...current.days].sort((a, b) => a.weekday - b.weekday) as d (d.weekday + d.from)}
              <span class="block-day"><span class="block-weekday">{dayName(d.weekday)}</span>{active.find((s) => s.workout.id === d.from)?.workout.name || 'Workout'}</span>
            {/each}
          </span>
        {:else}
          <span class="hint"
            ><strong>No active block</strong><span>{otherBlocks.length ? 'Hold a block below and drag it here to start it' : 'Make a block, then drag it here to start it'}</span></span
          >
        {/if}
        {#if dragging}<span class="drop-note" aria-hidden="true">{current ? `Drop to start it in place of ${current.name}` : 'Drop to start it'}</span>{/if}
      </div>
    </section>

    {#if otherBlocks.length}
      <section aria-labelledby="other-blocks">
        <h2 class="group-label" id="other-blocks">{current ? 'Other blocks' : 'Blocks'}</h2>
        <ul class="card rows" aria-label="Blocks">
          {#each showAllBlocks ? otherBlocks : otherBlocks.slice(0, SHOWN) as b (b.id)}
            {@const trains = trainingDays(b)}
            <li
              use:swipeActions={{
                actions: [
                  { label: 'Archive', long: !b.start, ask: !!b.start, run: () => archiveTheBlock(b) },
                  { label: 'Delete', danger: true, run: () => deleteBlock(b.id) },
                ],
              }}
            >
              <div
                class="row draggable"
                use:blockDrag={{
                  over: (on, box) => {
                    dragging = on;
                    overBox = box;
                  },
                  drop: () => activate(b),
                }}
              >
                <a class="row-link" href={planPath(b.id)}
                  ><span class="row-name">{b.name}</span><span
                    class="week-dots"
                    aria-label={trains.size ? `Trains ${WEEK.filter((d) => trains.has(d)).map((d) => dayName(d)).join(', ')}` : 'No training days'}
                    >{#each WEEK as d (d)}<span class:trains={trains.has(d)} title={dayName(d)}></span>{/each}</span
                  ></a
                >
                <button class="row-more" aria-label="More for {b.name}" title="More" aria-expanded={rowMenu?.block.id === b.id} onclick={(e) => openRowMenu(b, e.currentTarget)}
                  ><Icon svg={ui.more} size={18} /></button
                >
              </div>
            </li>
          {/each}
          {#if !showAllBlocks && otherBlocks.length > SHOWN}
            <li><button class="more" onclick={() => (showAllBlocks = true)}>Show {otherBlocks.length - SHOWN} more</button></li>
          {/if}
        </ul>
      </section>
    {/if}
  {/if}

  {#if rowMenu}
    {@const b = rowMenu.block}
    <div class="menu-panel row-menu" role="menu" aria-label="More for {b.name}" bind:this={rowMenuPanel} style:top="{rowMenu.top}px" style:right="{rowMenu.right}px">
      {#if b.id === current?.id}
        <button class="menu-item" role="menuitem" onclick={() => stopFromMenu(b)}><span class="icon"><Icon svg={ui.x} size={14} /></span>Make inactive</button>
      {:else}
        <button class="menu-item" role="menuitem" onclick={() => activateFromMenu(b)}><span class="icon"><Icon svg={ui.play} size={14} /></span>Make active</button>
      {/if}
      <button class="menu-item" role="menuitem" onclick={() => archiveFromMenu(b)}
        ><span class="icon"><Icon svg={ui.archive} size={16} /></span>{asking === 'archive' ? 'Archive? Its planned sessions go' : 'Archive block'}</button
      >
      <button class="menu-item danger" role="menuitem" onclick={() => deleteFromMenu(b)}
        ><span class="icon"><Icon svg={ui.trash} size={16} /></span>{asking !== 'delete' ? 'Delete block' : b.id === current?.id ? `Delete ${b.name} and its planned sessions?` : `Delete ${b.name}?`}</button
      >
    </div>
  {/if}

  {#if archivedCount}
    <a class="archived" href={archivedPath(planTab.current)}
      ><Icon svg={ui.archive} size={16} /><span>Archived {planTab.current}</span><span class="count">{archivedCount}</span><span aria-hidden="true">›</span></a
    >
  {/if}
</main>

<style>
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 0 0 32px;
  }

  .tabs > button {
    padding: 8px 10px;
    font-size: 0.95rem;
  }

  section {
    display: grid;
    gap: 8px;
  }


  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 58px;
    padding: 0 10px 0 0;
  }

  .row-link {
    flex: 1;
    min-width: 0;
    display: grid;
    align-self: stretch;
    align-content: center;
    padding: 6px 0 6px 16px;
    color: inherit;
    text-decoration: none;
  }

  .row-name {
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-meta {
    color: var(--muted);
    font-size: 0.875rem;
  }

  /* Start it now: a round grey play button */
  .play {
    display: grid;
    place-items: center;
    flex: none;
    width: 38px;
    height: 38px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--fill-quiet);
    color: var(--text);
    cursor: pointer;
  }

  .play:hover {
    background: var(--action);
    color: var(--on-action);
  }

  .more {
    width: 100%;
    min-height: 46px;
    border: none;
    background: none;
    color: var(--muted);
    font-weight: 500;
    cursor: pointer;
  }

  .none {
    padding: 14px 16px;
    color: var(--muted);
  }

  /* The active block's box: the block as a card, or a dashed empty box. While a block is being
     dragged it is outlined green, and filled pale green under the pointer */
  .active-box {
    position: relative;
    display: grid;
    gap: 10px;
    padding: 18px 16px;
    transition:
      border-color 150ms ease-out,
      background-color 150ms ease-out;
  }

  .active-box.empty {
    min-height: 96px;
    border: 1.5px dashed var(--border-strong);
    background: none;
    place-items: center;
  }

  .active-box.target {
    border: 1.5px dashed var(--done-ink);
  }

  .active-box.over {
    background: var(--fill-complete);
  }

  .hint {
    display: grid;
    gap: 2px;
    text-align: center;
  }

  .hint span {
    color: var(--muted);
    font-size: 0.9rem;
  }

  /* Over the box while dragging: what a drop does, at its top - the row dragged is over its middle */
  .drop-note {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: start center;
    padding: 20px 16px;
    border-radius: inherit;
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    color: var(--done-ink);
    font-weight: 600;
    text-align: center;
  }

  .active-box.empty .drop-note,
  .active-box.over .drop-note {
    background: color-mix(in srgb, var(--fill-complete) 92%, transparent);
  }

  /* The card's link, under everything on it but its buttons and dates */
  .cover {
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }

  .block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .block-head .row-more,
  .dates {
    position: relative; /* over the card's link */
  }

  .block-head .row-more {
    margin-right: -10px;
  }

  /* Only its chips take a tap - a tap between them opens the block, as on the rest of the card */
  .dates {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }

  .dates > :global(*) {
    pointer-events: auto;
  }

  .dates > .to {
    pointer-events: none;
  }

  .to {
    color: var(--muted);
  }

  /* A block row: its name, and its week as seven small bars at the right, the training days green */
  .row-link:has(.week-dots) {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
  }

  .row-link:has(.week-dots) .row-name {
    flex: 1;
    min-width: 0;
  }

  .week-dots {
    flex: none;
    display: flex;
    gap: 3px;
    margin-right: 6px;
  }

  .week-dots > span {
    width: 8px;
    height: 16px;
    border-radius: 3px;
    background: var(--fill-quiet);
  }

  .week-dots > .trains {
    background: var(--done);
  }

  /* A block row's ⋮, and its menu over the page */
  .row-more {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 44px;
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .row-more:hover,
  .row-more[aria-expanded='true'] {
    color: var(--text);
  }

  .row-menu {
    position: fixed;
    top: auto;
    margin: 0;
    width: max-content;
    max-width: min(300px, calc(100vw - 48px));
  }

  .row-menu .menu-item {
    white-space: normal;
  }

  .menu-item.danger,
  .menu-item.danger .icon {
    color: var(--danger);
  }

  /* A block row that can be dragged to the box: no text selection or callout on a long press */
  .draggable {
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .block-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1.35rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .block-when {
    margin-top: -4px;
    color: var(--muted);
    font-size: 0.9rem;
  }

  .running {
    color: var(--done-ink);
    font-weight: 600;
  }

  .weeks-bar {
    display: flex;
    gap: 4px;
  }

  .weeks-bar span {
    flex: 1;
    height: 4px;
    border-radius: 2px;
    background: var(--hairline-strong);
  }

  .weeks-bar .past {
    background: var(--done);
  }

  .weeks-bar .now {
    background: linear-gradient(90deg, var(--done) 30%, var(--hairline-strong) 30%);
  }

  .block-days {
    display: grid;
    padding-top: 6px;
    border-top: 1px solid var(--hairline);
  }

  .block-day {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 32px;
    font-weight: 500;
  }

  .block-weekday {
    width: 36px;
    color: var(--muted);
    font-size: 0.875rem;
    font-weight: 400;
  }

  .archived {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 0 16px;
    border-radius: 14px;
    background: var(--fill-quiet);
    color: var(--muted);
    text-decoration: none;
  }

  .archived span:nth-child(2) {
    flex: 1;
  }
</style>
