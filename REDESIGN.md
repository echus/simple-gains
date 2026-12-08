# Redesign handover

The mockups are on the design canvas "Simple Gains redesign mockups":
https://claude.ai/artifact/A8GXZVNqMrEQY5iwuKiRhT. Each section below names the artboards it
follows. The text wins where it and a mockup differ. Sample data in the mockups (weights, dates
and trends) is made up.

## Overview

### Main design choices

- One obvious action per screen - for example today's workout to start or the set to tick
- Show as little as possible - leave out explanations and counts nobody needs
- Green means done, dashed means planned - green never marks something that has not happened.
  The one exception is the action button - a bright mint fill
- Lists stay short - the recent or relevant few, the rest behind "Show more" or "All workouts"
- Menus are popovers under their button, one line per item. Nothing expands inside a list
- Inter stays the only font

### New words

The data model keeps its names. Only the words on screen change.

| On screen now | On screen after | In code (unchanged) |
| --- | --- | --- |
| Workout (a logged one) | Session | `Workout` |
| Workout template, template | Workout | `Workout` with `saved: true` |
| New workout (blank) | Start empty / Start a session | `newWorkout()` |
| Exercises tab | Progress tab | `exercises` route |
| "Sunday workout" (default name) | "Sunday session" | `defaultName()` |
| Used 12 Oct | Last done 12 Oct | - |
| Restore (from archive) | Unarchive | - |

- CSV keeps `row_type` `template` and every other column name - files stay readable both ways
- Exercise history already says "sessions" and stays as it is

### Files that change

```
src/
  app.css                          tokens below, the mint action button, cards, menus, toast
  screens/
    WorkoutList.svelte             Today: header, the day's card, This week, Last session
    Calendar.svelte                new - the month calendar and its day or month list, moved off Today
    Workout.svelte                 session and workout editor: one open exercise, done ones folded
    Exercises.svelte               Progress: search, recent first, trend lines
    ExerciseHistory.svelte         one exercise: best set first, chart, sessions
    Plan.svelte                    Workouts | Blocks switch, archive, swipe
    Archived.svelte                new - archived workouts, or blocks
    Settings.svelte                new - full screen, replaces the Options popover
  components/
    TabBar.svelte                  Today, Progress, Plan
    AppMenu.svelte                 goes - its content moves to Settings.svelte
    SyncMenu.svelte                popover from the sync button, restyled
    ExerciseCard.svelte            open or folded, ⋮ menu, drag anywhere
    SetRow.svelte                  current row style, no bold numbers
    MonthCalendar.svelte           used by Calendar.svelte only
    Chart.svelte                   axis fix, right padding
    WeekStrip.svelte               new - this week's 7 days for Today
    OtherWorkoutMenu.svelte        new - replaces the caret menu beside New workout
    Toast.svelte                   new - "Archived Arms · Undo"
  lib/
    types.ts                       archived flag on Workout and Block
    workouts/saved.ts              archive, unarchive, last done, up next
    workouts/blocks.ts             archive a block; planFromSaved stays
    workouts/workouts.ts           save a session as a workout, update a workout from a session
    workouts/dates.ts              defaultName says "session"
    ui/routes.svelte.ts            calendar, archived and settings routes
    ui/gestures/swipe-actions.ts   new - swipe left to show Archive and Delete
    csv/columns.ts, export.ts,     archived column for workout and block rows
      parse.ts, plan.ts, commit.ts
SPEC.md                            rewritten sections to match
tests/                             labels and flows updated
```

### How a session starts

```
Today
  │  block day          → card "Start Upper A"          → planned copy opens (exists today)
  │  no block, recent   → card "Up next: Lower A"       → planFromSaved(id) and open
  │  rest day / nothing → rows of other workouts, ▶     → planFromSaved(id) and open
  │  first use          → "Start a session"             → newWorkout() and open
  └  any day            → Other workout ▾ → block workouts, All workouts, Start empty
Session
  │  first exercise with sets left is open, the rest folded
  │  ticking its last set folds it and opens the next one with sets left
  └  ⋮ → Save as workout (empty start) or Update <workout> (started from one)
```

