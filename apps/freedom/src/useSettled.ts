import { useEffect, useState } from "react";

/**
 * `value` once it has sat still for `ms`; the previous one until then. For work too heavy to
 * redo on every step of a drag (many projections at once): it runs when the hand pauses, and
 * `value !== settled` says it is pending.
 */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (value === settled) return;
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, settled, ms]);
  return settled;
}
