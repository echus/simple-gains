<script lang="ts">
  import Icon from './Icon.svelte';
  import { install, promptInstall, STEPS } from '$lib/ui/install.svelte';
  import * as ui from '$lib/ui/icons';

  // Install the app, so it opens like any other app, offline too: a card on Settings, shown
  // until it runs installed. The browser's own prompt where it has one, else what to do
  // in that browser. A browser tab on a device that already has the app says so
</script>

{#if install.way || install.installed}
  <div class="install card">
    {#if install.way === 'prompt'}
      <button class="row" onclick={promptInstall}><span class="icon"><Icon svg={ui.install} size={16} /></span>Install app</button>
      <p class="hint">Opens like any other app, offline too.</p>
    {:else}
      <h2 class="row"><span class="icon"><Icon svg={ui.install} size={16} /></span>Install app</h2>
      <p class="hint">{install.installed ? 'Already installed on this device.' : STEPS[install.way!]}</p>
    {/if}
  </div>
{/if}

<style>
  .install {
    display: grid;
    gap: 2px;
    padding: 6px 0 10px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    margin: 0;
    padding: 0 16px;
    border: none;
    background: none;
    color: var(--text);
    font-family: var(--font-body);
    font-size: 1rem;
    font-weight: 400;
    text-align: left;
  }

  button.row {
    cursor: pointer;
  }

  button.row:hover {
    background: var(--tint-focus);
  }

  .icon {
    display: inline-grid;
    color: var(--muted);
  }

  /* Past the icon (16px) and its gap, in line with the words */
  .hint {
    margin: 0;
    padding: 0 16px 0 42px;
    color: var(--muted);
    font-size: 0.875rem;
  }
</style>
