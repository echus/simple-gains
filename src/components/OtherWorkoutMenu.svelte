<script lang="ts">
  import Icon from './Icon.svelte';
  import { planPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';

  // "Other workout": one quiet button under Today's main card. Its menu lists the workouts to
  // start instead - the block's others with their day - then All workouts, then Start empty
  interface Choice {
    id: string;
    name: string;
    meta: string; // its day in the block, or when it was last done
  }
  // label: "Start another workout" once today's session is done - there is no main card to be other than
  let { choices, pick, empty, label = 'Other workout' }: { choices: Choice[]; pick: (id: string) => void; empty: () => void; label?: string } = $props();

  let open = $state(false);
  let menu = $state<HTMLElement>();

  function onwindowclick(e: MouseEvent) {
    if (open && menu && !e.composedPath().includes(menu)) open = false;
  }

  function onkeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') open = false;
  }
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<div class="other" bind:this={menu}>
  <button class="secondary" aria-expanded={open} onclick={() => (open = !open)}>{label}<Icon svg={ui.caretDown} size={14} /></button>
  {#if open}
    <div class="menu-panel" role="menu" aria-label={label}>
      {#each choices as choice (choice.id)}
        <button
          class="menu-item"
          role="menuitem"
          onclick={() => {
            open = false;
            pick(choice.id);
          }}
          ><span class="tile start" aria-hidden="true"><Icon svg={ui.play} size={12} /></span><span class="name">{choice.name}</span><span class="meta">{choice.meta}</span></button
        >
      {/each}
      <a class="menu-item" role="menuitem" href={planPath()}
        ><span class="tile" aria-hidden="true"><Icon svg={ui.list} size={16} /></span><span class="name">All workouts</span><span class="meta" aria-hidden="true">›</span></a
      >
      <button
        class="menu-item"
        role="menuitem"
        onclick={() => {
          open = false;
          empty();
        }}><span class="tile" aria-hidden="true"><Icon svg={ui.plus} size={14} /></span><span class="name">Start empty</span></button
      >
    </div>
  {/if}
</div>

<style>
  .other {
    position: relative;
  }

  .secondary {
    width: 100%;
  }

  /* As wide as the button */
  .menu-panel {
    left: 0;
    display: grid;
  }

  .menu-item {
    min-height: 52px;
    gap: 12px;
    padding: 0 10px;
    font-weight: 500;
  }

  /* A small rounded tile with each choice's icon: mint for a workout to start */
  .tile {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--fill-quiet);
    color: var(--muted);
  }

  .tile.start {
    background: var(--fill-done);
    color: var(--done-ink);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .meta {
    color: var(--muted);
    font-size: 0.875rem;
    font-weight: 400;
  }
</style>
