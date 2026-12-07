<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import InstallSection from '../components/InstallSection.svelte';
  import { setUnits, units } from '$lib/unit-setting.svelte';
  import { setTheme, themeChoice } from '$lib/ui/theme.svelte';
  import { exportCsv } from '$lib/csv/export';
  import { parseCsv } from '$lib/csv/parse';
  import { planImport } from '$lib/csv/plan';
  import { pending } from '$lib/csv/pending.svelte';
  import { deleteAllData } from '$lib/delete-all';
  import { sync } from '$lib/sync/sync.svelte';
  import { go, importPath, listPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';

  // The app's settings on a page of their own, from the gear in the header: units and theme,
  // the data in and out as CSV, and the links and version at the foot. Sync has its own button

  const VERSION = `version ${__COMMIT__}${import.meta.env.DEV ? ' (dev)' : ''}`;

  const THEMES = [
    { value: 'system', label: 'Auto' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ] as const;

  const UNIT_OPTIONS = [
    { value: 'kg', label: 'kg', name: 'Metric (kg)' },
    { value: 'lb', label: 'lb', name: 'Imperial (lb)' },
  ] as const;

  let exporting = $state(false);
  async function exportAll() {
    exporting = true;
    try {
      await exportCsv(units.value);
    } finally {
      exporting = false;
    }
  }

  let fileInput = $state<HTMLInputElement>();
  async function importFile(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = ''; // the same file can be picked again
    if (!file) return;
    const parsed = parseCsv(await file.text());
    pending.value = parsed.ok
      ? { fileName: file.name, plan: await planImport(parsed.workouts, parsed.errors, parsed.blocks), rows: parsed.rows }
      : { fileName: file.name, parsed };
    go(importPath);
  }

  // Starting again: two presses, the first asking. Leaving the button forgets it
  let confirming = $state(false);
  async function deleteAll() {
    if (!confirming) return void (confirming = true);
    await deleteAllData();
    go(listPath);
  }
</script>

<main>
  <h1 class="page-title">Settings</h1>

  <section aria-labelledby="display">
    <h2 class="group-label" id="display">Display</h2>
    <div class="card rows">
      <div class="row">
        <span>Units</span>
        <div class="switch" role="group" aria-label="Units">
          {#each UNIT_OPTIONS as option (option.value)}
            <button aria-label={option.name} aria-pressed={units.value === option.value} onclick={() => setUnits(option.value)}>{option.label}</button>
          {/each}
        </div>
      </div>
      <div class="row">
        <span>Theme</span>
        <div class="switch" role="group" aria-label="Theme">
          {#each THEMES as theme (theme.value)}
            <button aria-pressed={themeChoice() === theme.value} onclick={() => setTheme(theme.value)}>{theme.label}</button>
          {/each}
        </div>
      </div>
    </div>
  </section>

  <!-- Every session, workout and block out to a CSV file, or a file's in -->
  <section aria-labelledby="data">
    <h2 class="group-label" id="data">Data</h2>
    <div class="card rows">
      <button class="row action-row" onclick={exportAll} disabled={exporting}><Icon svg={ui.exportFile} size={16} />Export CSV</button>
      <button class="row action-row" onclick={() => fileInput?.click()}><Icon svg={ui.importFile} size={16} />Import CSV</button>
      <input bind:this={fileInput} class="file" type="file" accept=".csv,text/csv" aria-label="CSV file to import" onchange={importFile} />
      <div>
        <button class="row action-row delete" onclick={deleteAll} onblur={() => (confirming = false)}
          ><Icon svg={ui.trash} size={16} />{confirming ? 'Delete everything?' : 'Delete all data'}</button
        >
        {#if confirming}
          <p class="hint" role="status">
            All sessions, workouts and blocks{sync.service ? ', on your synced devices too' : ''}. Export a CSV first to keep a copy.
          </p>
        {/if}
      </div>
    </div>
  </section>

  <InstallSection />

  <!-- The rest, quiet at the foot -->
  <footer>
    <nav aria-label="About">
      <a href="mailto:contact@simplegains.app?subject=Simple%20Gains%20feedback">Feedback</a>
      <a href="/privacy">Privacy</a>
      <a href="https://ko-fi.com/echus" target="_blank" rel="noopener" title="Like this app? Donate on Ko-fi">Ko-fi</a>
    </nav>
    <p class="version">simple gains · {VERSION}</p>
  </footer>
</main>

<style>
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 4px 0 32px;
  }

  section {
    display: grid;
    gap: 8px;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 52px;
    padding: 0 16px;
  }

  .switch {
    flex: none;
  }

  /* A row that does something: the whole row is the button, its icon grey */
  .action-row {
    justify-content: flex-start;
    width: 100%;
    border: none;
    background: none;
    color: var(--text);
    font-size: 1rem;
    text-align: left;
    cursor: pointer;
  }

  .action-row :global(.glyph) {
    color: var(--muted);
  }

  .action-row:hover:not(:disabled) {
    background: var(--tint-focus);
  }

  .delete,
  .delete :global(.glyph) {
    color: var(--danger);
  }

  .hint {
    margin: 0;
    padding: 0 16px 14px;
    color: var(--muted);
    font-size: 0.875rem;
  }

  .file {
    display: none;
  }

  footer {
    display: grid;
    justify-items: center;
    gap: 6px;
    margin-top: auto;
    padding-top: 8px;
  }

  footer nav {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px 20px;
  }

  footer a {
    color: var(--muted);
    text-decoration: none;
  }

  footer a:hover {
    color: var(--text);
  }

  .version {
    margin: 0;
    color: var(--icon-quiet);
    font-size: 0.8rem;
  }
</style>
