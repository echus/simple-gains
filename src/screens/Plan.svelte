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
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)))));

  // Monday first, in the browser's language. 2024-01-01 was a Monday
  const WEEKDAYS = Array.from({ length: 7 }, (_, i) => ({
    weekday: i + 1,
    long: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }),
    short: new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }),
  }));

  /** A block's templates in the week's order, each once: "Upper A, Lower A". */
  const templatesOf = (b: Block) => [...new Set([...b.days].sort((x, y) => x.weekday - y.weekday).map((d) => names.get(d.from) ?? 'Workout template'))].join(', ');

  // The block being changed: a copy, written only on Save. days: each template in the week and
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
  let names = $state.raw<Map<string, string>>(new Map()); // workout id → its name, for the list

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

  // The template that what's typed finds, not on the day already: one whose name starts with it,
  // else one with it inside. Nothing typed finds nothing
  const found = $derived.by(() => {
    const typed = query.trim().toLowerCase();
    if (adding === null || !typed) return undefined;
    const free = sources.filter(({ workout }) => !onDay(adding!).some((d) => d.from === workout.id));
    const name = (s: SavedSummary) => (s.workout.name || 'Workout template').toLowerCase();
    return free.find((s) => name(s).startsWith(typed)) ?? free.find((s) => name(s).includes(typed));
  });

  /** What shows grey after the typing: the rest of the name, or the whole name after an arrow. */
  function completion(s: SavedSummary): string {
    const name = s.workout.name || 'Workout template';
    return name.toLowerCase().startsWith(query.toLowerCase()) ? name.slice(query.length) : ` → ${name}`;
  }
  const nameOf = (from: string) => sources.find((s) => s.workout.id === from)?.workout.name || 'Workout template';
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
      async () => new Map((await db.workouts.toArray()).map((w) => [w.id, w.name || (w.saved ? 'Workout template' : 'Workout')])),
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

  let saving = $state(false);
  async function save() {
    if (!draft) return;
    saving = true;
    try {
      const days = draft.days.map(({ weekday, from }) => ({ weekday, from }));
      await saveBlock({ id: id === 'new' ? undefined : id!, name: draft.name, start: draft.active ? draft.start : '', weeks: draft.weeks, days });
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
    <!-- Two sections, as Today's: the blocks, and the templates they repeat - each with its
         heading, a quiet New at its right, and its cards -->
    <section class="section" aria-labelledby="blocks-heading">
      <div class="section-head">
        <h2 id="blocks-heading">Blocks</h2>
        <a class="add" href={planPath('new')}><Icon svg={ui.plus} size={12} />New block</a>
      </div>
      {#if blocks?.length}
        <ul class="cards" aria-label="Blocks">
          {#each blocks as block (block.id)}
            {@const week = blockWeek(block, today)}
            {@const trains = new Set(block.days.map((d) => d.weekday))}
            <!-- As a workout's card on the list: the name with where it's at beside it, its
                 templates under it, and its week at the right where a workout has its day -->
            <li class="card">
              <a class="block-card" href={planPath(block.id)}>
                <span class="body">
                  <span class="line">
                    <span class="name">{block.name}</span>
                    {#if !block.start}
                      <span class="when">Inactive</span>
                    {:else if week}
                      <span class="when running">Week {week} of {block.weeks}</span>
                    {:else if block.start > today}
                      <span class="when">Starts {formatDate(block.start)}</span>
                    {:else}
                      <span class="when">Ended</span>
                    {/if}
                  </span>
                  <span class="detail">{templatesOf(block) || 'Only rest days'}</span>
                </span>
                <span class="week-glyph" role="img" aria-label="On {WEEKDAYS.filter((d) => trains.has(d.weekday)).map((d) => d.short).join(', ') || 'no days'}">
                  {#each WEEKDAYS as day (day.weekday)}
                    <span class="glyph-day"><span class="glyph-letter">{day.short[0]}</span><span class="glyph-dot" class:on={trains.has(day.weekday)}></span></span>
                  {/each}
                </span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="section" aria-labelledby="templates-heading">
      <div class="section-head">
        <h2 id="templates-heading">Workout templates</h2>
        <button class="add" onclick={newSavedWorkout}><Icon svg={ui.plus} size={12} />New workout template</button>
      </div>
      {#if saved?.length}
        <ul class="cards" aria-label="Workout templates">
          {#each saved as { workout, exerciseNames } (workout.id)}
            <li class="card">
              <a href={savedPath(workout.id)}>
                <span class="line"><span class="name">{workout.name || 'Workout template'}</span></span>
                <span class="detail">{exerciseNames.length ? exerciseNames.join(', ') : 'No exercises yet'}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {:else if missing}
    <h2>Block</h2>
    <section class="card panel">
      <p>No block here. It may have been deleted.</p>
      <a class="action back" href={planPath()}>Back to Plan</a>
    </section>
  {:else if draft}
    <form
      class="card panel"
      onsubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <!-- The name as a title, then the week - what matters. How long and from when sit under it -->
      <input class="block-name" aria-label="Block name" placeholder="Block name" autocomplete="off" bind:value={draft.name} />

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
                <!-- A pill as the day's templates are, typed in as a tag. The template it finds
                     finishes the typing in grey: Enter or Tab takes it -->
                {@const rest = found ? completion(found) : ''}
                <span
                  class="chip typing"
                  style:flex-basis="calc({Math.max((query + rest).length, sources.length ? 8 : 16) + 2}ch + 20px)"
                  onfocusout={(e) => stopAdding(e, day.weekday)}
                >
                  <span class="ghost" aria-hidden="true"><span class="typed">{query}</span>{rest}</span>
                  <input
                    class="find"
                    placeholder={sources.length ? 'Workout template' : 'No workout templates yet'}
                    aria-label="Find a workout template for {day.long}"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    enterkeyhint="done"
                    bind:value={query}
                    onkeydown={(e) => {
                      if ((e.key === 'Enter' || (e.key === 'Tab' && query)) && found) {
                        e.preventDefault();
                        addTemplate(found.workout.id, day.weekday);
                      } else if (e.key === 'Enter') e.preventDefault();
                      else if (e.key === 'Escape') adding = null;
                    }}
                  />
                </span>
              {:else}
                <!-- Opened as it's pressed: on release, another day's field closing could have moved
                     the rows from under the finger -->
                <button
                  type="button"
                  class="space"
                  aria-label="Add a workout template on {day.long}"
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

      <!-- When it runs, under a line: Active plans its workouts from its start, Inactive keeps
           the block with no dates -->
      <div class="schedule">
        <div class="switch" role="group" aria-label="Status">
          <button type="button" aria-pressed={draft.active} onclick={() => (draft!.active = true)}>Active</button>
          <button type="button" aria-pressed={!draft.active} onclick={() => (draft!.active = false)}>Inactive</button>
        </div>
        <div class="dates">
          {#if draft.active}
            <span class="from"
              >From <span class="date"
                >{formatDate(start)}<input
                  type="date"
                  aria-label="Starts"
                  required
                  bind:value={draft.start}
                  onclick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
                /></span
              ></span
            >
          {:else}
            <span class="from">No dates</span>
          {/if}
          <span class="weeks">
            <button type="button" class="step" aria-label="Fewer weeks" onclick={() => (draft!.weeks = Math.max(1, weeks - 1))}
              ><Icon svg={ui.minus} size={12} /></button
            ><span aria-live="polite">{plural(weeks, 'week')}</span><button
              type="button"
              class="step"
              aria-label="More weeks"
              onclick={() => (draft!.weeks = Math.min(52, weeks + 1))}><Icon svg={ui.plus} size={12} /></button
            >
          </span>
        </div>
        {#if draft.active}<p class="ends">Ends {formatDate(blockEnd({ start, weeks }))}</p>{/if}
      </div>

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

  /* A section as Today's: its heading and a quiet New at its right, then its cards */
  .section {
    display: grid;
    gap: 10px;
    margin-bottom: 20px;
  }

  /* As Today's heading on the home page */
  .section-head h2 {
    padding: 0;
    font-size: 0.95rem;
  }

  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 0 2px;
  }

  .add {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    font: inherit;
    font-size: 0.9rem;
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
  }

  .add:hover {
    color: var(--text);
  }

  p {
    margin: 0;
  }


  .back {
    justify-self: start;
    text-decoration: none;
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

  /* A block running reads as live, as a workout in progress does */
  .when.running {
    color: var(--done-ink);
    font-weight: 500;
  }

  /* A block's card: its words on the left, its week at the right */
  .cards li a.block-card {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  /* minmax(0, 1fr): a long name shortens with "…", not pushes its line under the week */
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    flex: 1;
    min-width: 0;
  }

  /* The block's week, small: each day's letter over a dot, filled on its training days */
  .week-glyph {
    flex: none;
    display: grid;
    grid-template-columns: repeat(7, 10px);
    gap: 2px;
  }

  .glyph-day {
    display: grid;
    justify-items: center;
    gap: 3px;
  }

  .glyph-letter {
    color: var(--muted);
    font-size: 0.65rem;
    line-height: 1;
  }

  .glyph-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--fill-quiet);
  }

  .glyph-dot.on {
    background: var(--done-ink);
  }

  /* A white panel, as an exercise on the workout screen */
  .panel {
    display: grid;
    gap: 12px;
    padding: 12px;
  }

  /* The block's name as a title, as a workout's on its screen */
  .block-name {
    min-width: 0;
    padding: 0;
    border: none;
    outline: none;
    background: none;
    color: inherit;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1rem;
    font-weight: 500;
  }

  .block-name::placeholder {
    color: var(--muted);
  }

  /* Under the week: from when on the left, how long on the right, the end under them */
  .schedule {
    display: grid;
    justify-items: stretch;
    gap: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--hairline);
  }

  .schedule > .switch {
    justify-self: start;
  }

  .dates {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .from {
    color: var(--muted);
  }

  .weeks {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .step {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .step:hover {
    background: var(--tint-focus);
    color: var(--text);
  }

  .ends {
    margin: -6px 0 0;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .date {
    position: relative;
    color: var(--text);
    text-decoration: underline;
    text-decoration-color: var(--border-strong);
    text-underline-offset: 3px;
  }

  /* Over the words, out of sight: a tap opens the browser's date picker */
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

  /* The week: a row for each day, its templates as chips */
  .week {
    display: grid;
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  li.day {
    overflow: visible; /* a chip dragged out of it stays in sight */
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

  /* The pill being typed in: the field over the grey rest of the name it finds. As wide as what
     it shows, then on to the end of the row - on a row of its own once that's too narrow */
  .typing {
    position: relative;
    flex-grow: 1;
    max-width: 100%;
    padding: 4px 10px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    background: none;
    cursor: text;
  }

  .ghost {
    position: absolute;
    inset: 4px 10px;
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
    white-space: pre;
    pointer-events: none;
  }

  .typed {
    visibility: hidden;
  }

  .find {
    position: relative;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: none;
    outline: none;
    background: none;
    color: inherit;
    font: inherit;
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
