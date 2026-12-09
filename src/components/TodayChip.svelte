<script lang="ts">
  import Icon from './Icon.svelte';
  import * as ui from '$lib/ui/icons';

  // Back to today, beside the arrows over the week and the month: a grey chip, where the
  // arrows that went away are. On a very narrow phone just its arrow, so a long month's name
  // still fits
  let { onclick }: { onclick: () => void } = $props();
</script>

<button class="today" {onclick}><Icon svg={ui.undo} size={14} /><span class="label">Today</span></button>

<style>
  .today {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 32px;
    padding: 0 12px;
    border: none;
    border-radius: 999px;
    background: var(--fill-quiet);
    color: var(--text);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
  }

  .today:hover {
    background: color-mix(in srgb, var(--muted) 18%, transparent);
  }

  @media (max-width: 359px) {
    .today {
      width: 32px;
      padding: 0;
      justify-content: center;
    }

    /* Hidden from sight, not from screen readers */
    .label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
