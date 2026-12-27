import { Compass, FileSignature, LifeBuoy, ListChecks, Milestone, Network, type LucideIcon } from "lucide-react";

export type PageId = "overview" | "todo" | "matters" | "advice" | "plan" | "in" | "who" | "terms" | "try" | "papers" | "real" | "letter" | "after" | "handbook" | "details" | "what-if" | "people" | "things";
export interface Page {
  id: PageId;
  label: string;
  /** What it is called when the plan is wills alone. */
  will?: string;
  /** Only for the two that stand on their own: a page in a group goes by its group's. */
  icon?: LucideIcon;
}
/** The two at the top, then what each part of the work is for. The menu shows the pages of the group they are in, and only the names of the others. On a phone each group is one tab, with its pages above the page. */
export const GROUPS: { /** Empty for the two at the top: where they stand, and everything to do. */ label: string; short: string; icon: LucideIcon; pages: Page[] }[] = [
  { label: "", short: "Overview", icon: Compass, pages: [{ id: "overview", label: "Overview", icon: Compass }, { id: "todo", label: "To do", icon: ListChecks }] },
  {
    label: "Your plan", short: "Plan", icon: Network,
    pages: [
      { id: "matters", label: "What matters" },
      { id: "advice", label: "Our advice" },
      { id: "plan", label: "How it works" },
      { id: "in", label: "What goes in", will: "How things pass" },
      { id: "who", label: "Who runs it", will: "Who is in charge" },
      { id: "terms", label: "The terms", will: "What a will can say" },
    ],
  },
  {
    label: "Get it ready", short: "Ready", icon: FileSignature,
    pages: [
      { id: "try", label: "What if" },
      { id: "papers", label: "Your papers" },
      { id: "real", label: "Make it real" },
    ],
  },
  {
    label: "For your family", short: "Family", icon: LifeBuoy,
    pages: [
      { id: "after", label: "After a death" },
      { id: "handbook", label: "Handbook" },
      { id: "details", label: "Important details" },
      { id: "letter", label: "Family letter" },
    ],
  },
  {
    label: "As things are", short: "Now", icon: Milestone,
    pages: [
      { id: "what-if", label: "As signed today" },
      { id: "people", label: "People" },
      { id: "things", label: "What you own" },
    ],
  },
];
export const PAGES = GROUPS.flatMap((g) => g.pages);
/** The pages gone through in turn, each ending with the name of the next. */
const ORDER: PageId[] = ["matters", "advice", "plan", "in", "who", "terms", "try", "papers", "real", "letter", "after", "handbook"];

export const named = (p: Page, trust: boolean) => (!trust && p.will ? p.will : p.label);
export const nameOf = (id: PageId, trust: boolean) => named(PAGES.find((p) => p.id === id)!, trust);
export const after = (id: PageId) => ORDER[ORDER.indexOf(id) + 1]!;
