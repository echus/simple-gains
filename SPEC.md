# Simple Gains spec

A simple local-first log for weight training.

## Overview

### Design choices

- Web app in TypeScript made with Svelte 5 and Vite, served by a Cloudflare Worker that also
  helps with Google sign-in
- PWA with a service worker - works offline in a gym with no signal and installs on a phone
- All data in IndexedDB through Dexie - the app needs no server to work and has no accounts
- Every edit writes to IndexedDB straight away - there is no save button
- CSV with one row per set is the format for other tools - templates and blocks too. The JSON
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
  App.svelte                routes between the screens
  app.css                   global styles and theme colours
  screens/
    WorkoutList.svelte      Today - today's workouts and New workout - then a month's calendar
    Workout.svelte          one workout - logging and editing a past one use this screen
    Exercises.svelte        every exercise logged, each opening its history
    ExerciseHistory.svelte  every session of one exercise and its chart
    Import.svelte           CSV review and summary
    Plan.svelte             planning ahead - the blocks and the templates, and one block to
                            change
  components/
    ExerciseCard.svelte     one exercise in a workout with its set rows and last time
    SetRow.svelte           set number, weight, reps and done
    UndoButton.svelte       undo in the header
    SyncMenu.svelte         the header's sync and backup menu, its tabs in sync-menu/
    AppMenu.svelte          the header's Options menu (gear) - theme, units, install, data (CSV,
                            delete all), info
    Chart.svelte            SVG line chart
    MonthCalendar.svelte    the home screen's month of days
    TabBar.svelte           the tab bar at the foot - Today, Plan and Exercises
    TextField.svelte        text field that writes on every key press
  lib/                      everything that is not a component, imported as $lib
    types.ts                data model
    db.ts                   IndexedDB tables
    unit-setting.svelte.ts  metric or imperial, kept on the device
    units.ts                weights kept in kg, shown in kg or lb
    startup.ts              persistent storage request
    delete-all.ts           deleting everything, to start again
    workouts/               workouts, exercises in them and sets, undo, order, dates, last time,
                            history, blocks, samples
    exercises/              built-in list, normalising, matching, aliases
    csv/                    columns, export, parse, import plan, commit
    sync/                   change records, merge, sync file, engine, backends
    config.ts               what a build comes with - the Google client id
    ui/                     routes, live queries, database status, theme, icons, words
      gestures/             drag and drop, and swipe to delete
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
csv/parse.ts            Papa Parse reads the rows and groups them into workouts
  |
  v
csv/plan.ts             runs each unique name through the matcher and finds duplicates
  |
  v
Import.svelte           review of the names that need a pick and then the summary
  |
  v
csv/commit.ts           writes aliases, custom exercises, workouts, items and sets
                        in one transaction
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
Workout      { id, date, time, name, notes, createdAt, lastActivityAt, updatedAt, planned, blockId }
WorkoutItem  { id, workoutId, exerciseId, nameAsTyped, position, notes }
Set          { id, itemId, position, weight, reps, seconds, distance, isWarmup, done }
Block        { id, name, start, weeks, days[{ weekday, from }], createdAt }
```

`Set` is `WorkoutSet` in the code - JavaScript has its own `Set`.

| Table | Indexes | Note |
| --- | --- | --- |
| `exercises` | `id` | Custom exercises only - built-in ones are in `built-in.ts` |
| `aliases` | `name, exerciseId` | `name` is the normalised key and is unique |
| `workouts` | `id, date` | |
| `items` | `id, workoutId, exerciseId` | One exercise in one workout |
| `sets` | `id, itemId` | |
| `blocks` | `id` | Training blocks |
| `changes` | `key` | When each synced row last changed (see Sync) |
| `settings` | `key` | Metric or imperial (`unit`) for showing weights, later the AI toggle |

### Fields

| Field | Note |
| --- | --- |
| Row ids | ULID |
| `Exercise.id` | Built-in - readable snake case such as `barbell_bench_press` that never changes. Custom - `custom_` and the first typed name in snake case, e.g. `custom_cable_y_raise`. A number is added if that id is taken |
| `Workout.date` | `YYYY-MM-DD` in local time. `''` for a template |
| `Workout.time` | `HH:MM` or null - imported workouts can have no time |
| `Workout.createdAt` | The start - the timer counts from here |
| `Workout.lastActivityAt` | The last change while the workout had not ended (see Ending) |
| `position` | Fractional index (fractional-indexing) within the workout or the item |
| `Set.weight` | Always kg, whatever unit it is shown in. Per hand for dumbbells. 0 or the added load for bodyweight. Negative for assistance. Null until typed |
| `Set.reps` | Null until typed |
| `Set.repsMin`, `Set.repsMax` | A range of reps to aim for, in a template and its planned copies. `reps` is null with it. Absent otherwise |
| `Set.seconds`, `Set.distance` | Cardio only - its time, and its distance in metres whatever unit it is shown in. Absent on a lift's set, null until typed |
| `Set.isWarmup` | A warm-up - or for cardio, an easy part |
| `Set.done` | False until ticked. Imported sets are done unless the file says otherwise |
| `Block.start` | A Monday, `YYYY-MM-DD`. `''` for an inactive block |
| `Block.days` | `weekday` 1 (Monday) to 7, `from` - the id of the template that day repeats |

### Storage

- Persistent storage is requested on first run - the browser can clear the data otherwise
- A database that fails to open or gives no answer in 10 seconds shows a message in place of
  the list - an empty list would look like lost workouts

### Deleting everything

```
src/lib/delete-all.ts   every synced table cleared in one transaction
```

- "Delete all data" under Data in the Options menu - to start again, e.g. before importing a
  file again
- Two presses - the first turns it into "Delete everything?" with a note on what goes, and on
  synced devices too when sync is connected. Closing the menu or leaving the row forgets it
- Workouts, templates, blocks, custom exercises and aliases go. Settings stay - units, theme and
  the sync connection belong to the device
- Each delete is recorded as any delete is, so sync takes it to the other devices
- Undo is cleared. The sample workouts don't come back - they are added once per device

## Screens

```
src/App.svelte                shows the screen for the address
src/lib/ui/routes.svelte.ts   hash routes
```

Hash routes keep the system back button inside the installed app.

| Address | Screen |
| --- | --- |
| `#/` | Workout list |
| `#/<date>` | A day's first workout, e.g. `#/2026-11-29` |
| `#/<date>/<n>` | A day's second workout and on, by start time - `#/2026-11-29/2` |
| `#/e` | Every exercise logged |
| `#/e/<exerciseId>` | History of one exercise |
| `#/import` | Import review |
| `#/plan`, `#/plan/<blockId>`, `#/plan/new` | Plan, one block, a new block. `#/blocks` from before goes to the same |
| `#/w/<id>` | A template |

