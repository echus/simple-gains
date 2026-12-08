<script lang="ts">
  import Icon from './Icon.svelte';
  import { exercisesPath, listPath, planPath } from '$lib/ui/routes.svelte';
  import { shown, showToday } from '$lib/ui/calendar.svelte';
  import * as ui from '$lib/ui/icons';

  // The app's three places, at the foot of the screen where a thumb reaches: Today, Progress
  // and Plan. Shown on those three pages only - a workout or an editor has the whole screen.
  // Today tapped on Today picks today again. A dot on it says another day is picked
  let { current }: { current: 'today' | 'plan' | 'exercises' } = $props();

  const TABS = [
    { key: 'today', title: 'Today', href: listPath, icon: ui.today },
    { key: 'exercises', title: 'Progress', href: exercisesPath, icon: ui.chart },
    { key: 'plan', title: 'Plan', href: planPath(), icon: ui.blocks },
  ] as const;
</script>

<nav aria-label="Sections">
  <div class="bar">
    {#each TABS as tab (tab.key)}
      {@const away = tab.key === 'today' && shown.day !== null}
      <a href={tab.href} aria-current={current === tab.key ? 'page' : undefined} onclick={() => tab.key === 'today' && current === 'today' && showToday()}
        ><span class="icon"><Icon svg={tab.icon} size={20} />{#if away}<span class="dot" aria-hidden="true"></span>{/if}</span>{tab.title}</a
      >
    {/each}
  </div>
</nav>
<!-- Room at the foot of the page, so the bar never covers its end -->
<div class="room" aria-hidden="true"></div>

<style>
  nav {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 4;
    padding-bottom: env(safe-area-inset-bottom);
    border-top: 1px solid var(--hairline);
    background: var(--bg);
  }

  /* In line with the page's column on a wide screen */
  .bar {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    max-width: 560px;
    margin: 0 auto;
  }

  a {
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px 0 6px;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 500;
    text-decoration: none;
  }

  a[aria-current='page'] {
    color: var(--text);
    font-weight: 600;
  }

  .icon {
    position: relative;
    display: grid;
  }

  /* Another day picked: a small mint dot at the icon's top right */
  .dot {
    position: absolute;
    top: -2px;
    right: -4px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--green);
    box-shadow: 0 0 0 2px var(--bg);
  }

  .room {
    flex: none;
    height: calc(56px + env(safe-area-inset-bottom));
  }
</style>
