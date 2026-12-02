/** Browser storage keys were prefixed "haus-", then "nexus-", before the project became Otium; carries their values over once. */
const RENAMED = ["amount-period", "next-checked", "setup-step", "checkin-step", "checkin-draft"];
const OLD_PREFIXES = ["nexus-", "haus-"];

export function moveOldStorageKeys(storage: Storage = localStorage) {
  try {
    for (const key of RENAMED) {
      for (const prefix of OLD_PREFIXES) {
        const old = storage.getItem(`${prefix}${key}`);
        if (old === null) continue;
        if (storage.getItem(`otium-${key}`) === null) storage.setItem(`otium-${key}`, old);
        storage.removeItem(`${prefix}${key}`);
      }
    }
  } catch {
    // Storage blocked: nothing to move.
  }
}
