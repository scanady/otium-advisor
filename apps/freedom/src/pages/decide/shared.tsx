import { AdvisorAvatar } from "../../components/Avatar";
import type { Advisor } from "@kumiren/engine";
import { dateShort } from "@kumiren/engine/format";
import { ADVISORS, advisorTitle } from "../../guidance";

/** "Mar 4, 2026" from an ISO date or timestamp. */
export const dateText = (iso: string) => dateShort(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso));

/** An advisor's initials, labelled with their title; pass `people` where the household is known, so "you" is one person for one. */
export function AdvisorChip({ who, size = 30, people }: { who: Advisor; size?: 24 | 30; people?: readonly unknown[] }) {
  return <AdvisorAvatar who={who} size={size} title={people ? advisorTitle(who, people) : ADVISORS[who].title} />;
}
