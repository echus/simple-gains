<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { db } from '$lib/db';
  import type { Block, Workout } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { blocksPath, go } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';
  import { addDays, blockEnd, blockWeek, deleteBlock, mondayOf, saveBlock, workoutsToRepeat } from '$lib/workouts/blocks';
  import { formatDate, localDate } from '$lib/workouts/dates';

  // Training blocks: the list, or one block to change. A block is a run of weeks, the same each
  // week - on some weekdays a copy of an earlier workout, the others rest. Saving plans its
  // workouts from today to its end (see workouts/blocks.ts)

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
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // The block being changed: a copy, written only on Save. days: each weekday's workout, '' to rest
  let draft = $state<{ name: string; start: string; weeks: number; days: Record<number, string> } | null>(null);
  let missing = $state(false);
  let sources = $state.raw<Workout[]>([]);
  let names = $state.raw<Map<string, string>>(new Map()); // workout id → its name, for the list

  $effect(() => {
    let current = true;
    (async () => {
      const repeat = await workoutsToRepeat();
      const block = id && id !== 'new' ? await db.blocks.get(id) : undefined;
      // A block's own workouts stay pickable, even when a newer one has the same name
      const own = block ? (await db.workouts.bulkGet(block.days.map((d) => d.from))).filter((w) => !!w) : [];
      if (!current) return;
      sources = [...repeat, ...own.filter((w) => !repeat.some((r) => r.id === w.id))];
      if (id === null) return;
      if (id !== 'new' && !block) return void (missing = true);
      // A new block starts next Monday, or today if it's a Monday
      const start = block?.start ?? (mondayOf(today) === today ? today : addDays(mondayOf(today), 7));
      draft = {
        name: block?.name ?? '',
        start,
        weeks: block?.weeks ?? 4,
        days: Object.fromEntries(WEEKDAYS.map((d) => [d.weekday, block?.days.find((x) => x.weekday === d.weekday)?.from ?? ''])),
      };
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

  const sourceLabel = (w: Workout) => `${w.name || 'Workout'} · ${formatDate(w.date)}`;

  let saving = $state(false);
  async function save() {
    if (!draft) return;
    saving = true;
    try {
      const days = Object.entries(draft.days)
        .filter(([, from]) => from)
        .map(([weekday, from]) => ({ weekday: Number(weekday), from }));
      await saveBlock({ id: id === 'new' ? undefined : id!, name: draft.name, start: draft.start, weeks: draft.weeks, days });
      go(blocksPath());
    } finally {
      saving = false;
    }
  }

  // Two presses: the first asks
  let deleting = $state(false);
  async function remove() {
    if (!deleting) return void (deleting = true);
    await deleteBlock(id!);
    go(blocksPath());
  }

  const start = $derived(draft ? mondayOf(draft.start || today) : today);
  const weeks = $derived(draft ? Math.max(1, Math.min(52, Math.round(draft.weeks || 1))) : 1);
</script>

<main>
  {#if id === null}
    <h2>Blocks</h2>
    <a class="action new" href={blocksPath('new')}><Icon svg={ui.plus} size={14} />New block</a>
    {#if blocks?.length}
      <ul class="cards" aria-label="Blocks">
        {#each blocks as block (block.id)}
          {@const week = blockWeek(block, today)}
          <li>
            <a href={blocksPath(block.id)}>
              <span class="line">
                <span class="band" aria-hidden="true"></span>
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
      <p class="empty">A block plans the same workouts each week for a run of weeks. Its workouts show on the calendar.</p>
    {/if}
  {:else if missing}
    <h2>Block</h2>
    <section class="panel">
      <p>No block here. It may have been deleted.</p>
      <a class="action back" href={blocksPath()}>Back to blocks</a>
    </section>
  {:else if draft}
    <h2>{id === 'new' ? 'New block' : draft.name || 'Block'}</h2>
    <form
      class="panel"
      onsubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label class="field">
        <span class="label">Name</span>
        <input class="text" bind:value={draft.name} placeholder="Block" autocomplete="off" />
      </label>
      <div class="pair">
        <label class="field">
          <span class="label">Starts</span>
          <input class="text" type="date" bind:value={draft.start} required />
        </label>
        <label class="field weeks">
          <span class="label">Weeks</span>
          <input class="text" type="number" inputmode="numeric" min="1" max="52" bind:value={draft.weeks} required />
        </label>
      </div>
      <!-- Weeks run Monday to Sunday, so a block lines up with the calendar's rows -->
      <p class="note">{range({ start, weeks })}</p>

      <fieldset class="days">
        <legend class="label">Each week</legend>
        {#each WEEKDAYS as day (day.weekday)}
          <label class="day">
            <span>{day.long}</span>
            <select bind:value={draft.days[day.weekday]}>
              <option value="">Rest</option>
              {#each sources as w (w.id)}
                <option value={w.id}>{sourceLabel(w)}</option>
              {/each}
            </select>
          </label>
        {/each}
        {#if !sources.length}
          <p class="note">Log a workout first - each day repeats one done before.</p>
        {/if}
      </fieldset>

      <p class="note">
        Saving plans a copy of each day’s workout from today to the block’s end, with its exercises and sets. Workouts started or
        done stay as they are.
      </p>
      <div class="buttons">
        <button class="action primary" type="submit" disabled={saving}>Save</button>
        <a class="cancel" href={blocksPath()}>Cancel</a>
        {#if id !== 'new'}
          <button class="delete" type="button" onclick={remove} onblur={() => (deleting = false)}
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
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius);
    background: var(--surface);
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

  /* The block's colour, as its band on the calendar */
  .band {
    flex: none;
    align-self: center;
    width: 14px;
    height: 3px;
    border-radius: 2px;
    background: var(--block);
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
    border: 1px solid var(--glow-ring);
    border-radius: var(--radius);
    background: var(--surface);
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

  /* As the number fields on a set: a soft grey fill, no border */
  .text,
  select {
    width: 100%;
    min-width: 0;
    height: 38px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    background: var(--fill-quiet);
    color: var(--text);
    font: inherit;
  }

  .text:focus-visible,
  select:focus-visible {
    box-shadow: inset 0 0 0 1.5px var(--border-strong);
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

  .cancel,
  .delete {
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    font-size: 0.9rem;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .delete {
    margin-left: auto;
    color: var(--danger);
  }
</style>
