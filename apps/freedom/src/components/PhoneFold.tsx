import { useEffect, useState, type ReactNode } from "react";
import { Fold } from "@kumiren/ui/Fold";
import "./PhoneFold.css";

/** Whether the viewport is a phone's. */
export function usePhone(): boolean {
  const query = "(max-width: 860px)";
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

/**
 * On a phone, what lies behind an answer is one tap away and opens in place; on a wider screen it is simply there.
 * The words on it say what is inside, and the answer itself always stays outside it.
 */
export function PhoneFold({ label, children }: { label: string; children: ReactNode }) {
  return usePhone() ? (
    <Fold className="pfold" label={label}>
      {children}
    </Fold>
  ) : (
    children
  );
}
