// While an exercise is dragged, every card folds to its header: a card with many sets can be
// taller than the screen (see drag-and-drop.ts and ExerciseCard). They fold with an animation
// first, then the picked card lifts off
export const exerciseDrag = $state({ folding: false });

export const FOLD_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140;
