<script module lang="ts">
  export interface Point {
    date: string; // YYYY-MM-DD
    value: number; // in the unit shown
    label: string; // the readout, e.g. "6 × 70 kg"
  }
</script>

<script lang="ts">
  // One line over time, drawn as SVG - a single line needs no chart library. Faint gridlines at
  // the bottom, middle and top with their values, the first and last day under it, and a point
  // for each session. Pointing at the chart, or a tap, picks the nearest session: a crosshair
  // and a readout above the chart say its day and value
  let { points, label, unit }: { points: Point[]; label: string; unit: string } = $props();

  const HEIGHT = 168;
  const PAD = { top: 12, right: 16, bottom: 22, left: 40 };
  let width = $state(320);

  const time = (d: string) => new Date(`${d}T12:00`).getTime();
  const xs = $derived(points.map((p) => time(p.date)));
  const x0 = $derived(Math.min(...xs));
  const x1 = $derived(Math.max(...xs));

  // The values' range with a little room, never flat
  const range = $derived.by(() => {
    const vs = points.map((p) => p.value);
    const positive = Math.min(...vs) >= 0;
    let lo = Math.min(...vs);
    let hi = Math.max(...vs);
    if (hi - lo < 1) {
      lo -= 2.5;
      hi += 2.5;
    }
    const pad = (hi - lo) * 0.1;
    // Values that are all 0 or more: the axis never goes below 0
    return { lo: positive ? Math.max(0, lo - pad) : lo - pad, hi: hi + pad };
  });

  const x = (t: number) => PAD.left + ((t - x0) / Math.max(x1 - x0, 1)) * (width - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - range.lo) / (range.hi - range.lo)) * (HEIGHT - PAD.top - PAD.bottom);

  const path = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${x(xs[i]).toFixed(1)},${y(p.value).toFixed(1)}`).join(' '));
  const ticks = $derived([range.lo, (range.lo + range.hi) / 2, range.hi]);
  const round = (v: number) => (Math.abs(v) >= 20 ? Math.round(v) : Math.round(v * 10) / 10);
  const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  // The session pointed at, or tapped
  let picked = $state<number | null>(null);
  let svg = $state<SVGSVGElement>();
  function pick(e: PointerEvent) {
    const box = svg!.getBoundingClientRect();
    const px = e.clientX - box.left;
    let best = 0;
    xs.forEach((t, i) => {
      if (Math.abs(x(t) - px) < Math.abs(x(xs[best]) - px)) best = i;
    });
    picked = best;
  }
</script>

<figure class="chart" bind:clientWidth={width}>
  <p class="readout" aria-live="polite">
    {#if picked !== null}
      <span class="when">{day(points[picked].date)}</span> {points[picked].label}
    {:else}
      <span class="when">{label}, {unit}</span>
    {/if}
  </p>
  <svg
    bind:this={svg}
    viewBox="0 0 {width} {HEIGHT}"
    height={HEIGHT}
    role="img"
    aria-label="{label}, from {day(points[0].date)} to {day(points.at(-1)!.date)}"
    onpointermove={pick}
    onpointerdown={pick}
    onpointerleave={(e) => e.pointerType === 'mouse' && (picked = null)}
  >
    {#each ticks as t (t)}
      <line class="grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
      <text class="axis" x={PAD.left - 6} y={y(t)} dy="0.32em" text-anchor="end">{round(t)}</text>
    {/each}
    <text class="axis" x={PAD.left} y={HEIGHT - 4} text-anchor="start">{day(points[0].date)}</text>
    <text class="axis" x={width - PAD.right} y={HEIGHT - 4} text-anchor="end">{day(points.at(-1)!.date)}</text>

    {#if picked !== null}
      <line class="cross" x1={x(xs[picked])} x2={x(xs[picked])} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
    {/if}
    <path class="line" d={path} />
    {#each points as p, i (i)}
      <circle class="point" class:on={picked === i} cx={x(xs[i])} cy={y(p.value)} r={picked === i ? 5 : 4} />
    {/each}
  </svg>
</figure>

<style>
  .chart {
    margin: 0;
  }

  /* Over the chart, so a finger doesn't cover it */
  .readout {
    min-height: 1.4em;
    margin: 0 0 4px;
    font-variant-numeric: tabular-nums;
  }

  .when {
    color: var(--muted);
  }

  svg {
    display: block;
    width: 100%;
    overflow: visible;
    touch-action: pan-y;
    cursor: crosshair;
  }

  .grid {
    stroke: var(--hairline);
    stroke-width: 1;
  }

  .axis {
    fill: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .cross {
    stroke: var(--border-strong);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }

  /* The done green, as everything done in the app */
  .line {
    fill: none;
    stroke: var(--done-ink);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  /* A ring of the surface round each point, so it stands off the line */
  .point {
    fill: var(--done-ink);
    stroke: var(--surface);
    stroke-width: 2;
  }
</style>
