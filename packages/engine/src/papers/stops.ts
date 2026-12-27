import { estateTaxFree } from "../estate.ts";
import type { Stop } from "../estateDrafts.ts";
import { and, type Case } from "./case.ts";
import type { StateLaw } from "./law.ts";

export const LAWYER = "This part needs an attorney. If you can't afford one, your local legal aid office or a law school clinic may help for free.";

/** What these clauses can't do well: why a will isn't written, and what to do instead. */
export function stopsFor(c: Case, law: StateLaw): Stop[] {
  const { s, estate, facts, year, heirs, children, backup, called, their, relative, ageOf, tooYoung, minors, home, homeShared } = c;
  const stops: Stop[] = [];
  const noWill = (why: string, instead: string, at?: string) => stops.push({ papers: s.two ? "Your wills" : "Your will", why, instead, ...(at && { at }) });
  if (!s.two && facts.single === null) noWill("You haven't said whether you're married to anyone. Being separated still counts as married, and a husband or wife has rights no will can take away.", "Say so with your details.", "papers/single");
  if (!s.two && facts.single === false) noWill(`You're married to someone who isn't in this plan. ${law.name} gives them rights in your home and in what you leave.`, LAWYER);
  if (heirs.length === 0) noWill("You haven't said who it should go to.", "Say who on What matters.", "matters");
  if (s.two && estate.married === null) noWill(`You haven't said whether you're married to each other. ${law.name} gives a husband or wife rights no will can take away.`, "Say so on People.", "people");
  if (s.two && estate.married === false) noWill("These wills are written for a married couple, or for one person. For two people who aren't married, some of the words and rights are different.", LAWYER);
  if (children.length > 0 && s.two && estate.plan.blended === null) noWill("You haven't said whether either of you has children from another relationship.", "Say so with your details.", "papers/blended");
  if (estate.plan.blended) noWill("One of you has children from another relationship. A will that leaves everything to each other lets whoever lives longer leave those children out.", LAWYER);
  const helped = estate.relatives.filter((r) => r.benefits && (heirs.some((h) => h.id === r.id) || backup.includes(r.id)));
  if (helped.length) noWill(`${and(helped.map((r) => called(r.id)))} ${helped.length > 1 ? "get" : "gets"} benefits that money left directly to them could end.`, `${LAWYER} Ask for a special needs trust.`);
  if (homeShared && s.married && facts.survivorDeed === null) noWill("We need to know how you own your home. If you were married when you both went on the deed, or it says \"right of survivorship\" or \"tenants by the entirety\", it goes to whoever lives longer. If not, half of it may be stuck.", "Look at the deed, then tell us with your details.", "papers/deed");
  if (homeShared && s.married && facts.survivorDeed === false) noWill("Your deed may not pass the home to whoever lives longer. Then a will can't always leave one half to the other.", `${LAWYER} A new deed may fix it.`);
  const leftOut = minors.filter((m) => !heirs.some((h) => h.id === m.id));
  if (heirs.length && leftOut.length) noWill(`${and(leftOut.map((m) => called(m.id)))} ${leftOut.length > 1 ? "are" : "is"} under 18 and left nothing.`, LAWYER);
  const ageless = children.filter((c) => ageOf(c) === null && !heirs.some((h) => h.id === c.id));
  if (law.stops.childAge && ageless.length && home) noWill(`We don't know how old ${and(ageless.map((c) => called(c.id)))} ${ageless.length > 1 ? "are" : "is"}, so we can't tell whether a will can leave your home.`, "Add their birth years on People.", "people");
  const adrift = estate.relatives.filter((g) => g.relation === "grandchild" && (g.parent === null || !relative(g.parent)) && !heirs.some((h) => h.id === g.id));
  if (adrift.length && heirs.length) noWill(`We don't know who ${and(adrift.map((g) => their(g.id)))} parent is. If that parent has died, this may leave ${adrift.length > 1 ? "them" : called(adrift[0].id)} nothing.`, "Add the parent on People, or name the grandchild.", "people");
  for (const id of new Set(Object.values(estate.plan.roles))) if (id && tooYoung(id)) stops.push({ papers: `The jobs you gave ${called(id)}`, why: `${called(id)} is under 18 and can't do them.`, instead: "Choose someone else on Who runs it.", at: "who" });
  law.stops.home(c, noWill, LAWYER);
  if (s.total > estateTaxFree(year)) noWill("You have more than one person can leave free of federal estate tax.", LAWYER);
  const youngUnknown = heirs.filter((h) => !h.charity && h.age === null);
  if (youngUnknown.length) noWill(`We don't know how old ${and(youngUnknown.map((h) => h.name))} ${youngUnknown.length > 1 ? "are" : "is"}, so we can't tell whether someone has to look after the money.`, "Add their birth years on People.", "people");
  return stops;
}
