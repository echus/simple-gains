<script lang="ts">
  import Icon from './Icon.svelte';
  import { edit } from '$lib/workouts/undo.svelte';
  import { addItem } from '$lib/workouts/items';
  import * as ui from '$lib/ui/icons';

  // Adds an empty exercise and puts the caret in its name. The picker with built-in exercises
  // and matching comes into that name field in build step 3
  let { workoutId }: { workoutId: string } = $props();

  // Safari on iPhone opens the keyboard only for a field focused in the tap itself. So the tap
  // focuses this hidden one at once, and focus moves on to the new name once it's on screen:
  // moving focus from one field to another keeps the keyboard up
  let holder = $state<HTMLInputElement>();

  async function add() {
    holder?.focus();
    const id = await edit(workoutId, () => addItem(workoutId));
    focusName(id);
  }

  /**
   * Focuses the new exercise's name as soon as it shows, giving up after a second. Anything
   * typed in the moment before goes with it.
   */
  function focusName(itemId: string, tries = 60) {
    const name = document.querySelector<HTMLInputElement>(`[data-item="${itemId}"] input.name`);
    if (name) {
      name.focus();
      if (holder?.value) {
        name.value = holder.value;
        name.dispatchEvent(new Event('input', { bubbles: true }));
        holder.value = '';
      }
    } else if (tries > 0) requestAnimationFrame(() => focusName(itemId, tries - 1));
    else holder?.blur();
  }
</script>

<div class="row">
  <button class="add" onclick={add}><Icon svg={ui.plus} size={14} />Add exercise</button>
  <input class="holder" bind:this={holder} tabindex="-1" aria-hidden="true" autocomplete="off" />
</div>

<style>
  /* A row at the foot of the workout's sheet, like Add set under a card's sets */
  .row {
    position: relative;
    display: flex;
    justify-content: center;
    padding: 6px 12px;
    border-top: 1px solid var(--hairline);
  }

  .add {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    border: none;
    border-radius: var(--radius);
    background: none;
    color: var(--muted);
    font-weight: 500;
    cursor: pointer;
  }

  .add:hover {
    background: var(--fill-quiet);
    color: var(--text);
  }

  /* Out of sight, but focusable (not display: none) */
  .holder {
    position: absolute;
    left: 0;
    top: 0;
    width: 1px;
    height: 1px;
    padding: 0;
    border: none;
    opacity: 0;
    font-size: 16px;
    pointer-events: none;
  }
</style>
