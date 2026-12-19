/** Carry browser state forward once. The most recent name wins. */
const RENAMED = ["amount-period", "next-checked", "setup-step", "checkin-step", "checkin-draft"];
const OLD_PREFIXES = ["nexus-", "haus-"];

export function moveOldStorageKeys(storage: Storage = localStorage) {
  try {
    // Drafts have dynamic names. Snapshot the keys before changing storage order.
    const previous = "otium-";
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys) {
      if (!key?.startsWith(previous)) continue;
      const target = "kumiren-" + key.slice(previous.length);
      const value = storage.getItem(key);
      if (value !== null && storage.getItem(target) === null) storage.setItem(target, value);
      storage.removeItem(key);
    }
    for (const key of RENAMED) {
      for (const prefix of OLD_PREFIXES) {
        const old = storage.getItem(`${prefix}${key}`);
        if (old === null) continue;
        if (storage.getItem(`kumiren-${key}`) === null) storage.setItem(`kumiren-${key}`, old);
        storage.removeItem(`${prefix}${key}`);
      }
    }
  } catch {
    // Storage blocked: nothing to move.
  }
}
