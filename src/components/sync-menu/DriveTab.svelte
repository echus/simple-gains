<script lang="ts">
  import Status from './Status.svelte';
  import SyncNowButton from './SyncNowButton.svelte';
  import { connectDrive, disconnect, reconnectDrive, sync } from '$lib/sync/sync.svelte';

  // The Google Drive tab of the sync menu
  let { showError, ontry }: { showError: boolean; ontry: () => void } = $props();
</script>

{#if sync.service === 'drive'}
  <Status />
  <div class="actions">
    {#if sync.needsSignIn}
      <button class="action" onclick={reconnectDrive}>Sign in again</button>
    {:else}
      <SyncNowButton />
    {/if}
    <button class="text-button" onclick={disconnect}>Disconnect</button>
  </div>
{:else if sync.service === 'webdav'}
  <p>Disconnect WebDAV to sync with Google Drive.</p>
{:else}
  <p>Sync your workouts with Google Drive to have them on all your devices.</p>
  <div class="actions">
    <button
      class="action"
      onclick={() => {
        ontry();
        connectDrive();
      }}>Connect Google Drive</button
    >
  </div>
{/if}
{#if showError}
  <p class="error">{sync.error}</p>
{/if}
