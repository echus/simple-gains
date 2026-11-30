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
    picked = null;
    query = '';
    await tick();
    document.querySelector<HTMLInputElement>('input.find')?.focus();
  }

  // The template tapped in the strip, shown in full under it with its ×
  let picked = $state<number | null>(null);
  const pickedPlace = $derived(draft?.days.find((d) => d.key === picked));
  function pick(key: number) {
    picked = picked === key ? null : key;
    adding = null;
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
    document.querySelector<HTMLInputElement>('input.find')?.focus();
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
    picked = null;
  }

  // The template that what's typed finds, not on the day already: one whose name starts with it,
  // else one with it inside. Nothing typed finds nothing
  const found = $derived.by(() => {
    const typed = query.trim().toLowerCase();
    if (adding === null || !typed) return undefined;
    const free = sources.filter(({ workout }) => !onDay(adding!).some((d) => d.from === workout.id));
    const name = (s: SavedSummary) => (s.workout.name || 'Template').toLowerCase();
    return free.find((s) => name(s).startsWith(typed)) ?? free.find((s) => name(s).includes(typed));
  });

  /** What shows grey after the typing: the rest of the name, or the whole name after an arrow. */
  function completion(s: SavedSummary): string {
    const name = s.workout.name || 'Template';
    return name.toLowerCase().startsWith(query.toLowerCase()) ? name.slice(query.length) : ` → ${name}`;
  }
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
    <form
      class="card panel"
      onsubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <!-- The name as a title, and how long and from when as one quiet line under it: the week is
           what matters -->
      <input class="block-name" aria-label="Block name" placeholder="Block name" autocomplete="off" bind:value={draft.name} />
      <p class="length">
        <span class="weeks">
          <button type="button" class="step" aria-label="Fewer weeks" onclick={() => (draft!.weeks = Math.max(1, weeks - 1))}
            ><Icon svg={ui.minus} size={10} /></button
          ><span aria-live="polite">{plural(weeks, 'week')}</span><button
            type="button"
            class="step"
            aria-label="More weeks"
            onclick={() => (draft!.weeks = Math.min(52, weeks + 1))}><Icon svg={ui.plus} size={10} /></button
          >
        </span>
        from
        <!-- The date as words, the browser's own date picker over it, out of sight -->
        <span class="date"
          >{formatDate(start)}<input
            type="date"
            aria-label="Starts"
            required
            bind:value={draft.start}
            onclick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
          /></span
        >
        <span class="ends">to {formatDate(blockEnd({ start, weeks }))}</span>
      </p>

      <!-- The week as a strip of days, as the calendar's. A template is dragged from one to
           another, or moved with the arrow keys. A tap on one shows it in full under the strip
           with its ×; a tap on a day's empty slot opens a field there to add one -->
      <ul class="strip" aria-label="Week">
        {#each WEEKDAYS as day (day.weekday)}
          {@const placed = onDay(day.weekday)}
          <li class="col" class:over={over === day.weekday} data-weekday={day.weekday} aria-label={day.long}>
            <span class="day-name" aria-hidden="true">{day.short}</span>
            {#each placed as p (p.key)}
              <span
                class="tile"
                class:picked={picked === p.key}
                role="button"
                tabindex="0"
                data-key={p.key}
                aria-label="{nameOf(p.from)} on {day.long}. Drag or use the arrow keys to move it"
                aria-pressed={picked === p.key}
                use:dayDrag={{ weekday: p.weekday, over: (w) => (over = w), move: (w) => moveTemplate(p.key, w) }}
                onclick={() => pick(p.key)}
                onkeydown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick(p.key);
                  }
                }}><span class="tile-name">{nameOf(p.from)}</span></span
              >
            {/each}
            <!-- Opened as it's pressed: on release, a field closing could have moved what's under
                 the finger -->
            <button
              type="button"
              class="slot"
              class:short={placed.length > 0}
              class:open={adding === day.weekday}
              aria-label="Add a template on {day.long}"
              onpointerdown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                startAdding(day.weekday);
              }}
              onclick={() => startAdding(day.weekday)}>{#if placed.length}<Icon svg={ui.plus} size={10} />{/if}</button
            >
          </li>
        {/each}
      </ul>

      <!-- Under the strip: the field to add to a day, or the template tapped, in full -->
      {#if adding !== null}
        {@const weekday = adding}
        {@const rest = found ? completion(found) : ''}
        <div class="below" onfocusout={(e) => stopAdding(e, weekday)}>
          <span class="below-day">{WEEKDAYS[weekday - 1].long}</span>
          <!-- A pill typed in as a tag. The template it finds finishes the typing in grey: Enter or
               Tab takes it -->
          <span class="chip typing">
            <span class="ghost" aria-hidden="true"><span class="typed">{query}</span>{rest}</span>
            <input
              class="find"
              placeholder={sources.length ? 'Template' : 'No templates yet'}
              aria-label="Find a template for {WEEKDAYS[weekday - 1].long}"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              enterkeyhint="done"
              style:width="{Math.max((query + rest).length, sources.length ? 8 : 16) + 1}ch"
              bind:value={query}
              onkeydown={(e) => {
                if ((e.key === 'Enter' || (e.key === 'Tab' && query)) && found) {
                  e.preventDefault();
                  addTemplate(found.workout.id, weekday);
                } else if (e.key === 'Enter') e.preventDefault();
                else if (e.key === 'Escape') adding = null;
              }}
            />
          </span>
        </div>
      {:else if pickedPlace}
        {@const day = WEEKDAYS[pickedPlace.weekday - 1]}
        <div class="below">
          <span class="below-day">{day.long}</span>
          <span class="chip"
            >{nameOf(pickedPlace.from)}<button
              type="button"
              class="remove"
              aria-label="Take {nameOf(pickedPlace.from)} off {day.long}"
              onclick={() => removeTemplate(pickedPlace.key)}><Icon svg={ui.x} size={10} /></button
            ></span
          >
        </div>
      {/if}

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

  .empty {
    padding: 0 2px;
    color: var(--muted);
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

  /* How long and from when: one quiet line, each part tapped to change */
  .length {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 6px;
    margin-top: -6px;
    color: var(--muted);
    font-size: 0.9rem;
  }

  .weeks {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--text);
  }

  .step {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--fill-quiet);
    color: var(--text);
    cursor: pointer;
  }

  .weeks span {
    padding: 0 4px;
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

  /* The week: seven columns as the calendar's, each day's templates as tiles */
  .strip {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
    margin: 4px -6px 0; /* into the panel's edge: every bit of width counts on a phone */
    padding: 0;
    list-style: none;
  }

  li.col {
    display: grid;
    align-content: start;
    gap: 4px;
    min-width: 0;
    padding: 2px;
    border-radius: 9px;
    overflow: visible; /* a tile dragged out of it stays in sight */
  }

  .col.over {
    background: var(--tint-focus);
  }

  .day-name {
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 500;
    text-align: center;
  }

  /* A long name wraps, and stops at three lines - a tap shows it in full */
  .tile {
    padding: 6px 1px;
    border-radius: 7px;
    background: var(--fill-done);
    font-size: 0.72rem;
    line-height: 1.25;
    text-align: center;
    cursor: grab;
    touch-action: none; /* a finger drags it, not the page */
    user-select: none;
    -webkit-user-select: none;
  }

  .tile-name {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow-wrap: break-word; /* a word broken only when it can't fit a line of its own */
    hyphens: auto;
  }

  .tile.picked {
    box-shadow: inset 0 0 0 1.5px var(--done-ink);
  }

  .tile:global(.dragging) {
    position: relative;
    z-index: 2;
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.15);
    cursor: grabbing;
  }

  /* A day's empty slot: tall while the day rests, a small + under its templates */
  .slot {
    display: grid;
    place-items: center;
    min-height: 64px;
    padding: 0;
    border: 1px dashed var(--border-strong);
    border-radius: 7px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .slot.short {
    min-height: 22px;
    border-color: transparent;
  }

  .slot.open {
    border-style: solid;
    border-color: var(--text);
  }

  /* Under the strip: the day, then its field or the template tapped */
  .below {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    min-height: 32px;
  }

  .below-day {
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 500;
  }

  /* The pill being typed in: the field over the grey rest of the name it finds */
  .typing {
    position: relative;
    padding: 4px 10px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    background: none;
    cursor: text;
  }

  .ghost {
    position: absolute;
    inset: 4px 10px;
    color: var(--muted);
    white-space: pre;
    pointer-events: none;
  }

  .typed {
    visibility: hidden;
  }

  .find {
    position: relative;
    min-width: 0;
    padding: 0;
    border: none;
    outline: none;
    background: none;
    color: inherit;
    font: inherit;
  }

  /* The template tapped, in full with its ×, and the field typed in: pills */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 4px 4px 10px;
    border-radius: 999px;
    background: var(--fill-quiet);
    font-size: 0.9rem;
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