## Look

| Token | Value | Use |
| --- | --- | --- |
| Page | `#f5f5f5` | background |
| Card | `#ffffff`, radius 16px, ring `rgba(0,0,0,0.06)` | every card and list |
| Popover | `#ffffff`, radius 16px, shadow `0 12px 32px rgba(0,0,0,0.18)` | menus, sync |
| Action | `#4ade80` fill, `#0d3b1e` text | one main button per screen, ▶ buttons |
| Done | `#4ade80` tick, `#d4f7e0` row, `#f0fcf4` pale | done sets, done exercises, synced |
| Done text | `#297a46` | "Week 2 of 6", "Synced 2 min ago" |
| Planned | dashed `#a9abb1` outline, no fill | planned days and cards |
| Field | `#eeeef0` fill, no border, regular weight | weight, reps, sets fields |
| Current set | `#f1f1f2` row, white fields, tick ringed in `#297a46` | the set being done |
| Muted | `#5f6269`, lighter `#8a8d93` | secondary text |
| Delete | `#d92d20` | swipe Delete, Delete all data |

- Inter for everything, numbers tabular
- Page titles 30px semibold. Card titles 17-22px semibold. Body 15-16px
- Tap targets at least 44px. Row height 52-56px
- No bold on set numbers, weights or reps

## Today

Artboards: Today - a planned day, Today - nothing planned, Today - workouts, no block, Today -
first use, Today - Other workout open.

```
src/screens/WorkoutList.svelte       the page
src/components/WeekStrip.svelte      this week, Monday first
src/components/OtherWorkoutMenu.svelte
src/lib/workouts/saved.ts            upNext(), lastDone()
```

- Header on every screen: "simple gains" wordmark left, sync and settings buttons right
- The sync button carries a dot: green synced, orange needs attention, none when sync is off
- The date ("Monday 7 Dec") sits above the main card

| Today holds | Main card | Under it |
| --- | --- | --- |
| A planned workout (block) | Block and week line, name, exercises with set counts, "Start Upper A" | Other workout ▾ |
| A session going or done | That session, "Continue" or done in green | Other workout ▾ |
| No plan, block running | "Nothing planned", other workouts as rows with ▶, All workouts | Start empty link |
| No block, workouts done in the last 4 weeks | "Up next · last done Wed 2 Dec", name, exercises, Start | Other workout ▾ |
| No workouts at all | "No workouts yet", "Start a session", "+ New workout" | - |

- Up next is the workout done longest ago among those done in the last 4 weeks. Archived ones
  never count. None found - the "Nothing planned" layout
- Other workout ▾ is one outlined button. Its popover lists the block's other workouts with
  their day ("Lower A · Wed") and a ▶ tile, then "All workouts ›", then "Start empty"
- This week: 7 circles, M to S. Done - mint fill with a tick. Planned - dashed ring. Today -
  dark ring. Rest - small grey dot. "Calendar ›" opens the calendar screen
- Last session: one card, tick, name, "Yesterday · 52 min", opens the session
- Sample note text: "These are sample workouts to show how the app works. Tap a day on the
  calendar to see one. They are deleted when you start your first workout." and "Delete them
  now"

## Calendar

```
src/screens/Calendar.svelte          new route #/calendar
src/components/MonthCalendar.svelte  as it is now
```

- The month calendar and its list move here from Today, as they work today - a day or the whole
  month always picked, today first, planned days dashed, the "N planned workouts" heading
- "Workout" in its words becomes "session"

## Session

Artboards: Logging in the gym, Session - halfway through, Session menu - save as workout.

```
src/screens/Workout.svelte
src/components/ExerciseCard.svelte
src/components/SetRow.svelte
```

- Header: back, name, running time in green with a dot, ⋮. Notes move into ⋮
- A thin bar under it, one segment an exercise, filled as sets are done
- Done exercises fold above the open one: pale green row, tick, name, "4 sets · 72.5 × 8". A
  tap opens one again
