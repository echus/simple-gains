<script lang="ts">
  // A block's status as one switch: a tap anywhere flips it and the thumb slides across. Green
  // all over while active, grey while not. With words (the block editor) it reads Active and
  // Inactive, the thumb behind the chosen one. Compact (Plan's list) it is a small round switch
  let {
    active,
    label = 'Active',
    words = false,
    onflip,
  }: { active: boolean; label?: string; words?: boolean; onflip: () => void } = $props();
</script>

<button type="button" class="toggle" class:words role="switch" aria-checked={active} aria-label={label} onclick={onflip}>
  <span class="thumb" aria-hidden="true"></span>
  {#if words}
    <span class="word" class:chosen={active}>Active</span>
    <span class="word" class:chosen={!active}>Inactive</span>
  {/if}
</button>

<style>
  .toggle {
    position: relative;
    flex: none;
    width: 46px;
    height: 28px;
    padding: 0;
    border: none;
    border-radius: 999px;
    background: var(--fill-quiet);
    cursor: pointer;
    transition: background-color 200ms ease-out;
  }

  .toggle[aria-checked='true'] {
    background: var(--fill-done);
  }

  /* Compact: a round thumb, at the left while off and at the right while on */
  .thumb {
    position: absolute;
    inset: 3px auto 3px 3px;
    width: 22px;
    border-radius: 999px;
    background: var(--surface);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.15);
    transition:
      translate 200ms ease-out,
      background-color 200ms ease-out;
  }

  .toggle[aria-checked='true'] .thumb {
    background: var(--action);
    translate: 18px;
  }

  /* With words: both words on the track, the thumb a pill behind the chosen one. Active first */
  .words {
    display: grid;
    grid-template-columns: 1fr 1fr; /* the same width each, so the thumb fits either */
    width: auto;
    height: auto;
    padding: 3px;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.85rem;
    font-weight: 500;
  }

  .words .thumb {
    width: calc(50% - 3px);
    translate: 100%;
  }

  .words[aria-checked='true'] .thumb {
    translate: 0;
  }

  .word {
    position: relative; /* over the thumb */
    padding: 5px 10px;
    color: var(--muted);
    white-space: nowrap;
    transition: color 200ms ease-out;
  }

  .word.chosen {
    color: var(--text);
  }

  .toggle[aria-checked='true'] .word.chosen {
    color: var(--on-action);
  }

  @media (prefers-reduced-motion: reduce) {
    .toggle,
    .thumb,
    .word {
      transition: none;
    }
  }
</style>
