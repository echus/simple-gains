<script lang="ts">
  import { dayLabel, type DayInfo } from '$lib/workouts/calendar';

  // One day, the same in This week on Today and in the month's calendar, so a week reads as a
  // row of the month: its date in a circle - mint once a session on it is done, a dashed ring
  // while one is only planned, a dark ring round today. Every circle is the same size, the rings
  // drawn inside it. The day picked sits on a grey disc a little larger
  interface Props {
    day: string; // YYYY-MM-DD
    info: DayInfo | undefined;
    today: string;
    picked: boolean;
    outside?: boolean; // a day of the month before or after, faded
    pick: (day: string) => void;
  }
  let { day, info, today, picked, outside = false, pick }: Props = $props();

  const state = $derived(info?.state ?? 'rest');
</script>

<button class="cell" class:picked class:outside aria-pressed={picked} aria-label={dayLabel(day, info, today)} onclick={() => pick(day)}>
  <span class="mark {state}" class:today={day === today} class:later={day > today}>{Number(day.slice(8))}</span>
</button>

<style>
  .cell {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 44px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  /* The disc behind the circle: the day picked, or fainter under the pointer */
  .cell::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 42px;
    height: 42px;
    margin: -21px 0 0 -21px;
    border-radius: 50%;
  }

  @media (hover: hover) {
    .cell:not(.picked):hover::before {
      background: var(--tint-focus);
    }
  }

  .cell.picked::before {
    background: color-mix(in srgb, var(--text) 9%, transparent);
  }

  .outside {
    opacity: 0.4;
  }

  .mark {
    position: relative; /* over the disc */
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    color: var(--muted);
    font-size: 0.95rem;
    font-variant-numeric: tabular-nums;
  }

  .mark.later {
    color: var(--icon-quiet);
  }

  .mark.done {
    background: var(--done);
    color: var(--on-done);
    font-weight: 600;
  }

  .mark.planned {
    border: 1.5px dashed var(--border-strong);
    color: var(--text);
  }

  .mark.today {
    box-shadow: inset 0 0 0 2px var(--text);
    color: var(--text);
    font-weight: 600;
  }

  .mark.today.done {
    color: var(--on-done);
  }

  .mark.today.planned {
    border-color: transparent;
  }
</style>
