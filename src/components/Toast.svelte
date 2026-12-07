<script lang="ts">
  import { fly } from 'svelte/transition';
  import { toast } from '$lib/ui/toast.svelte';

  // The toast (toast.svelte.ts): white, over the foot of the page, for a few seconds
  const SHOWN_MS = 5_000;

  $effect(() => {
    const id = toast.current?.id;
    if (!id) return;
    const timer = setTimeout(() => {
      if (toast.current?.id === id) toast.current = null;
    }, SHOWN_MS);
    return () => clearTimeout(timer);
  });
</script>

{#if toast.current}
  {@const { text, action, id } = toast.current}
  {#key id}
    <div class="toast" role="status" transition:fly={{ y: 16, duration: 150 }}>
      <span>{text}</span>
      {#if action}
        <button
          onclick={() => {
            const { run } = action; // before the toast goes, and its values with it
            toast.current = null;
            run();
          }}>{action.label}</button
        >
      {/if}
    </div>
  {/key}
{/if}

<style>
  .toast {
    position: fixed;
    right: 16px;
    bottom: calc(76px + env(safe-area-inset-bottom));
    left: 16px;
    z-index: 6;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    max-width: 528px;
    min-height: 52px;
    margin: 0 auto;
    padding: 0 8px 0 18px;
    border-radius: 14px;
    background: var(--surface);
    box-shadow:
      inset 0 0 0 1px var(--glow-ring),
      var(--shadow-float);
  }

  button {
    min-height: 40px;
    padding: 0 14px;
    border: none;
    border-radius: 10px;
    background: none;
    color: var(--done-ink);
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    background: var(--tint-focus);
  }
</style>
