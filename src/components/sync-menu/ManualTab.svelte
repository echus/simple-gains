<script lang="ts">
  import { handOver } from '$lib/csv/export';
  import { backupFile, importData, parseDataFile } from '$lib/sync/data-file';

  // The backup tab of the sync menu: every workout to a file, or back from one, merged in as a
  // sync would - a restore never deletes what changed since the backup

  let fileInput = $state<HTMLInputElement>();
  let message = $state('');

  async function save() {
    message = '';
    await handOver(await backupFile());
  }

  async function restore() {
    const file = fileInput?.files?.[0];
    if (fileInput) fileInput.value = '';
    if (!file) return;
    try {
      const { added, changed } = await importData(parseDataFile(await file.text()));
      message = added + changed ? `Restored. ${added + changed} ${added + changed === 1 ? 'change' : 'changes'} taken in.` : 'Restored. Nothing was missing.';
    } catch (e) {
      message = (e as Error).message;
    }
  }
</script>

<p>Save every workout to a file, or restore them from one.</p>
<div class="actions">
  <button class="action" onclick={save}>Save backup</button>
  <button class="action" onclick={() => fileInput?.click()}>Restore</button>
</div>
<input type="file" accept=".json,application/json" hidden bind:this={fileInput} onchange={restore} aria-label="Backup file to restore" />
{#if message}
  <p class="result" role="status">{message}</p>
{/if}
