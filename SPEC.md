# Simple Gains spec

A simple local-first log for weight training.

## Overview

### Design choices

- Web app in TypeScript made with Svelte 5 and Vite, served by a Cloudflare Worker that also
  helps with Google sign-in
- PWA with a service worker - works offline in a gym with no signal and installs on a phone
- All data in IndexedDB through Dexie - the app needs no server to work and has no accounts
- Every edit writes to IndexedDB straight away - there is no save button
- On screen a logged workout is a session and a template is a workout. The code keeps `Workout`
  for both - a template is a `Workout` with `saved` true
- CSV with one row per set is the format for other tools - workouts and blocks too. The JSON
  sync file is the backup - it also carries aliases and deletes
- Exercise names are free text. Each name points to a canonical exercise through an alias so
  history groups one lift under any name
- Built-in exercises ship in the code and custom exercises live in IndexedDB - a new app version
  can add or fix built-in exercises without a database upgrade
- Order is a fractional index string on each row - a move writes one row
- Drag and drop is custom code adapted from the task list app [Dumb Tasks](https://github.com/echus/dumb-tasks)
- Runs in the latest Chrome, Edge, Firefox and Safari on phones and computers
- Sync is optional - JSON files in the user's Google Drive or WebDAV server (see Sync)

### File structure

```
index.html                  page shell
src/
  main.ts                   starts the app
  App.svelte                the header or back link, and routes between the screens
  app.css                   global styles, theme colours and shared classes
  screens/
    WorkoutList.svelte      Today - the week and the day picked in it
    Calendar.svelte         a month's calendar and the sessions of a day or the month
    Workout.svelte          one session or one workout to edit - logging, editing a past
                            session and editing a workout use this screen
    Exercises.svelte        Progress - every exercise logged, each opening its history
    ExerciseHistory.svelte  one exercise - its best set, chart and sessions
    Plan.svelte             Plan - the workouts and the blocks
    BlockEditor.svelte      one block to make or change
    Archived.svelte         archived workouts, or blocks
    Settings.svelte         theme, units, CSV, delete all, install, links and version
    Import.svelte           CSV review and summary
  components/
    ExerciseCard.svelte     one exercise - open with its set rows and last time or folded
    SetRow.svelte           set number, weight, reps and done
    OtherWorkoutMenu.svelte the "Other workout" popover on Today
    WeekStrip.svelte        the week on Today
    DayCell.svelte          one day - the same in the week and the month
    CalendarHead.svelte     the title and arrows over the week and the month
    TodayChip.svelte        the "Today" chip beside those arrows
    SessionCard.svelte      a session in a day's or a month's list
    Toast.svelte            a short message with Undo at the foot of the screen
    UndoButton.svelte       undo at the top of a session
    SyncMenu.svelte         the header's sync popover, its tabs in sync-menu/
    InstallSection.svelte   "Install app" on Settings
    Chart.svelte            SVG line chart
    MonthCalendar.svelte    the calendar's month of days
    TabBar.svelte           the tab bar at the foot - Today, Progress and Plan
    TextField.svelte        text field that writes on every key press
  lib/                      everything that is not a component, imported as $lib
    types.ts                data model
    db.ts                   IndexedDB tables
    unit-setting.svelte.ts  metric or imperial, kept on the device
    units.ts                weights kept in kg, shown in kg or lb
    startup.ts              persistent storage request
    delete-all.ts           deleting everything, to start again
    workouts/               sessions and workouts, exercises in them and sets, undo, order,
                            dates, last time, history, blocks, archive, samples
    exercises/              built-in list, normalising, matching, aliases
    csv/                    columns, export, parse, import plan, commit
    sync/                   change records, merge, sync file, engine, backends
    config.ts               what a build comes with - the Google client id
    ui/                     routes, live queries, database status, theme, icons, words, toast,
                            Plan's open half
      gestures/             drag and drop, swipe to delete and swipe for Archive and Delete
public/                     icons
tests/                      same layout as src/
  lib/                      unit tests (npm test)
  browser/                  Playwright tests of the production build by mouse and touch
vite.config.ts              build, PWA and test projects
wrangler.jsonc              Cloudflare deploy
worker/index.ts             Google sign-in helper (see PWA and hosting)
```

### Data flow

A set edit:

```
user changes weight, reps or done on a set row
  |
  v
workouts/sets.ts        writes the set to IndexedDB
  |
  v
Workout.svelte          live query sees the change and redraws the card
```

Adding an exercise:

```
user types a name and leaves the field
  |
  v
exercises/match.ts      resolves it: a known exercise, or one of its own (see Matching)
  |
  v
workouts/items.ts       points the exercise to it, and starts from last time
  |
  v
ExerciseCard.svelte     asks, only when the name looks like an exercise already logged -
                        the answer is saved as the name's alias
```

A CSV import:

```
CSV file
  |
  v
csv/parse.ts            Papa Parse reads the rows and groups them into sessions, workouts and
                        blocks
  |
  v
csv/plan.ts             runs each unique name through the matcher and finds duplicates
  |
  v
Import.svelte           review of the names that need a pick and then the summary
  |
  v
csv/commit.ts           writes aliases, custom exercises, sessions, workouts, blocks, items
                        and sets in one transaction
```

A sync:

```
any write to a synced table
  |
  v
sync/changes.ts         middleware records the time of each changed field, or the delete
  |
  v
sync/sync.svelte.ts     3 s later, or on open, focus or every minute, starts a sync
  |
  v
sync/engine.ts          pulls the other devices' changed files, merges them in (merge.ts),
                        and pushes this device's file if it changed
```

## Data

```
src/lib/types.ts               data model
src/lib/db.ts                  Dexie tables and opening with retries
src/lib/startup.ts             persistent storage request
src/lib/ui/live.ts             Dexie live queries for the screens
src/lib/ui/status.svelte.ts    whether the database can be used
```

### Model

```
Exercise     { id, displayName, movement, equipment, grip, angle, primaryMuscles[], assisted, isCustom }
Alias        { name, exerciseId }
Workout      { id, date, time, name, notes, createdAt, lastActivityAt, updatedAt, planned, blockId,
               saved, archived, fromId }
WorkoutItem  { id, workoutId, exerciseId, nameAsTyped, position, notes }
Set          { id, itemId, position, weight, reps, seconds, distance, isWarmup, done }
Block        { id, name, start, weeks, days[{ weekday, from }], createdAt, archived }
```

- `Set` is `WorkoutSet` in the code - JavaScript has its own `Set`
- A `Workout` with `saved` true is a workout on screen (a template). Any other `Workout` is a
  session

| Table | Indexes | Note |
| --- | --- | --- |
| `exercises` | `id` | Custom exercises only - built-in ones are in `built-in.ts` |
| `aliases` | `name, exerciseId` | `name` is the normalised key and is unique |
| `workouts` | `id, date` | Sessions and workouts |
| `items` | `id, workoutId, exerciseId` | One exercise in one session or workout |
| `sets` | `id, itemId` | |
| `blocks` | `id` | Training blocks |
| `changes` | `key` | When each synced row last changed (see Sync) |
| `settings` | `key` | Metric or imperial (`unit`) for showing weights, later the AI toggle |

### Fields

| Field | Note |
| --- | --- |
| Row ids | ULID |
| `Exercise.id` | Built-in - readable snake case such as `barbell_bench_press` that never changes. Custom - `custom_` and the first typed name in snake case, e.g. `custom_cable_y_raise`. A number is added if that id is taken |
| `Workout.date` | `YYYY-MM-DD` in local time. `''` for a workout (`saved`) |
| `Workout.time` | `HH:MM` or null - imported sessions can have no time |
| `Workout.createdAt` | The start - the timer counts from here |
| `Workout.lastActivityAt` | The last change while the session had not ended (see Ending) |
| `Workout.endedAt` | When Finish was pressed - or the end given by hand to a session that ended by time. The session has ended whatever its last change. Absent otherwise |
| `Workout.fromId` | The workout a session was started from by hand (`planFromSaved`) or saved as (`saveAsSaved`). A block's copy names its workout in its id instead |
| `Workout.archived`, `Block.archived` | Put away (see Archive). Absent is false |
| `position` | Fractional index (fractional-indexing) within the session or the item |
| `Set.weight` | Always kg, whatever unit it is shown in. Per hand for dumbbells. 0 or the added load for bodyweight. Negative for assistance. Null until typed |
| `Set.reps` | Null until typed |
| `Set.repsMin`, `Set.repsMax` | A range of reps to aim for in a workout and its planned copies. `reps` is null with it. Absent otherwise |
| `Set.repsPlanned` | The reps a planned copy's set started with - kept at the first change to its reps. Absent on other sets |
| `Set.seconds`, `Set.distance` | Cardio only - its time, and its distance in metres whatever unit it is shown in. Absent on a lift's set, null until typed |
| `Set.isWarmup` | A warm-up - or for cardio, an easy part |
| `Set.doneAt` | When the set was ticked - for the rest timer. Null once unticked. Absent on sets ticked before it was kept and on a workout's sets |
| `Set.done` | False until ticked. Imported sets are done unless the file says otherwise |
| `Block.start` | A Monday, `YYYY-MM-DD`. `''` for an inactive block |
| `Block.days` | `weekday` 1 (Monday) to 7, `from` - the id of the workout that day repeats |

### Storage

- Persistent storage is requested on first run - the browser can clear the data otherwise
- A database that fails to open or gives no answer in 10 seconds shows a message in place of
  the screen - an empty list would look like lost sessions

### Deleting everything

```
src/lib/delete-all.ts   every synced table cleared in one transaction
```

- "Delete all data" under Data on Settings - to start again, e.g. before importing a file again
- Two presses - the first turns it into "Delete everything?" with a note on what goes, and on
  synced devices too when sync is connected. Leaving the button forgets it
- Sessions, workouts, blocks, custom exercises and aliases go. Settings stay - units, theme and
  the sync connection belong to the device
- Each delete is recorded as any delete is, so sync takes it to the other devices
- Undo is cleared. The sample sessions don't come back - they are added once per device

## Screens

```
src/App.svelte                the header or back link, and the screen for the address
src/lib/ui/routes.svelte.ts   hash routes
src/components/TabBar.svelte  Today, Progress and Plan
src/screens/Settings.svelte   the settings page
```

Hash routes keep the system back button inside the installed app.

| Address | Screen |
| --- | --- |
| `#/` | Today |
| `#/<date>` | A day's first session, e.g. `#/2026-11-29` |
| `#/<date>/<n>` | A day's second session and on, by start time - `#/2026-11-29/2` |
| `#/calendar` | The month's calendar |
| `#/e` | Progress - every exercise logged |
| `#/e/<exerciseId>` | One exercise |
| `#/plan` | Plan. `#/blocks` from before goes to the same |
| `#/plan/<blockId>`, `#/plan/new` | The block editor - one block, a new block |
| `#/w/<id>` | The workout editor |
| `#/archived/workouts`, `#/archived/blocks` | Archived workouts, or archived blocks |
| `#/settings` | Settings |
| `#/import` | Import review |

- A link finds its session once - when the screen opens. Deleting an earlier session that day
  shifts the numbers after it - an old link to the last one then shows nothing
- The app opens into a session that has not ended - opening the phone mid-session goes straight
  back to it. Otherwise it opens on Today
- The tab bar at the foot has the app's three places - Today, Progress and Plan. It shows on
  those three pages only - a session or an editor has the whole screen
- "Loading..." shows only if the database takes over 300 ms - it is usually there at once

### Header

- Only the three tab pages have the header. It has the "simple gains" wordmark at the left - a
  link to Today. Only the wordmark is lower case. It is two-tone - "simple" in grey and "gains"
  in ink
- At the right the sync button and a gear for Settings
- The sync button carries a dot - green while synced, red when sync needs a look, none with
  sync off (see Sync)
- Every other screen has a top row in place of the header - a back link to its tab at the left.
  A session has undo at the right

| Screen | Back link |
| --- | --- |
| One exercise | Progress |
| Block editor, workout editor, Archived | Plan |
| Any other - a session, the calendar, Settings, Import | Today |

### Look

```
src/app.css   theme colours and the shared classes below
```

- White cards with a faint ring on a grey page - radius 16px (`--radius-card`)
- Menus and popovers float under their button - radius 16px (`--radius-float`) and a deeper
  shadow (`--shadow-float`). One line for each item, at least 44px tall
- One green for everything done - a fresh, slightly teal mint (#4ade80). The tick is filled
  with it and so are done days. Done set rows are washes of it and "In progress" is written in
  it - a deeper shade on white so it reads
- Dashed means planned - a dashed outline with no fill
- `.primary` is the one main action on a screen - a mint fill (`--action`) with dark ink
  (`--on-action`), e.g. Start, Continue, Save and Done. It is the one mint that does not mean done
- `.secondary` is an outlined quiet button - e.g. New workout, New block and Other workout
- `.page-title` is a page's title. `.group-label` is the quiet label over a group, e.g. "Last
  session". `.rows` is a card of rows with hairlines between
- Body text is 15px. Titles, the wordmark and the set numbers are larger
- Switches across the app give each option the same width - whatever its words

### Settings

```
src/screens/Settings.svelte            the page
src/components/InstallSection.svelte   "Install app" (see PWA and hosting)
src/lib/unit-setting.svelte.ts         kg or lb, kept on the device
src/lib/ui/theme.svelte.ts             Auto, Light or Dark, kept on the device
```

| Group | Rows |
| --- | --- |
| Display | Theme Auto, Light or Dark, then Units kg or lb |
| Data | Export CSV, Import CSV (see CSV), Delete all data (see Deleting everything) |
| Install app | A card until the app runs installed |
| Foot | Feedback, Privacy and Ko-fi links, and the version |

## Today

```
src/screens/WorkoutList.svelte          the page
src/components/OtherWorkoutMenu.svelte  Other workout
src/components/WeekStrip.svelte         the week - a row of the calendar
src/components/SessionCard.svelte       another day's sessions
src/lib/ui/calendar.svelte.ts           the day picked - shared with the calendar
src/lib/workouts/saved.ts               last done and Up next
```

The week sits at the top with today picked. Under it the picked day's date ("Monday 7 Dec").
On today one main card with one thing to do follows - the first row that holds decides it.

| Today holds | Main card |
| --- | --- |
| A session going or paused | "In progress", its name, its exercises with sets done ("2/3 sets"), "Continue <name>" |
| A session planned for today | The block line ("Hypertrophy · week 2 of 6"), its name, its exercises with their set counts, "Start <name>" |
| No block running, nothing done today, a workout done in the last 28 days | Up next - "Up next · last done Wed 2 Dec", its name, its exercises, "Start <name>" |
| Sessions done today | A card for each - a tick, its name, "Today · 52 min" |
| No sessions of the user's own and no workouts | "No sessions yet", "Start a session" and "+ New planned workout" |
| Anything else | "Nothing planned" - up to 3 workouts by last done, each with a ▶ to start it, and "All workouts". A "Start empty" link under the card. "<block> · rest day" over it while a block runs |

- The card of a session going or planned for today opens it from a tap anywhere on it - the
  button's link covers the card
- Up next is the workout done longest ago among those done in the last 28 days and not today
  (`upNext`). Archived ones never count
- Starting a workout plans a copy of it for today and opens it (`planFromSaved`, see Planned
  sessions). Start empty and Start a session open an empty session (`newWorkout`)
- "Other workout" under the main card - not on first use or with Nothing planned. It says "Start
  another workout" when today's sessions are done and there is no main card. A popover
  with the running block's other workouts each with their weekday - or with no block the 3 last
  done with their day. Then "All workouts ›" to Plan and "Start empty"
- Sessions done earlier today show under a main card that has something still to do - as on the
  calendar ("Also today")

### The week

- 7 days from Monday - a row of the calendar's month with each day the same (see Days). Not on
  first use with no samples
- Its title is "This week", "Last week", "Next week" or its days ("30 Nov – 6 Dec")
- ‹ and › step a week back or on and keep the weekday. They go as far as the calendar's months
- A tap on a day picks it. Another day than today lists its sessions as the calendar does or
  says "Nothing planned" ahead and "No sessions" before
- Away from today a grey "Today" chip beside the arrows picks today again - as on the calendar. So does a tap on the
  Today tab while on Today. A mint dot on the Today tab shows another day is picked
- "View calendar ›" at the foot of the card on the right opens the month on the day picked. The
  day picked is the calendar's too - picking one on either shows it on the other
- The day picked is kept while the app is open and goes back to today once the app has been in
  the background for 15 minutes

## Logging a session

```
src/screens/Workout.svelte           the session screen
src/components/ExerciseCard.svelte   one exercise - open or folded, its menu, last time and sets
src/components/SetRow.svelte         one set
src/lib/workouts/workouts.ts         new, going, paused or ended, length
src/lib/workouts/items.ts            add, change, move and delete an exercise
src/lib/workouts/sets.ts             add, edit, move and delete a set, typed numbers
src/lib/workouts/order.ts            fractional index order
```

### Starting

- From Today or Plan (see Today) - a planned copy of a workout, a block's planned copy or an
  empty session
- An empty session has today's date, the current time and a name from its day, e.g. "Thursday
  session"
- A copy of a workout started by hand and left untouched is deleted on leaving - a look at one
  does not leave a session planned. A block's copy stays
- A session left with no exercise, no note and its first name is deleted - stray taps on Start
  empty do not fill the calendar. The name from before ("Thursday workout") counts as a first name
  too

### Session header

- The name as a field. At its right the timer and ⋮. Under the name its day and start time,
  e.g. "Thu 26 Nov · 6:05 pm" in the browser's own date and time format
- A tap on the start time changes it in the browser's time picker. An ended session shows its end
  too, e.g. "6:05 pm – 7:10 pm". The end changes the same way. Each is one undo step
- A blank time shows "Add start time" or "Add end time" in an ended session
- The timer shows the length with seconds, e.g. "20:41" or "1:02:05". A green dot sits before
  it while the session is going (see Ending). A planned session shows "Planned" or "Missed" in
  its place
- Under the header a bar with a segment for each exercise - filled as its sets are done. Only
  while the session is planned, going or paused and has two exercises or more
- The session note shows once it has text or after Add note

| ⋮ item | Shows | Does |
| --- | --- | --- |
| Add note | The session note is empty | Shows the note and puts the caret in it |
| Update <workout> | The session came from a workout not archived or deleted and has a named exercise | Asks "Replace <workout> with this session?" on the same row - undo does not cover the workout. The workout then takes the session's exercises and sets (`updateSavedFrom`). Its block copies not started yet follow it |
| Save as workout | The session was started empty and has a named exercise | A new workout from the session's exercises and sets, none done (`saveAsSaved`). The session then counts as started from it |
| Delete session | Always | Asks "Delete this session?" on the same row - undo can't bring a whole session back because the screen goes with it. Then back to Today |

- Update and Save as workout confirm with a toast, e.g. "Updated Upper A"

### One open exercise

One exercise is open while a session is planned, going or paused - the others fold.

- The open one is the one tapped, else the first with sets left
- Ticking the last set of the open one opens the first with sets left
- With every exercise done they all fold and "Finish workout" shows under them (see Ending). A
  tap still opens one
- An exercise added opens
- An ended session and a workout keep every exercise open
- A folded exercise is one line. A done one is pale green with its sets and top set, e.g.
  "4 sets · 8 × 72.5 kg" - for cardio its totals - and a tick at the right under the sets' ticks. Another shows its sets done, e.g.
  "0/3 sets". A tap opens it

An open exercise's card, top to bottom:

- The name as a field, the rest timer and ⋮ - History (once named), Add note (while the note is empty) and Delete
  exercise. Delete has no confirm - undo brings it back
- "Last time · ..." in one grey line (see Last time)
- The exercise note - only once it has text or after Add note
- The column heads once - SET, KG or LB, REPS. Cardio has TIME and its distance unit
- The set rows, then "+ Add set"

The rest timer counts up from the last set ticked in the session - a timer icon and "1:23". It
shows on the open exercise while the session is going and the exercise has a set left to do.

### Set row

| Part | Tap | Other |
| --- | --- | --- |
| Set number | Toggles warm-up | "1", "2" for working sets without the warm-ups. "W" for a warm-up. Grey |
| Weight | Decimal keypad (`inputmode="decimal"`) | |
| Reps | Number keypad (`inputmode="numeric"`) | |
| ✓ | Toggles done | Only once the set has a weight and reps or planned reps - 0 kg counts. The tick pops in, filled green |

- A set ticks itself when its reps were typed in and the row is left - Enter in the reps field
  or a tap outside the row. Its weight can be typed or kept from the set above or the plan -
  the weight often stays the same. The set must have a weight. Not on a key press - "1" on the
  way to "12" is not done
- Reps filled from the set above or from a plan do not count as typed
- A tap inside the row (the tick or the other field) is not leaving it. Safari gives no focus to a
  tapped button - the row goes by the tap's pointerdown because it comes before the field's blur
- A press elsewhere that blurs the field (such as "Add set") gets its click first. The tick waits
  for it so folding the card cannot swallow the press. It then goes by the set as stored
- For cardio both time and distance must be typed. Auto-ticking is one undo step of its own

| Set | Row | Numbers |
| --- | --- | --- |
| Done | A wash of the done green, the tick filled | As text |
| Current - the first not done | Grey, the tick ringed in the done green | In white boxes |
| Later | Plain | Grey |
| In a workout (a plan) | Plain, no tick | In grey boxes |

- The row fits a 360 px wide screen
- Numbers have no units - the column heads name them. They are not bold. A blank field shows a
  faint "–"
- The whole column is the field's label - a tap anywhere in it lands in the field
- A tap into a field selects its number so typing replaces it. A second tap places the caret
- A done set shows its numbers as text in place of the fields - laid out the same so nothing
  moves. A double-click or double tap makes them fields again - Enter or leaving the row puts
  the text back. The set stays done throughout
- Units on Settings switch the whole app between kg and lb. Weights are kept in kg and only shown
  and typed in the unit picked - switching shows every weight in the other at once
- Shown in kg to 0.01 and in lb to 0.1 - a weight typed in lb reads back as typed (`units.ts`)
- The database before version 2 had a unit on each set. The upgrade converts sets in lb to kg
- Before version 3 every name was a custom exercise. The upgrade moves one whose name is a
  built-in exercise's name or alias, word for word, onto it - and its items and aliases. Any
  other stays custom
- Every change writes on input - leaving the app mid-edit loses nothing

### Adding sets and exercises

- Typing a working set's weight or reps fills the sets below it that are not done - each takes
  the new value while it is blank or still has the old one. Which sets follow is settled at the
  first key press after the field gets focus - a half-typed value, such as 10 on the way from 100 to 1, picks up no other
  set. A set given a value of its own keeps it. Warm-ups neither lead nor follow. One undo step
  takes it all back
- "+ Add set" under the sets adds a set. It copies the last set's weight, reps and warm-up and
  starts not done
- "Add exercise" under the exercises adds an empty exercise, opens it and puts the caret in its
  name. It has no exercise (`exerciseId` '') until it is named. Letters typed before the name
  field shows go into it - on iPhone the tap focuses a hidden field first, so the keyboard opens
- A new exercise starts from last time - once named, its one blank set becomes a set for each
  set done there, warm-ups too, with their weight and reps. None of them done. A set already
  typed in keeps its values
- The exercise name at the top of the card is a field. A new name changes the exercise for that
  item only - past sessions keep theirs. A blank name puts the old one back, or leaves a new one
  unnamed
- Matching is silent - there is nothing to pick. The card always shows the name as typed. The
  name saves on Enter or when the field is left (see Matching)
- Asked only when a logged exercise's name has every word of an unclear name and more - a more
  exact name for the same lift (see Matching). A tinted box under the name. One: 'Is "shoulder press" the same exercise as Dumbbell shoulder press?' with Yes and
  "No, it's its own". More: '"shoulder press" could be either of two exercises you've logged.
  Which is it?' with a pill for each and "Neither, it's its own"
- Sets go on being logged meanwhile, under an exercise of its own. The answer is saved as the
  name's alias - never asked again
- Undo while a name is typed drops the name - the Undo button does not take the focus and undo
  lets go of the field itself

### Cardio

The built-in cardio exercises are logged with time and distance in place of weight and reps.
The rest of the card works as for a lift - ordering, swiping away, undo, last time, blocks and
sync. Only a built-in exercise is cardio - a custom one is always a lift.

| Part | Cardio |
| --- | --- |
| Set number | Toggles an easy part - "E". Hard parts are numbered without the easy ones |
| Time | First. Shown with units - "1h 30m 5s", "20m". Typed in any of the forms below, on the full keyboard - units need letters |
| Distance | Optional. km or miles - they follow the units on Settings as weights do. Swimming takes metres or yards - pools are measured in them |
| ✓ | Once the part has a time or a distance |

| Typed | Time |
| --- | --- |
| "1h 30m 5s", "1h30m5s", "1 hr 30 min 5 sec" | 1h 30m 5s |
| "30 mins", "30m", "30 minutes" | 30m |
| "28.5 mins", "28,5 min" | 28m 30s |
| "1h 30" | 1h 30m - a number left bare last takes the next unit down |
| "1:30", "1.20", "1:05:00" | 1m 30s, 1m 20s, 1h 5m - a dot counts as a colon. Each part after the first is under 60 |
| "1.5", "1.75" | 1m 30s, 1m 45s - any other decimal is minutes |
| "130", "2000" | 1m 30s, 20m - plain digits fill from the right as on a timer |

- Each unit once and biggest first - "30s 1m" is refused
- A time field empties as it gets focus and shows its time in grey behind - digits fill from the
  right, so a time is always typed afresh. Selecting the old time instead is unreliable - Safari
  drops the selection on a tap. Left without a key pressed, the field keeps its time
- Typing a part's time or distance fills the parts below of the same kind - a hard part the hard
  ones, an easy part the easy ones
- "Add set" after an easy part that follows a hard one adds both again - a round of intervals is
  one press and one undo step
- The done parts add up in a quiet line under the sets - "8 intervals · 16m · 2.4 km". The
  count shows from two hard parts. Easy parts count in the time and distance
- Effort, speed or incline go in the note

### Ending

A session ends when Finish is pressed or else by its last change - any change that goes
through undo from a tick to a note.

- "Finish workout" shows under the exercises once every set is done. "Finish session" in the ⋮
  menu ends it with sets left - not shown in a session with no exercise
- Finish while going ends the length at now. Finish while paused ends it at the last change - the
  timer never jumps
- Finish goes to Today with a toast - its Undo takes the finish back
- For 30 minutes after Finish the session can be resumed - "Resume workout" under the exercises or
  "Resume session" in the ⋮ menu. The timer goes on from the start with the break counted in

| Time since the last change | The session is | The timer shows |
| --- | --- | --- |
| Under 10 minutes | Going | Start to now, ticking |
| 10 minutes to two hours | Paused | Start to the last change, standing still in a fainter grey |
| Two hours or more | Ended | Start to the last change |

- The length is always start to last change, so the timer never drops back once it stops
- A change while paused counts the break as part of the session and the timer jumps on to now
- A start changed by hand (`setStart`) keeps the end and is not activity - a paused session stays
  paused. An end changed by hand (`setEnd`) earlier
  in the day than the start is the next day's if that makes 12 hours or less. A start after the
  end or a time still to come is refused with a toast
- Once ended, changes no longer move the last change - fixing a typo the next day leaves the
  length alone. The app no longer opens into it and Today drops "In progress"
- A session that ended with no change after its start has no length - an import without
  `ended_at` gives one. Its cards show no length and its timer says "Ended"

### Sample sessions

```
src/lib/workouts/samples.ts   add and remove the samples
```

A first visit shows four sessions from the last two weeks - an upper and lower split that is a
little heavier the second week. Today, last time and history then show what the app does.

- Added once per device and only with no sessions and no sync
- A note on Today says what they are and when they go - with "Delete them now"
- They go when the user starts a session, connects sync or imports a CSV file
- Fixed ids (`sample-1`) - two new devices that sync have one set
- None in automated browsers (`navigator.webdriver`) - the browser tests start empty

### Last time

```
src/lib/workouts/last-time.ts   the lookup and the line's wording
```

One grey line under an open exercise's name - "Last time · 3 sets of 8 × 60 kg, 6 × 62.5 kg".
Last time is the latest earlier session where the exercise has a done working set. It goes by
`exerciseId` - the name typed there does not matter. For cardio it is the latest with a done
part, easy parts too.

- Reps first, then the weight with its unit - the first number is always reps
- A run of the same weight and reps is one part - "3 sets of 8"

| Sets last time (kg, reps) | Line |
| --- | --- |
| 60 8, 60 8, 60 8 | 3 sets of 8 × 60 kg |
| 60 8, 60 8, 60 6 | 2 sets of 8 × 60 kg, 6 × 60 kg |
| 60 8, 62.5 6, 62.5 5, 57.5 10 | 8 × 60 kg, 6 × 62.5 kg, 5 × 62.5 kg, 10 × 57.5 kg |
| 60 8 | 8 × 60 kg |
| −20 8, −20 8 | 2 sets of 8 × −20 kg |
| None | No line |
| Cardio: 1m, easy 1m 30s, eight times | 8 × 1m, easy 1m 30s |
| Cardio: 20m over 5 km | 20m · 5 km |

### Gestures

| Gesture | On | Does |
| --- | --- | --- |
| Hold, then move | Set row anywhere, exercise card outside its sets | Drag by finger - as tasks in Dumb Tasks |
| Press and move | Set row anywhere, exercise card outside its sets | Drag by mouse |
| Swipe left | Set row | Delete - undo brings it back |
| Swipe left | Plan's rows | Archive and Delete buttons (see Plan) |
| Swipe left | Archived's rows | A Delete button |
| Tap | Fields, ✓, set number | Edit, done, warm-up |
| Mouse | × on a set row on hover, just left of the tick (windows 420px and wider), the exercise's ⋮ menu | Delete |

- A finger picks up after a 200 ms hold. Moving first scrolls the page - the set rows fill the
  screen and a finger scrolling lands on them. A quick tap still edits, ticks or toggles
- A mouse picks up once it moves 8 px
- A hold picks up from a field too, even one being typed in - the field is left and saved
  first. A mouse in a field also drags on a clear move up or down. Moving sideways first
  selects text
- Only sets swipe away at once. Exercises and sessions are deleted from a menu - too much to
  lose to a stray swipe
- A move of more than 8 px that is at least 1.5 times more sideways than up or down becomes a
  swipe. Anything else scrolls the page
- A set let go past 40% of the row's width or flicked is deleted. Less - the row springs back
- A swipe that starts within 20 px of either screen edge is ignored - the edges belong to the
  browser's back and forward gestures

### Undo and redo

```
src/lib/workouts/undo.svelte.ts      the steps and writing them back
src/components/UndoButton.svelte     undo in the header, as in Dumb Tasks
```

- Every change to the open session is a step - edits, ticks, adds, deletes and moves
- A step reads the whole session before and after the change. Undo and redo write back only the
  fields that changed - a change made since to another field stays
- The key presses of one visit to a field are one step
- Deletes come back with the same ids and positions
- The history covers the session on screen and is cleared on leaving it
- Undo is a button in the header on a session only. A delete or a tick does not ask first, so
  undo is always one tap away. Redo is on the keyboard only - on a phone it is almost never
  wanted
- ⌘Z and ⇧⌘Z (Ctrl+Z and Ctrl+Y) outside text fields - inside one the browser's own text undo
  applies
- Up to 100 steps

## Plan

```
src/screens/Plan.svelte               the Plan page - Workouts or Blocks
src/screens/BlockEditor.svelte        one block to make or change
src/screens/Archived.svelte           archived workouts, or blocks
src/lib/ui/plan-tab.svelte.ts         which half of Plan shows, kept while the app is open
src/lib/ui/gestures/swipe-actions.ts  swipe left for Archive and Delete
src/lib/workouts/saved.ts             a new workout, the list with last done, Up next
src/lib/workouts/blocks.ts            blocks, the copies they plan, archive
```

A Workouts | Blocks switch at the top - Workouts first. Saving or deleting a block comes back to
Blocks.

Workouts:

- "+ New workout" opens a new empty workout in the editor
- A search field by name once there are more than 3 workouts
- "In current block" - the running block's workouts in the week's order, each with its weekdays,
  e.g. "Mon, Thu"
- Then the rest by last done - "Last done 12 Oct" or "Not done yet". Past 5 a "Show N more" row
  shows the rest
- A row opens the workout editor. Its ▶ starts the workout today (see Today)

Blocks:

- "+ New block" opens the block editor
- "Active block" - a box with room for one block: the one running, else the next to come
  - The block as a card - its name, "Week 2 of 6" (or "6 weeks, not started yet"), a bar with a
    segment for each week, its dates and its training days. A tap opens it
  - Its start and length are two grey chips - "Mon 30 Nov for 6 weeks". The start (`DateChip`)
    opens the date picker and moves the block. The length (`WeeksChip`) opens a list of 1 to 52
    weeks. The line under the name gives its end - "Week 2 of 6 · ends Sun 10 Jan"
  - A ⋮ at its name's right opens its menu - Make inactive, Archive block and Delete block. Archive
    and Delete ask first, as its planned sessions go
  - Empty, the box is dashed and says "No active block" and how to fill it
- Other blocks under it - to come first, then the ones not scheduled, then past ones newest
  first. A row has the block's name and its week as seven small bars, Monday to Sunday - green on
  a training day. No dates - they are not active. A tap opens the block. Past 5 the rest wait
  behind "Show N more"
- A block row dragged into the box becomes the active block, from this week's Monday
  (`block-drag.ts`). A mouse drags at once. A finger holds still for 350 ms first, so a scroll or
  a swipe on the row stays one. A copy of the row follows the pointer. While it moves the box is
  outlined green and says what a drop does. Under the pointer it fills pale green
- Each row has a ⋮ menu - Make active, Archive block and Delete block. Delete asks first. Make
  active does what the drag does - for a keyboard or a screen reader too. Focus then moves to the
  block in the box. The menu lies over the page under its ⋮ and closes on a scroll
- A drag let go outside the box leaves the block as it was and stays on Plan
- Each change is saved at once, as the editor's Save does. A toast says what changed -
  "Strength active from Mon 30 Nov. Hypertrophy made inactive" - with Undo. Undo puts every block
  back as it was (`putBlocksBack`)

On both halves:

- An "Archived workouts N ›" or "Archived blocks N ›" row at the foot of each half once it has
  anything archived - it opens that half's archived list
- Swipe left on a workout row or a block row shows Archive and Delete. Delete asks on its first
  tap. The running block's card has no swipe
- Archive asks on its first tap too for a workout a block repeats or a block with dates. Else a
  long swipe - past 60% of the row - archives at once
- The swipe is touch only

### Workouts

A workout is a plan with no day - its exercises and the sets to aim for. Blocks repeat them. It
is a `Workout` with `saved` true - a template in the code.

- Made with New workout or from a session with Save as workout
- Stored with `saved` true, `planned` true and no date - the calendar, history, last time and
  resuming read done or dated sessions and never see it. The CSV has its own rows for it
  (see Workouts and blocks in CSV)
- It opens in the workout editor - the session screen with no date, timer, note, done ticks or
  undo. Under its name "Workout · Mondays in Hypertrophy" names the blocks that repeat it. Done
  at the top goes back to Plan
- Every exercise is open. A row for each set and the numbers in grey boxes
- Reps take a number or a range - "10-12", "10–12" or "10 to 12", shown "10–12". The reps field
  has the full keyboard - the number keypad has no dash
- An exercise added fills its sets from last time - as in a session
- A workout left with no name and nothing in it goes - as an empty session does. A block that
  repeated it rests on those days
- ⋮ has Archive workout and Delete workout. Each asks first when a block repeats it and names
  the blocks, e.g. "Delete? Hypertrophy will rest on its days". Delete also asks with no
  block. Either way the blocks rest on its days and their copies still to come go
- Last done is the day of the newest session started from it - by `fromId` or by a block copy's
  id that ends in the workout's id (`sourceOf`, `listSaved`). Sessions still planned do not count

### Planned sessions

```
src/lib/workouts/workouts.ts   a planned session starting (markActivity)
```

A copy of a workout on a day, planned by a block (see Blocks) or for today by a ▶ or Start on
Today or Plan (`planFromSaved`). Its sets are what to aim for, none done. A copy for today has
the workout's name, no block and `fromId` set - its workout changing later leaves it as it is.

- `Workout.planned` - true until it starts. Its time is blank
- A set with a range shows it grey in the empty reps field, e.g. "10–12". A tick with no reps
  typed takes the top of the range as the reps done - 12
- A set planned with a number has it as its reps. The field shows it in grey again once cleared
  (`Set.repsPlanned`) and a tick takes it

| When it changes | The planned session |
| --- | --- |
| Before its day | Stays planned - it is being planned |
| On its day | Starts - its time and the timer from now, going as any session |
| After its day (missed, filled in later) | Done that day, with no time running |

- Its header says "Planned" in place of the timer - "Missed" once its day has gone untouched.
  Its card on the calendar says the same
- The calendar steps on up to a year ahead. A tap on a later day lists its planned sessions
- The calendar gives a day with only planned sessions a dashed grey outline and no fill. Done
  days are filled with the done green. A planned or missed session's card on the calendar is a
  dashed outline too
- The app never opens into a planned session

### Blocks

```
src/lib/workouts/blocks.ts            save and delete a block, and plan its sessions
src/components/DateChip.svelte        a block's start as a date chip over the date picker
src/components/WeeksChip.svelte       a block's length as a chip over a list of 1 to 52 weeks
src/lib/ui/gestures/block-drag.ts     a block row dragged into Plan's Active block box
src/lib/ui/gestures/day-drag.ts       a workout dragged from one day of the week to another
src/components/MonthCalendar.svelte   the line naming each block in the month
```

A block is a named run of weeks, the same each week. Each weekday is rest or a workout -
"Upper A" on Monday, "Lower A" on Wednesday.

- Active or inactive - an inactive block keeps its days and weeks with no start. It plans
  nothing and is not on the calendar. Made inactive its planned sessions to come go - as on a
  delete. Plan lists it under Other blocks. A block over already keeps its dates but is not active
- One block active at a time (`makeWay`). A block saved active makes each other block not over
  yet give way - one begun before it that runs into its weeks ends the Sunday before it starts,
  any other one to come is made inactive. Each plans again from today
- Weeks run Monday to Sunday - so a block lines up with the calendar's rows. A start on another
  day moves back to its Monday
- A new block is inactive and 4 weeks long until it is dragged into the Active block box. 1 to
  52 weeks

The block editor:

- The name is the title and a Save pill sits at its right
- Save goes back to Plan. The block keeps its dates - only the Active block box on Plan sets them
- "Each week" - a row for each day. A training day's name is bold. A rest day says "Rest"
- The day's workouts are pills with an × inside to take one off. A + at the row's end opens a
  popover of the workouts not archived and not on that day yet
- Pills are dragged from one day to another - or moved a day at a time with the up and down
  arrows. A workout goes on a day once - its copies would be one
- Nothing is written before Save. Cancel leaves it as it was
- A ⋮ beside Save, for a block saved already - Archive block and Delete block. Delete asks first.
  Archive asks first for an active block, and offers Undo on a toast

```
Save
  ↓  delete the block's sessions still planned, from today on, that it no longer wants
  ↓  plan a copy for each of its days from today to its end where the block has none
```

- A copy has the workout's name, its exercises with their notes, and every set with its
  weight, reps or range and warm-up, none done. Not the workout's note
- A copy is a planned session (see Planned sessions) with `Workout.blockId` set
- Saving writes only what changed - a planned copy the block still wants stays as it is because
  another device may have started it. Its id comes from the block, the day and the workout it
  repeats - a day changed to another workout gets a new copy
- Leaving a workout changed on that visit brings its copies not started yet, from today on, in
  line with it - name, exercises and sets. Once on leaving and after the last edit is written -
  not on each key. Update <workout> from a session does the same
- A copy changed by hand before its day keeps its changes until its workout changes - then
  it takes the plan again
- The copy's rows take ids from the copy and their place - so this writes only what changed and
  takes away what the plan no longer has
- Sessions started or done stay as they are when the block or its workouts change or the block
  is deleted
- Deleting a block takes its planned sessions with it
- No progression - the weights stay as planned until changed by hand

Blocks from before workouts repeat a logged session. Opening Plan or a block turns each such
session into a workout with the id `s<session id>` and plans the block again from it. The id is
the same on every device - sync makes one of it and a second pass changes nothing. The logged
session stays as it was.

The calendar names each block with a day in the month in a quiet line under the month - its
planned days already show where it runs. "Hypertrophy · week 3 of 8" while it runs, "starts Mon
30 Nov, 8 weeks" before it, "ended Sun 24 Jan" after it. The line opens the block.

### Archive

```
src/lib/workouts/blocks.ts    archiveSaved and archiveBlock
src/lib/ui/toast.svelte.ts    one toast at a time
src/components/Toast.svelte   the toast
src/screens/Archived.svelte   the archived workouts, or blocks
```

Archive puts a workout or a block away. Archived ones are out of Plan's lists, Today, the menus
and the pickers. Their sessions stay in history and Progress.

| Item | Archiving it | Unarchived |
| --- | --- | --- |
| Workout (`archiveSaved`) | Takes it off every block that repeats it - as a delete does. They rest on its days and its copies to come go | From Archived - on no block until put on one again |
| Block (`archiveBlock`) | Clears its start - it plans nothing as an inactive block does. Its planned sessions to come go | From Archived - inactive |

- From a swipe on Plan or Archive workout in the workout editor's ⋮
- A toast at the foot - "Archived Arms" and Undo - for 5 s. A new toast takes the old one's place
- Undo on the toast puts it back as it was - a workout on its blocks' days, a block on its dates.
  Both plan again from today
- Archived workouts (`#/archived/workouts`) lists them by last done. Archived blocks
  (`#/archived/blocks`) lists the blocks. Each row has Unarchive. Swipe left for Delete
- `archived` syncs as any other field

## Drag and drop

```
src/lib/ui/gestures/drag-and-drop.ts   sortable action, press to drop
src/lib/ui/gestures/drag-layout.ts     where the row lands and the rows parting
src/lib/ui/gestures/drag-preview.ts    the copy under the pointer
src/lib/ui/gestures/drag-scroll.ts     scrolling near the top and bottom of the screen
src/lib/ui/gestures/drag.svelte.ts     an exercise drag folding the cards
src/lib/ui/gestures/swipe-delete.ts    swiping a set away
src/lib/ui/gestures/swipe-actions.ts   swiping a Plan row for Archive and Delete
src/lib/ui/gestures/day-drag.ts        a workout dragged between days in the block editor
```

Custom code for mouse and touch - the browser's drag and drop is unreliable on touch and cannot
show the rows parting.

- One Svelte action `sortable` for any list - the exercise list and the set list in each
  card use the same code. It is given the handle and the move to call
- Each list is its own `ul` and a row moves only within its own list
- A set cannot move to another exercise - deleting it and adding it there is quicker than
  aiming at another card
- Rows are only the direct `li` children of a list - a card's set list does not count as rows
  of the exercise list
- A drop calls back with the moved id and the id it lands before. The caller writes the new
  position

### Changes from the Dumb Tasks code

The drag files start as copies of [`src/lib/ui/drag-*.ts`](https://github.com/echus/dumb-tasks/tree/main/src/lib/ui) in Dumb Tasks.

| Dumb Tasks | Simple Gains |
| --- | --- |
| Long press anywhere on the row picks up | The same for a set. An exercise anywhere on its card but its sets |
| Tasks, buckets and tabs in the code | Any list given to the action |
| Moves between lists and onto tabs | No moves between lists |
| One row height | Exercise drag collapses the cards first |
| Swipe to delete a task | Swipe to delete a set. Swipe a Plan row for Archive and Delete |

### Dragging an exercise

A card with many sets can be taller than the screen. So an exercise drag goes like this:

```
pick up anywhere on the card but its sets
  |
  v
a copy of the card's head lifts off at once and follows the finger. Every card folds to
its head in 140 ms underneath. The page scrolls to keep the picked card where it was as far
as it can - past that the copy glides to the finger
  |
  v
row heights are measured on the folded cards
  |
  v
drag as in any list - the other cards slide out of its way
  |
  v
drop - each card is open or folded again as before
```

## Exercise naming

```
src/lib/exercises/built-in.ts         built-in exercises
src/lib/exercises/normalise.ts        name to alias key
src/lib/exercises/match.ts            alias lookup and fuzzy scores
src/lib/exercises/aliases.ts          saves aliases and custom exercises
tests/lib/exercises/name-examples.ts  typed names with the exercise they must match
```

### Built-in exercises

The exercises that ship with the app. Any other exercise is a custom one, made for a name that
matches none (see Matching).


- About 100 common lifts and 27 cardio exercises, written by hand in `built-in.ts` - id, display
  name, `movement`, `equipment`, `primaryMuscles`, `grip`, `angle` and aliases
- Cardio covers machines, outdoor sessions and classes, e.g. Treadmill, Air bike, Cycling, Spin
  class and HIIT. A plain "Cardio" is there for a session with no name of its own
- Yoga and Pilates are cardio too - they are logged as a time
- No assisted exercises yet - an assisted lift stores its weight as a negative number, and the
  "assist" field that does that is not built
- `movement` is one of squat, hinge, lunge, horizontal push, vertical push, horizontal pull,
  vertical pull, carry, isolation, core or cardio
- Built-in ids are kept forever and never removed - exported CSV files hold them
- Built-in aliases cover only names with one clear meaning, e.g. "RDL" or "OHP"
- Names that mean different lifts in different gyms get no built-in alias, e.g. "French press" -
  the user picks once and the alias is saved

### Normalising

`normalise` turns a name into an alias key. The steps run in this order.

| Step | Example |
| --- | --- |
| Lower case and single spaces | "  Bench  Press" → "bench press" |
| Punctuation and hyphens to spaces | "T-bar row" → "t bar row" |
| Equipment shorthand expanded | "DB curl" → "dumbbell curl", "BB" → "barbell", "KB" → "kettlebell" |
| Plurals to singular | "curls" → "curl", "presses" → "press", "flies" → "fly", "ups" → "up". Words that end in "ss" keep it - "press" |
| Filler words dropped | "row with dumbbells" → "row dumbbell" |

Lift names such as "RDL" are aliases and not shorthand - they stay out of `normalise`.

### Matching

The user never sees matching - a name is placed without asking, and asked about only when it
cannot be.

```
typed name
  |
  v
normalise               alias key
  |
  v
alias lookup            a saved alias, or a name or alias word for word - that exercise
  |
  v
fuzzy score             against every alias and display name, best score for each exercise
  |
  v
strong match            that exercise
  |
  v
history                 logged exercises whose name has every typed word and more - a more
                        exact name for it ("shoulder press": Dumbbell shoulder press):
                        any - an exercise of its own for now, and the card asks
                        none - an exercise of its own
```

- An exercise of its own takes the typed name. The same name again finds it, so its history
  builds up - for one person a name nearly always means the same lift
- A word in common is not enough to ask - "shoulder press" and Leg press share "press". Nor is
  an alias - only the exercise's own name counts
- History never links a name by itself - "shoulder press" may mean the machine when only the
  dumbbell one has been logged. It only decides whether to ask
- A wrong silent merge would mix two lifts' numbers unseen. Two names for one lift only split
  its history, which a merge can fix later

Fuzzy score:

- Two words of 5 letters or more match when they are one slip apart - a letter missing, a letter
  added or two letters swapped
- A changed letter is not a slip - "abduction" is not "adduction" and "pushdown" is not
  "pulldown"
- A typed word also matches as the start of a word - from 2 letters for the last word, still
  being typed ("bench pr"), and from 3 for the others ("lat raise"). That orders the list only -
  a strong match needs whole words, or "abs" would be taken as hip abduction (ab-ductor)
- Names that differ only in spaces meet - "pullup", "pull up" and "pull-up"
- Score = 2 × matched words / (typed words + candidate words) - word order does not count

Starting thresholds, tuned against `name-examples.ts`:

| Score | Typed in a session | Import |
| --- | --- | --- |
| A saved alias, or one exercise's name or alias word for word | That exercise | Matched with no review |
| 0.85 or more on whole words and 0.15 ahead of the next exercise | That exercise | Matched with no review |
| 0.5 to 0.85 | Its own, asked about only as in history above | Review with the best one picked |
| Below 0.5 | An exercise of its own | Review with nothing picked |

- `name-examples.ts` pairs typed names with the right exercise id or "ask"
- No example may match the wrong exercise with no review - those sets would go under the wrong
  lift unseen
- The right exercise must be in the top 3 for at least 95% of the examples
- Names one changed letter apart are in the examples, e.g. hip abduction and hip adduction
- Wrong match found in use - add the name to `name-examples.ts`

### Aliases

- An answer on the card is saved as the name's alias - next time it is an exact match
- "No" or "Neither, it's its own" saves the name as an alias of its own exercise, so it is not
  asked again
- Undo of an answer leaves the alias - it is not part of the session
- One alias points to one exercise. A later pick of another exercise for the same name moves
  the alias. Past sessions keep their `exerciseId`
- `WorkoutItem.nameAsTyped` keeps the name as typed - the card, the history and the export show
  it
- A created exercise has only a name - its attributes stay empty

## History

```
src/screens/Calendar.svelte          the month's calendar and its sessions
src/components/MonthCalendar.svelte  a month of days in whole weeks
src/components/DayCell.svelte        one day as in the week on Today
src/lib/workouts/calendar.ts         months and weeks for the calendar
src/lib/ui/calendar.svelte.ts        the month and day shown - shared with the week on Today
src/screens/Exercises.svelte         Progress - every exercise logged
src/screens/ExerciseHistory.svelte   one exercise - best set, chart and sessions
src/components/Chart.svelte          SVG line chart
src/lib/workouts/history.ts          exercises logged with their bests, sessions of one exercise
src/lib/exercises/region.ts          whether an exercise is cardio, and its distance unit
```

### Calendar

- Opens from the week on Today on the month of the day picked there
- A month's calendar in a card and a list of its sessions under it
- The month's name at the left, ‹ and › at the right - the same head as the week. They step
  back to the first session's month and on up to a year ahead
- Weeks run from Monday and are whole - the faded days of the months either side fill them so
  a week reads the same as on Today
- Under the calendar a list is always open - one day's sessions or the whole month's. A tap on
  any day picks it - a faded one moves to its month. The same day again keeps it. The month's
  name or "Whole month" beside the line over a day's list lists the whole month
- Another month lists it whole. Back on this month today is picked again
- Away from today - another day, another month or the month listed - the same "Today" chip as
  on the week sits beside the arrows and picks today again. On a phone under 360px wide the
  chip is just its arrow, so a long month's name still fits
- Over the list a line says how many and when, e.g. "10 sessions in November", "2 sessions on
  Wed, Nov 25" or "No sessions on Tue, Dec 8". When every one listed is planned it says so, e.g.
  "1 planned session on Mon, Dec 7" - "planned" in a dashed pill
- Each session is a card of its own. It leads with its name and its length just after it, e.g.
  "52 min", its exercises under the name and its day in a small calendar block at the right
  ("Thu" over "26")
- A session that has not ended shows a green dot that breathes and "In progress" in place of
  its length
- A past session opens in the same screen as logging - editing it works the same

### Days

A day is drawn the same in the week and the month (`DayCell`) - a week on Today is a row of the
calendar. Every circle is 34px and its rings are drawn inside it - no state changes its size.

| Day | Looks |
| --- | --- |
| A session done | Its date in a mint circle |
| Only planned sessions | A dashed ring |
| Today | A dark ring inside the circle - over the dashes of a planned day |
| Nothing on it | Its date in grey - fainter ahead of today |
| Picked | A grey disc behind it - a little larger than the circle |

### Progress

- `#/e` - a search field by name, then one list of every exercise in a session done or under
  way, the latest done first
- Each row has the name as on its history page and its best set - "8 × 72.5 kg", or "6 reps" with
  no weight. At its right a small line of each day's best weight over the last 8 weeks and how
  far it moved - "+5 kg", "Same" or "−1 kg". The line needs two days with a weight in those
  weeks
- A tap opens the exercise

### One exercise

- `#/e/<exerciseId>` - opens from Progress or from History in an exercise's ⋮ menu
- The name as the title. Under it the best set in large type and "+17.5 kg since 2 Sep" when it
  rose since the first session. Then "Best set, on Wed 25 Nov"
- Then the chart, then the sessions with a set done, newest first - the day, the session's name,
  its top set ("8 × 62.5 kg") and its count of done working sets. Cardio shows its total. A tap
  opens the session

### Best set

The set with the highest estimated one-rep max - it weighs weight and reps together. The
heaviest weight alone would rank 1 × 100 kg over 8 × 97.5 kg, and volume (weight × reps) would
rank 20 × 40 kg over 5 × 100 kg.

- Estimated one-rep max by Epley - weight × (1 + reps / 30). One rep is its weight
- No weight or assistance (0 or below) - the heaviest, then the most reps
- Done working sets only
- Cardio has none

| Where | Best |
| --- | --- |
| A Progress row, a folded done exercise | The highest estimated one-rep max (`byStrength`) |
| One exercise's head | The highest estimated one-rep max - the heavier on a tie |
| A session in one exercise's list, a point on the chart's Best set | The heaviest, then the most reps |

### Chart

- One line over time - best set weight or estimated 1RM, switched by a "Best set | Est. 1RM"
  switch above it. A point for each session in the done green, faint gridlines with their
  values, and the first and last day under it
- Pointing at it or a tap picks the nearest session - a dashed crosshair, and the line over the
  chart says its day and value. The session list under it is the table view
- Custom SVG - one line chart does not need a library
- Counts done working sets only
- Estimated 1RM by Epley - weight × (1 + reps / 30). A set of 1 rep counts as its weight
- In the unit picked on Settings - weights are kept in kg
- Assisted exercises show best set only - less assistance shows as a rising line and 1RM means
  nothing for a negative weight
- Fewer than 2 sessions - no chart
- Values that are all 0 or more - the axis never goes below 0
- Cardio - each session's done parts added up, easy ones too. A "Total time | Total distance"
  switch, distance only once two sessions have one. Time in minutes

## CSV

```
src/lib/csv/columns.ts   column names, defaults and checks
src/lib/csv/export.ts    every session, workout and block to one file
src/lib/csv/parse.ts     Papa Parse and grouping into sessions, workouts and blocks
src/lib/csv/plan.ts      matching and duplicates before anything is written
src/lib/csv/commit.ts    writes the import in one transaction
src/lib/csv/pending.svelte.ts   the file read and planned, for the import screen
src/screens/Import.svelte   review and summary (#/import)
```

### Columns

One row per set. Workouts and blocks have rows of their own (see Workouts and blocks in CSV).

```csv
date,workout,exercise,canonical_id,set,weight,unit,reps,is_warmup,notes,done,workout_notes,time,distance,distance_unit
2026-11-20T18:05,Upper A,Bench press,barbell_bench_press,1,60,kg,8,false,,true,Felt strong,,,
2026-11-20T18:05,Upper A,Bench press,barbell_bench_press,2,60,kg,8,false,,true,,,,
2026-11-20T18:05,Upper A,Treadmill,treadmill,1,,kg,,false,,true,,1:00,0.25,km
2026-11-20T18:05,Upper A,Treadmill,treadmill,2,,kg,,true,,true,,1:30,,
```

| Column | Required | Default | Note |
| --- | --- | --- | --- |
| `date` | Yes | | `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` |
| `workout` | No | Blank | The session's or workout's name |
| `exercise` | Yes | | Name as written |
| `canonical_id` | No | Matched by name | Exercise id |
| `set` | No | Row order in the exercise | Order of the set with warm-ups included |
| `weight` | Yes | | Per hand for dumbbells. Negative for assistance. Blank for cardio |
| `unit` | No | `kg` | `kg` or `lb`. Weights in lb are converted to kg on import. Export writes the unit picked on Settings |
| `reps` | Yes | | Blank for cardio |
| `is_warmup` | No | `false` | `true` or `false` |
| `notes` | No | Blank | Exercise note |
| `done` | No | `true` | Added - a set never ticked |
| `workout_notes` | No | Blank | Added - the session's or workout's note |
| `time` | No | Blank | Added - cardio's time. Export writes `m:ss` or `h:mm:ss` and import also reads the forms in Cardio, e.g. "25 min". A row with a time or distance and a blank weight and reps is cardio |
| `distance` | No | Blank | Added - cardio's distance |
| `distance_unit` | No | `km` | Added - `km`, `mi`, `m` or `yd`. Export writes the one that goes with the unit on Settings and the exercise |
| `row_type` | No | `workout` | Added - `workout` for a session, `template` for a workout or `block` |
| `reps_max` | No | Blank | Added - the top of a workout's rep range. `reps` is its bottom |
| `block` | No | Blank | Added - block name |
| `block_start` | No | Blank | Added - `YYYY-MM-DD`. Blank for an inactive block |
| `block_weeks` | No | Blank | Added - 1 to 52 |
| `weekday` | No | Blank | Added - `Mon` to `Sun`. Import also reads full names and 1 to 7 |
| `created_at` | No | See below | Added - when the session, workout or block was made. Export writes an ISO timestamp. Import also reads `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` in local time |
| `archived` | No | Blank | Added - `true` on a `template` or `block` row that is archived. Blank is false |
| `ended_at` | No | Blank | Added - a session's last change, so its length is `created_at` to it. Same forms as `created_at`. Blank for a session with no length |

### Workouts and blocks in CSV

```csv
row_type,date,workout,exercise,set,weight,reps,reps_max,is_warmup,block,block_start,block_weeks,weekday
template,,Upper A,Bench press,1,40,6,,true,,,,
template,,Upper A,Bench press,2,,8,10,false,,,,
block,,Upper A,,,,,,,Strength,2026-11-30,4,Mon
```

- A workout's row (`template`) is a set as a session's is, with no date. `workout` is the
  workout's name and must not be blank. `workout_notes` is its note
- A workout's weight and reps may be blank. A range is `reps` and `reps_max` - "8-10" in one
  cell would turn into a date in a spreadsheet
- A block's row is one training day - its workout by name in `workout`. A block of rest days
  only is one row with `weekday` and `workout` blank. A blank `block_start` is an inactive block
- Same `block` and `block_start` - one block. Its `block_weeks` comes from its first row
- A block day names a workout in the file or one already here. Any other day is left out and
  listed with its line
- Blocks are saved as in the app - the start moves back to its Monday and the block plans its
  sessions from today. Planned copies are never in the file
- An archived block comes in with no start - as archiving leaves it
- A workout's name is one workout in a file. Export gives a name used twice a number - "Push
  (2)" - and an unnamed workout "Template"

### Grouping

| Rows | Become |
| --- | --- |
| Same `date` (with its time) and `workout` | One session |
| Same `exercise` in one session | One item, in order of first row |
| A `set` that does not rise for that exercise | A new item - the exercise was added twice |
| Sets of one item | Ordered by `set` - by row order when `set` is blank |
| `notes` on several rows of an item | Joined in row order with repeats dropped |
| `workout_notes` on several rows of a session | Joined the same way |
| Same `workout` on `template` rows | One workout |

Two sessions with the same name started in the same minute come back as one. A workout's name
can come back numbered. These are the only losses in a round trip.

### Export

- "Export CSV" on Settings exports every session, workout and block - `simple-gains-<date>.csv`
- Weights in the unit picked on Settings. Exercises with no name are left out and so are a
  session's sets without a weight and reps. A workout keeps every set
- Sessions first, then workouts by name, then blocks by start. Planned sessions are left out
- `created_at` on every row and `ended_at` on a session's rows, so the times and lengths survive
  a round trip to the millisecond
- Blocks from before workouts get their workouts first - as opening Plan does
- UTF-8 with a header row and comma separators
- Rows in order of date, item position and set position
- `canonical_id` and `set` are always written. `notes` and `workout_notes` go on the first row
  of their item and session only
- The Web Share API with the file where the browser has it - a download in an installed iOS app
  is unreliable. A plain download elsewhere

### Import

- Papa Parse detects a comma or semicolon separator. A decimal comma is accepted in numbers
- Column names are matched without case. Unknown columns are ignored
- An imported session's last change is its `ended_at`. With none or one before its start it is
  its start - no length. Either way it has ended and the app does not open into it, unless the
  end is less than two hours ago
- Made when `created_at` says. With none a session is made at its start, and workouts and blocks
  a millisecond apart from the import in the file's order

| Problem | Result |
| --- | --- |
| A required column is missing | File refused and the message names the column |
| Bad date, weight, reps or `ended_at` | Row skipped and listed in the summary with its line number |
| Unknown `row_type`, a `template` row with no name, a bad `reps_max` | Row skipped and listed |
| A block row with no name, a bad start, weeks or weekday | Row skipped and listed |
| Unit other than kg or lb | Row skipped and listed |
| `canonical_id` of a built-in or custom exercise on this device | Used. The name's alias points to it and the last row in the file wins |
| `canonical_id` starting `custom_` that this device does not have | Custom exercise created with that id and the row's name |
| Any other unknown `canonical_id` | Ignored and the name is matched |

### Review

- "Import CSV" on Settings picks the file. The import screen shows the review, then the
  summary - nothing is written before Import
- Names are matched as when typed in a session (see Matching) - silently. The review lists only
  the names that may be a more exact exercise already logged, each with its set count, a pill
  for each such exercise and "Its own exercise". Its own is picked to start
- A picked name is saved as its alias - as an answer on an exercise card is
- Summary before the import - the import run and rolled back, so it says exactly what Import
  will do. The same summary in the past tense after Import
- The summary is in Simplified Technical English - one sentence for each fact, what the import
  adds first and then what it does not add and why:

| Case | Sentence |
| --- | --- |
| New rows | "The import adds 6 sessions, 42 sets, 3 workouts and 1 block." |
| Lengths for sessions already here | "The import adds a length to 85 sessions." |
| Nothing new | "The import has nothing to add. You have all of it already." Import is off |
| Sets already here | "The import does not add 85 sets. You have them already." |
| Workouts or blocks already here | "The import does not add 2 workouts. You have workouts with the same names." |
| Rows with errors | "The import does not add 3 rows. They have errors." Opens to each row's line number |
- Nothing is written before Import. A failure part way writes nothing

### Duplicates

- A session in the file joins an existing session with the same date, name and time - time
  counts only when both have one
- Its sets that already exist are skipped - same `exerciseId` and same set number
- Its other sets are added to the existing session
- An existing session with no length takes the file's `ended_at` - so a file with ends added
  fills in the lengths of sessions imported without them
- A workout with the name of one already here is left out and the one here kept as it is -
  but it takes the file's `created_at` when that is earlier
- A block with the name and start of one already here is left out the same way
- So the same file imported twice adds nothing the second time

## Sync

```
src/lib/sync/changes.ts        Dexie middleware - a change record for each row written
src/lib/sync/merge.ts          last write wins for each field of a row
src/lib/sync/data-file.ts      the sync and backup file - export, check, import
src/lib/sync/engine.ts         pull, merge, push
src/lib/sync/device-files.ts   what both backends share
src/lib/sync/sync.svelte.ts    when to sync and the state for the sync menu
src/lib/sync/connection.ts     the service this device syncs with, kept in its settings
src/lib/sync/webdav.ts         WebDAV backend
src/lib/sync/drive.ts          Google Drive backend
src/lib/sync/google-auth.ts    Google sign-in
src/components/SyncMenu.svelte the header button and popover, with sync-menu/ for each tab
```

Optional sync with the same design as the [sync in Dumb Tasks](https://github.com/echus/dumb-tasks/blob/main/SPEC.md#sync).
The sync button in the header opens a popover - "Sync and backup" and a Drive | WebDAV | Backup
switch. A connected service shows a status card - a tick, "Synced 2 min ago" and the account,
tinted red when it needs a look. Under it Sync now (mint) and Disconnect side by side.

### Change records

The synced tables keep their shape and their hard deletes. A Dexie middleware writes a record
for each row in the `changes` table instead, in the same transaction as the write.

```
Change   { key: "<table>/<id>", table, id, at: { field: time }, deleted, deletedAt, row? }
```

- Every write to `exercises`, `aliases`, `workouts`, `items`, `sets` or `blocks` goes through
  it - no other code knows about sync
- A field gets a new time only when its value changes
- `deleted` is merged as one more field, with `deletedAt` as its time - as `deletedAt` in Dumb
  Tasks. A deleted row keeps its last values in `row`, so a merge always has every value
- A row added again after a delete (undo, a planned session planned again) sets `deleted` back
  with a new time and has every field stamped
- Device clock behind - the time is set just after the one it replaces so the edit still wins
- The middleware adds `changes` to every write transaction on a synced table - the code names
  only the tables it uses
- Sync's own writes keep the times they came with. The transaction is marked, not a global flag,
  so an edit made during a sync still gets its own time
- `settings` is never synced

### Merge

| Case | Result |
| --- | --- |
| Two edits of one row | The newer time wins for each field. Equal times - the larger value |
| Delete and an edit elsewhere | Deleted, whichever came first - an edit does not undelete |
| Delete, then added back (undo) | Back - the add-back is the later change to `deleted` |
| Set added to a session deleted elsewhere | Dropped after the merge, as a normal delete |
| Same block saved on two devices | One copy - planned sessions get ids from the block, day and workout |
| A block from before workouts opened on two devices | One workout - its id comes from the logged session |
| Same custom exercise on two devices | One - `custom_<slug>` ids match |

- Each field and `deleted` are decided on their own, so the merge is the same in any order or
  grouping of copies, and merging again changes nothing
- Records of rows deleted over 90 days ago are removed
- A backup restore uses the same merge, so it never deletes or undoes a later change

### Files

- One file for each device: `gains-device-<id>.json` - the prefix keeps it apart from other
  apps' files
- A device writes only its own file and merges in the files other devices changed
- Any one file can be lost without losing data
- Device files with no change for 90 days are deleted
- A file from a newer version of the app is skipped until a reload. A file that can't be read
  is skipped, and the sync menu says so
- The file has a version. Version 2 added workouts (no date) and rep ranges. Version 3 added
  inactive blocks (no start). An older file needs no change
- First sync with a device that has sessions - the two sets of sessions are merged. There is
  one log per person, so no question is asked

### When sync runs

- App opens, gets focus or comes into view
- Device is back online
- 3 s after an edit
- Every minute while the app is open

### Backends

| | Google Drive | WebDAV |
| --- | --- | --- |
| Files are in | Hidden app folder (`drive.appdata`) | `simple-gains` folder on the server |
| Changed files found by | Changes API | ETag from one `PROPFIND` |
| Sign-in | Google popup and the sign-in Worker | Basic auth from the browser |
| Server setup | None | CORS for the app's origin |

- No proxy for WebDAV - it would see passwords and sessions
- Drive shows only in a build with `VITE_GOOGLE_CLIENT_ID` set (see Google sign-in)

## Browsers

```
src/lib/startup.ts      persistent storage request
src/lib/csv/export.ts   Web Share or download
```

The latest Chrome, Edge, Firefox and Safari on phones and computers.

| Browser | Install |
| --- | --- |
| Chrome and Edge on a computer | Install button in the address bar |
| Chrome and Edge on Android | Install prompt |
| Firefox on Android | Add to Home screen |
| Firefox on a computer | None - runs in a tab |
| Safari on a Mac | File > Add to Dock |
| Any browser on iPhone and iPad | Add to Home Screen from the share sheet |

- Every feature works in a normal tab - install is never required
- Every browser on iPhone and iPad is WebKit - Chrome, Edge and Firefox there behave as Safari
- iOS clears site data after 7 days without a visit unless the app is on the home screen
- Touch and mouse both work in every browser - a laptop with a touch screen gets swipe and
  drag by finger
- A computer screen shows one centred column - the app is a list and wider rows would not help
- Keyboard - Tab moves through weight and reps in row order

Features that some browsers lack are detected and have a fallback.

| Feature | Missing in | Fallback |
| --- | --- | --- |
| Web Share with a file | Firefox on a computer and some others | Download |
| Vibration on drag pickup | Safari | None |
| `inputmode` keypads | Computers | Plain text field that accepts numbers |
| No zoom into a field under 16px | Safari on iPhone and iPad zooms in | `maximum-scale=1` on iOS only - iOS still allows pinch zoom, Android would not |

## PWA and hosting

```
vite.config.ts                     manifest and service worker (vite-plugin-pwa)
src/lib/startup.ts                 persistent storage
src/lib/ui/install.svelte.ts       how this browser installs it, and its prompt
src/components/InstallSection.svelte   "Install app" on Settings
scripts/make-icons.js              home screen icons from the favicon's g
wrangler.jsonc       Cloudflare Worker - the static app and the sign-in helper
worker/index.ts      Google sign-in helper on /auth/*
public/_headers      security headers, no-cache on the page shell, noindex on previews
public/privacy.html  privacy page - Google asks for one, linked from Settings
```

- The service worker caches the whole app - it works with no network after the first visit
- "Install app" on Settings - a button for the browser's own prompt (Chrome, Edge),
  otherwise the steps for that browser (Add to Home Screen on iPhone and iPad, File > Add to Dock
  in Safari on a Mac, the browser menu on Android). It shows until the app runs installed. A
  browser tab on a device that has the app already says so, where the browser can tell
- Home screen icons are the favicon's g in ink on white to the edges - the phone rounds the
  corners. The maskable one has the g smaller, inside the middle 80% Android keeps
- A new version waits and takes over the next time the app opens - a reload mid-set would close
  the keypad
- The privacy page is its own HTML, not a route in the app - the service worker leaves it out of
  the app shell fallback
- The version at the foot of Settings shows the commit the build came from - to check a device
  has updated
- The Worker is attached to simplegains.app - www gets a 301 Redirect Rule to it that keeps the
  path and query string
- Workers Builds builds and deploys each push to main. The build uses the Cloudflare Vite plugin,
  so `npm run dev` and `npm run preview` run the Worker too
- The Worker only answers POSTs to `/auth/*` from the app's own host. Everything else is the
  static app

### Google sign-in

```
Google popup            gives a one-time code
  ↓
worker/index.ts         exchanges the code for a refresh token
  ↓
HttpOnly cookie         keeps the refresh token so the device stays signed in
```

- Sessions and workouts never go through the Worker
- One cookie for each connection, named with an id kept in the device's sync settings
- Disconnect forgets the cookie but does not revoke Google's access - revoking signs out every
  device

Drive needs a Google OAuth client of its own - not the Dumb Tasks one, as the hidden app folder
belongs to the client.

1. In Google Cloud, turn on the Google Drive API
2. On the OAuth consent screen, add the `drive.appdata` scope and publish the app - in Testing,
   Google ends the sign-in after 7 days
3. Make a client of type Web application with `https://simplegains.app` as a JavaScript origin
4. In Workers Builds, set `VITE_GOOGLE_CLIENT_ID` as a build variable and `GOOGLE_CLIENT_SECRET`
   as a secret
5. Locally, `VITE_GOOGLE_CLIENT_ID` goes in `.env.local` and `GOOGLE_CLIENT_SECRET` in
   `.dev.vars`, with `http://localhost:5190` as another JavaScript origin

## Tests

```
tests/lib/       Vitest with fake-indexeddb
tests/browser/   Playwright on the production build
```

- Browser tests run in Chromium, Firefox and WebKit - Chromium covers Chrome and Edge
- Each engine runs at a phone size with touch and at a computer size with a mouse
- Touch drag and swipe are also checked by hand on a real Android phone - emulated touch misses
  scrolling, the long press menus and the screen edge gestures. iPhone is covered by the WebKit
  phone project only - there is no iPhone to test on

| Test | Checks |
| --- | --- |
| `name-examples.ts` | Matching thresholds (see Matching) |
| CSV round trip | Export and import into an empty database gives the same rows, workouts and blocks. Import again adds nothing |
| CSV samples | A file with only the required columns and a converted 1FIT file import |
| Last time | Each case in the Last time table |
| Browser drag | Exercises and sets by mouse and by touch on a 360 px wide phone screen |
| Browser swipe | Delete and undo. Swipes from a screen edge are ignored |
| Browser offline | The app loads and saves with the network off |
| Merge | Each merge case is the same in either order and merging again changes nothing |
| Two devices | Export, empty the database, import - renames, deletes and orphans |
| Browser sync | Two browser contexts through a WebDAV server faked in the test |

- Google Drive is not covered - its sign-in needs a real Google account. Test it on a preview
  before relying on it

## Plans

### AI name matching

- An extra step between the fuzzy score and the history, behind a setting that is off by
  default
- A small Worker in the same deploy holds the API key - the key never reaches the page
- Sends the typed name and the top candidates with their ids and display names - nothing else
  from the log
- Returns the best id with a confidence. A name with two meanings gets one question in its place,
  e.g. "French press: lying or overhead?"
- The user confirms once and the alias is saved - that name never goes to the AI again
- The app works the same offline and with the setting off

### Later

- Import from screenshots of another tracker such as 1FIT - an AI model reads the image into
  CSV rows and they go through the same review as a CSV import. Behind the AI setting

### Non-goals

- Accounts in the app - sync uses the user's own Google Drive or WebDAV server
- Sharing or social features
- Progression schemes - weights that go up by themselves from week to week
- Renaming or merging exercises by hand - names are matched without the user, and the rare
  unclear name is asked once on its card (see Matching)
- Plate calculators, body measurements, nutrition and wearables
- A native app
