<script lang="ts">
  import Icon from './Icon.svelte';
  import { history, redo } from '$lib/workouts/undo.svelte';
  import { setUnits, units } from '$lib/settings.svelte';
  import { effectiveTheme, setTheme } from '$lib/ui/theme.svelte';
  import * as ui from '$lib/ui/icons';

  // The rest of the app behind a button at the end of the header, as in Dumb Tasks - the theme,
  // metric or imperial, and redo. The header keeps only what is needed often (undo).

  // stopped: the database can't be used, so there's nothing to redo
  let { stopped = false }: { stopped?: boolean } = $props();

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

  function onwindowclick(e: MouseEvent) {
    if (open && menu && !e.composedPath().includes(menu)) open = false;
  }

  function onkeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') open = false;
  }
</script>

<svelte:window onclick={onwindowclick} {onkeydown} />

<div class="app-menu" bind:this={menu}>
  <button class="icon-button" aria-label="More" title="More" aria-expanded={open} onclick={() => (open = !open)}>
    <Icon svg={ui.more} size={18} />
  </button>

  {#if open}
    <div class="menu-panel panel" role="dialog" aria-label="More">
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
        <div class="rows">
          <button
            class="item"
            disabled={!history.canRedo}
            onclick={() => {
              open = false;
              redo();
            }}
          >
            <span class="icon"><Icon svg={ui.redo} size={14} /></span>Redo
          </button>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* A little room at the header's right edge. The panel still lines up with the sheet: it is
     placed against the whole button row (App), which this margin is inside of */
  .app-menu {
    margin-right: 6px;
  }

  /* Like the undo button */
  .icon-button {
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

  /* A little padding round compact rows, the switches (app.css) on top. No lines between the
     parts, just a little room. Only as wide as its widest row */
  .panel {
    width: min-content;
    padding: 4px;
  }

  .panel > :global(* + *) {
    margin-top: 4px;
    padding-top: 4px;
  }

  .theme-row {
    padding: 6px;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border: none;
    border-radius: calc(var(--radius-float) - 4px); /* inside the menu's corner and padding */
    background: none;
    color: var(--text);
    font-size: 0.9rem;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }

  /* The same tint as the keyboard's focus (app.css) */
  .item:hover:not(:disabled) {
    background: var(--tint-focus);
  }

  .item:disabled {
    color: var(--icon-disabled);
    cursor: default;
  }

  .icon {
    display: inline-grid;
    color: var(--muted);
  }

  .item:disabled .icon {
    color: inherit;
  }
</style>
