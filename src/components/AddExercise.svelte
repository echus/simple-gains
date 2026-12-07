<script lang="ts">
  import Icon from './Icon.svelte';
  import { edit } from '$lib/workouts/undo.svelte';
  import { addItem } from '$lib/workouts/items';
  import * as ui from '$lib/ui/icons';

  // Adds an empty exercise and puts the caret in its name. The name is matched once it's left
  // (see ExerciseCard)
  // onadd: told the new exercise's id, so the session opens it
  let { workoutId, onadd }: { workoutId: string; onadd?: (itemId: string) => void } = $props();

  // Safari on iPhone opens the keyboard only for a field focused in the tap itself. So the tap
  // focuses this hidden one at once, and focus moves on to the new name once it's on screen:
  // moving focus from one field to another keeps the keyboard up
  let holder = $state<HTMLInputElement>();

  async function add() {
    holder?.focus();
    const id = await edit(workoutId, () => addItem(workoutId));
    onadd?.(id);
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
  /* Under the exercises, quiet words across the page */
  .row {
    position: relative;
    display: flex;
    justify-content: center;
    padding: 8px 0;
  }

  .add {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 12px;
    border: none;
    background: none;
    color: var(--muted);
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
  }

  .add:hover {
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
