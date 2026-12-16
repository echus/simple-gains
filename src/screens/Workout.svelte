<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import AddExercise from '../components/AddExercise.svelte';
  import ExerciseCard from '../components/ExerciseCard.svelte';
  import Icon from '../components/Icon.svelte';
  import TextField from '../components/TextField.svelte';
  import TimeChip from '../components/TimeChip.svelte';
  import { formatDate, formatElapsed, localTime } from '$lib/workouts/dates';
  import { afterEdits, clearHistory, edit, editCount } from '$lib/workouts/undo.svelte';
  import { canResume, deleteWorkout, dropIfEmpty, finishWorkout, loadWorkout, placeInDay, resumeWorkout, setEnd, setStart, unfinishWorkout, updateWorkout, workoutLength, workoutState, type LoadedWorkout } from '$lib/workouts/workouts';
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { sortable } from '$lib/ui/gestures/drag-and-drop';
  import { exerciseDrag, FOLD_MS } from '$lib/ui/gestures/drag.svelte';
  import { moveItem } from '$lib/workouts/items';
  import { go, listPath, planPath, relink, router, workoutPath } from '$lib/ui/routes.svelte';
  import { showToast } from '$lib/ui/toast.svelte';
  import { sourceOf } from '$lib/workouts/saved';
  import * as ui from '$lib/ui/icons';
  import { archiveSaved, deleteSaved, dropSavedIfEmpty, refreshCopies, saveAsSaved, updateSavedFrom } from '$lib/workouts/blocks';

  // One session: logging it and editing it later are the same screen. A workout too (a template
  // in the code) - a plan with no day, so no date, timer, note or ticks, and Done goes back to Plan
  let { id }: { id: string } = $props();

  // Undefined until the first read, null once it's gone (deleted, or a link to nothing)
  let loaded = $state.raw<LoadedWorkout | null | undefined>(undefined);
  $effect(() => watch(() => loadWorkout(id), (read) => (loaded = read ?? null)));

  // Its number in the day follows its start time, and its link with it
  $effect(() =>
    watch(
      () => placeInDay(id),
      (place) => place?.date && relink(workoutPath(place.date, place.n)),
    ),
  );

  // The clock for the timer, which shows seconds so it's clear it's running
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1_000);
    return () => clearInterval(timer);
  });

  // Undo and redo cover this session only, while it's open
  clearHistory();

  // Left with nothing in it: it goes, so stray taps on Start empty don't fill the list. A
  // workout changed on this visit brings the block copies not started yet in line with it -
  // once, not on each key, and after the last key's write. Left unchanged, it leaves them be: a
  // copy changed by hand keeps its changes until the plan itself changes
  // Kept as they were while open: by the time the screen goes, the route - and so its id - has
  // moved on
  const saved = $derived(!!loaded?.workout.saved);
  // A copy of a workout started by hand and left as it was, still to start: it goes too, so a
  // look at one doesn't leave a session planned (block copies stay - the block plans them)
  const stray = $derived(!!loaded && !saved && !!loaded.workout.planned && !!loaded.workout.fromId && !loaded.workout.blockId);
  let was = { id: '', saved: false, stray: false };
  $effect(() => {
    was = { id, saved, stray };
  });
  const editsBefore = editCount();
  onDestroy(() => {
    const changed = editCount() !== editsBefore; // asked for on this visit, written yet or not
    clearHistory();
    const { id: left, saved: planned, stray: untouched } = was;
    afterEdits(async () => {
      if (untouched && !changed) return void (await deleteWorkout(left));
      if (!planned) return void (await dropIfEmpty(left));
      if (!(await dropSavedIfEmpty(left)) && changed) await refreshCopies(left);
    });
  });

  // The blocks that repeat a workout: named under its name, and in the question before it's
  // deleted or archived - they rest on its days after
  let blocks = $state.raw<Block[]>([]);
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read)));
  const usedIn = $derived(blocks.filter((b) => !b.archived && b.days.some((d) => d.from === id)));
  const DAYS = (n: number) => new Date(2024, 0, n).toLocaleDateString(undefined, { weekday: 'long' }) + 's'; // 2024-01-01 was a Monday
  const usedLine = $derived(
    usedIn.map((b) => `${b.days.filter((d) => d.from === id).map((d) => DAYS(d.weekday)).join(' and ')} in ${b.name}`).join(', '),
  );

  // The workout a session came from, for Update in its menu
  const source = $derived(loaded && !saved ? sourceOf(loaded.workout) : undefined);
  let sourceName = $state<string | null>(null);
  $effect(() => {
    const from = source;
    if (!from) return void (sourceName = null);
    return watch(
      () => db.workouts.get(from),
      (w) => (sourceName = w?.saved && !w.archived ? w.name || 'workout' : null),
    );
  });

  // In a session still to do or going, one exercise is open: the one picked, else the first with
  // sets left. Ticking the last set of one picked opens the next. Once every set is done, all
  // fold and Finish shows under them. A workout, and a session that has ended, keep every
  // exercise open
  let picked = $state<{ id: string; wasDone: boolean } | null>(null);
  const live = $derived.by(() => {
    if (!loaded || saved) return false;
    const state = workoutState(loaded.workout, now);
    return state === 'going' || state === 'paused' || state === 'planned';
  });
  const complete = (sets: { done: boolean }[]) => sets.length > 0 && sets.every((s) => s.done);
  const openId = $derived.by(() => {
    if (!loaded) return null;
    if (picked && loaded.items.some((i) => i.item.id === picked!.id)) return picked.id;
    return loaded.items.find((i) => !complete(i.sets))?.item.id ?? null;
  });
  $effect(() => {
    if (!picked || picked.wasDone || !loaded) return;
    const it = loaded.items.find((i) => i.item.id === picked!.id);
    if (it && complete(it.sets)) picked = null;
  });
  function pick(itemId: string) {
    const it = loaded?.items.find((i) => i.item.id === itemId);
    picked = { id: itemId, wasDone: !!it && complete(it.sets) };
  }

  // Going or paused: it can be finished by hand. Every set done, Finish shows under the exercises
  const finishable = $derived(!!loaded && !saved && loaded.items.length > 0 && ['going', 'paused'].includes(workoutState(loaded.workout, now)));
  const allDone = $derived(!!loaded && loaded.items.length > 0 && loaded.items.every((i) => complete(i.sets)));

  async function finish() {
    closeMenu();
    const [left, name] = [id, loaded?.workout.name || 'session'];
    await edit(left, () => finishWorkout(left));
    go(listPath);
    showToast({ text: `Finished ${name}`, action: { label: 'Undo', run: () => unfinishWorkout(left) } });
  }

  // Finished too soon: for half an hour it can be gone on with
  const resumable = $derived(!!loaded && canResume(loaded.workout, now));

  async function resume() {
    closeMenu();
    await edit(id, () => resumeWorkout(id));
  }

  // The times under the name. One that can't be says why, and stays as it was
  async function changeTime(set: typeof setStart, time: string) {
    const refused = await edit(id, () => set(id, time));
    if (refused) showToast({ text: refused });
  }

  // Rest: time since the last set ticked in the session, while it's going
  const lastTick = $derived.by(() => {
    if (!loaded) return null;
    let at = '';
    for (const { sets } of loaded.items) for (const s of sets) if (s.done && s.doneAt && s.doneAt > at) at = s.doneAt;
    return at ? Date.parse(at) : null;
  });
  const rest = $derived(loaded && lastTick !== null && workoutState(loaded.workout, now) === 'going' ? now - lastTick : null);

  // How far through: one segment an exercise, filled by its sets done
  const progress = $derived(loaded && live ? loaded.items.map((i) => (i.sets.length ? i.sets.filter((s) => s.done).length / i.sets.length : 0)) : []);

  // The session's note shows once it has something, or once Add note is picked
  let noting = $state(false);
  const showNote = $derived(noting || !!loaded?.workout.notes);

  // The ⋮ menu. Undo can't bring a whole session back, as the screen goes with it, so Delete
  // asks on the first press. So does Update: undo covers this session, not the workout
  let menuOpen = $state(false);
  let confirming = $state<'delete' | 'archive' | 'update' | null>(null);
  let menu = $state<HTMLElement>();

  function onwindowclick(e: MouseEvent) {
    if (menuOpen && menu && !e.composedPath().includes(menu)) closeMenu();
  }

  function onkeydown(e: KeyboardEvent) {
    if (menuOpen && e.key === 'Escape') closeMenu();
  }

  function closeMenu() {
    menuOpen = false;
    confirming = null;
  }

  async function addNote() {
    closeMenu();
    noting = true;
    await tick();
    document.querySelector<HTMLTextAreaElement>('.notes textarea')?.focus();
  }

  async function saveAsWorkout() {
    closeMenu();
    await saveAsSaved(id);
    showToast({ text: `Saved as a workout` });
  }

  async function updateSource() {
    if (confirming !== 'update') return void (confirming = 'update');
    closeMenu();
    if (!source) return;
    await updateSavedFrom(id, source);
    showToast({ text: `Updated ${sourceName}` });
  }

  const blockQuestion = $derived(usedIn.length ? ` ${usedIn.map((b) => b.name).join(', ')} will rest on its days` : '');

  async function remove() {
    if (confirming !== 'delete') return void (confirming = 'delete');
    closeMenu();
    if (saved) {
      await deleteSaved(id);
      return go(planPath());
    }
    await deleteWorkout(id);
    go(listPath);
  }

  async function archive() {
    if (usedIn.length && confirming !== 'archive') return void (confirming = 'archive');
    closeMenu();
    // Kept apart: once the screen goes, its id goes with it
    const [savedId, name] = [id, loaded?.workout.name || 'workout'];
    const blocks = await archiveSaved(savedId, true);
    go(planPath());
    showToast({ text: `Archived ${name}`, action: { label: 'Undo', run: () => archiveSaved(savedId, false, new Date(), blocks) } });
  }

  // A session with exercises named: it can be kept as a workout, or update the one it came from
  const named = $derived(!!loaded?.items.some((i) => i.item.nameAsTyped));
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<main>
  {#if loaded === null}
    <p class="gone">{router.route.screen === 'saved' ? 'This workout is' : 'This session is'} not on this device.</p>
  {:else if loaded}
    {@const { workout, items } = loaded}
    {@const state = workoutState(workout, now)}
    <!-- The name, with the time or Done at its right and the ⋮ menu. Under it its day - or for a
         workout, the blocks that repeat it - and how far through -->
    <header class="head">
      <TextField
        wrap
        class="workout-name"
        label={saved ? 'Workout name' : 'Session name'}
        placeholder={saved ? 'Workout name' : 'Session name'}
        value={workout.name}
        save={(name) => edit(id, () => updateWorkout(id, { name }), `workouts:${id}:name`)}
      />
      {#if saved}
        <a class="primary small" href={planPath()}>Done</a>
      {:else if state === 'planned' || state === 'missed'}
        <!-- Planned and not started: says so in place of the timer. Its first change on its day
             starts it (see markActivity) -->
        <p class="timer planned" aria-label="Session time">{state === 'planned' ? 'Planned' : 'Missed'}</p>
      {:else if workoutLength(workout, now) === null}
        <!-- Ended with no length recorded, as an imported session: says so in place of 0:00 -->
        <p class="timer no-length" aria-label="Session time">Ended</p>
      {:else}
        <p
          class="timer {state}"
          aria-label="Session time"
          title={state === 'going' ? undefined : state === 'paused' ? 'Paused: no change for 10 minutes' : 'Ended'}
        >
          {#if state === 'going'}<span class="live-dot" aria-hidden="true"></span>{/if}{formatElapsed(workoutLength(workout, now) ?? 0)}
        </p>
      {/if}
      <div class="more" bind:this={menu}>
        <button
          class="icon-button"
          aria-label={saved ? 'More for workout' : 'More for session'}
          title="More"
          aria-expanded={menuOpen}
          onclick={() => (menuOpen ? closeMenu() : (menuOpen = true))}><Icon svg={ui.more} size={18} /></button
        >
        {#if menuOpen}
          <div class="menu-panel" role="menu" aria-label={saved ? 'More for workout' : 'More for session'}>
            {#if finishable}
              <button class="menu-item" role="menuitem" onclick={finish}><span class="icon"><Icon svg={ui.check} size={16} /></span>Finish session</button>
            {/if}
            {#if resumable}
              <button class="menu-item" role="menuitem" onclick={resume}><span class="icon"><Icon svg={ui.play} size={16} /></span>Resume session</button>
            {/if}
            {#if !saved && !showNote}
              <button class="menu-item" role="menuitem" onclick={addNote}><span class="icon"><Icon svg={ui.note} size={16} /></span>Add note</button>
            {/if}
            {#if !saved && named}
              {#if sourceName}
                <button class="menu-item" role="menuitem" onclick={updateSource}
                  ><span class="icon"><Icon svg={ui.save} size={16} /></span>{confirming === 'update' ? `Replace ${sourceName} with this session?` : `Update ${sourceName}`}</button
                >
              {:else if !source}
                <button class="menu-item" role="menuitem" onclick={saveAsWorkout}><span class="icon"><Icon svg={ui.save} size={16} /></span>Save as workout</button>
              {/if}
            {/if}
            {#if saved}
              <button class="menu-item" class:warn={confirming === 'archive'} role="menuitem" onclick={archive}
                ><span class="icon"><Icon svg={ui.archive} size={16} /></span>{confirming === 'archive' ? `Archive?${blockQuestion}` : 'Archive workout'}</button
              >
            {/if}
            <button class="menu-item danger" role="menuitem" onclick={remove}
              ><span class="icon"><Icon svg={ui.trash} size={16} /></span>{confirming === 'delete'
                ? saved
                  ? blockQuestion
                    ? `Delete?${blockQuestion}`
                    : 'Delete this workout?'
                  : 'Delete this session?'
                : saved
                  ? 'Delete workout'
                  : 'Delete session'}</button
            >
          </div>
        {/if}
      </div>
      <p class="sub">
        {#if saved}
          Workout{usedLine ? ` · ${usedLine}` : ''}
        {:else}
          {formatDate(workout.date)}{#if state !== 'planned' && state !== 'missed'}{@const length = workoutLength(workout, now)}{' · '}<TimeChip
              label="Start time"
              empty="Add start time"
              value={workout.time ?? ''}
              onpick={(time) => changeTime(setStart, time)}
            />{#if state === 'ended' && (workout.time || length !== null)}{' – '}<TimeChip
                label="End time"
                empty="Add end time"
                value={length === null ? '' : localTime(new Date(workout.lastActivityAt))}
                onpick={(time) => changeTime(setEnd, time)}
              />{/if}{/if}
        {/if}
      </p>
    </header>

    {#if progress.length > 1}
      <div class="progress" role="img" aria-label="{progress.filter((p) => p === 1).length} of {progress.length} exercises done">
        {#each progress as done, i (i)}
          <span style:--part="{done * 100}%"></span>
        {/each}
      </div>
    {/if}

    {#if !saved && showNote}
      <div class="notes">
        <TextField
          multiline
          label="Session note"
          placeholder="Session note"
          value={workout.notes}
          save={(notes) => edit(id, () => updateWorkout(id, { notes }), `workouts:${id}:notes`)}
        />
      </div>
    {/if}

    <!-- An exercise is dragged from anywhere on its card but its sets, which drag on their own.
         It lifts off at once, as the cards fold so each is one row -->
    <ul
      class="items"
      aria-label="Exercises"
      use:sortable={{
        handle: '.card',
        skip: '.sets',
        move: (moved, before) => edit(id, () => moveItem(moved, before)),
        lift: async () => {
          exerciseDrag.folding = true;
          await tick();
        },
        liftMs: FOLD_MS + 40, // and the folded parts gone
        copyWithout: '.body',
        drop: () => (exerciseDrag.folding = false),
      }}
    >
      {#each items as { item, sets } (item.id)}
        <ExerciseCard {item} {sets} plan={saved} open={!live || item.id === openId} rest={item.id === openId ? rest : null} onopen={() => pick(item.id)} />
      {/each}
    </ul>

    {#if finishable && allDone}
      <button class="primary finish" onclick={finish}><Icon svg={ui.check} size={16} />Finish workout</button>
    {:else if resumable}
      <button class="secondary finish" onclick={resume}><Icon svg={ui.play} size={14} />Resume workout</button>
    {/if}

    <AddExercise workoutId={id} onadd={(itemId) => (picked = { id: itemId, wasDone: false })} />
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

  /* The name and the time on one line, the ⋮ at the end. Its day under it */
  .head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0 10px;
    padding: 0 4px 14px;
  }

  .head :global(.workout-name) {
    padding: 0;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1.45rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 30px;
  }

  .head p {
    margin: 0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .sub {
    grid-column: 1 / -1;
    color: var(--muted);
  }

  .timer {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-weight: 600;
  }

  .timer.going {
    color: var(--done-ink);
  }

  .live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--done);
  }

  /* Standing still: fainter, so it doesn't look stuck while ticking */
  .timer.paused {
    color: var(--icon-quiet);
  }

  .timer.planned,
  .timer.no-length {
    font-weight: 500;
  }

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

  /* A long question - the blocks a workout is in - wraps inside the page */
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

  /* A segment an exercise, filled in the done green as its sets are */
  .progress {
    display: flex;
    gap: 4px;
    margin: -4px 4px 16px;
  }

  .progress span {
    flex: 1;
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(90deg, var(--done) var(--part), var(--hairline-strong) var(--part));
  }

  .notes {
    margin: -4px 4px 14px;
  }

  /* Across the page under the exercises. Every set done: the one thing left to press. Just
     finished: the way back in */
  .finish {
    width: 100%;
    margin-top: 14px;
  }

  .items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
