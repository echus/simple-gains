<script lang="ts">
  import Icon from './Icon.svelte';
  import InstallSection from './InstallSection.svelte';
  import { setUnits, units } from '$lib/unit-setting.svelte';
  import { effectiveTheme, setTheme } from '$lib/ui/theme.svelte';
  import { exportCsv } from '$lib/csv/export';
  import { parseCsv } from '$lib/csv/parse';
  import { planImport } from '$lib/csv/plan';
  import { pending } from '$lib/csv/pending.svelte';
  import { deleteAllData } from '$lib/delete-all';
  import { sync } from '$lib/sync/sync.svelte';
  import { go, importPath, listPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';

  // The app's options behind a button at the end of the header, as the menu in Dumb Tasks - the
  // theme and metric or imperial. Redo is on the keyboard only (see UndoButton).

  // stopped: the database can't be used, so units can't be saved
  let { stopped = false }: { stopped?: boolean } = $props();

  const VERSION = `version ${__COMMIT__}${import.meta.env.DEV ? ' (dev)' : ''}`;

  let menu = $state<HTMLElement>();
  let open = $state(false);

  // The theme switch shows the one in use: the system's until one is picked
  const THEMES = [
    { value: 'light', label: 'Light', icon: ui.sun },
    { value: 'dark', label: 'Dark', icon: ui.moon },
  ] as const;

  const UNIT_OPTIONS = [
    { value: 'kg', label: 'Metric' },
    { value: 'lb', label: 'Imperial' },
  ] as const;

  // Every workout as a CSV file, and one read back in through the import screen (csv/)
  let exporting = $state(false);
  async function exportAll() {
    exporting = true;
    try {
      await exportCsv(units.value);
    } finally {
      exporting = false;
      open = false;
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
    open = false;
    go(importPath);
  }

  // Starting again: two presses, the first asking, as Delete block does. Closing the menu forgets it
  let confirming = $state(false);
  $effect(() => {
    if (!open) confirming = false;
  });
  async function deleteAll() {
    if (!confirming) return void (confirming = true);
    await deleteAllData();
    open = false;
    go(listPath);
  }

  function onwindowclick(e: MouseEvent) {
    if (open && menu && !e.composedPath().includes(menu)) open = false;
  }

  function onkeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') open = false;
  }
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<div class="app-menu" bind:this={menu}>
  <button class="header-button" aria-label="Options" title="Options" aria-expanded={open} onclick={() => (open = !open)}>
    <Icon svg={ui.gear} size={18} />
  </button>

  {#if open}
    <div class="menu-panel panel" role="dialog" aria-labelledby="options-title">
      <h2 id="options-title">Options</h2>
      <!-- Both sides showing, at the top. Stays open, so it can be switched back at once -->
      <div class="theme-row">
        <div class="switch" role="group" aria-label="Theme">
          {#each THEMES as theme (theme.value)}
            <button aria-pressed={effectiveTheme() === theme.value} onclick={() => setTheme(theme.value)}>
              <Icon svg={theme.icon} size={13} />{theme.label}
            </button>
          {/each}
        </div>
      </div>
      {#if !stopped}
        <!-- New exercises use it, and so do sets with no weight yet (see settings) -->
        <div class="theme-row">
          <div class="switch" role="group" aria-label="Units">
            {#each UNIT_OPTIONS as option (option.value)}
              <button aria-pressed={units.value === option.value} onclick={() => setUnits(option.value)}
                >{option.label}</button
              >
            {/each}
          </div>
        </div>
        <div class="data"><InstallSection /></div>
        <!-- Every workout, template and block out to a CSV file, or a file's in -->
        <h2>Data</h2>
        <div class="data">
          <button class="menu-item" onclick={exportAll} disabled={exporting}
            ><span class="icon"><Icon svg={ui.exportFile} size={14} /></span>Export CSV</button
          >
          <button class="menu-item" onclick={() => fileInput?.click()}
            ><span class="icon"><Icon svg={ui.importFile} size={14} /></span>Import CSV</button
          >
          <input bind:this={fileInput} class="file" type="file" accept=".csv,text/csv" aria-label="CSV file to import" onchange={importFile} />
          <button class="menu-item delete" onclick={deleteAll} onblur={() => (confirming = false)}
            ><span class="icon"><Icon svg={ui.trash} size={14} /></span>{confirming ? 'Delete everything?' : 'Delete all data'}</button
          >
          {#if confirming}
            <p class="hint" role="status">
              All workouts, workout templates and blocks{sync.service ? ', on your synced devices too' : ''}. Export a CSV first to keep a copy.
            </p>
          {/if}
        </div>
      {/if}
      <!-- Where to send feedback, the privacy page, where to donate and which version this is
           (to check a device has updated) -->
      <h2>Info</h2>
      <div class="data">
        <a class="menu-item" href="mailto:contact@simplegains.app?subject=Simple%20Gains%20feedback" onclick={() => (open = false)}
          ><span class="icon"><Icon svg={ui.feedback} size={14} /></span>Feedback</a
        >
        <a class="menu-item" href="/privacy"><span class="icon"><Icon svg={ui.privacy} size={14} /></span>Privacy</a>
        <a class="menu-item" href="https://ko-fi.com/echus" target="_blank" rel="noopener" title="Like this app? Donate on Ko-fi" onclick={() => (open = false)}
          ><span class="icon"><Icon svg={ui.heart} size={14} /></span>Ko-fi</a
        >
        <p class="version">{VERSION}</p>
      </div>
    </div>
  {/if}
</div>

<style>
  /* A little room at the header's right edge. The panel still lines up with the sheet: it is
     placed against the whole button row (App), which this margin is inside of */
  .app-menu {
    margin-right: 6px;
  }



  /* A little padding round compact rows, the switches (app.css) on top. No lines between the
     parts, just a little room. Only as wide as its widest row */
  .panel {
    width: min-content;
    padding: 4px 4px 10px; /* room under the last switch */
  }

  .panel > :global(* + *:not(h2 + *)) {
    margin-top: 4px;
    padding-top: 4px;
  }

  /* A small heading, as the month names over the workout list */
  h2 {
    margin: 0;
    padding: 8px 8px 6px; /* room before the switches */
    color: var(--muted);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.85rem;
    font-weight: 500;
  }

  .theme-row {
    padding: 6px;
  }

  /* As the exercise menu's rows */
  .data {
    display: grid;
    padding: 0 4px;
  }





  .file {
    display: none;
  }

  /* A heading further down (Info) starts a new part, so more room above it */
  .panel > h2:not(:first-child) {
    padding-top: 14px;
  }

  .delete {
    color: var(--danger);
  }

  .delete .icon {
    color: inherit;
  }

  /* Under the row it explains, in line with its words past the icon (14px) and gap (8px). Wraps
     to the menu's width */
  .hint {
    margin: 0;
    padding: 0 10px 6px 32px;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.45;
  }

  /* Only there to check a device has updated, so small and faint, in line with the links' words */
  .version {
    margin: 0;
    padding: 4px 10px 0;
    color: color-mix(in srgb, var(--muted) 60%, transparent);
    font-size: 0.8rem;
    white-space: nowrap;
  }
</style>
