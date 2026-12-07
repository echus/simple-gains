<script lang="ts">
  import { db } from '$lib/db';
  import type { Block } from '$lib/types';
  import { watch } from '$lib/ui/live';
  import { swipeActions } from '$lib/ui/gestures/swipe-actions';
  import { formatDate } from '$lib/workouts/dates';
  import { archiveBlock, archiveSaved, deleteBlock, deleteSaved } from '$lib/workouts/blocks';
  import { byLastDone, listSaved, type SavedSummary } from '$lib/workouts/saved';

  // The workouts and blocks put away: out of every list and picker, their sessions still in
  // history. Each comes back with Unarchive. A swipe left shows Delete

  let saved = $state.raw<SavedSummary[] | undefined>(undefined);
  $effect(() => watch(listSaved, (read) => (saved = read.filter((s) => s.workout.archived).sort(byLastDone))));
  let blocks = $state.raw<Block[]>([]);
  $effect(() => watch(() => db.blocks.toArray(), (read) => (blocks = read.filter((b) => b.archived))));
</script>

<main>
  <h1 class="page-title">Archived</h1>

  {#if saved}
    <section aria-labelledby="archived-workouts">
      <h2 class="group-label" id="archived-workouts">Workouts</h2>
      {#if saved.length}
        <ul class="card rows" aria-label="Archived workouts">
          {#each saved as s (s.workout.id)}
            {@const name = s.workout.name || 'Workout'}
            <li use:swipeActions={{ actions: [{ label: 'Delete', danger: true, run: () => deleteSaved(s.workout.id) }] }}>
              <div class="row">
                <span class="body"
                  ><span class="name">{name}</span><span class="meta">{s.lastDone ? `Last done ${formatDate(s.lastDone)}` : 'Not done'}</span></span
                >
                <button class="unarchive" aria-label="Unarchive {name}" onclick={() => archiveSaved(s.workout.id, false)}>Unarchive</button>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">No archived workouts.</p>
      {/if}
    </section>

    {#if blocks.length}
      <section aria-labelledby="archived-blocks">
        <h2 class="group-label" id="archived-blocks">Blocks</h2>
        <ul class="card rows" aria-label="Archived blocks">
          {#each blocks as b (b.id)}
            <li use:swipeActions={{ actions: [{ label: 'Delete', danger: true, run: () => deleteBlock(b.id) }] }}>
              <div class="row">
                <span class="body"><span class="name">{b.name}</span><span class="meta">{b.weeks} {b.weeks === 1 ? 'week' : 'weeks'}</span></span>
                <button class="unarchive" aria-label="Unarchive {b.name}" onclick={() => archiveBlock(b.id, false)}>Unarchive</button>
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</main>

<style>
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 4px 0 32px;
  }

  section {
    display: grid;
    gap: 8px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 60px;
    padding: 0 12px 0 16px;
    background: var(--surface);
  }

  .body {
    flex: 1;
    min-width: 0;
    display: grid;
  }

  .name {
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta {
    color: var(--muted);
    font-size: 0.875rem;
  }

  .unarchive {
    flex: none;
    min-height: 36px;
    padding: 0 14px;
    border: none;
    border-radius: 999px;
    background: var(--fill-quiet);
    color: var(--text);
    font-size: 0.9rem;
    font-weight: 500;
    cursor: pointer;
  }

  .empty {
    margin: 0;
    padding: 0 4px;
    color: var(--muted);
  }
</style>
