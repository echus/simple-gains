<script lang="ts">
  import { formatTime } from '$lib/workouts/dates';

  // A time in a line of text: a tap opens the browser's time picker, which lies unseen over it.
  // A computer has no picker in every browser, so there the field itself shows while it has focus,
  // to type in. Saved as it's left - typed one part at a time, the time is wrong until the last
  let {
    value,
    label,
    empty,
    onpick,
  }: {
    value: string; // HH:MM, or '' for none
    label: string;
    empty: string; // the words in place of a time
    onpick: (time: string) => void;
  } = $props();

  // Chrome on Android changes it once, as Set is pressed in its picker, and leaves it focused
  const picksOnce = /Android/.test(navigator.userAgent);

  function onblur(e: FocusEvent) {
    const input = e.currentTarget as HTMLInputElement;
    const typed = input.value;
    input.value = value; // till it's saved, or for good if it's refused
    if (typed && typed !== value) onpick(typed);
  }

  function onkeydown(e: KeyboardEvent) {
    const input = e.currentTarget as HTMLInputElement;
    if (e.key === 'Escape') input.value = value;
    if (e.key === 'Enter' || e.key === 'Escape') input.blur();
  }
</script>

<span class="time" class:empty={!value}
  >{value ? formatTime(value) : empty}<input
    type="time"
    aria-label={label}
    {value}
    {onblur}
    {onkeydown}
    onchange={(e) => picksOnce && e.currentTarget.blur()}
    onclick={(e) => {
      try {
        e.currentTarget.showPicker?.();
      } catch {
        // No picker for a time here: typed in the field
      }
    }}
  /></span
>

<style>
  .time {
    position: relative;
    text-decoration: underline;
    text-decoration-color: var(--hairline-strong);
    text-underline-offset: 4px;
  }

  .time:hover {
    color: var(--text);
  }

  /* Over the words and past them, for a finger */
  input {
    position: absolute;
    top: -8px;
    bottom: -14px;
    left: -4px;
    width: calc(100% + 8px);
    padding: 0;
    border: none;
    opacity: 0;
    cursor: pointer;
  }

  @media (pointer: fine) {
    input:focus {
      z-index: 1;
      top: -5px;
      bottom: -5px;
      width: max-content;
      padding: 0 6px;
      border-radius: 8px;
      background: var(--surface);
      box-shadow: 0 0 0 1px var(--hairline-strong);
      color: var(--text);
      opacity: 1;
    }
  }
</style>
