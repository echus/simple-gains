// Small helpers for the words the screens show.

/** "1 set", "3 sets". */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
