<script lang="ts">
  import { formatDate } from '$lib/workouts/dates';

  // A date as a grey chip: a tap opens the browser's date picker, which lies unseen over it. A
  // block's start or end - the block takes the day picked to its week, so the chip shows its Monday
  // or Sunday
  let { value, label, onpick }: { value: string; label: string; onpick: (date: string) => void } = $props();
</script>

<span class="date"
  >{formatDate(value)}<input
    type="date"
    aria-label={label}
    required
    {value}
    onchange={(e) => e.currentTarget.value && onpick(e.currentTarget.value)}
    onclick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
  /></span
>

<style>
  .date {
    position: relative;
    flex: none;
    padding: 6px 12px;
    border-radius: 10px;
    background: var(--fill-quiet);
    font-weight: 500;
    white-space: nowrap;
  }

  .date input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .date input::-webkit-calendar-picker-indicator {
    position: absolute;
    inset: 0;
    width: auto;
    height: auto;
    opacity: 0;
    cursor: pointer;
  }
</style>
