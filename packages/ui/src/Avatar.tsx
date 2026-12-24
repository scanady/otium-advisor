import type { Advisor } from "@kumiren/engine";
import { ADVISOR_INITIALS, initial } from "@kumiren/engine/people";
import "./Avatar.css";

export type PersonAvatarSize = 24 | 28 | 36 | 40 | 44;

/** A person's initial in their colour (first person slate, second plum, then whoever else is named). Decorative: the name sits next to it. */
export function Avatar({ index, name, size = 28, className }: { index: number; name: string; size?: PersonAvatarSize; className?: string }) {
  return (
    <span className={`avatar avatar--${index} avatar--s${size}${className ? ` ${className}` : ""}`} aria-hidden>
      {initial(name, index)}
    </span>
  );
}

export type AdvisorAvatarSize = 24 | 30 | 34 | 38;

/** The initials of whoever a suggestion is for. Decorative unless given a `title`, which makes it a labelled chip. */
export function AdvisorAvatar({ who, size = 34, title }: { who: Advisor; size?: AdvisorAvatarSize; title?: string }) {
  return (
    <span className={`advisor-avatar advisor-avatar--${who} advisor-avatar--s${size}`} title={title} aria-hidden={title ? undefined : true}>
      {ADVISOR_INITIALS[who]}
    </span>
  );
}
