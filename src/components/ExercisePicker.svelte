<script lang="ts">
  import type { Candidate } from '$lib/exercises/match';

  // The list under an exercise's name while it's typed: the exercises it may be, best first,
  // then "Create" for an exercise of its own. One row is active - Enter, or leaving the field,
  // takes it (see ExerciseCard). A tap takes any row
  interface Props {
    id: string;
    typed: string;
    candidates: Candidate[];
    active: number; // candidates.length is Create
    pick: (row: number) => void;
  }

  let { id, typed, candidates, active, pick }: Props = $props();
</script>

<!-- Pressing a row keeps the field's focus, so leaving it doesn't take the active row first -->
<ul class="picker menu-panel" {id} role="listbox" aria-label="Exercises for {typed}">
  <!-- The keyboard works through the name field (aria-activedescendant), so rows only take taps -->
  {#each candidates as c, i (c.exercise.id)}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <li
      id="{id}-{i}"
      role="option"
      aria-selected={i === active}
      onpointerdown={(e) => e.preventDefault()}
      onclick={() => pick(i)}
    >
      {c.exercise.displayName}
      {#if c.exercise.isCustom}<span class="own">your own</span>{/if}
    </li>
  {/each}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <li
    id="{id}-{candidates.length}"
    class="create"
    role="option"
    aria-selected={active === candidates.length}
    onpointerdown={(e) => e.preventDefault()}
    onclick={() => pick(candidates.length)}
  >
    Create “{typed}”
  </li>
</ul>

<style>
  /* Under the name, over the card's sets, as the app menu's panel (app.css) */
  .picker {
    position: absolute;
    top: calc(100% + 2px);
    left: 0;
    right: 0;
    z-index: 5;
    margin: 0;
    padding: 4px;
    list-style: none;
    font-family: var(--font-body);
    font-variation-settings: normal;
    font-weight: 400;
    letter-spacing: normal;
  }

  li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius);
    cursor: pointer;
  }

  li[aria-selected='true'],
  li:hover {
    background: var(--tint-focus);
  }

  .own {
    color: var(--muted);
    font-size: 0.8rem;
  }

  .create {
    color: var(--muted);
  }
</style>
