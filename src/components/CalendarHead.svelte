<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import * as ui from '$lib/ui/icons';

  // The line over This week and over the month, the same in both: what it shows at the left,
  // anything else, then the arrows to step back and on. An arrow with nowhere to go is hidden
  interface Props {
    title: Snippet;
    extra?: Snippet;
    unit: 'week' | 'month';
    canBack: boolean;
    canOn: boolean;
    back: () => void;
    on: () => void;
  }
  let { title, extra, unit, canBack, canOn, back, on }: Props = $props();
</script>

<div class="head">
  <h2 class="title">{@render title()}</h2>
  {@render extra?.()}
  <span class="arrows">
    <button class="arrow" aria-label="Previous {unit}" disabled={!canBack} onclick={back}><Icon svg={ui.caretLeft} size={16} /></button>
    <button class="arrow" aria-label="Next {unit}" disabled={!canOn} onclick={on}><Icon svg={ui.caretRight} size={16} /></button>
  </span>
</div>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    margin-bottom: 6px;
  }

  .title {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .arrows {
    display: flex;
    margin-right: -8px;
  }

  .arrow {
    display: grid;
    place-items: center;
    width: 36px;
    height: 40px;
    padding: 0;
    border: none;
    border-radius: var(--radius);
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .arrow:hover {
    color: var(--text);
  }

  .arrow:disabled {
    visibility: hidden;
  }
</style>
