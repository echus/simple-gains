<script lang="ts">
  import Icon from './Icon.svelte';
  import { install, promptInstall, STEPS } from '$lib/ui/install.svelte';
  import * as ui from '$lib/ui/icons';

  // Install the app, so it opens like any other app, offline too: a row of the Options menu,
  // shown until it runs installed. The browser's own prompt where it has one, else what to do
  // in that browser. A browser tab on a device that already has the app says so
</script>

{#if install.way || install.installed}
  <div class="install">
    {#if install.way === 'prompt'}
      <button class="row" onclick={promptInstall}><span class="icon"><Icon svg={ui.install} size={14} /></span>Install app</button>
      <p class="hint">Opens like any other app, offline too.</p>
    {:else}
      <h2 class="row"><span class="icon"><Icon svg={ui.install} size={14} /></span>Install app</h2>
      <p class="hint">{install.installed ? 'Already installed on this device.' : STEPS[install.way!]}</p>
    {/if}
  </div>
{/if}

<style>
  /* As the menu's other rows (AppMenu) */
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    margin: 0;
    padding: 6px 10px 2px;
    border: none;
    border-radius: calc(var(--radius-float) - 4px);
    background: none;
    color: var(--text);
    font-family: var(--font-body);
    font-size: 0.9rem;
    font-weight: 400;
    text-align: left;
    white-space: nowrap;
  }

  button.row {
    padding-bottom: 6px;
    cursor: pointer;
  }

  button.row:hover {
    background: var(--tint-focus);
  }

  .icon {
    display: inline-grid;
    color: var(--muted);
  }

  /* Past the icon (14px) and its gap (8px), in line with the words */
  .hint {
    margin: 0;
    padding: 0 10px 6px 32px;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.45;
  }
</style>
