<script module lang="ts">
  // The tab picked, kept while the app is open: back from a saved workout comes back to it
  export const planTab = $state<{ value: 'blocks' | 'saved' }>({ value: 'blocks' });
</script>

<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { db } from '$lib/db';
  import type { Block, Workout } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { go, planPath, savedPath } from '$lib/ui/routes.svelte';
  import { plural } from '$lib/ui/words';
  import * as ui from '$lib/ui/icons';
  import { adoptSources, blockEnd, blockWeek, deleteBlock, refreshCopies, saveBlock } from '$lib/workouts/blocks';
  import { addDays, formatDate, localDate, mondayOf } from '$lib/workouts/dates';
  import { listSaved, newSaved, type SavedSummary } from '$lib/workouts/saved';

  // Planning ahead, on two tabs: the training blocks, and the saved workouts they repeat. Or one
  // block to change. A block is a run of weeks, the same each week - on some weekdays a saved
  // workout, the others rest. Saving plans its workouts from today to its end (see
  // workouts/blocks.ts)

  // id: null lists the blocks, 'new' makes one
  let { id }: { id: string | null } = $props();

  const today = localDate(new Date());

  let blocks = $state.raw<Block[] | undefined>(undefined);
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read.sort((a, b) => (a.start < b.start ? 1 : -1)))));

  // Monday first, in the browser's language. 2024-01-01 was a Monday
  const WEEKDAYS = Array.from({ length: 7 }, (_, i) => ({
    weekday: i + 1,
    long: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }),
    short: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }),
  }));

  const range = (b: Pick<Block, 'start' | 'weeks'>) => `${formatDate(b.start)} – ${formatDate(blockEnd(b))}`;

  // The block being changed: a copy, written only on Save. days: each weekday's workout, '' to rest
  interface Draft {
    name: string;
    start: string;
    weeks: number;
    days: Record<number, string>;
  }
  let draft = $state<Draft | null>(null);
  let missing = $state(false);
  let sources = $state.raw<SavedSummary[]>([]);
  let names = $state.raw<Map<string, string>>(new Map()); // workout id → its name, for the list

  /** What the editor starts from: the block, or a new one from next Monday (today on a Monday). */
  function draftOf(block: Block | undefined): Draft {
    const monday = mondayOf(today);
    return {
      name: block?.name ?? '',
      start: block?.start ?? (monday === today ? today : addDays(monday, 7)),
      weeks: block?.weeks ?? 4,
      days: Object.fromEntries(WEEKDAYS.map((d) => [d.weekday, block?.days.find((x) => x.weekday === d.weekday)?.from ?? ''])),
    };
  }

  // Blocks from before saved workouts repeat logged ones: they're turned over first (see
  // adoptSources), so the list and the editor only ever see saved workouts. Then the copies not
  // started catch up with their saved workouts, in case the app closed before leaving one did it
  const adopted = adoptSources().then(async () => {
    for (const { workout } of await listSaved()) await refreshCopies(workout.id);
  });

  // One block open: read once, as the screen opens (App keys it by id)
  $effect(() => {
    if (id === null) return;
    let current = true;
    (async () => {
      await adopted;
      const block = id === 'new' ? undefined : await db.blocks.get(id);
      const list = await listSaved();
      if (!current) return;
      if (id !== 'new' && !block) return void (missing = true);
      sources = list;
      draft = draftOf(block);
    })();
    return () => (current = false);
  });

  $effect(() => {
    if (id !== null) return;
    return watch(
      async () => new Map((await db.workouts.toArray()).map((w) => [w.id, w.name || 'Workout'])),
      (read) => (names = read),
    );
  });

  // The saved workouts, for their tab
  let saved = $state.raw<SavedSummary[] | undefined>(undefined);
  $effect(() => {
    if (id !== null) return;
    return watch(listSaved, (read) => (saved = read));
  });

  async function newSavedWorkout() {
    go(savedPath(await newSaved()));
  }

  const TABS = [
    { value: 'blocks', title: 'Blocks' },
    { value: 'saved', title: 'Saved workouts' },
  ] as const;
  let saving = $state(false);
  async function save() {
    if (!draft) return;
    saving = true;
    try {
      const days = Object.entries(draft.days)
        .filter(([, from]) => from)
        .map(([weekday, from]) => ({ weekday: Number(weekday), from }));
      await saveBlock({ id: id === 'new' ? undefined : id!, name: draft.name, start: draft.start, weeks: draft.weeks, days });
      go(planPath());
    } finally {
      saving = false;
    }
  }

  // Two presses: the first asks
  let deleting = $state(false);
  async function remove() {
    if (!deleting) return void (deleting = true);
    await deleteBlock(id!);
    go(planPath());
  }

  const start = $derived(draft ? mondayOf(draft.start || today) : today);
  const weeks = $derived(draft ? Math.max(1, Math.min(52, Math.round(draft.weeks || 1))) : 1);
</script>

