import type { Check } from "../../estateDrafts.ts";
import { COMPANY } from "../../estatePlan.ts";
import { estimate } from "../../format.ts";
import { and, type Case } from "../case.ts";
import { leftNothing, noTrustYet, ownForms, theirBusiness } from "../checks.ts";
import type { TrustPapers } from "../trust.ts";
import { S } from "./signing.ts";

const MINORS_ACT = "Florida Uniform Transfers to Minors Act";
/** A custodian can be named for someone under 21, and holds it until 25 at the latest. */
const CUSTODY_UNDER = 21;
const HANDED_OVER = 25;

/** What to check in Florida's papers, in the order it matters. */
export function floridaLook(c: Case, { trust, wills }: { trust: TrustPapers | null; wills: boolean }): Check[] {
  const { s, relative, called, chosen, minors, home, homeShared, heirs, childrenEqually } = c;
  const checks: Check[] = [];
  const elsewhere = (id: string) => c.elsewhere(id, "FL");
  const settles = [...new Set([chosen("first"), chosen("next")])].filter((x): x is string => x !== null && x !== COMPANY);
  // Said once for everyone it is the same for, and after what a will can't reach.
  const settling = new Map<string, string[]>();
  for (const id of wills ? settles : []) {
    const kin = relative(id)?.relation;
    if (kin === "child" || kin === "grandchild" || kin === "parent") continue;
    const one = s.two && (kin === "sibling" || kin === "other") ? " Someone who is a relative of one of you and not the other could serve for one will and not the other." : "";
    const says = `${elsewhere(id) ? "Florida lets someone who lives in another state do this only if they are family" : "They can do this while living in Florida. After moving away, only if they are family"}: a parent, child, brother, sister, uncle, aunt, niece or nephew, someone in direct line from one of those or from your husband or wife, or the husband or wife of any of them.${one}`;
    settling.set(says, [...(settling.get(says) ?? []), called(id)]);
  }
  for (const id of minors.length ? [...new Set([chosen("guardian"), chosen("guardianNext")])].filter((x): x is string => x !== null) : []) if (relative(id)?.relation === "other" && elsewhere(id)) checks.push({ about: `${called(id)}, to raise your children`, says: "Someone who lives outside Florida can be a guardian here only if they are the child's family.", law: [S("744.309(2)")] });
  const keptBy = heirs.some((h) => h.age !== null && h.age < CUSTODY_UNDER) && chosen("first") !== COMPANY ? chosen("first") : null;
  if (wills) {
    if (minors.length && homeShared) checks.push({ about: "The home, if you both die while a child is under 18", says: "Your deed passes the home to whoever lives longer. After that, Florida sends it straight to your children and any grandchildren standing in for them, whatever the will says, while one of your children is under 18. A court would appoint someone to look after a child's share until 18. A trust you can cancel doesn't avoid this rule.", law: [S("732.4015"), S("732.401")] });
    if (s.married) checks.push({ about: "If you die while a divorce is under way", says: "These wills treat your husband or wife as gone while a case to end the marriage is open. Florida law may still give them a share, and your home, joint accounts and accounts with forms still go to them until the final decree. Ask before changing a form then: a court order may forbid it.", law: [S("732.507(2)"), S("732.201"), S("732.703(2)")] });
    if (homeShared) checks.push({ about: "The home, if you divorce", says: "A home you own as a married couple becomes half each on divorce, so these wills should be redone then.", law: [S("689.15")] });
    // What a will reaches, against what goes its own way.
    const passes = s.things.filter((t) => t.route.by !== "form" && t.sort !== "home").reduce((a, t) => a + t.value, 0);
    if (!trust) for (const h of heirs.filter((x) => !x.charity && (x.age ?? 99) < HANDED_OVER)) checks.push({
      about: `${h.name}'s share${s.two ? ", if you both died" : ""}`,
      says: `About ${estimate(h.share * passes)} would pass by ${s.two ? "these wills" : "this will"}, ${h.age! < CUSTODY_UNDER ? `to a custodian until ${h.name} is ${HANDED_OVER}` : `all at once: at ${h.age}, ${h.name} is too old for a custodian`}.${home && h.age! < CUSTODY_UNDER ? ` If a child of yours is under 18 when ${s.two ? "the last of you dies" : "you die"}, ${h.name}'s part of the home is ${h.name}'s outright, looked after by a court until 18. If not, it goes to the custodian.` : ""} If that is too young, ask about a trust.`,
      law: [S("710.102(12)"), S("710.123(1)")],
    });
    if (keptBy && !trust) checks.push({ about: "If the custodian dies too", says: `Ask ${called(keptBy)} to sign a paper naming the next custodian on the day they take over, in front of a witness who isn't that person. Otherwise a child of 14 may choose.`, law: [S("710.121")] });
    checks.push(...leftNothing(c));
    if (!childrenEqually) checks.push({ about: "A child born later", says: "They would get the share Florida law gives them, which cuts into what you've left to others. Sign new wills if you have or adopt a child.", law: [S("732.302")] });
    checks.push(...ownForms(c, trust, MINORS_ACT, " That custodian may have to hand over at 18.", [S("710.104"), S("710.123(1)(b)")]));
    for (const [says, names] of settling) checks.push({ on: "settle", about: `${and(names)}, to settle ${s.two ? "your estates" : "your estate"}`, says, law: [S("733.302"), S("733.304")] });
    if (s.elsewhere.length) checks.push({ on: "settle", about: "Property in another state", says: `${and(s.elsewhere.map((t) => t.called))}: the will covers it, but that state usually needs its own court case, and its own signing rules decide whether the power of attorney can be used to sell it.`, law: [S("709.2201(5)")] });
    checks.push(...theirBusiness(c));
  }
  checks.push({ on: "settle", about: "Which special powers to give your agent", says: "Marked No, your agent can't make gifts, name new beneficiaries or create a trust. They can still spend, sell and withdraw, and that can leave less, or nothing, for the people you've chosen. Only choose someone you trust completely. If you may need Medicaid for nursing care one day, ask legal aid before marking these No.", law: [S("709.2202")] });
  checks.push(...noTrustYet(c, trust));
  return checks;
}