- A link finds its workout once, as the screen opens. Deleting an earlier workout that day
  shifts the numbers after it - an old link to the last one then shows nothing
- The app opens into a workout that has not ended - opening the phone mid-session goes straight
  back to it
- Otherwise it opens on the workout list
- The header has the "simple gains" text mark, undo (on a workout) and a gear for the Options
  menu, titled "Options", with light/dark and metric/imperial switches, laid out as in the Dumb
  Tasks redesign
- "Loading workouts..." shows only if the database takes over 300 ms - it is usually there at once
- One green for everything done - a fresh, slightly teal mint (#4ade80). The tick is filled with
  it, done set rows and calendar days are washes of it, and "In progress" and the picked day's
  ring are written in it - a deeper shade of it on white, so it reads
- The look follows the Dumb Tasks redesign: white panels with a thin border on a grey page,
  medium (500) title weights, one light tint for keyboard focus and raised pill buttons
  (.action) for Add set and Add exercise, as for Connect Google Drive there

## Logging a workout

```
src/screens/Workout.svelte           the workout screen
src/components/ExerciseCard.svelte   one exercise with its name, note, sets, last time and delete
src/components/SetRow.svelte         one set
src/lib/workouts/workouts.ts         new, repeat, going, paused or ended, length
src/lib/workouts/items.ts            add, change, move and delete an exercise
src/lib/workouts/sets.ts             add, edit, move and delete a set, typed numbers
src/lib/workouts/order.ts            fractional index order
```

### Starting

- New - a blank workout with today's date, the current time and a name from its day, e.g.
  "Thursday workout"
- The workout's details sit straight on the page, as the calendar. Each exercise is a white
  panel of its own with a little room between, as the workouts in the list. A folded exercise
  is just its name row
- The details are in two rows. The name on
  the left, a field to change it, and on the right the date and start time, e.g.
  "Thu, Nov 26 · 6:05 PM" in the browser's own time format. Smaller than the "simple gains" text
  mark
- Under them, the workout note on the left and the timer on the right, level with it. The timer
  shows the workout's length with seconds, e.g. "20:41" or "1:02:05" (see Ending)
- The workout note is always there. It shows "Add a workout note" in grey while empty and runs
  under the date too, clear of the timer
- No back link - the "simple gains" text mark and the browser's back both go to the list
- An exercise with every set done takes a light wash of the done green - lighter than the done
  sets' pills, so they still show
- Each exercise has its place in the workout before its name - "1.", "2." in grey. It is not
  edited and follows the order as exercises move
- Repeat - from any earlier workout in the list. Copies the name, the exercises with their
  typed names and notes and the sets with weight, reps and warm-up
- Repeated sets start not done. Workout notes are not copied - they are about that day
- A workout left with no exercise, no note and its first name is deleted - stray taps on New do
  not fill the list

### Set row

| Part | Tap | Other |
| --- | --- | --- |
| Set label | Toggles warm-up | Spelled out - "Warm up", then "Set 1", "Set 2" for working sets without the warm-ups. Same size and weight as the set numbers |
| Weight | Decimal keypad (`inputmode="decimal"`) | |
| Reps | Number keypad (`inputmode="numeric"`) | |
| ✓ | Toggles done | Only once the set has a weight and reps - 0 kg counts. The tick pops in, filled green |

- The row fits a 360 px wide screen
- Each number sits right by its unit ("kg", "reps"), the two centred together in their column.
  The whole column is the field's label, so a tap anywhere in it lands in the field
- A done set shows its weight and reps as text in place of the fields, laid out the same so
  nothing moves. Its row is a pill of the done green, the tick right in its round end. A double-click or double tap makes them fields
  again - Enter or leaving the row puts the text back. The set stays done throughout
- Only the "simple gains" text mark is lower case, as in Dumb Tasks. Everything else is in
  normal case. The mark is two-tone - "simple" in grey, "gains" in ink
- Text is 14px across the app. Only the "simple gains" text mark and the workout's date and
  time are larger
- No column headings - the units in the fields say what each one is
- Set labels and numbers are in ink. Only the units ("kg", "reps") and a blank field's "–" are grey
- Tapping the set label shows a pill of light tint under it, as the done row it may sit on
- The fields have no fill or border, even while typing - the caret shows which one it is. A blank
  one shows a faint "–". The numbers are not bold
- The Options menu (the gear) has a Metric/Imperial switch for the whole app. Weights are kept
  in kg and only shown and typed in the unit picked - switching shows every weight in the other
  at once. The unit after each weight is plain text
- Shown in kg to 0.01 and in lb to 0.1 - a weight typed in lb reads back as typed (`units.ts`)
- The database before version 2 had a unit on each set. The upgrade converts sets in lb to kg
- Before version 3 every name was a custom exercise. The upgrade moves one whose name is a
  built-in exercise's name or alias, word for word, onto it - and its items and aliases. Any
  other stays custom
- Built-in exercises marked `assisted` label the weight field "assist" and store the typed number
  as negative - the iOS decimal keypad has no minus key
- Every change writes on input - leaving the app mid-edit loses nothing

### Adding sets and exercises

- Typing a working set's weight or reps fills the sets below it that are not done - each takes
  the new value while it is blank or still has the old one. Which sets follow is settled at the
  first key press after the field gets focus - a half-typed value, such as 10 on the way from 100 to 1, picks up no other
  set. A set given a value of its own keeps it. Warm-ups neither lead nor follow. One undo step
  takes it all back
- "Add set", a pill at the left of a row under the sets, adds a set. It copies the last set's weight,
  reps and warm-up and starts not done
- "Add exercise", a pill at the left under the exercises, adds an empty exercise and puts the caret in
  its name. It has no exercise (`exerciseId` '') until it is named. Letters typed before the name
  field shows go into it - on iPhone the tap focuses a hidden field first, so the keyboard opens
- A new exercise starts from last time - once named, its one blank set becomes a set for each
  set done there, warm-ups too, with their weight and reps. None of them done. A set already
  typed in keeps its values
- The exercise name at the top of the card is a field. A new name changes the exercise for that
  item only - past workouts keep theirs. A blank name puts the old one back, or leaves a new one
  unnamed
- Matching is silent - there is nothing to pick. The card always shows the name as typed. The
  name saves on Enter or when the field is left (see Matching)
- Asked only when a logged exercise's name has every word of an unclear name and more - a more
  exact name for the same lift (see Matching). A tinted box under the name. One: 'Is "shoulder press" the same exercise as Dumbbell shoulder press?' with Yes and
  "No, it's its own". More: '"shoulder press" could be either of two exercises you've logged.
  Which is it?' with a pill for each and "Neither, it's its own"
- Sets go on being logged meanwhile, under an exercise of its own. The answer is saved as the
  name's alias - never asked again
- Undo while a name is typed drops the name - the Undo button does not take the focus, undo lets
  go of the field itself
- Exercise note - a text field under the card's name, always there. It shows "Add note" in grey
  while empty. Typed text is in ink
- The ⋮ beside the caret opens the exercise's menu, while it is unfolded. "Delete exercise"
  there deletes it with its sets. No confirm - undo brings it back
- The caret at the top right folds a card down to its name and a count such as "2/3 sets done". The
  fold lasts while the workout is open

### Cardio

The built-in cardio exercises are logged with time and distance in place of weight and reps.
The rest of the card works as for a lift - ordering, swiping away, undo, last time, blocks and
sync. Only a built-in exercise is cardio - a custom one is always a lift.

| Part | Cardio |
| --- | --- |
| Set label | Toggles an easy part - "Easy", grey in history. Hard parts are "Set 1", "Set 2" without the easy ones |
| Time | First. Shown with units - "1h 30m 5s", "20m". Typed in any of the forms below, on the full keyboard - units need letters |
| Distance | Optional. km or miles, as weights follow the Metric/Imperial switch. Swimming takes metres or yards - pools are measured in them |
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
- No Best chip. Effort, speed or incline go in the note

### Ending

There is no Finish button. A workout goes by its last change - any change that goes through
undo, from a tick to a note.

| Time since the last change | The workout is | The timer shows |
| --- | --- | --- |
| Under 10 minutes | Going | Start to now, ticking |
| 10 minutes to two hours | Paused | Start to the last change, standing still in a fainter grey |
| Two hours or more | Ended | Start to the last change |

- The length is always start to last change, so the timer never drops back once it stops
- A change while paused counts the break as part of the workout, and the timer jumps on to now
- Once ended, changes no longer move the last change - fixing a typo the next day leaves the
  length alone. The app no longer opens into it and the list drops "in progress"

### Sample workouts

```
src/lib/workouts/samples.ts   add and remove the samples
```

A first visit shows four workouts from the last two weeks - an upper and lower split, a little
heavier the second week - so the list, last time and history show what the app does.

- Added once per device, and only with no workouts and no sync
- A note in the Today box says what they are and when they go, with "Delete them now"
- They go when the user starts a workout, connects sync or imports a CSV file
- Fixed ids (`sample-1`), so two new devices that sync have one set
- None in automated browsers (`navigator.webdriver`) - the browser tests start empty

### Deleting a workout

- The ⋮ after the workout's date opens its menu with Delete workout
- The first press asks "Delete this workout?" on the same row - undo can't bring a whole workout
  back, as the screen goes with it
- The workout goes with its exercises and sets, and the app goes back to the list

### Plan

```
src/screens/Plan.svelte        the Plan page: Blocks and Templates, and one block
src/lib/workouts/saved.ts      a new template, and the list of them
src/lib/workouts/blocks.ts     blocks, and the copies they plan
```

Reached from Plan in the tab bar. Two sections, as Today's - Blocks, then Workout templates.
Each has its heading with a quiet "+ New block" or "+ New workout template" at its right, then
its cards - none when empty, as the headings say what goes there. No tabs
at the top - under the tab bar they would read as a second one. Switches across the app give
each option the same width, whatever its words.

- Blocks and templates are listed newest first, by when each was made

### Templates

A template is a plan with no day - its exercises and the sets to aim for. The app calls it a
workout template. Blocks repeat
them. It is made from scratch with New template, never from a logged workout.

- Stored as a workout with `saved` true, `planned` true and no date - the calendar, history,
  last time and resuming read done or dated workouts, so they never see it. The CSV has its own
  rows for it (see Templates and blocks in CSV)
- It opens on the workout screen without a date, timer, note or done ticks. Done in the header
  goes back to Plan
- Reps take a number or a range - "10-12", "10–12" or "10 to 12", shown "10–12". The reps field
  has the full keyboard - the number keypad has no dash
- An exercise added fills its sets from last time, as in a workout
- Left with no name and nothing in it, it goes - as a new workout does. A block that repeated it
  rests on those days
- Delete in its ⋮ menu asks first. A block that repeats it rests on those days, and its copies
  still to come go - the question names those blocks, e.g. "Delete? Hypertrophy will rest on
  its days"

### Planned workouts

```
src/lib/workouts/workouts.ts   a planned workout starting (markActivity)
```

A copy of a template on a day, planned by a block (see Blocks) or for today from the caret
beside New workout. Its sets are what to aim for, none done. A copy for today has the
template's name and no block - its template changing later leaves it as it is.

- `Workout.planned` - true until it starts. Its time is blank
- A set with a range shows it grey in the empty reps field, e.g. "10–12". The set can be ticked
  once the reps done are typed

| When it changes | The planned workout |
| --- | --- |
| Before its day | Stays planned - it is being planned |
| On its day | Starts - its time and the timer from now, going as any workout |
| After its day (missed, filled in later) | Done that day, with no time running |

- Its header and its card in the list say "Planned" in place of the timer or length - "Missed"
  once its day has gone untouched
- The calendar steps on up to a year ahead. A tap on a later day lists its planned workouts
- The calendar gives a day with only planned workouts a dashed grey outline and no fill. Done
  days are filled with the done green. A planned or missed workout's card is a dashed outline
  too, in Today and in the list
- The app never opens into a planned workout

### Blocks

```
src/lib/workouts/blocks.ts         save and delete a block, and plan its workouts
src/lib/ui/gestures/day-drag.ts    a template dragged from one day of the week to another
src/components/MonthCalendar.svelte   the line naming each block in the month
```

A block is a named run of weeks, the same each week. Each weekday is rest or a template -
"Upper A" on Monday, "Lower A" on Wednesday.

- Each block in the list is a card, as a workout's: its name with where it's at beside it -
  "Week 2 of 4" in the done green while it runs, else "Starts Mon, Nov 30" or "Ended" - its
  templates under it in the week's order, and at the right its week, small: each day's letter
  over a dot, filled on its training days
- Active or inactive - a switch under the week. An inactive block keeps its days and weeks
  with no start - it plans nothing and is not on the calendar. Made inactive, its planned
  workouts to come go, as on a delete. Its card says "Inactive"
- Weeks run Monday to Sunday, so a block lines up with the calendar's rows. A start on another
  day moves back to its Monday
- A new block starts next Monday, or today on a Monday, for 4 weeks. 1 to 52 weeks
- The week leads the editor - the rest is detail. The name is its title, the week under it.
  Under the week, after a line: the Active and Inactive switch, then "From Mon, Nov 30" at the
  left, "− 4 weeks +" at the right, and "Ends Sun, Dec 27" under them. A tap on the date opens
  the browser's date picker - − and + step the weeks. Inactive shows "No dates" in place of the
  dates
- The week is a row for each day, its templates as chips. A day with none says "Rest"
- A tap in a day's empty space puts a pill there, as the day's templates are, to type a template's
  name in, as a tag. The template found finishes the typing in grey - one whose name starts with
  what's typed, else one with it inside - and Enter or Tab adds it. The pill stays for another
  until focus leaves it. No list - the grey name is the only hint
- The pill fills the rest of the day's row. Once what it shows does not fit there, it goes on a
  row of its own across the day
- Chips are dragged from one day to another - or moved a day at a time with the up and down
  arrows. The × on a chip takes it off. A template goes on a day once - its copies would be one

```
Save
  ↓  delete the block's workouts still planned, from today on, that it no longer wants
  ↓  plan a copy for each of its days from today to its end where the block has none
```

- A copy has the template's name, its exercises with their notes, and every set with its
  weight, reps or range and warm-up, none done. Not the template's note
- A copy is a planned workout (see Planned workouts) with `Workout.blockId` set
- Saving writes only what changed - a planned copy the block still wants stays as it is, as
  another device may have started it. Its id comes from the block, the day and the template
  it repeats, so a day changed to another workout gets a new copy
- Leaving a template changed on that visit brings its copies not started yet, from today
  on, in line with it - name, exercises and sets. Once on leaving, after the last edit is
  written - not on each key
- A copy changed by hand before its day keeps its changes until its template changes - then
  it takes the plan again
- The copy's rows take ids from the copy and their place, so this writes only what changed and
  takes away what the plan no longer has
- Workouts started or done stay as they are when the block or its templates change, or the
  block is deleted
- Deleting a block takes its planned workouts with it. Delete asks once on the same button
- No progression - the weights stay as planned until changed by hand

Blocks from before templates repeat a logged workout. Opening Plan turns each such workout
into a template with the id `s<workout id>` and plans the block again from it. The id is the
same on every device, so sync makes one of it, and a second pass changes nothing. The logged
workout stays as it was.

The calendar shows a block only as a quiet line under the month - its planned days already show
where it runs. "Hypertrophy · week 3 of 8" while it runs, "starts Mon, Nov 30, 8 weeks" before
it, "ended Sun, Jan 24" after it. The line opens the block.

### Last time

```
src/lib/workouts/last-time.ts   the lookup and the hint's wording
```

Two soft chips at the right of each card's foot, beside "Add set" - "Best 6 × 70 kg" and a
"Last time ⌄" switch. They are a tint over the card, the done green too, not raised as Add set.
Last time is the latest earlier workout where the exercise has a done working set. It goes by
`exerciseId` - the name typed there does not matter. For cardio it is the latest with a done
part, easy parts too, and there is no Best (see Cardio).

- Last time's sets are shut to start - the sets start from them, so they are for looking back
  once they have changed. A tap on the chip opens a tinted box under the foot, headed with the
  day - "Last time · Mon, Nov 23". Another tap shuts it
- Each exercise has its own switch, kept while the app is open (`ui/last-time.svelte.ts`)
- They fit beside Add set on a 360 px phone with weights up to 4 figures. Wider than that, they
  go under it
- From 480 px wide the box's text sits further in - the box is wide and its rows are short
- A row for each set. Reps first, then the weight with its unit - the first number is always
  reps. The rows line up on the ×
- A run of the same weight and reps is one row - "3 sets of 8". The day of that workout shows on
  hover

| Sets last time (kg, reps) | Rows |
| --- | --- |
| 60 8, 60 8, 60 8 | 3 sets of 8 × 60 kg |
| 60 8, 60 8, 60 6 | 2 sets of 8 × 60 kg / 6 × 60 kg |
| 60 8, 62.5 6, 62.5 5, 57.5 10 | 8 × 60 kg / 6 × 62.5 kg / 5 × 62.5 kg / 10 × 57.5 kg |
| 60 8 | 8 × 60 kg |
| −20 8, −20 8 | 2 sets of 8 × −20 kg |
| None | No hint |
| Cardio: 1m, easy 1m 30s, eight times | 8 × 1m, easy 1m 30s |
| Cardio: 20m over 5 km | 20m · 5 km |

#### Best

The set with the highest estimated one-rep max - it weighs weight and reps together. The
heaviest weight alone would rank 1 × 100 kg over 8 × 97.5 kg, and volume (weight × reps) would
rank 20 × 40 kg over 5 × 100 kg.

- Estimated one-rep max by Epley - weight × (1 + reps / 30). One rep is its weight
- No weight or assistance (0 or below) - the heaviest, then the most reps
- Equal sets - the earliest
- Shows the set itself, e.g. "6 × 70 kg", not the estimate. Its day shows on hover
- Done working sets only, in workouts before this one - it is a mark to beat

### Gestures

| Gesture | On | Does |
| --- | --- | --- |
| Hold, then move | Set row anywhere, exercise card outside its sets | Drag by finger - as tasks in Dumb Tasks |
| Press and move | Set row anywhere, exercise card outside its sets | Drag by mouse |
| Swipe left | Set row | Delete - undo brings it back |
| Tap | Fields, ✓, set label | Edit, done, warm-up |
| Mouse | × on a set row on hover, just left of the tick (windows 420px and wider), the exercise's ⋮ menu | Delete |

- A finger picks up after a 200 ms hold. Moving first scrolls the page - the set rows fill the
  screen and a finger scrolling lands on them. A quick tap still edits, ticks or toggles
- A mouse picks up once it moves 8 px
- A hold picks up from a field too, even one being typed in - the field is left and saved
  first. A mouse in a field also drags on a clear move up or down. Moving sideways first
  selects text
- Only sets swipe away. Exercises and workouts are deleted from a menu - too much to lose to a
  stray swipe
- A move of more than 8 px that is at least 1.5 times more sideways than up or down becomes a
  swipe. Anything else scrolls the page
- Let go past 40% of the row's width or flicked - deletes. Less - the row springs back
- A swipe that starts within 20 px of either screen edge is ignored - the edges belong to the
  browser's back and forward gestures

### Undo and redo

```
src/lib/workouts/undo.svelte.ts      the steps and writing them back
src/components/UndoButton.svelte     undo in the header, as in Dumb Tasks
```

- Every change to the open workout is a step - edits, ticks, adds, deletes and moves
- A step reads the whole workout before and after the change. Undo and redo write back only the
  fields that changed - a change made since to another field stays
- The key presses of one visit to a field are one step
- Deletes come back with the same ids and positions. No confirm dialog anywhere
- The history covers the workout on screen and is cleared on leaving it
- Undo is a button in the header, on a workout only - the list has nothing to undo. A delete or
  a tick does not ask first, so undo is always one tap away. Redo is on the keyboard only - on a
  phone it is almost never wanted
- ⌘Z and ⇧⌘Z (Ctrl+Z and Ctrl+Y) outside text fields - inside one the browser's own text undo
  applies
- Up to 100 steps

## Drag and drop

```
src/lib/ui/gestures/drag-and-drop.ts   sortable action, press to drop
src/lib/ui/gestures/drag-layout.ts     where the row lands and the rows parting
src/lib/ui/gestures/drag-preview.ts    the copy under the pointer
src/lib/ui/gestures/drag-scroll.ts     scrolling near the top and bottom of the screen
src/lib/ui/gestures/drag.svelte.ts     an exercise drag folding the cards
src/lib/ui/gestures/swipe-delete.ts    swiping a set away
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
| Swipe to delete a task | Swipe to delete a set only |

### Dragging an exercise

A card with many sets can be taller than the screen. So an exercise drag goes like this:

```
pick up by the exercise name
  |
  v
a copy of the card's header lifts off at once and follows the finger. Every card folds to
its header in 140 ms underneath. The page scrolls to keep the picked card where it was, as
far as it can - past that, the copy glides to the finger
  |
  v
row heights are measured on the folded cards
  |
  v
drag as in any list - the other cards slide out of its way
  |
  v
drop - the cards open again, except those folded before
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

| Score | Typed in a workout | Import |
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
- Undo of an answer leaves the alias - it is not part of the workout
- One alias points to one exercise. A later pick of another exercise for the same name moves
  the alias. Past workouts keep their `exerciseId`
- `WorkoutItem.nameAsTyped` keeps the name as typed - the card, the history and the export show
  it
- A created exercise has only a name - its attributes stay empty

## History

```
src/screens/WorkoutList.svelte       Today, then the month's calendar and its workouts, newest first
src/components/MonthCalendar.svelte  a month of days, the ones with a workout filled in
src/lib/workouts/calendar.ts         months and weeks for the calendar
src/screens/Exercises.svelte         every exercise logged
src/screens/ExerciseHistory.svelte   sessions of one exercise and the chart
src/components/Chart.svelte          SVG line chart
src/lib/workouts/history.ts          exercises logged, sessions of one exercise, best set and e1RM
src/lib/exercises/region.ts          upper body, lower body or core for an exercise
```

- A tab bar at the foot of the screen has the app's three places: Today (the home page), Plan and
  Exercises. It shows on those three pages only - a workout or an editor has the whole screen.
  New workout is not a tab - it is something to do, not a place
- The page is two boxes - Today for what to do now, then the calendar to look back and ahead
- Today's box leads with its heading - "Today Mon, Nov 30" - with each block running at its
  right ("Hypertrophy · week 2 of 4", opening the block)
- Under the heading New workout, a pill across the box - the same whatever today holds. Once
  there are templates a caret at its right lists them, each with its exercises. A tap on one
  plans a copy of it for today and opens it. While a block runs its templates come first, in
  the week's order, and the rest wait behind "More templates"
- Under New workout, in the same box, today's workouts, each opening it: planned first with
  "Start ›", then any under way with "Continue ›", then the done ones - a wash of the done
  green, and "Done · 52 min" in green. A day with none while a block runs says "Rest day"
- The calendar's box has a month's calendar, with a list of its workouts under it in the same
  box. Its line naming blocks leaves out the ones running - Today names them - in every month
- New workout always starts a workout today, whatever day is picked
- The calendar opens on this month. ‹ and › step back to the first workout's month and on to
  this one, with the month's name between them. Weeks run from Monday. The days are squares, at
  most 40px, with the month centred straight on the page - no panel behind it
- Days with a workout are filled with a wash of the done green - today has a dot under its date and
  days still to come are fainter
- Under the calendar a list is always open - one day's workouts or the whole month's. Today is
  picked to begin with. A tap on a workout day, or any day from today on, picks that day,
  ringed in green. The same day again keeps it. The month's name, or "Whole month" beside the
  line over a day's list, lists the whole month
- Another month lists it whole. Back on this month, today is picked again. What is shown is
  kept while the app is open
- Over the list a line says how many and when, e.g. "10 workouts in November" or "2 workouts on
  Wed, Nov 25", or "No workouts on Tue, Dec 8". When every one listed is planned it says so, e.g. "1 planned workout on Mon,
  Dec 7" - "planned" in a dashed pill
- Each workout is a card of its own, with a little room between. It leads with its name and its
  length just after it, e.g. "52 min", its exercises
  under the name and its day in a small calendar block at the right ("Thu" over "26") - not in
  Today, where every card is today
- A workout that has not ended shows a green dot that breathes and "In progress" in place of its
  length
- A past workout opens in the same screen as logging - editing it works the same
- Exercises (`#/e`) lists every exercise in a workout done or under way, a section for each
  group - Upper, Lower, Core, Cardio and Other - with its heading, as Today's. A group with
  nothing in it has no section. The latest done is first in each
- Each card has the name as on its history page, its best set at the right, then how many
  sessions and the day of the last. A tap opens its history
- Exercise history (`#/e/<exerciseId>`) opens from the Exercises list, the Best chip on an
  exercise card or "History" in its ⋮ menu. At the top the exercise's name and its best set, as the chip's
- Then the chart, and every workout with that `exerciseId` newest first - a white card each with
  the date, the workout's name, the name typed there when it differs, and each set reps first,
  e.g. "8 × 62.5 kg". A tap opens that workout
- Warm-ups and sets never ticked show in grey

### Exercise groups

Nothing is stored for the groups - they are worked out each time the list is read.

| Exercise | Group |
| --- | --- |
| Built-in squat, lunge or hinge | Lower |
| Built-in push or pull | Upper |
| Built-in core | Core |
| Built-in cardio | Cardio - no Best on its card in the list |
| Built-in lift of one muscle, or a carry | By its main muscle: quads, hamstrings, glutes, calves, adductors and abductors are lower, abs are core, the rest upper |
| Custom | As the built-in lifts with the best score for its name (see Matching), if they all agree - "shoulder press" is Overhead, Machine and Dumbbell shoulder press, all upper |
| Custom with no close name | Its words one by one, if they agree - "assisted pullups" is upper from "pullups" |
| Anything else | Other - "press" could be Leg press or Bench press |

- A best score under 0.6 is not close

### Chart

- One line over time - best set weight or estimated 1RM, switched by a "Best set | Est. 1RM"
  switch above it. A point for each session in the done green, faint gridlines with their
  values, and the first and last day under it
- Pointing at it, or a tap, picks the nearest session - a dashed crosshair, and the line over the
  chart says its day and value. The session list under it is the table view
- Custom SVG - one line chart does not need a library
- Counts done working sets only
- Estimated 1RM by Epley - weight × (1 + reps / 30). A set of 1 rep counts as its weight
- In the unit picked in the menu - weights are kept in kg
- Assisted exercises show best set only - less assistance shows as a rising line and 1RM means
  nothing for a negative weight
- Fewer than 2 sessions - no chart
- Cardio - each session's done parts added up, easy ones too. A "Total time | Total distance"
  switch, distance only once two sessions have one. Time in minutes

## CSV

```
src/lib/csv/columns.ts   column names, defaults and checks
src/lib/csv/export.ts    all workouts, templates and blocks to one file
src/lib/csv/parse.ts     Papa Parse and grouping into workouts, templates and blocks
src/lib/csv/plan.ts      matching and duplicates before anything is written
src/lib/csv/commit.ts    writes the import in one transaction
src/lib/csv/pending.svelte.ts   the file read and planned, for the import screen
src/screens/Import.svelte   review and summary (#/import)
```

### Columns

One row per set. Templates and blocks have rows of their own (see Templates and blocks in CSV).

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
| `workout` | No | Blank | Workout name |
| `exercise` | Yes | | Name as written |
| `canonical_id` | No | Matched by name | Exercise id |
| `set` | No | Row order in the exercise | Order of the set with warm-ups included |
| `weight` | Yes | | Per hand for dumbbells. Negative for assistance. Blank for cardio |
| `unit` | No | `kg` | `kg` or `lb`. Weights in lb are converted to kg on import. Export writes the unit picked in the menu |
| `reps` | Yes | | Blank for cardio |
| `is_warmup` | No | `false` | `true` or `false` |
| `notes` | No | Blank | Exercise note |
| `done` | No | `true` | Added - a set never ticked |
| `workout_notes` | No | Blank | Added - workout note |
| `time` | No | Blank | Added - cardio's time. Export writes `m:ss` or `h:mm:ss` and import also reads the forms in Cardio, e.g. "25 min". A row with a time or distance and a blank weight and reps is cardio |
| `distance` | No | Blank | Added - cardio's distance |
| `distance_unit` | No | `km` | Added - `km`, `mi`, `m` or `yd`. Export writes the one that goes with the menu's unit and the exercise |
| `row_type` | No | `workout` | Added - `workout`, `template` or `block` |
| `reps_max` | No | Blank | Added - the top of a template's rep range. `reps` is its bottom |
| `block` | No | Blank | Added - block name |
| `block_start` | No | Blank | Added - `YYYY-MM-DD`. Blank for an inactive block |
| `block_weeks` | No | Blank | Added - 1 to 52 |
| `weekday` | No | Blank | Added - `Mon` to `Sun`. Import also reads full names and 1 to 7 |
| `created_at` | No | See below | Added - when the workout, template or block was made. Export writes an ISO timestamp. Import also reads `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` in local time |

### Templates and blocks in CSV

```csv
row_type,date,workout,exercise,set,weight,reps,reps_max,is_warmup,block,block_start,block_weeks,weekday
template,,Upper A,Bench press,1,40,6,,true,,,,
template,,Upper A,Bench press,2,,8,10,false,,,,
block,,Upper A,,,,,,,Strength,2026-11-30,4,Mon
```

- A template's row is a set, as a workout's is, with no date. `workout` is the template's name
  and must not be blank. `workout_notes` is its note
- A template's weight and reps may be blank. A range is `reps` and `reps_max` - "8-10" in one
  cell would turn into a date in a spreadsheet
- A block's row is one training day - its template by name in `workout`. A block of rest days
  only is one row with `weekday` and `workout` blank. A blank `block_start` is an inactive block
- Same `block` and `block_start` - one block. Its `block_weeks` comes from its first row
- A block day names a template in the file or one already here. Any other day is left out and
  listed with its line
- Blocks are saved as in the app - the start moves back to its Monday and the block plans its
  workouts from today. Planned copies are never in the file
- A template name is one template in a file. Export gives a name used twice a number - "Push
  (2)" - and an unnamed template "Template"

### Grouping

| Rows | Become |
| --- | --- |
| Same `date` (with its time) and `workout` | One workout |
| Same `exercise` in one workout | One item, in order of first row |
| A `set` that does not rise for that exercise | A new item - the exercise was added twice |
| Sets of one item | Ordered by `set` - by row order when `set` is blank |
| `notes` on several rows of an item | Joined in row order with repeats dropped |
| `workout_notes` on several rows of a workout | Joined the same way |

| Same `workout` on `template` rows | One template |

Two workouts with the same name started in the same minute come back as one. A template's name
can come back numbered. These are the only losses in a round trip.

### Export

- "Export CSV" in the Options menu exports every workout, template and block -
  `simple-gains-<date>.csv`
- Weights in the unit picked in the menu. Exercises with no name are left out, and so are a
  logged workout's sets without a weight and reps. A template keeps every set
- Logged workouts first, then templates by name, then blocks by start
- `created_at` on every row, so the times survive a round trip to the millisecond
- Blocks from before templates are made templates first, as opening Plan does
- UTF-8 with a header row and comma separators
- Rows in order of date, item position and set position
- `canonical_id` and `set` are always written. `notes` and `workout_notes` go on the first row
  of their item and workout only
- The Web Share API with the file where the browser has it - a download in an installed iOS app
  is unreliable. A plain download elsewhere

### Import

- Papa Parse detects a comma or semicolon separator. A decimal comma is accepted in numbers
- Column names are matched without case. Unknown columns are ignored
- Imported workouts have ended - their last change is their start, so the app never opens into
  one
- Made when `created_at` says. With none, a workout is made at its start, and templates and
  blocks a millisecond apart from the import in the file's order, so they list in it

| Problem | Result |
| --- | --- |
| A required column is missing | File refused and the message names the column |
| Bad date, weight or reps | Row skipped and listed in the summary with its line number |
| Unknown `row_type`, a template row with no name, a bad `reps_max` | Row skipped and listed |
| A block row with no name, a bad start, weeks or weekday | Row skipped and listed |
| Unit other than kg or lb | Row skipped and listed |
| `canonical_id` of a built-in or custom exercise on this device | Used. The name's alias points to it and the last row in the file wins |
| `canonical_id` starting `custom_` that this device does not have | Custom exercise created with that id and the row's name |
| Any other unknown `canonical_id` | Ignored and the name is matched |

### Review

- "Import CSV" in the Options menu picks the file. The import screen shows the review, then the
  summary - nothing is written before Import
- Names are matched as when typed in a workout (see Matching) - silently. The review lists only
  the names that may be a more exact exercise already logged, each with its set count, a pill
  for each such exercise and "Its own exercise". Its own is picked to start
- A picked name is saved as its alias, as an answer on a workout's card is
- Summary before the import - "42 sets across 6 workouts, 3 templates and 1 block", the
  templates and blocks already here left as they are, the workouts already here that the
  sets join, the sets already here left out, and the rows with errors with their line numbers.
  It is the import run and rolled back, so it says exactly what Import will do
- Nothing is written before Import. A failure part way writes nothing

### Duplicates

- A workout in the file joins an existing workout with the same date, name and time - time
  counts only when both have one
- Its sets that already exist are skipped - same `exerciseId` and same set number
- Its other sets are added to the existing workout
- A template with the name of one already here is left out and the one here kept as it is -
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
src/components/SyncMenu.svelte the header button and panel, with sync-menu/ for each tab
```

Optional sync with the same design as the [sync in Dumb Tasks](https://github.com/echus/dumb-tasks/blob/main/SPEC.md#sync).
The sync button in the header opens a panel with a tab for Google Drive, WebDAV and Backup.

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
- A row added again after a delete (undo, a planned workout planned again) sets `deleted` back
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
| Set added to a workout deleted elsewhere | Dropped after the merge, as a normal delete |
| Same block saved on two devices | One copy - planned workouts get ids from the block, day and source workout |
| A block from before templates opened on two devices | One template - its id comes from the logged workout |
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
- The file has a version. Version 2 added templates, with no date, and rep ranges. Version 3
  added inactive blocks, with no start. An older file needs no change
- First sync with a device that has workouts - the two sets of workouts are merged. There is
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

- No proxy for WebDAV - it would see passwords and workouts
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
src/components/InstallSection.svelte   "Install app" in the Options menu
scripts/make-icons.js              home screen icons from the favicon's g
wrangler.jsonc       Cloudflare Worker - the static app and the sign-in helper
worker/index.ts      Google sign-in helper on /auth/*
public/_headers      security headers, no-cache on the page shell, noindex on previews
public/privacy.html  privacy page - Google asks for one, linked from the Options menu
```

- The service worker caches the whole app - it works with no network after the first visit
- "Install app" in the Options menu - a button for the browser's own prompt (Chrome, Edge),
  otherwise the steps for that browser (Add to Home Screen on iPhone and iPad, File > Add to Dock
  in Safari on a Mac, the browser menu on Android). It shows until the app runs installed. A
  browser tab on a device that has the app already says so, where the browser can tell
- Home screen icons are the favicon's g in ink on white to the edges - the phone rounds the
  corners. The maskable one has the g smaller, inside the middle 80% Android keeps
- A new version waits and takes over the next time the app opens - a reload mid-set would close
  the keypad
- The privacy page is its own HTML, not a route in the app - the service worker leaves it out of
  the app shell fallback
- Info in the Options menu shows the commit the build came from - to check a device has updated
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

- Workouts never go through the Worker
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
| CSV round trip | Export and import into an empty database gives the same rows, templates and blocks. Import again adds nothing |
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
- Rest timers, plate calculators, body measurements, nutrition and wearables
- A native app
