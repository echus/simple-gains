import type { Exercise, Movement } from '../types';

// The exercises that ship with the app: common lifts, written by hand. Ids are kept forever and
// never removed - exported files and past workouts hold them. Aliases are only names with one
// clear meaning: a name that means different lifts in different gyms gets none, and the user
// picks once (see aliases.ts).

export interface BuiltInExercise extends Exercise {
  aliases: string[];
}

type Row = [
  id: string,
  displayName: string,
  movement: Movement,
  equipment: string,
  primaryMuscles: string[],
  aliases?: string[],
  extra?: { grip?: string; angle?: string },
];

// prettier-ignore
const ROWS: Row[] = [
  // Squats and legs
  ['barbell_back_squat', 'Back squat', 'squat', 'barbell', ['quadriceps', 'glutes'], ['squat', 'barbell squat']],
  ['front_squat', 'Front squat', 'squat', 'barbell', ['quadriceps']],
  ['goblet_squat', 'Goblet squat', 'squat', 'dumbbell', ['quadriceps', 'glutes']],
  ['hack_squat', 'Hack squat', 'squat', 'machine', ['quadriceps']],
  ['smith_machine_squat', 'Smith machine squat', 'squat', 'smith machine', ['quadriceps', 'glutes']],
  ['leg_press', 'Leg press', 'squat', 'machine', ['quadriceps', 'glutes']],
  ['bulgarian_split_squat', 'Bulgarian split squat', 'lunge', 'dumbbell', ['quadriceps', 'glutes'], ['bss', 'rear foot elevated split squat', 'rfess']],
  ['split_squat', 'Split squat', 'lunge', 'dumbbell', ['quadriceps', 'glutes']],
  ['walking_lunge', 'Walking lunge', 'lunge', 'dumbbell', ['quadriceps', 'glutes']],
  ['reverse_lunge', 'Reverse lunge', 'lunge', 'dumbbell', ['quadriceps', 'glutes']],
  ['step_up', 'Step-up', 'lunge', 'dumbbell', ['quadriceps', 'glutes']],
  ['leg_extension', 'Leg extension', 'isolation', 'machine', ['quadriceps']],
  ['leg_curl', 'Leg curl', 'isolation', 'machine', ['hamstrings']],
  ['lying_leg_curl', 'Lying leg curl', 'isolation', 'machine', ['hamstrings']],
  ['seated_leg_curl', 'Seated leg curl', 'isolation', 'machine', ['hamstrings']],
  ['calf_raise', 'Calf raise', 'isolation', 'machine', ['calves'], ['standing calf raise']],
  ['seated_calf_raise', 'Seated calf raise', 'isolation', 'machine', ['calves']],
  ['hip_abduction', 'Hip abduction', 'isolation', 'machine', ['abductors'], ['hip abductor', 'abductor', 'abductor machine']],
  ['hip_adduction', 'Hip adduction', 'isolation', 'machine', ['adductors'], ['hip adductor', 'adductor', 'adductor machine']],
  ['cable_glute_kickback', 'Cable glute kickback', 'isolation', 'cable', ['glutes'], ['glute kickback']],

  // Hinges
  ['deadlift', 'Deadlift', 'hinge', 'barbell', ['hamstrings', 'glutes', 'lower back'], ['conventional deadlift', 'barbell deadlift']],
  ['sumo_deadlift', 'Sumo deadlift', 'hinge', 'barbell', ['glutes', 'hamstrings', 'adductors']],
  ['romanian_deadlift', 'Romanian deadlift', 'hinge', 'barbell', ['hamstrings', 'glutes'], ['rdl', 'barbell rdl']],
  ['dumbbell_romanian_deadlift', 'Dumbbell Romanian deadlift', 'hinge', 'dumbbell', ['hamstrings', 'glutes'], ['dumbbell rdl']],
  ['stiff_leg_deadlift', 'Stiff-leg deadlift', 'hinge', 'barbell', ['hamstrings'], ['sldl', 'stiff legged deadlift']],
  ['trap_bar_deadlift', 'Trap bar deadlift', 'hinge', 'trap bar', ['quadriceps', 'glutes', 'hamstrings'], ['hex bar deadlift']],
  ['hip_thrust', 'Hip thrust', 'hinge', 'barbell', ['glutes'], ['barbell hip thrust']],
  ['glute_bridge', 'Glute bridge', 'hinge', 'barbell', ['glutes']],
  ['good_morning', 'Good morning', 'hinge', 'barbell', ['hamstrings', 'lower back']],
  ['back_extension', 'Back extension', 'hinge', 'bodyweight', ['lower back', 'glutes'], ['hyperextension', '45 degree back extension']],
  ['kettlebell_swing', 'Kettlebell swing', 'hinge', 'kettlebell', ['glutes', 'hamstrings']],

  // Horizontal pushes
  ['barbell_bench_press', 'Bench press', 'horizontal push', 'barbell', ['chest', 'triceps'], ['barbell bench press', 'flat bench press']],
  ['incline_bench_press', 'Incline bench press', 'horizontal push', 'barbell', ['chest', 'shoulders'], ['incline barbell bench press'], { angle: 'incline' }],
  ['decline_bench_press', 'Decline bench press', 'horizontal push', 'barbell', ['chest'], ['decline barbell bench press'], { angle: 'decline' }],
  ['close_grip_bench_press', 'Close-grip bench press', 'horizontal push', 'barbell', ['triceps', 'chest'], ['cgbp'], { grip: 'close' }],
  ['dumbbell_bench_press', 'Dumbbell bench press', 'horizontal push', 'dumbbell', ['chest', 'triceps'], ['dumbbell bench', 'flat dumbbell press']],
  ['incline_dumbbell_press', 'Incline dumbbell press', 'horizontal push', 'dumbbell', ['chest', 'shoulders'], ['incline dumbbell bench press'], { angle: 'incline' }],
  ['smith_machine_bench_press', 'Smith machine bench press', 'horizontal push', 'smith machine', ['chest', 'triceps']],
  ['machine_chest_press', 'Chest press', 'horizontal push', 'machine', ['chest', 'triceps'], ['machine chest press']],
  ['push_up', 'Push-up', 'horizontal push', 'bodyweight', ['chest', 'triceps'], ['press up']],
  ['dip', 'Dip', 'vertical push', 'bodyweight', ['chest', 'triceps'], ['chest dip', 'parallel bar dip']],
  ['bench_dip', 'Bench dip', 'isolation', 'bodyweight', ['triceps']],
  ['cable_fly', 'Cable fly', 'isolation', 'cable', ['chest'], ['cable crossover', 'cable flye']],
  ['dumbbell_fly', 'Dumbbell fly', 'isolation', 'dumbbell', ['chest'], ['dumbbell flye']],
  ['pec_deck', 'Pec deck', 'isolation', 'machine', ['chest'], ['machine fly', 'pec fly']],

  // Vertical pushes
  ['overhead_press', 'Overhead press', 'vertical push', 'barbell', ['shoulders', 'triceps'], ['ohp', 'military press', 'barbell shoulder press', 'standing press']],
  ['dumbbell_shoulder_press', 'Dumbbell shoulder press', 'vertical push', 'dumbbell', ['shoulders', 'triceps'], ['seated dumbbell press', 'seated dumbbell shoulder press']],
  ['arnold_press', 'Arnold press', 'vertical push', 'dumbbell', ['shoulders']],
  ['machine_shoulder_press', 'Machine shoulder press', 'vertical push', 'machine', ['shoulders', 'triceps']],
  ['push_press', 'Push press', 'vertical push', 'barbell', ['shoulders', 'triceps']],
  ['landmine_press', 'Landmine press', 'vertical push', 'landmine', ['shoulders', 'chest']],

  // Vertical pulls
  ['pull_up', 'Pull-up', 'vertical pull', 'bodyweight', ['lats', 'biceps']],
  ['chin_up', 'Chin-up', 'vertical pull', 'bodyweight', ['lats', 'biceps']],
  ['lat_pulldown', 'Lat pulldown', 'vertical pull', 'cable', ['lats', 'biceps'], ['wide grip lat pulldown']],
  ['close_grip_lat_pulldown', 'Close-grip lat pulldown', 'vertical pull', 'cable', ['lats', 'biceps'], ['v bar pulldown'], { grip: 'close' }],
  ['straight_arm_pulldown', 'Straight-arm pulldown', 'vertical pull', 'cable', ['lats']],

  // Horizontal pulls
  ['barbell_row', 'Barbell row', 'horizontal pull', 'barbell', ['middle back', 'lats'], ['bent over row', 'bent over barbell row']],
  ['pendlay_row', 'Pendlay row', 'horizontal pull', 'barbell', ['middle back', 'lats']],
  ['dumbbell_row', 'Dumbbell row', 'horizontal pull', 'dumbbell', ['middle back', 'lats'], ['one arm dumbbell row', 'single arm dumbbell row']],
  ['seated_cable_row', 'Seated cable row', 'horizontal pull', 'cable', ['middle back', 'lats'], ['cable row', 'seated row']],
  ['t_bar_row', 'T-bar row', 'horizontal pull', 'landmine', ['middle back', 'lats']],
  ['chest_supported_row', 'Chest-supported row', 'horizontal pull', 'machine', ['middle back', 'lats']],
  ['machine_row', 'Machine row', 'horizontal pull', 'machine', ['middle back', 'lats']],
  ['inverted_row', 'Inverted row', 'horizontal pull', 'bodyweight', ['middle back', 'lats']],
  ['face_pull', 'Face pull', 'horizontal pull', 'cable', ['shoulders', 'traps']],
  ['rear_delt_fly', 'Rear delt fly', 'isolation', 'dumbbell', ['shoulders'], ['reverse fly', 'reverse pec deck']],
  ['shrug', 'Shrug', 'isolation', 'dumbbell', ['traps'], ['dumbbell shrug', 'barbell shrug']],

  // Shoulders and arms
  ['lateral_raise', 'Lateral raise', 'isolation', 'dumbbell', ['shoulders'], ['side raise', 'side lateral raise', 'dumbbell lateral raise']],
  ['cable_lateral_raise', 'Cable lateral raise', 'isolation', 'cable', ['shoulders']],
  ['front_raise', 'Front raise', 'isolation', 'dumbbell', ['shoulders']],
  ['upright_row', 'Upright row', 'vertical pull', 'barbell', ['shoulders', 'traps']],
  ['barbell_curl', 'Barbell curl', 'isolation', 'barbell', ['biceps']],
  ['ez_bar_curl', 'EZ-bar curl', 'isolation', 'ez bar', ['biceps']],
  ['dumbbell_curl', 'Dumbbell curl', 'isolation', 'dumbbell', ['biceps'], ['bicep curl', 'biceps curl']],
  ['hammer_curl', 'Hammer curl', 'isolation', 'dumbbell', ['biceps', 'forearms'], [], { grip: 'neutral' }],
  ['incline_dumbbell_curl', 'Incline dumbbell curl', 'isolation', 'dumbbell', ['biceps'], ['incline curl'], { angle: 'incline' }],
  ['preacher_curl', 'Preacher curl', 'isolation', 'ez bar', ['biceps']],
  ['cable_curl', 'Cable curl', 'isolation', 'cable', ['biceps']],
  ['concentration_curl', 'Concentration curl', 'isolation', 'dumbbell', ['biceps']],
  ['triceps_pushdown', 'Triceps pushdown', 'isolation', 'cable', ['triceps'], ['tricep pushdown', 'rope pushdown', 'cable pushdown', 'pushdown']],
  ['overhead_triceps_extension', 'Overhead triceps extension', 'isolation', 'cable', ['triceps'], ['overhead tricep extension', 'cable overhead extension']],
  ['skull_crusher', 'Skull crusher', 'isolation', 'ez bar', ['triceps'], ['lying triceps extension', 'lying tricep extension']],
  ['wrist_curl', 'Wrist curl', 'isolation', 'dumbbell', ['forearms']],

  // Core
  ['plank', 'Plank', 'core', 'bodyweight', ['abdominals']],
  ['crunch', 'Crunch', 'core', 'bodyweight', ['abdominals']],
  ['cable_crunch', 'Cable crunch', 'core', 'cable', ['abdominals']],
  ['sit_up', 'Sit-up', 'core', 'bodyweight', ['abdominals']],
  ['hanging_leg_raise', 'Hanging leg raise', 'core', 'bodyweight', ['abdominals']],
  ['lying_leg_raise', 'Lying leg raise', 'core', 'bodyweight', ['abdominals']],
  ['ab_wheel_rollout', 'Ab wheel rollout', 'core', 'ab wheel', ['abdominals'], ['ab rollout', 'ab wheel']],
  ['russian_twist', 'Russian twist', 'core', 'bodyweight', ['abdominals']],
  ['pallof_press', 'Pallof press', 'core', 'cable', ['abdominals']],
  ['dead_bug', 'Dead bug', 'core', 'bodyweight', ['abdominals']],

  // Carries
  ['farmers_walk', "Farmer's walk", 'carry', 'dumbbell', ['forearms', 'traps'], ['farmers carry', 'farmer carry']],
  ['suitcase_carry', 'Suitcase carry', 'carry', 'dumbbell', ['abdominals', 'forearms']],

  // Cardio: logged with time and distance, not weight and reps. Yoga and Pilates go here too -
  // they are logged as a time
  ['running', 'Running', 'cardio', 'bodyweight', [], ['run', 'jog', 'jogging', 'outdoor run']],
  ['treadmill', 'Treadmill', 'cardio', 'machine', [], ['treadmill run', 'treadmill walk', 'incline walk']],
  ['stationary_bike', 'Stationary bike', 'cardio', 'machine', [], ['exercise bike', 'bike', 'spin bike']],
  ['rowing_machine', 'Rowing machine', 'cardio', 'machine', [], ['rower', 'erg', 'rowing', 'row erg']],
  ['elliptical', 'Elliptical', 'cardio', 'machine', [], ['cross trainer', 'elliptical trainer']],
  ['stair_climber', 'Stair climber', 'cardio', 'machine', [], ['stairmaster', 'stair master', 'stepmill']],
  ['cardio', 'Cardio', 'cardio', 'bodyweight', [], ['cardio session', 'general cardio', 'conditioning']],
  ['walking', 'Walking', 'cardio', 'bodyweight', [], ['walk', 'power walk', 'brisk walk']],
  ['hiking', 'Hiking', 'cardio', 'bodyweight', [], ['hike', 'hill walk', 'bushwalk', 'bushwalking']],
  ['rucking', 'Rucking', 'cardio', 'bodyweight', [], ['ruck', 'weighted walk']],
  ['trail_running', 'Trail running', 'cardio', 'bodyweight', [], ['trail run']],
  ['sprints', 'Sprints', 'cardio', 'bodyweight', [], ['sprint', 'sprinting', 'hill sprints']],
  ['cycling', 'Cycling', 'cardio', 'bike', [], ['cycle', 'biking', 'bike ride', 'road bike', 'mountain biking', 'outdoor cycling']],
  ['spin_class', 'Spin class', 'cardio', 'machine', [], ['spin', 'spinning', 'indoor cycling', 'cycle class', 'peloton']],
  ['air_bike', 'Air bike', 'cardio', 'machine', [], ['assault bike', 'fan bike', 'echo bike', 'airdyne']],
  ['arm_bike', 'Arm bike', 'cardio', 'machine', [], ['arm ergometer', 'upper body ergometer', 'ube']],
  ['ski_erg', 'Ski erg', 'cardio', 'machine', [], ['skierg', 'ski machine']],
  ['vertical_climber', 'Vertical climber', 'cardio', 'machine', [], ['versaclimber', 'climbmill']],
  ['swimming', 'Swimming', 'cardio', 'bodyweight', [], ['swim', 'lap swim', 'laps']],
  ['jump_rope', 'Jump rope', 'cardio', 'jump rope', [], ['skipping', 'skipping rope', 'skip rope', 'jumping rope']],
  ['battle_ropes', 'Battle ropes', 'cardio', 'battle ropes', [], ['battle rope']],
  ['hiit', 'HIIT', 'cardio', 'bodyweight', [], ['hiit class', 'hiit workout', 'circuit training', 'circuits', 'bootcamp']],
  ['boxing', 'Boxing', 'cardio', 'bodyweight', [], ['boxing class', 'bag work', 'heavy bag', 'kickboxing']],
  ['aerobics', 'Aerobics', 'cardio', 'bodyweight', [], ['aerobics class', 'step aerobics', 'step class']],
  ['dance', 'Dance', 'cardio', 'bodyweight', [], ['dancing', 'dance class', 'zumba']],
  ['yoga', 'Yoga', 'cardio', 'bodyweight', [], ['yoga class', 'hot yoga', 'vinyasa', 'yin yoga', 'power yoga']],
  ['pilates', 'Pilates', 'cardio', 'bodyweight', [], ['pilates class', 'mat pilates', 'reformer pilates', 'reformer']],
];

export const BUILT_IN: BuiltInExercise[] = ROWS.map(([id, displayName, movement, equipment, primaryMuscles, aliases = [], extra = {}]) => ({
  id,
  displayName,
  movement,
  equipment,
  grip: extra.grip ?? null,
  angle: extra.angle ?? null,
  primaryMuscles,
  assisted: false,
  isCustom: false,
  aliases,
}));

export const builtInById = new Map(BUILT_IN.map((e) => [e.id, e]));