<main>
  {#if id === null}
    <h2>Plan</h2>
    <div class="switch" role="tablist" aria-label="Plan">
      {#each TABS as tab (tab.value)}
        <button role="tab" aria-selected={planTab.value === tab.value} aria-controls="plan" onclick={() => (planTab.value = tab.value)}>{tab.title}</button>
      {/each}
    </div>
    <div id="plan" role="tabpanel">
      {#if planTab.value === 'blocks'}
        <a class="action new" href={planPath('new')}><Icon svg={ui.plus} size={14} />New block</a>
        {#if blocks?.length}
          <ul class="cards" aria-label="Blocks">
            {#each blocks as block (block.id)}
              {@const week = blockWeek(block, today)}
              <li class="card">
                <a href={planPath(block.id)}>
                  <span class="line">
                    <span class="name">{block.name}</span>
                    <span class="when">
                      {#if week}Week {week} of {block.weeks}{:else if block.start > today}Starts {formatDate(block.start)}{:else}Ended{/if}
                    </span>
                  </span>
                  <span class="detail">{range(block)} · {plural(block.weeks, 'week')}</span>
                  <span class="detail">
                    {block.days.length
                      ? block.days.map((d) => `${WEEKDAYS[d.weekday - 1].short} ${names.get(d.from) ?? 'Workout'}`).join(', ')
                      : 'Only rest days'}
                  </span>
                </a>
              </li>
            {/each}
          </ul>
        {:else if blocks}
          <p class="empty">A block repeats saved workouts on the same days each week for a run of weeks. Its workouts show on the calendar.</p>
        {/if}
      {:else}
        <button class="action new" onclick={newSavedWorkout}><Icon svg={ui.plus} size={14} />New saved workout</button>
        {#if saved?.length}
          <ul class="cards" aria-label="Saved workouts">
            {#each saved as { workout, exerciseNames } (workout.id)}
              <li class="card">
                <a href={savedPath(workout.id)}>
                  <span class="line"><span class="name">{workout.name || 'Workout'}</span></span>
                  <span class="detail">{exerciseNames.length ? exerciseNames.join(', ') : 'No exercises yet'}</span>
                </a>
              </li>
            {/each}
          </ul>
        {:else if saved}
          <p class="empty">A saved workout is a plan - its exercises and the sets to aim for, reps as a range like 10-12 if you like. Blocks repeat them.</p>
        {/if}
      {/if}
    </div>
  {:else if missing}
    <h2>Block</h2>
    <section class="card panel">
      <p>No block here. It may have been deleted.</p>
      <a class="action back" href={planPath()}>Back to Plan</a>
    </section>
  {:else if draft}
    <h2>{id === 'new' ? 'New block' : draft.name || 'Block'}</h2>
    <form
      class="card panel"
      onsubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label class="field">
        <span class="label">Name</span>
        <input class="field-input" bind:value={draft.name} placeholder="Block" autocomplete="off" />
      </label>
      <div class="pair">
        <label class="field">
          <span class="label">Starts</span>
          <input class="field-input" type="date" bind:value={draft.start} required />
        </label>
        <label class="field weeks">
          <span class="label">Weeks</span>
          <input class="field-input" type="number" inputmode="numeric" min="1" max="52" bind:value={draft.weeks} required />
        </label>
      </div>
      <!-- Weeks run Monday to Sunday, so a block lines up with the calendar's rows -->
      <p class="note">{range({ start, weeks })}</p>

      <fieldset class="days">
        <legend class="label">Each week</legend>
        {#each WEEKDAYS as day (day.weekday)}
          <label class="day">
            <span>{day.long}</span>
            <select class="field-input" bind:value={draft.days[day.weekday]}>
              <option value="">Rest</option>
              {#each sources as { workout } (workout.id)}
                <option value={workout.id}>{workout.name || 'Workout'}</option>
              {/each}
            </select>
          </label>
        {/each}
        {#if !sources.length}
          <p class="note">
            Each day repeats a saved workout. <a href={planPath()} onclick={() => (planTab.value = 'saved')}>Make one first</a>.
          </p>
        {/if}
      </fieldset>

      <p class="note">
        Saving plans a copy of each day’s saved workout from today to the block’s end. A change to a saved workout reaches its
        copies not started yet. Workouts started or done stay as they are.
      </p>
      <div class="buttons">
        <button class="action primary" type="submit" disabled={saving}>Save</button>
        <a class="text-button" href={planPath()}>Cancel</a>
        {#if id !== 'new'}
          <button class="text-button delete" type="button" onclick={remove} onblur={() => (deleting = false)}
            >{deleting ? 'Delete block and its planned workouts?' : 'Delete block'}</button
          >
        {/if}
      </div>
    </form>
  {/if}
</main>

<style>
  main {
    flex: 1;
    display: grid;
    align-content: start;
    gap: 8px;
    padding: 16px 0 64px;
  }

  h2 {
    margin: 0;
    padding: 0 2px;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1rem;
    font-weight: 500;
  }

  /* The tabs (.switch, app.css) across the page, a little apart from the title and the list */
  .switch {
    margin: 4px 0;
  }

  [role='tabpanel'] {
    display: grid;
    gap: 8px;
  }

  p {
    margin: 0;
  }


  /* As New workout on the list */
  .new {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin: 4px 0 6px;
    padding: 10px 20px;
    font-size: 1rem;
    text-decoration: none;
  }

  .back {
    justify-self: start;
    text-decoration: none;
  }

  .empty,
  .note {
    color: var(--muted);
  }

  .empty {
    padding: 0 2px;
  }

  /* As the workout cards on the list */
  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    overflow: clip;
  }

  li a {
    display: grid;
    gap: 2px;
    padding: 12px;
    color: inherit;
    text-decoration: none;
  }

  li a:hover {
    background: var(--tint-focus);
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .when {
    flex: none;
    color: var(--muted);
    font-size: 0.9em;
  }

  .detail {
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A white panel, as an exercise on the workout screen */
  .panel {
    display: grid;
    gap: 12px;
    padding: 12px;
  }

  .field {
    display: grid;
    gap: 4px;
    min-width: 0;
  }

  .label {
    padding: 0;
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 500;
  }

  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 90px;
    gap: 10px;
  }

  .days {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    border: none;
  }

  .days legend {
    margin-bottom: 4px;
  }

  .day {
    display: grid;
    grid-template-columns: 100px minmax(0, 1fr);
    align-items: center;
    gap: 10px;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
  }

  .primary {
    padding: 8px 20px;
  }

  .delete {
    margin-left: auto;
    color: var(--danger);
  }
</style>
