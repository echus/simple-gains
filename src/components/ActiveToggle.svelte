<script lang="ts">
  // A block's status in its editor as one switch: Active and Inactive on a track, a thumb behind
  // the chosen one. A tap anywhere flips it and the thumb slides across. Green all over while
  // active, grey while not
  let { active, onflip }: { active: boolean; onflip: () => void } = $props();
</script>

<button type="button" class="toggle" role="switch" aria-checked={active} aria-label="Active" onclick={onflip}>
  <span class="thumb" aria-hidden="true"></span>
  <span class="word" class:chosen={active}>Active</span>
  <span class="word" class:chosen={!active}>Inactive</span>
</button>

<style>
  .toggle {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr; /* the same width each, so the thumb fits either */
    padding: 3px;
    border: none;
    border-radius: 999px;
    background: var(--fill-quiet);
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 200ms ease-out;
  }

  .toggle[aria-checked='true'] {
    background: var(--fill-done);
  }

  .thumb {
    position: absolute;
    inset: 3px auto 3px 3px;
    width: calc(50% - 3px);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.15);
    translate: 100%;
    transition:
      translate 200ms ease-out,
      background-color 200ms ease-out;
  }

  .toggle[aria-checked='true'] .thumb {
    background: var(--action);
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
