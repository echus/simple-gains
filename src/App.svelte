<script lang="ts">
  import AppMenu from './components/AppMenu.svelte';
  import Outdated from './components/Outdated.svelte';
  import PageFooter from './components/PageFooter.svelte';
  import SyncMenu from './components/SyncMenu.svelte';
  import TabBar from './components/TabBar.svelte';
  import UndoButton from './components/UndoButton.svelte';
  import Unreadable from './components/Unreadable.svelte';
  import Plan from './screens/Plan.svelte';
  import ExerciseHistory from './screens/ExerciseHistory.svelte';
  import Exercises from './screens/Exercises.svelte';
  import Import from './screens/Import.svelte';
  import Workout from './screens/Workout.svelte';
  import WorkoutList from './screens/WorkoutList.svelte';
  import { listPath, router } from '$lib/ui/routes.svelte';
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

  // "Loading" only once the wait is long enough to notice: read from this device, the
  // workouts are usually there at once, and the message would just flash up
  const LOADING_DELAY_MS = 300;
  let slow = $state(false);
  $effect(() => {
    const timer = setTimeout(() => (slow = true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  });
</script>

<header>
  <h1>
    <!-- Back to the list from anywhere, as is the browser's back. Over a message that the
         database can't be used it loads the app again -->
    <!-- Two-tone: "gains" in ink stands out, "simple" in grey keeps the name whole -->
    <a class="home" href={stopped ? './' : listPath}><span class="soft">simple</span> gains</a>
  </h1>
  <!-- Positioned, so the menu's panel lines up with the header's right edge -->
  <div class="header-actions">
    <!-- Undo covers the open workout only, so it shows there alone -->
    {#if !stopped && router.route.screen === 'workout'}<UndoButton />{/if}
    {#if !stopped}<SyncMenu />{/if}
    <AppMenu {stopped} />
  </div>
</header>

{#if status.outdated}
  <Outdated />
{:else if status.error}
  <!-- Not an empty list, which would look as if the workouts were gone -->
  <Unreadable error={status.error} />
{:else if !status.ready}
  {#if slow}
    <p class="loading">
      <span class="spinner" aria-hidden="true"></span>{status.retrying ? 'Trying again...' : 'Loading workouts...'}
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
{:else if router.route.screen === 'plan'}
  {#key router.route.block}
    <Plan id={router.route.block} />
  {/key}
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

{#if !stopped && status.ready && place}
  <PageFooter />
  <TabBar current={place} />
{/if}

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 20px 0 8px;
  }

  h1 {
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
    gap: 4px;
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
