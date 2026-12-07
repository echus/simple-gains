<script lang="ts">
  import Icon from './Icon.svelte';
  import SyncSection from './sync-menu/SyncSection.svelte';
  import { loadGoogle } from '$lib/sync/google-auth';
  import { sync } from '$lib/sync/sync.svelte';
  import * as ui from '$lib/ui/icons';

  // The sync and backup menu: a button in the header that shows how sync is going, and a
  // popover to set it up (sync-menu/). The rest of the settings are on their own page

  let menu = $state<HTMLElement>();
  let open = $state(false);

  const connected = $derived(sync.service !== null);
  const service = $derived(sync.service === 'webdav' ? 'WebDAV' : 'Google Drive');
  const attention = $derived(connected && (sync.needsSignIn || Boolean(sync.error)));
  const label = $derived(!connected ? 'Sync and backup' : attention ? 'Sync needs attention' : `Synced with ${service}`);

  // Google's script has to be loaded before the click that opens its popup
  $effect(() => {
    if (open && sync.driveAvailable && sync.service !== 'webdav') loadGoogle().catch(() => {});
  });

  function onwindowclick(e: MouseEvent) {
    // The path as clicked: a button that swaps itself out (Connect WebDAV) has left the menu by now
    if (open && menu && !e.composedPath().includes(menu)) open = false;
  }

  function onkeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') open = false;
  }
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<div bind:this={menu}>
  <button class="header-button" class:syncing={sync.syncing} class:on={connected && !attention} class:attention aria-label={label} title={label} aria-expanded={open} onclick={() => (open = !open)}>
    <Icon svg={ui.sync} size={18} />
  </button>

  {#if open}
    <div class="panel menu-panel" role="dialog" aria-labelledby="sync-title">
      <h2 id="sync-title">Sync and backup</h2>
      <SyncSection />
    </div>
  {/if}
</div>

<style>
  /* The header button (app.css), turning while it syncs */
  .header-button {
    position: relative;
  }

  .header-button.syncing :global(svg) {
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .header-button.syncing :global(svg) {
      animation: none;
    }
  }

  /* How sync is going, a dot on the button: green synced, red when it needs a look, none off */
  .header-button.on::after,
  .header-button.attention::after {
    content: '';
    position: absolute;
    top: 10px;
    right: 9px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--done);
    box-shadow: 0 0 0 2px var(--bg);
  }

  .header-button.attention::after {
    background: var(--danger);
  }

  /* A popover under its button, as the menus are (app.css .menu-panel) */
  .panel {
    width: min(320px, calc(100vw - 2 * var(--gutter, 10px)));
    padding: 14px;
    color: var(--muted);
    font-size: 0.9rem;
  }

  h2 {
    margin: 0 2px 12px;
    color: var(--text);
    font-size: 0.95rem;
    font-weight: 600;
  }

  .panel :global(p) {
    margin: 0 0 12px;
  }

  .panel :global(label) {
    display: grid;
    gap: 4px;
    margin-bottom: 10px;
    font-size: 0.8rem;
  }

  /* The buttons side by side, the same width: the main one mint, a way out outlined */
  .panel :global(.actions) {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 8px;
  }

  .panel :global(.actions > .action),
  .panel :global(.actions > .text-button) {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    font-size: 0.95rem;
    text-decoration: none;
  }

  .panel :global(.actions > .action) {
    border: none;
    background: var(--action);
    box-shadow: none;
    color: var(--on-action);
    font-weight: 600;
  }

  .panel :global(.actions > .text-button) {
    border: 1px solid var(--hairline-strong);
    color: var(--muted);
    font-weight: 500;
  }

  .panel :global(.error),
  .panel :global(.result) {
    margin: 10px 0 0;
  }

  .panel :global(.error) {
    color: var(--danger);
  }

  .panel :global(.nowrap) {
    white-space: nowrap;
  }
</style>
