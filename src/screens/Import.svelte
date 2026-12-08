<script lang="ts">
  import { commitImport, previewImport, type Outcome, type Picks } from '$lib/csv/commit';
  import { pending } from '$lib/csv/pending.svelte';
  import { go, listPath } from '$lib/ui/routes.svelte';
  import { plural } from '$lib/ui/words';
  import { removeSamples } from '$lib/workouts/samples';

  // A CSV file's workouts, before they're written: the names to answer (only those that may be
  // an exercise already logged), the rows skipped, and what Import will add. Nothing is written
  // before Import, and it writes all or nothing (see csv/commit.ts)

  const file = $derived(pending.value);
  const plan = $derived(file && 'plan' in file ? file.plan : null);
  const asked = $derived(plan ? plan.names.filter((n) => n.plan.kind === 'ask') : []);

  // The answers, by name: an exercise id, or 'own' - its own until picked
  let picks = $state<Picks>(new Map());
  const pickOf = (key: string) => picks.get(key) ?? 'own';
  function pick(key: string, value: string) {
    picks = new Map(picks).set(key, value);
  }

  // What Import would do with the answers as they are
  let preview = $state.raw<Outcome | null>(null);
  $effect(() => {
    if (!plan) return;
    let current = true;
    previewImport(plan, picks).then((o) => current && (preview = o));
    return () => (current = false);
  });

  let done = $state.raw<Outcome | null>(null);
  let failed = $state<string | null>(null);
  let importing = $state(false);

  async function importAll() {
    if (!plan) return;
    importing = true;
    failed = null;
    try {
      done = await commitImport(plan, picks);
      await removeSamples(); // the user's own workouts are here now
      pending.value = null;
    } catch (e) {
      failed = (e as Error).message || 'Something went wrong.';
    } finally {
      importing = false;
    }
  }

  function leave() {
    pending.value = null;
    go(listPath);
  }

  // "42 sets across 6 workouts, 3 templates and 1 block" - only the parts the file adds to
  const summary = (o: Outcome) => {
    const workouts = o.workoutsAdded + o.workoutsJoined;
    const parts = [
      ...(o.setsAdded || !(o.templatesAdded || o.blocksAdded) ? [`${plural(o.setsAdded, 'set')} across ${plural(workouts, 'session')}`] : []),
      ...(o.templatesAdded ? [plural(o.templatesAdded, 'workout')] : []),
      ...(o.blocksAdded ? [plural(o.blocksAdded, 'block')] : []),
    ];
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  };

  const adds = (o: Outcome) => o.setsAdded + o.templatesAdded + o.blocksAdded + o.lengthsAdded > 0;

  /** Templates and blocks of the same name already here, left as they are. */
  const kept = (o: Outcome) =>
    [...(o.templatesExisting ? [plural(o.templatesExisting, 'workout')] : []), ...(o.blocksExisting ? [plural(o.blocksExisting, 'block')] : [])].join(' and ');
</script>

