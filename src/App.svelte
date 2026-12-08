<script lang="ts">
  import Icon from './components/Icon.svelte';
  import Outdated from './components/Outdated.svelte';
  import SyncMenu from './components/SyncMenu.svelte';
  import TabBar from './components/TabBar.svelte';
  import Toast from './components/Toast.svelte';
  import UndoButton from './components/UndoButton.svelte';
  import Unreadable from './components/Unreadable.svelte';
  import Plan from './screens/Plan.svelte';
  import ExerciseHistory from './screens/ExerciseHistory.svelte';
  import Exercises from './screens/Exercises.svelte';
  import Import from './screens/Import.svelte';
  import Archived from './screens/Archived.svelte';
  import BlockEditor from './screens/BlockEditor.svelte';
  import Calendar from './screens/Calendar.svelte';
  import Settings from './screens/Settings.svelte';
  import Workout from './screens/Workout.svelte';
  import WorkoutList from './screens/WorkoutList.svelte';
  import { exercisesPath, listPath, planPath, router, settingsPath } from '$lib/ui/routes.svelte';
  import * as ui from '$lib/ui/icons';
  import { status } from '$lib/ui/status.svelte';
  import { workoutOnDay } from '$lib/workouts/workouts';

  const stopped = $derived(Boolean(status.error) || status.outdated);

  // The place the tab bar marks, on the three pages it shows on
  const place = $derived.by(() => {
    const route = router.route;
    if (route.screen === 'list') return 'today';
    if (route.screen === 'plan' && route.block === null) return 'plan';
    if (route.screen === 'exercises') return 'exercises';
    return null;
  });

  // Every other screen has no header, only a way back at the top left to the tab it belongs to
  const back = $derived.by(() => {
    const route = router.route;
    if (route.screen === 'exercise') return { href: exercisesPath, label: 'Progress' };
    if (route.screen === 'plan' || route.screen === 'saved' || route.screen === 'archived') return { href: planPath(), label: 'Plan' };
    return { href: listPath, label: 'Today' };
  });
  const TITLES = { plan: 'Plan', exercises: 'Progress' } as const;

  // "Loading" only once the wait is long enough to notice: read from this device, the
  // workouts are usually there at once, and the message would just flash up
  const LOADING_DELAY_MS = 300;
  let slow = $state(false);
  $effect(() => {
    const timer = setTimeout(() => (slow = true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  });
</script>

{#if stopped || place}
  <header>
    <!-- The wordmark on the three tabs, back to Today. Over a message that the database can't
         be used it loads the app again. Two-tone: "gains" in ink stands out, "simple" in grey
         keeps the name whole -->
    <h1 class="wordmark">
      <a class="home" href={stopped ? './' : listPath}><span class="soft">simple</span> gains</a>
    </h1>
    <!-- Positioned, so the sync popover lines up with the header's right edge -->
    {#if !stopped}
      <div class="header-actions">
        <SyncMenu />
        <a class="header-button" href={settingsPath} aria-label="Settings" title="Settings"><Icon svg={ui.gear} size={20} /></a>
      </div>
    {/if}
  </header>
  {#if !stopped && status.ready && place !== 'today'}
    <h1 class="page-title">{TITLES[place!]}</h1>
  {/if}
{:else if back}
  <!-- A screen gone into from a tab: back to it, and undo on the open session -->
  <nav class="top" aria-label="Back">
    <a class="back" href={back.href}><Icon svg={ui.caretLeft} size={18} />{back.label}</a>
    {#if router.route.screen === 'workout'}<span class="header-actions"><UndoButton /></span>{/if}
  </nav>
{/if}

{#if status.outdated}
  <Outdated />
{:else if status.error}
  <!-- Not an empty list, which would look as if the workouts were gone -->
  <Unreadable error={status.error} />
{:else if !status.ready}
  {#if slow}
    <p class="loading">
      <span class="spinner" aria-hidden="true"></span>{status.retrying ? 'Trying again...' : 'Loading...'}
    </p>
  {/if}
{:else if router.route.screen === 'exercises'}
  <Exercises />
{:else if router.route.screen === 'exercise'}
  {#key router.route.id}
    <ExerciseHistory id={router.route.id} />
  {/key}
{:else if router.route.screen === 'import'}
  <Import />
{:else if router.route.screen === 'settings'}
  <Settings />
{:else if router.route.screen === 'calendar'}
  <Calendar />
{:else if router.route.screen === 'archived'}
  <Archived />
{:else if router.route.screen === 'plan'}
  {#if router.route.block === null}
    <Plan />
  {:else}
    {#key router.route.block}
      <BlockEditor id={router.route.block} />
    {/key}
  {/if}
{:else if router.route.screen === 'saved'}
  {#key router.route.id}
    <Workout id={router.route.id} />
  {/key}
{:else if router.route.screen === 'workout'}
  <!-- The link names a day and a number in it: found once as the screen opens, so the screen
       stays on that workout even if the day's numbers change. No workout there: '' shows that -->
  {#key `${router.route.date}/${router.route.n}`}
    {#await workoutOnDay(router.route.date, router.route.n) then id}
      <Workout id={id ?? ''} />
    {/await}
  {/key}
{:else}
  <WorkoutList />
{/if}

{#if !stopped && status.ready && place}<TabBar current={place} />{/if}
<Toast />

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
    padding: 16px 0 12px;
  }

  /* Under the header, on Progress and Plan */
  .page-title {
    margin: 0 0 14px;
  }

  .wordmark {
    margin: 0;
    font-family: var(--font-title);
    font-variation-settings: var(--title-opsz);
    font-size: 1.25rem;
    font-weight: 500;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .header-actions {
    position: relative;
    display: flex;
    gap: 2px;
    margin-right: -8px;
  }

  /* In place of the header on a screen gone into from a tab */
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    padding: 16px 0 4px;
  }

  /* Back to the tab the screen belongs to: a grey caret and the tab's name */
  .back {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-height: 44px;
    margin-left: -8px;
    padding-right: 8px;
    color: var(--muted);
    font-size: 1rem;
    text-decoration: none;
  }

  .back:hover {
    color: var(--text);
  }

  .home {
    color: inherit;
    text-decoration: none;
  }

  /* A step quieter than the app's grey, so "gains" leads */
  .soft {
    color: color-mix(in srgb, var(--muted) 72%, var(--bg));
  }

  .loading {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    padding: 12px 0;
    color: var(--muted);
    font-size: 0.9em;
  }

  /* A ring with one end open, turning */
  .spinner {
    width: 14px;
    height: 14px;
    border: 2px solid currentColor;
    border-right-color: transparent;
    border-radius: 50%;
    animation: turn 800ms linear infinite;
  }

  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 3s;
    }
  }
</style>
