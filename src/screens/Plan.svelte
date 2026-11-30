<script module lang="ts">
  // The tab picked, kept while the app is open: back from a template comes back to it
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
  import { adoptSources, blockEnd, blockWeek, deleteBlock, saveBlock } from '$lib/workouts/blocks';
  import { addDays, formatDate, localDate, mondayOf } from '$lib/workouts/dates';
  import { listSaved, newSaved, type SavedSummary } from '$lib/workouts/saved';
  import { dayDrag } from '$lib/ui/gestures/day-drag';
  import { tick } from 'svelte';

  // Planning ahead, on two tabs: the training blocks, and the templates they repeat. Or one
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

  // The block being changed: a copy, written only on Save. days: each template in the week and
  // its day, in the order added
  interface Placed {
    key: number;
    from: string;
    weekday: number;
  }
  interface Draft {
    name: string;
    start: string;
    weeks: number;
    days: Placed[];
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
      days: (block?.days ?? []).map((d, key) => ({ key, from: d.from, weekday: d.weekday })),
    };
  }

  let nextKey = 1000;

  // A tap in a day's empty space opens a field there to find a template by name, as a tag is
  // typed. It stays open for another until focus leaves it
  let adding = $state<number | null>(null);
  let query = $state('');

  async function startAdding(weekday: number) {
    adding = weekday;
    query = '';
    await tick();
    document.querySelector<HTMLInputElement>(`[data-weekday="${weekday}"] input`)?.focus();
  }

  // Focus gone from a day's field: it closes - unless another day's has opened meanwhile, as the
  // field going takes its focus with it. Left by a press elsewhere, it closes once the press is
  // over: closed at once, the rows below would move up and the press miss what it was on (Save)
  let pressing = false;
  function stopAdding(e: FocusEvent, weekday: number) {
    if ((e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) return;
    const close = () => {
      if (adding === weekday) adding = null;
    };
    if (pressing) addEventListener('pointerup', () => setTimeout(close), { once: true });
    else close();
  }

  function addTemplate(from: string, weekday: number) {
    if (!draft || onDay(weekday).some((d) => d.from === from)) return;
    draft.days = [...draft.days, { key: nextKey++, from, weekday }];
    query = '';
    document.querySelector<HTMLInputElement>(`[data-weekday="${weekday}"] input`)?.focus();
  }

  const onDay = (weekday: number) => draft?.days.filter((d) => d.weekday === weekday) ?? [];

  async function moveTemplate(key: number, weekday: number) {
    if (!draft) return;
    const placed = draft.days.find((d) => d.key === key)!;
    // A template once a day: planned twice on one day, its copies would be one
    if (draft.days.some((d) => d.key !== key && d.weekday === weekday && d.from === placed.from)) return;
    placed.weekday = weekday;
    // Moved by the keyboard, it keeps the focus in its new day
    const focused = document.activeElement?.closest('[data-key]');
    await tick();
    if (focused) document.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
  }

  function removeTemplate(key: number) {
    if (draft) draft.days = draft.days.filter((d) => d.key !== key);
  }

  // The templates to add to the day: those that match what's typed and aren't on it already
  const matching = $derived(
    adding === null
      ? []
      : sources.filter(
          ({ workout }) =>
            (workout.name || 'Template').toLowerCase().includes(query.trim().toLowerCase()) && !onDay(adding!).some((d) => d.from === workout.id),
        ),
  );
  const nameOf = (from: string) => sources.find((s) => s.workout.id === from)?.workout.name || 'Template';
  let over = $state<number | null>(null); // the day a template is dragged over

  // Blocks from before templates repeat logged ones: they're turned over first (see
  // adoptSources), so the list and the editor only ever see templates
  const adopted = adoptSources();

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
      async () => new Map((await db.workouts.toArray()).map((w) => [w.id, w.name || (w.saved ? 'Template' : 'Workout')])),
      (read) => (names = read),
    );
  });

  // The templates, for their tab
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
    { value: 'saved', title: 'Templates' },
  ] as const;
  let saving = $state(false);
  async function save() {
    if (!draft) return;
    saving = true;
    try {
      const days = draft.days.map(({ weekday, from }) => ({ weekday, from }));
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

<svelte:window onpointerdowncapture={() => (pressing = true)} onpointerupcapture={() => setTimeout(() => (pressing = false))} />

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
          <p class="empty">A block repeats templates on the same days each week for a run of weeks. Its workouts show on the calendar.</p>
        {/if}
      {:else}
        <button class="action new" onclick={newSavedWorkout}><Icon svg={ui.plus} size={14} />New template</button>
        {#if saved?.length}
          <ul class="cards" aria-label="Templates">
            {#each saved as { workout, exerciseNames } (workout.id)}
              <li class="card">
                <a href={savedPath(workout.id)}>
                  <span class="line"><span class="name">{workout.name || 'Template'}</span></span>
                  <span class="detail">{exerciseNames.length ? exerciseNames.join(', ') : 'No exercises yet'}</span>
                </a>
              </li>
            {/each}
          </ul>
        {:else if saved}
          <p class="empty">A template is a plan - its exercises and the sets to aim for, reps as a range like 10-12 if you like. Blocks repeat them.</p>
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

      <!-- A row for each day. A template is dragged from one to another, or moved with the
           arrow keys. The space after a day's templates adds one -->
      <ul class="week" aria-label="Week">
        {#each WEEKDAYS as day (day.weekday)}
          {@const placed = onDay(day.weekday)}
          <li class="day" class:over={over === day.weekday} data-weekday={day.weekday} aria-label={day.long}>
            <span class="day-name">{day.short}</span>
            <span class="slots">
              {#each placed as p (p.key)}
                <span
                  class="chip"
                  role="button"
                  tabindex="0"
                  data-key={p.key}
                  aria-label="{nameOf(p.from)} on {day.long}. Drag or use the arrow keys to move it"
                  use:dayDrag={{ weekday: p.weekday, over: (w) => (over = w), move: (w) => moveTemplate(p.key, w) }}
                  >{nameOf(p.from)}<button type="button" class="remove" aria-label="Take {nameOf(p.from)} off {day.long}" onclick={() => removeTemplate(p.key)}
                    ><Icon svg={ui.x} size={10} /></button
                  ></span
                >
              {/each}
              {#if adding === day.weekday}
                <span class="adding" onfocusout={(e) => stopAdding(e, day.weekday)}>
                  <input
                    class="find"
                    placeholder="Template"
                    aria-label="Find a template for {day.long}"
                    autocomplete="off"
                    enterkeyhint="done"
                    bind:value={query}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (matching[0]) addTemplate(matching[0].workout.id, day.weekday);
                      } else if (e.key === 'Escape') adding = null;
                    }}
                  />
                  <span class="found" role="group" aria-label="Templates for {day.long}">
                    {#each matching as { workout } (workout.id)}
                      <!-- Held down, the field keeps focus, so the keyboard stays up -->
                      <button
                        type="button"
                        class="match"
                        onpointerdown={(e) => e.preventDefault()}
                        onclick={() => addTemplate(workout.id, day.weekday)}><Icon svg={ui.plus} size={10} />{workout.name || 'Template'}</button
                      >
                    {:else}
                      <span class="none">
                        {#if sources.length}No template called that{:else}No templates yet. <a href={planPath()} onclick={() => (planTab.value = 'saved')}>Make one</a>{/if}
                      </span>
                    {/each}
                  </span>
                </span>
              {:else}
                <!-- Opened as it's pressed: on release, another day's field closing could have moved
                     the rows from under the finger -->
                <button
                  type="button"
                  class="space"
                  aria-label="Add a template on {day.long}"
                  onpointerdown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    startAdding(day.weekday);
                  }}
                  onclick={() => startAdding(day.weekday)}
                  >{placed.length ? '' : 'Rest'}</button
                >
              {/if}
            </span>
          </li>
        {/each}
      </ul>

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

  /* The week: a row for each day, its templates as chips */
  .week {
    display: grid;
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  .day {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr);
    align-items: center;
    min-height: 40px;
    padding: 0 6px;
  }

  .day + .day {
    border-top: 1px solid var(--hairline);
  }

  .day.over {
    background: var(--tint-focus);
  }

  .day-name {
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 500;
  }

  .slots {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 4px 0;
  }

  /* The rest of a day's row, after its templates: a tap there adds one */
  .space {
    flex: 1 1 40px;
    align-self: stretch;
    min-height: 32px;
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    font: inherit;
    font-size: 0.9rem;
    text-align: left;
    cursor: text;
  }

  /* The field to find a template, inline with the day's templates as a tag being typed, and the
     ones it finds under it */
  .adding {
    flex: 1 1 100%;
    display: grid;
    gap: 6px;
  }

  .find {
    min-width: 0;
    padding: 4px 10px;
    border: none;
    border-radius: 999px;
    outline: 1px solid var(--border-strong);
    background: none;
    color: inherit;
    font: inherit;
    font-size: 0.9rem;
  }

  .found {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Unlike a template on a day: a + in place of its ×, and only an edge */
  .match {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border: none;
    border-radius: 999px;
    background: none;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: inherit;
    font: inherit;
    font-size: 0.9rem;
    cursor: pointer;
  }

  .match:hover {
    background: var(--tint-focus);
  }

  .none {
    color: var(--muted);
    font-size: 0.9rem;
  }

  /* A template on a day: held and dragged to another */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 4px 4px 10px;
    border-radius: 999px;
    background: var(--fill-quiet);
    font-size: 0.9rem;
    cursor: grab;
    touch-action: none; /* a finger drags it, not the page */
    user-select: none;
    -webkit-user-select: none;
  }

  .chip:global(.dragging) {
    position: relative;
    z-index: 2;
    background: var(--surface);
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.15);
    cursor: grabbing;
  }

  .remove {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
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
