/** What was finished this session, by item id: the one list the count is read from, so finishing or undoing from anywhere keeps it true. */
export const markDone = (ids: readonly string[], id: string): string[] => (ids.includes(id) ? [...ids] : [...ids, id]);

export const unmarkDone = (ids: readonly string[], id: string): string[] => ids.filter((x) => x !== id);
