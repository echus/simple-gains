<script lang="ts">
  import Icon from '../Icon.svelte';
  import DriveTab from './DriveTab.svelte';
  import ManualTab from './ManualTab.svelte';
  import WebDavTab from './WebDavTab.svelte';
  import { sync } from '$lib/sync/sync.svelte';
  import * as ui from '$lib/ui/icons';

  // The ways to keep workouts safe: a tab for each, as only one sync service can be on at a
  // time. It opens on the connected service, else on Drive where there is Drive

  type Option = 'drive' | 'webdav' | 'manual';

  const OPTIONS: { id: Option; label: string; title: string; icon: string }[] = [
    ...(sync.driveAvailable ? [{ id: 'drive' as const, label: 'Drive', title: 'Google Drive', icon: ui.googleDrive }] : []),
    { id: 'webdav', label: 'WebDAV', title: 'WebDAV', icon: ui.server },
    { id: 'manual', label: 'Backup', title: 'Save and restore a backup file', icon: ui.file },
  ];

  let picked = $state<Option | null>(null);
  const shown = $derived<Option>(picked ?? sync.service ?? OPTIONS[0].id);

  // The service last tried, so a failed connect shows its error in that service's tab
  let tried = $state<'drive' | 'webdav' | null>(null);
  const errorIn = $derived(sync.error ? (sync.service ?? tried) : null);
</script>

{#if sync.ready}
  <div class="switch services" role="tablist" aria-label="Sync with">
    {#each OPTIONS as option (option.id)}
      <button role="tab" aria-selected={shown === option.id} aria-controls="sync-option" title={option.title} onclick={() => (picked = option.id)}
        ><Icon svg={option.icon} size={13} />{option.label}</button
      >
    {/each}
  </div>
  <div id="sync-option" role="tabpanel">
    {#if shown === 'drive'}
      <DriveTab showError={errorIn === 'drive'} ontry={() => (tried = 'drive')} />
    {:else if shown === 'webdav'}
      <WebDavTab showError={errorIn === 'webdav'} ontry={() => (tried = 'webdav')} />
    {:else}
      <ManualTab />
    {/if}
  </div>
{/if}

<style>
  .services {
    margin-bottom: 12px;
  }
</style>
