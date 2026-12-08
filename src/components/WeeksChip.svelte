<script lang="ts">
  import { plural } from '$lib/ui/words';

  // A block's length as a grey chip, "8 weeks": a tap opens the browser's own list of 1 to 52
  // weeks, which lies unseen over it - as the start's date picker does
  let { value, label, onpick }: { value: number; label: string; onpick: (weeks: number) => void } = $props();
  const CHOICES = Array.from({ length: 52 }, (_, i) => i + 1);
</script>

<span class="weeks"
  >{plural(value, 'week')}<select aria-label={label} {value} onchange={(e) => onpick(Number(e.currentTarget.value))}>
    {#each CHOICES as n (n)}<option value={n}>{plural(n, 'week')}</option>{/each}
  </select></span
>

<style>
  .weeks {
    position: relative;
    flex: none;
    padding: 6px 12px;
    border-radius: 10px;
    background: var(--fill-quiet);
    font-weight: 500;
    white-space: nowrap;
  }

  select {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    font-size: 16px; /* so phones don't zoom in */
    cursor: pointer;
  }
</style>
