import { AdvisorAvatar } from "../../components/Avatar";
import type { Advisor } from "../../engine";
import { dateShort } from "../../format";
import { ADVISORS } from "../../guidance";

/** "Mar 4, 2026" from an ISO date or timestamp. */
export const dateText = (iso: string) => dateShort(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso));

/** An advisor's initials, labelled with their title. */
export function AdvisorChip({ who, size = 30 }: { who: Advisor; size?: 24 | 30 }) {
  return <AdvisorAvatar who={who} size={size} title={ADVISORS[who].title} />;
}