<main>
  <h2>Import</h2>

  {#if done}
    <section class="card panel">
      <p class="lead">Imported {summary(done)}.</p>
      {#if done.lengthsAdded}<p class="note">Added the length of {plural(done.lengthsAdded, 'session')} already here.</p>{/if}
      {#if done.duplicates}<p class="note">{plural(done.duplicates, 'set')} already here, left out.</p>{/if}
      {#if kept(done)}<p class="note">{kept(done)} with the same name already here, left as they are.</p>{/if}
      <button class="action" onclick={() => go(listPath)}>Back to Today</button>
    </section>
  {:else if !file}
    <section class="card panel">
      <p>No file to import. Pick one in Settings → Import CSV.</p>
      <button class="action" onclick={() => go(listPath)}>Back to Today</button>
    </section>
  {:else if !plan && 'parsed' in file}
    <section class="card panel">
      <p class="file">{file.fileName}</p>
      <p class="lead">{file.parsed.message}</p>
      <p class="note">A file needs date, exercise, weight and reps columns.</p>
      <button class="action" onclick={leave}>Back to Today</button>
    </section>
  {:else if plan}
    <p class="file">{file.fileName}</p>

    {#if asked.length}
      <!-- Only names that may be an exercise already logged. Its own until answered -->
      <section class="card panel" aria-label="Names to check">
        <p class="lead">
          {asked.length === 1
            ? 'This name could be an exercise you’ve already logged. Pick it, or keep it as its own.'
            : 'These names could be exercises you’ve already logged. Pick one for each, or keep it as its own.'}
        </p>
        {#each asked as entry (entry.key)}
          {@const options = entry.plan.kind === 'ask' ? entry.plan.options : []}
          <div class="ask" role="group" aria-label="Which exercise is {entry.name}?">
            <p>
              <strong>“{entry.name}”</strong> <span class="rows">{plural(entry.rows, 'set')}</span>
            </p>
            <div class="answers">
              {#each options as option (option.id)}
                <button
                  class="action answer"
                  aria-pressed={pickOf(entry.key) === option.id}
                  onclick={() => pick(entry.key, option.id)}>{option.displayName}</button
                >
              {/each}
              <button class="action answer" aria-pressed={pickOf(entry.key) === 'own'} onclick={() => pick(entry.key, 'own')}
                >Its own exercise</button
              >
            </div>
          </div>
        {/each}
      </section>
    {/if}

    <section class="card panel" aria-label="Summary">
      {#if preview}
        <p class="lead">{summary(preview)}</p>
        {#if preview.workoutsJoined}
          <p class="note">{plural(preview.workoutsJoined, 'session')} already here - the new sets join {preview.workoutsJoined === 1 ? 'it' : 'them'}.</p>
        {/if}
        {#if preview.lengthsAdded}<p class="note">Adds the length of {plural(preview.lengthsAdded, 'session')} already here.</p>{/if}
        {#if preview.duplicates}<p class="note">{plural(preview.duplicates, 'set')} already here, left out.</p>{/if}
        {#if kept(preview)}<p class="note">{kept(preview)} with the same name already here, left as they are.</p>{/if}
      {:else}
        <p class="note">Reading…</p>
      {/if}
      {#if plan.errors.length}
        <details>
          <summary>{plural(plan.errors.length, 'row')} with errors, left out</summary>
          <ul class="errors">
            {#each plan.errors as e (e.line)}<li>Line {e.line}: {e.reason}</li>{/each}
          </ul>
        </details>
      {/if}
      {#if failed}<p class="failed" role="alert">Nothing was imported: {failed}</p>{/if}
      <div class="buttons">
        <button class="action primary" onclick={importAll} disabled={importing || !preview || !adds(preview)}>Import</button>
        <button class="text-button" onclick={leave}>Cancel</button>
      </div>
    </section>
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

  .file {
    margin: 0;
    padding: 0 2px;
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  /* A white panel, as an exercise on the workout screen */
  .panel {
    display: grid;
    gap: 8px;
    padding: 12px;
  }

  p {
    margin: 0;
  }

  .lead {
    font-weight: 500;
  }

  .note,
  .rows {
    color: var(--muted);
  }

  /* As the question on a workout's exercise */
  .ask {
    padding: 10px 12px 12px;
    border-radius: 10px;
    background: var(--fill-quiet);
  }

  .ask p {
    margin-bottom: 8px;
  }

  .ask strong {
    font-weight: 500;
  }

  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .answer {
    padding: 5px 12px;
    font-size: 0.8rem;
  }

  /* The pick: filled, as a switch's chosen side */
  .answer[aria-pressed='true'] {
    background: var(--text);
    color: var(--bg);
    box-shadow: none;
  }

  .errors {
    margin: 6px 0 0;
    padding-left: 18px;
    color: var(--muted);
  }

  summary {
    color: var(--muted);
    cursor: pointer;
  }

  .failed {
    color: var(--danger);
  }

  .buttons {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-top: 4px;
  }

  .primary {
    padding: 8px 20px;
  }

</style>
