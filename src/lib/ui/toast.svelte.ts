// A short message at the foot of the screen, with an action to undo what was just done: "Archived
// Arms · Undo". One at a time - a new one takes the old one's place. It goes after a few seconds
// (see Toast.svelte).

export interface ToastMessage {
  text: string;
  action?: { label: string; run: () => unknown };
}

export const toast = $state<{ current: (ToastMessage & { id: number }) | null }>({ current: null });

let next = 1;

export function showToast(message: ToastMessage) {
  toast.current = { ...message, id: next++ };
}
