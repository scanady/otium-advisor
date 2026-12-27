import { BookOpen, Compass, FileCheck, Files, FileSignature, HousePlus, Landmark, LifeBuoy, Lightbulb, ListChecks, ListTodo, Milestone, Network, PenLine, Phone, ScrollText, SlidersHorizontal, Target, UserCheck, UsersRound, type LucideIcon } from "lucide-react";

export type PageId = "overview" | "todo" | "matters" | "advice" | "plan" | "in" | "who" | "terms" | "try" | "papers" | "real" | "letter" | "after" | "handbook" | "details" | "what-if" | "people" | "things";
export interface Page {
  id: PageId;
  label: string;
  /** What it is called when the plan is wills alone. */
  will?: string;
  icon: LucideIcon;
}
/** What to think about, in order. On a phone each group is one tab, with its pages above the page. */
export const GROUPS: { /** Empty for the two at the top: where they stand, and everything to do. */ label: string; short: string; icon: LucideIcon; pages: Page[] }[] = [
  { label: "", short: "Overview", icon: Compass, pages: [{ id: "overview", label: "Overview", icon: Compass }, { id: "todo", label: "To do", icon: ListChecks }] },
  {
    label: "Think it through", short: "Advice", icon: Lightbulb,
    pages: [
      { id: "matters", label: "What matters", icon: Target },
      { id: "advice", label: "Our advice", icon: Lightbulb },
    ],
  },
  {
    label: "Your plan", short: "Plan", icon: Network,
    pages: [
      { id: "plan", label: "How it works", icon: Network },
      { id: "in", label: "What goes in", will: "How things pass", icon: Landmark },
      { id: "who", label: "Who runs it", will: "Who is in charge", icon: UserCheck },
      { id: "terms", label: "The terms", will: "What a will can say", icon: ScrollText },
    ],
  },
  {
    label: "Get it ready", short: "Ready", icon: FileSignature,
    pages: [
      { id: "try", label: "What if", icon: SlidersHorizontal },
      { id: "papers", label: "Your papers", icon: Files },
      { id: "real", label: "Make it real", icon: ListTodo },
      { id: "letter", label: "Family letter", icon: PenLine },
      { id: "after", label: "After a death", icon: LifeBuoy },
      { id: "handbook", label: "Handbook", icon: BookOpen },
    ],
  },
  {
    label: "Where you are now", short: "Today", icon: Milestone,
    pages: [
      { id: "what-if", label: "As signed today", icon: FileCheck },
      { id: "people", label: "People", icon: UsersRound },
      { id: "details", label: "Important details", icon: Phone },
      { id: "things", label: "What you own", icon: HousePlus },
    ],
  },
];
export const PAGES = GROUPS.flatMap((g) => g.pages);
/** The pages gone through in turn, each ending with the name of the next. */
const ORDER: PageId[] = ["matters", "advice", "plan", "in", "who", "terms", "try", "papers", "real", "letter", "after", "handbook"];

export const named = (p: Page, trust: boolean) => (!trust && p.will ? p.will : p.label);
export const nameOf = (id: PageId, trust: boolean) => named(PAGES.find((p) => p.id === id)!, trust);
export const after = (id: PageId) => ORDER[ORDER.indexOf(id) + 1]!;