- One exercise is open: name, ⋮ (note, history, delete), "Last time · 60×8, 62.5×6 …" in one
  grey line, column heads SET KG REPS once, then the rows
- Set rows 52px. Done - green row, filled tick. Current - grey row, white fields, green-ringed
  tick. To come - planned numbers in grey. The set number centred in a 40px column, as the tick
- Up next: the rest folded to one line, "3 sets" at the right. A tap opens one without moving it
- Ticking the open exercise's last set folds it and opens the next one with sets left
- Press and hold anywhere on an open or folded exercise to drag it - there is no handle. Dragging
  the open one down opens the next
- ⋮ on the session: "Save as workout" first for a session started empty, "Update Upper A" for
  one started from a workout. Then Add note, then Delete session in red

## Progress

Artboards: Progress, One exercise.

```
src/screens/Exercises.svelte
src/screens/ExerciseHistory.svelte
src/components/Chart.svelte
```

- Tab renamed Progress. Title with sync and settings at its right, no wordmark
- A search field, then exercises by last done, not grouped by region
- Each row: name, best set ("72.5 kg × 8", "6 reps" for bodyweight - not "6 × 0 kg"), and a
  56×20 line of the best set over the last 8 weeks with its change ("+5 kg", "Same", "−1 kg")
  coloured green, grey or amber
- No "13 sessions" line
- One exercise: name, best set big, "+17.5 kg since 2 Sep" in green, "Best set, on Wed 25 Nov",
  then the chart and its switch, then sessions with the day, the workout name and the top set
- Fix: the chart axis must not go below 0 for weights that are all positive
- Room on the right of the chart for its axis numbers
- Drop the `as "bench press"` line and sessions with no done sets

## Plan

Artboards: Plan - Workouts, Plan - Blocks, Archived workouts, Plan - archive by swipe, with undo.

```
src/screens/Plan.svelte
src/screens/Archived.svelte
src/lib/ui/gestures/swipe-actions.ts
src/components/Toast.svelte
```

- Title with sync and settings, then a switch: Workouts | Blocks. Workouts opens first
- Workouts: "+ New workout" full-width outlined button, search, "In current block" with each
  workout's weekday, "Other workouts" by last done ("Last done 12 Oct"), "Show N more", then a
  grey "Archived workouts 12 ›" row
- Every workout row has a round ▶ that starts it today
- Blocks: "+ New block", the current block's card (name, "Week 2 of 6 · until Sun 10 Jan", a
  6-part bar, its training days), "Past blocks" with the last one only and "Show N more", then
  "Archived blocks N ›"
- Archived list: back to Workouts, rows with "Last done …" and an Unarchive button
- Archive and delete live in each item's ⋮ menu
- Swipe left on a Plan row shows Archive (grey) and Delete (red). A long swipe archives. Delete
  always needs a tap and a confirm. No swipe right
- After archiving: a white toast above the tab bar, "Archived Arms", "Undo" in `#297a46`, a few
  seconds
- On the archived list a swipe left shows Delete only

## Block editor

Artboards: Block editor - scheduling, Block editor - dragging to another day.

```
src/screens/Plan.svelte              block editing part
src/lib/ui/gestures/day-drag.ts      as it is
```

- Back, Save (mint) at the top, the name as the title
- One card: Starts with a date field, Length with − and +, "Ends Sun 10 Jan" small under Length
- Each week: a row a day. A training day's label is bold and dark, a rest day's grey with "Rest"
- Workouts on a day are grey pills with the × inside
- A + at the end of each row opens a popover of all workouts, one line each. The list underneath
  never changes - this replaces the typed search field
- Pills drag from day to day. The row it would land on is tinted, its old place shows a dashed
  pill

## Workout editor

Artboards: Workout editor, with last time; Workout editor - dragging an exercise.

```
src/screens/Workout.svelte           with saved: true
```

