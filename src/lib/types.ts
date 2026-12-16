export const UNITS = ['kg', 'lb'] as const;
export type Unit = (typeof UNITS)[number];

export const MOVEMENTS = [
  'squat',
  'hinge',
  'lunge',
  'horizontal push',
  'vertical push',
  'horizontal pull',
  'vertical pull',
  'carry',
  'isolation',
  'core',
  'cardio',
] as const;
export type Movement = (typeof MOVEMENTS)[number];

/** A lift, or cardio. Built-in ones ship in the code; only custom ones are stored. */
export interface Exercise {
  id: string; // built-in: snake case such as barbell_bench_press. Custom: custom_<snake name>
  displayName: string;
  movement: Movement | null;
  equipment: string | null;
  grip: string | null;
  angle: string | null;
  primaryMuscles: string[];
  assisted: boolean; // the weight is assistance, stored as a negative number
  isCustom: boolean;
}

/** A typed name that points to an exercise. */
export interface Alias {
  name: string; // the normalised name, unique
  exerciseId: string;
}

export interface Workout {
  id: string; // ULID
  date: string; // YYYY-MM-DD in local time. '' for a template
  time: string | null; // HH:MM. Imported workouts can have none
  name: string;
  notes: string;
  createdAt: string; // ISO timestamps throughout. When it started - its timer counts from here
  lastActivityAt: string; // the last change while it was live: it ends two hours after, and its length runs to here
  endedAt?: string; // when Finish was pressed, or the end given by hand: it has ended, whatever its last change. Absent: it ends by time
  updatedAt: string;
  planned?: boolean; // planned for its day and not started yet. Absent: false
  blockId?: string; // the training block that planned it, if one did
  // A template: a plan with no day, which blocks repeat. Kept planned with no date, so
  // nothing that reads done or dated workouts sees it (see workouts/saved.ts)
  saved?: boolean;
  // A template put away: out of every list and picker, kept to bring back. Absent: false
  archived?: boolean;
  // The template a session was started from by hand (planFromSaved). A block's copies name
  // theirs in their id instead (see blocks.ts)
  fromId?: string;
}

/**
 * A training block: a named run of weeks, each the same - a workout on some weekdays, repeated
 * from an earlier one. It plans those workouts (see workouts/blocks.ts).
 */
export interface Block {
  id: string; // ULID
  name: string;
  start: string; // YYYY-MM-DD, a Monday. '' for an inactive block: kept, planning nothing
  weeks: number;
  days: { weekday: number; from: string }[]; // 1 Monday to 7 Sunday, and the workout to repeat
  createdAt: string;
  archived?: boolean; // put away: planning nothing, out of the lists, kept to bring back
}

/** One exercise in one workout. */
export interface WorkoutItem {
  id: string; // ULID
  workoutId: string;
  exerciseId: string; // '' until it has a name
  nameAsTyped: string; // '' for an exercise just added, not named yet
  position: string; // fractional index within the workout
  notes: string;
}

/** `Set` in the spec. Named apart from JavaScript's own Set. */
export interface WorkoutSet {
  id: string; // ULID
  itemId: string;
  position: string; // fractional index within the item
  weight: number | null; // kg, whatever unit it's shown in. Per hand for dumbbells. Negative for assistance. Null until typed
  reps: number | null; // null until typed
  // A range of reps to aim for, in a template and its planned copies - reps is null with it
  repsMin?: number | null;
  repsMax?: number | null;
  // In a planned copy, the reps it was planned with, kept once others are typed over them: they
  // show again if the field is emptied. Absent until then, null if it was planned with none
  repsPlanned?: number | null;
  // Cardio has these in place of weight and reps. Absent on a lift's set, null until typed
  seconds?: number | null; // how long
  distance?: number | null; // metres, whatever unit it's shown in
  isWarmup: boolean; // a warm-up - or for cardio, an easy part between harder ones
  done: boolean;
  doneAt?: string | null; // when it was ticked, for the rest timer. Absent on sets ticked before it was kept
}

export interface Setting {
  key: string;
  value: string;
}
