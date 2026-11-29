<script lang="ts">
  import Status from './Status.svelte';
  import SyncNowButton from './SyncNowButton.svelte';
  import { connectWebDav, disconnect, reconnectWebDav, sync } from '$lib/sync/sync.svelte';

  // The WebDAV tab of the sync menu
  let { showError, ontry }: { showError: boolean; ontry: () => void } = $props();

  // The connect form: shown on request, as most people will want Drive
  let formOpen = $state(false);
  let fields = $state({ url: '', username: '', password: '' });
  let checking = $state(false); // trying the address and sign-in before saving them

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    ontry();
    checking = true;
    if (sync.service === 'webdav' && sync.needsSignIn) await reconnectWebDav(fields.password);
    else await connectWebDav(fields.url, fields.username, fields.password);
    checking = false;
    if (!sync.error) {
      fields = { url: '', username: '', password: '' };
      formOpen = false;
    }
  }

  // Connected: the form is done with, even before the first sync ends
  $effect(() => {
    if (sync.service !== 'webdav') return;
    fields = { url: '', username: '', password: '' };
    formOpen = false;
  });
</script>

{#if sync.service === 'webdav'}
  <Status />
  {#if sync.needsSignIn}
    <form onsubmit={submit}>
      <label>
        Password
        <input class="field-input" type="password" autocomplete="current-password" required bind:value={fields.password} />
      </label>
      <div class="actions">
        <button class="action" type="submit" disabled={checking}>Sign in again</button>
        <button class="text-button" type="button" onclick={disconnect}>Disconnect</button>
      </div>
    </form>
  {:else}
    <div class="actions">
      <SyncNowButton />
      <button class="text-button" onclick={disconnect}>Disconnect</button>
    </div>
  {/if}
{:else if sync.service === 'drive'}
  <p>Disconnect Google Drive to sync with WebDAV.</p>
{:else if formOpen}
  <form onsubmit={submit}>
    <label>
      Folder address
      <input class="field-input" type="url" autocomplete="url" placeholder="https://" required bind:value={fields.url} />
    </label>
    <label>
      Username
      <input class="field-input" autocomplete="username" autocapitalize="none" spellcheck="false" required bind:value={fields.username} />
    </label>
    <label>
      Password
      <input class="field-input" type="password" autocomplete="current-password" required bind:value={fields.password} />
    </label>
    <p>
      The app keeps your workouts in a <span class="nowrap">simple-gains</span> folder at this address. The server must allow this
      app (CORS).
    </p>
    <div class="actions">
      <button class="action" type="submit" disabled={checking}>{checking ? 'Connecting…' : 'Connect'}</button>
      <button
        class="text-button"
        type="button"
        onclick={() => {
          formOpen = false;
          sync.error = '';
        }}>Cancel</button
      >
    </div>
  </form>
{:else}
  <p>Sync your workouts with your own server through WebDAV.</p>
  <div class="actions">
    <button class="action" onclick={() => (formOpen = true)}>Connect WebDAV</button>
  </div>
{/if}
{#if showError}
  <p class="error">{sync.error}</p>
{/if}
