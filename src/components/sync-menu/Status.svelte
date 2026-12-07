<script lang="ts">
  import { sync } from '$lib/sync/sync.svelte';

  // The connected account, with a dot: green while all is well, red when it needs a sign-in or
  // failed. Under it, how syncing goes
  const attention = $derived(sync.needsSignIn || Boolean(sync.error));

  function ago(iso: string): string {
    const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} h ago`;
    return new Date(iso).toLocaleDateString();
  }
</script>

<!-- A pale card: a tick and how syncing goes, the account under it. Red-tinted when it needs a look -->
<div class="status" class:attention>
  <span class="mark" aria-hidden="true">{attention ? '!' : '✓'}</span>
  <span class="words">
    {#if sync.needsSignIn && sync.service === 'webdav'}
      <span class="state">The server did not accept the saved password. Enter the password again to continue to sync.</span>
    {:else if sync.needsSignIn}
      <span class="state">Google signed out this device. Sign in again to continue to sync.</span>
    {:else if sync.syncing || sync.changesWaiting}
      <span class="state">Syncing…</span>
    {:else if sync.lastSyncedAt}
      <span class="state">Synced <span class="ago">{ago(sync.lastSyncedAt)}</span></span>
    {/if}
    <span class="account">{sync.account}</span>
  </span>
</div>

<style>
  .status {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
    padding: 12px;
    border-radius: 12px;
    background: var(--fill-complete);
  }

  .status.attention {
    background: color-mix(in srgb, var(--danger) 10%, var(--surface));
  }

  .mark {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--done);
    color: var(--on-done);
    font-weight: 700;
  }

  .attention .mark {
    background: var(--danger);
    color: #ffffff;
  }

  .words {
    display: grid;
    min-width: 0;
  }

  .state {
    color: var(--text);
    font-weight: 600;
  }

  .ago {
    font-weight: 400;
  }

  .account {
    overflow-wrap: anywhere;
    font-size: 0.8rem;
  }
</style>
