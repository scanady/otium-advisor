import { PAGES, type PageId } from "./pages/types";

/**
 * Where inside Decide an address points, as the segments after `#/decide/`. The session is the page
 * itself (`#/decide`); one item of its agenda is in focus at `#/decide/<itemId>`; the sandbox and the
 * questions to ask are their own places, opened from the session's header.
 */
export const decideAt = {
  session: undefined,
  /** An item of the agenda: a decision's key, a figure check's id, a reminder's id or a check-in step's id. */
  item: (id: string) => id,
  /** The sandbox; given an item, it offers a way back to it. */
  explore: "explore",
  exploreFrom: (id: string) => `explore/${id}`,
  /** Every question to bring, by subject. */
  questions: "questions",
  /** What to do to carry out what was decided; given a step, it opens on it. */
  todo: "todo",
  step: (id: string) => `todo/${id}`,
  /** What an assistant has suggested, waiting to be approved. */
  assistant: "assistant",
} as const;

/** The address of a page, or of a tab or section in it (`#/money/assets`): what a link to it points at. */
export const hrefTo = (page: PageId, section?: string) => (section ? `#/${page}/${section}` : `#/${page}`);

/** The places in Decide that are not items of the agenda. */
export const DECIDE_PLACES = ["explore", "questions", "todo", "assistant"] as const;

export interface Route {
  page: PageId;
  /** Every segment after the page: `#/money/assets` → ["assets"]. */
  path: string[];
  /** The first segment, which names a tab or section of the page. */
  section: string | null;
}

/** The old guided session's set-up step: now the session's header. (Its other one, `figures`, is an item on the agenda at the same address.) */
const CHOOSE = "choose";

/**
 * Addresses from before Decide became one session: they keep working, rewritten to where the same
 * thing lives now. Returns the address to use (without the `#/`), or null when it's current.
 */
export function legacyRedirect(segments: string[]): string | null {
  const [page, section, ...rest] = segments;
  if (page === "whatif") return "decide/explore";
  if (page === "next" || page === "checkin") return "decide";
  if (page !== "decide" || !section) return null;
  // The per-person sheets for a meeting became one view of every question.
  if (section === "prepare") return "decide/questions";
  if (section === "session") {
    // `session/<stage>/<decision>`: the decision; `session/<stage>`: the stage, which opens on its first open decision.
    const [stage, key] = rest;
    return key ? `decide/${key}` : stage && stage !== CHOOSE ? `decide/${stage}` : "decide";
  }
  // The tabs of the old page: the review and the check-in are on the agenda now, and `next` is the agenda.
  if (section === "next" || section === "review" || section === "journal" || section === CHOOSE) return "decide";
  return null;
}

/** `#/money/assets` → page "money", section "assets"; old addresses are mapped to their new home. */
export function parseHash(hash: string): { route: Route; canonical: string | null } {
  let segments = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const redirect = legacyRedirect(segments);
  if (redirect) segments = redirect.split("/");
  const [id, ...path] = segments;
  const page = PAGES.find((p) => p.id === id)?.id;
  return {
    route: page ? { page, path, section: path[0] ?? null } : { page: "overview", path: [], section: null },
    canonical: redirect ? `#/${redirect}` : null,
  };
}
