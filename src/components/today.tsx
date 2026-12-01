import { createContext, useContext, type ReactNode } from "react";

const Today = createContext<Date | null>(null);

/** The app's one "today" (set in App), for leaf components that need the year without a prop at every level. */
export function TodayProvider({ today, children }: { today: Date; children: ReactNode }) {
  return <Today.Provider value={today}>{children}</Today.Provider>;
}

export function useToday(): Date {
  const today = useContext(Today);
  if (!today) throw new Error("useToday needs a TodayProvider above it");
  return today;
}
