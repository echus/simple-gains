<script lang="ts">
  import Icon from './Icon.svelte';
  import SyncSection from './sync-menu/SyncSection.svelte';
  import { loadGoogle } from '$lib/sync/google-auth';
  import { sync } from '$lib/sync/sync.svelte';
  import * as ui from '$lib/ui/icons';

  // The sync and backup menu, as in Dumb Tasks: a button in the header that shows how sync is
  // going, and a panel to set it up (sync-menu/). The rest of the options are in AppMenu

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
  <button class="icon-button" class:syncing={sync.syncing} class:attention aria-label={label} title={label} aria-expanded={open} onclick={() => (open = !open)}>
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
  /* As the Options button */
  .icon-button {
    position: relative;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: none;
    border-radius: var(--radius); /* for the focus tint */
    background: none;
    color: var(--ink-faded);
    cursor: pointer;
  }

  .icon-button:hover,
  .icon-button[aria-expanded='true'] {
    color: var(--accent);
  }

  .icon-button.syncing :global(svg) {
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .icon-button.syncing :global(svg) {
      animation: none;
    }
  }

  /* Signed out or failing: a small red dot on the icon */
  .icon-button.attention::after {
    content: '';
    position: absolute;
    top: 8px;
    right: 7px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--danger);
  }

  /* The panel's own look is in app.css (.menu-panel), shared with Options */
  .panel {
    width: min(320px, calc(100vw - 2 * var(--gutter, 10px)));
    padding: 4px 14px 14px;
    color: var(--muted);
    font-size: 0.9rem;
  }

  /* A small heading, as Options */
  h2 {
    margin: 0;
    padding: 8px 0 10px;
    color: var(--muted);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.85rem;
    font-weight: 500;
  }

  .panel :global(p) {
    margin: 0 0 10px;
  }

  .panel :global(label) {
    display: grid;
    gap: 4px;
    margin-bottom: 10px;
    font-size: 0.8rem;
  }

  /* As the fields on the Blocks screen. 16px, so phones don't zoom in on focus */
  .panel :global(input) {
    min-width: 0;
    height: 38px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    background: var(--fill-quiet);
    color: var(--text);
    font: inherit;
    font-size: 16px;
  }

  .panel :global(input:focus) {
    outline: none;
    box-shadow: inset 0 0 0 1.5px var(--border-strong);
  }

  .panel :global(.actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
  }

  /* A second choice: underlined words, as Cancel on the import screen */
  .panel :global(.quiet) {
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    font-size: 0.85rem;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .panel :global(.quiet:hover) {
    color: var(--text);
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