- "Workout · Mondays in Hypertrophy" under the name. Done (mint) at the top
- Each exercise card: name, ⋮ (delete and the rest), then Sets, Reps and Kg fields side by side
- Kg may stay empty - a grey dash. Reps take a range as now
- Under the fields, after a hairline: "Last time" and its date in small grey, then that
  session's sets in regular grey, wrapping
- Press and hold anywhere on a card to drag it

## Header, sync and settings

Artboards: Sync panel, Settings.

```
src/components/SyncMenu.svelte, src/components/sync-menu/
src/screens/Settings.svelte
```

- Sync opens as a popover under its button like the ⋮ menus - without a pointer or close button
- Inside: "Sync and backup", a GDrive | WebDAV | File switch ("Google Drive" where it fits on one
  line), a pale green status card ("Synced", "2 minutes ago"), then Sync now (mint) and
  Disconnect side by side
- Settings is a full screen from the gear: Display (kg | lb, Auto | Light | Dark), Data (Export
  CSV, Import CSV, Delete all data in red), then Install app, Feedback, Privacy, Ko-fi and the
  version small at the foot

## Data changes

```
src/lib/types.ts
src/lib/workouts/saved.ts, blocks.ts, workouts.ts
src/lib/csv/
```

- `Workout.archived?: boolean` for saved workouts and `Block.archived?: boolean`. Absent - false.
  Sync merges it per field like any other
- Archived items are left out of every list, menu, picker and Up next. Their sessions stay in
  history and Progress
- Archiving a block that is running: ask first. It stops planning as an inactive block does
- CSV gets an `archived` column for template and block rows. Blank reads as false, so old files
  still import
- Last done: the newest done session made from that workout - by `blockId` copy ids ending in
  its id, or a new `fromId` on copies made by `planFromSaved`
- Save as workout: copies the session's exercises and sets into a new saved workout, not done
- Update <workout>: writes the session's exercises and sets back into the workout it came from,
  then `refreshCopies` the same way an edit in the editor does

## Order of work

Each step is its own branch and pull request. Tests pass and SPEC.md is updated before each.

| Step | Scope |
| --- | --- |
| 1 | Words: sessions and workouts, Progress tab, defaultName, Last done, all labels and tests |
| 2 | Look: tokens in app.css, mint action button, popovers, toast |
| 3 | Session: one open exercise, folded done ones, auto next, current set style, ⋮ |
| 4 | Today: header, main card states, Other workout, week strip, Calendar screen |
| 5 | Plan: Workouts and Blocks switch, rows with ▶, block editor popover and pills |
| 6 | Workout editor: three fields and last time |
| 7 | Progress and one exercise, chart fix |
| 8 | Header, sync popover, Settings screen |
| 9 | Archive: data, CSV, archived list, swipe, toast |
| 10 | Up next, Save as workout, Update workout |

- Steps 1 and 2 first - the rest build on their words and tokens
- Browser tests find buttons by label. Renamed labels break them - update in the same step
- Check each step at 360px and 390px wide, light and dark

## Decisions made in the build

- The workout editor keeps a row for each set - not one row of Sets, Reps and Kg fields
- The block editor has no Status, start or length - Plan's Active block box sets them
- One block is active at a time. Plan's Blocks half has an Active block box with room for one -
  a block row dragged into it becomes the one, and the box sets its start and length. Each block
  has a ⋮ menu - on its row, on the box's card and in its editor - to make it active or inactive,
  archive it or delete it
- Archiving a workout takes it off its blocks as Delete does. Undo on the toast puts it back on
  their days
- Done sets show their numbers without units - the column heads name the units
- Last session includes a session done today
- Start on Today now reads "No sessions yet" and "+ New planned workout" on a first visit
- A session started from a workout and left untouched is deleted on leaving - a look at one
  leaves nothing planned
- Up next looks back 28 days
- The wordmark, sync and the Settings gear are on the three tabs only. Other screens have a back
  link at the top in their place, with undo at its right in a session
- The undo toast stays 5 seconds
- "Show N more" shows all the rest at once
- Dark mode has its own values for the new tokens in `app.css`
