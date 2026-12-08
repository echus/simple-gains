<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { archivedPath, go, planPath, savedPath } from '$lib/ui/routes.svelte';
  import { startSession } from '$lib/ui/start';
  import { planTab } from '$lib/ui/plan-tab.svelte';
  import { swipeActions } from '$lib/ui/gestures/swipe-actions';
  import { showToast } from '$lib/ui/toast.svelte';
  import * as ui from '$lib/ui/icons';
  import { adoptSources, archiveBlock, archiveSaved, blockEnd, blockWeek, deleteBlock, deleteSaved } from '$lib/workouts/blocks';
  import { formatDate, localDate } from '$lib/workouts/dates';
  import { byLastDone, listSaved, newSaved, type SavedSummary } from '$lib/workouts/saved';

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

  // The blocks not running: to come first, then the ones with no dates, then the past ones newest first
  const otherBlocks = $derived(
    (blocks ?? [])
      .filter((b) => !b.archived && !running.includes(b))
      .sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start))),
  );
  const rank = (b: Block) => (b.start > today ? 0 : !b.start ? 1 : 2);
  function whenOf(b: Block): string {
    if (!b.start) return 'Not scheduled';
    if (b.start > today) return `Starts ${formatDate(b.start)}`;
    const month = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(undefined, { month: 'short' });
    const [from, to] = [month(b.start), month(blockEnd(b))];
    return `${from === to ? from : `${from} – ${to}`} · ${b.weeks} ${b.weeks === 1 ? 'week' : 'weeks'}`;
  }
  let showAllBlocks = $state(false);
</script>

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

    {#each running as block (block.id)}
      {@const week = blockWeek(block, today)!}
      <!-- The block running: where it's at, a part a week, and its training days -->
      <a class="card block" href={planPath(block.id)}>
        <span class="block-head"><span class="block-name">{block.name}</span><span class="edit">Edit</span></span>
        <span class="block-when"><span class="running">Week {week} of {block.weeks}</span> · until {formatDate(blockEnd(block))}</span>
        <span class="weeks-bar" aria-hidden="true">
          {#each Array.from({ length: block.weeks }, (_, i) => i) as i (i)}
            <span class:past={i < week - 1} class:now={i === week - 1}></span>
          {/each}
        </span>
        <span class="block-days">
          {#each [...block.days].sort((a, b) => a.weekday - b.weekday) as d (d.weekday + d.from)}
            <span class="block-day"><span class="block-weekday">{dayName(d.weekday)}</span>{active.find((s) => s.workout.id === d.from)?.workout.name || 'Workout'}</span>
          {/each}
        </span>
      </a>
    {/each}

    {#if otherBlocks.length}
      <section aria-labelledby="other-blocks">
        <h2 class="group-label" id="other-blocks">{running.length ? 'Other blocks' : 'Blocks'}</h2>
        <ul class="card rows" aria-label="Blocks">
          {#each showAllBlocks ? otherBlocks : otherBlocks.slice(0, 1) as b (b.id)}
            <li
              use:swipeActions={{
                actions: [
                  { label: 'Archive', long: !b.start, ask: !!b.start, run: () => archiveTheBlock(b) },
                  { label: 'Delete', danger: true, run: () => deleteBlock(b.id) },
                ],
              }}
            >
              <div class="row">
                <a class="row-link" href={planPath(b.id)}><span class="row-name">{b.name}</span><span class="row-meta">{whenOf(b)}</span></a>
              </div>
            </li>
          {/each}
          {#if !showAllBlocks && otherBlocks.length > 1}
            <li><button class="more" onclick={() => (showAllBlocks = true)}>Show {otherBlocks.length - 1} more</button></li>
          {/if}
        </ul>
      </section>
    {/if}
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

  .block {
    display: grid;
    gap: 10px;
    padding: 18px 16px;
    color: inherit;
    text-decoration: none;
  }

  .block-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .block-name {
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1.35rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .edit {
    color: var(--muted);
    font-weight: 500;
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
