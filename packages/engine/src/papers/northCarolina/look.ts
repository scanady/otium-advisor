import type { Check } from "../../estateDrafts.ts";
import { COMPANY } from "../../estatePlan.ts";
import { estimate } from "../../format.ts";
import { and, type Case } from "../case.ts";
import { leftNothing, noTrustYet, ownForms, theirBusiness, theirCase } from "../checks.ts";
import type { TrustPapers } from "../trust.ts";
import { ACCOUNT } from "./accounts.ts";
import { S } from "./signing.ts";

const MINORS_ACT = "North Carolina Uniform Transfers to Minors Act";
/** A custodian can be named for someone under 21, and hands it over then. */
const HANDED_OVER = 21;

/** What to check in North Carolina's papers, in the order it matters. */
export function northCarolinaLook(c: Case, { trust, wills }: { trust: TrustPapers | null; wills: boolean }): Check[] {
  const { s, relative, called, chosen, minors, homeShared, heirs, childrenEqually } = c;
  const checks: Check[] = [];
  if (minors.length) checks.push({ on: "settle", about: "Who raises your children", says: `North Carolina takes this from your will${s.two ? "s" : ""}, not from a paper of its own. The clerk of court gives your choice great weight but has the last word.${s.two ? " Name the same people in both: if they differ, the later will usually wins." : ""} A parent who is seriously ill can also sign a paper naming a standby guardian.`, law: [S("35A-1225(a)"), S("35A-1374")] });
  if (wills) {
    if (!trust) for (const h of heirs.filter((x) => c.helped.some((r) => r.id === x.id))) checks.push({ about: `${h.name}'s share${s.two ? ", if you both died" : ""}`, says: `About ${estimate(h.share * s.things.filter((t) => t.route.by !== "form").reduce((a, t) => a + t.value, 0))} would pass by ${s.two ? "these wills" : "this will"}, into a trust for ${h.name}'s life.`, law: [] });
    if (!trust) for (const h of heirs.filter((x) => !x.charity && (x.age ?? 99) < 25 && !c.helped.some((r) => r.id === x.id))) checks.push({
      on: "settle",
      about: `${h.name}'s share${s.two ? ", if you both died" : ""}`,
      says: `About ${estimate(h.share * s.things.filter((t) => t.route.by !== "form").reduce((a, t) => a + t.value, 0))} would pass by ${s.two ? "these wills" : "this will"}, ${h.age! < HANDED_OVER ? `to a custodian until ${h.name} is ${HANDED_OVER}, the latest North Carolina allows` : `all at once: at ${h.age}, ${h.name} is too old for a custodian`}. If that is too young, ask about a trust.`,
      law: [S("33A-1(11)"), S("33A-20(1)")],
    });
    const keeper = heirs.some((h) => h.age !== null && h.age < HANDED_OVER) && chosen("first") !== COMPANY ? chosen("first") : null;
    if (keeper && !trust) checks.push({ about: "If the custodian dies too", says: `Ask ${called(keeper)} to sign a paper naming the next custodian on the day they take over, in front of a witness who isn't that person. Otherwise a child of 14 may choose.`, law: [S("33A-18(b)"), S("33A-18(d)")] });
    const settles = [...new Set([chosen("first"), chosen("next")])].filter((x): x is string => x !== null && x !== COMPANY && relative(x) !== undefined);
    const away = settles.filter((id) => c.elsewhere(id, "NC"));
    if (away.length) checks.push({ on: "settle", about: `${and(away.map(called))}, to settle ${s.two ? "your estates" : "your estate"}`, says: `Someone who lives outside North Carolina can do this, but first has to name a person here to receive court papers for them. The will already says they needn't post a bond.${minors.length ? " The same goes for anyone there who would look after a child's money, and the clerk may still ask them for a bond." : ""}`, law: [S("28A-4-2(4)"), S("28A-8-1(b)(2)"), ...(minors.length ? [S("35A-1230")] : [])] });
    checks.push(...theirCase(c, trust, {
      claims: [S("30-3.1(a)"), S("30-3.4(b)"), S("30-15"), S("29-30(a)")],
      claim: "North Carolina lets whoever is left claim 15% to 50% of nearly everything, more the longer you've been married, accounts with forms included. They can also ask for $60,000 to live on, which counts toward their share, or take the home for life instead, if you owned it. They have 6 months from the court putting someone in charge. If the children's share leaves them less, they can take the difference back. An agreement signed by you both can settle it.",
      settling: null,
      home: null,
      handed: "",
      handedLaw: [],
      divides: S("46A-21"),
    }));
    checks.push(...leftNothing(c, trust));
    if (!childrenEqually) checks.push({ about: "A child born later", says: "They would get the share North Carolina law gives them, which cuts into what you've left to others. Sign new wills if you have or adopt a child.", law: [S("31-5.5(a)")] });
    if (s.married) checks.push({ about: "If you die while a divorce is under way", says: `These ${trust ? "papers" : "wills"} treat your husband or wife as gone once a case is open or you have signed a separation agreement. North Carolina's own rule waits for the divorce itself, and you must live apart for a year before either of you can ask for one. Until then these papers still treat them as your husband or wife, so sign new ones the day you separate. They may still claim a share of nearly everything, and accounts with forms still go to them. Ask before changing a form then: a court order may forbid it.`, law: [S("31-5.4(a)"), S("50-6"), S("30-3.1(a)"), S("31A-1")] });
    if (homeShared && s.married) checks.push({ about: "The home, if you divorce", says: "A home you own as a married couple becomes half each on divorce, so these wills should be redone then.", law: [S("41-63(5)")] });
    const shared = s.things.filter((t) => t.sort === "cash" && t.owners.length > 1 && t.value > 0);
    if (!trust && shared.length) checks.push({ on: "settle", about: "Accounts you own together", says: `Your ${and(shared.map((t) => t.called))}: ${ACCOUNT.charAt(0).toLowerCase()}${ACCOUNT.slice(1)}`, law: [S("41-2.1(a)"), S("41-2.1(b)(3)")] });
    checks.push(...ownForms(c, trust, MINORS_ACT, " That custodian may have to hand over at 18.", [S("33A-3"), S("33A-20(2)")]));
    checks.push({ about: "The list of belongings", says: "North Carolina doesn't make anyone follow it. If something has to go to one person, put it in the will itself.", law: [S("31-3.3")] });
    if (s.elsewhere.length) checks.push({ on: "settle", about: "Property in another state", says: `${and(s.elsewhere.map((t) => t.called))}: the will covers it, but that state usually needs its own court case, and its own signing rules decide whether the power of attorney can be used to sell it.`, law: [S("32C-2-201(g)")] });
    checks.push(...theirBusiness(c));
  }
  checks.push({ on: "settle", about: "Which powers to give your agent", says: "Only what you initial counts. Without the special powers, your agent can't make gifts or change who gets an account. They can still spend, sell and withdraw, and that can leave less, or nothing, for the people you've chosen. Only choose someone you trust completely. If you may need Medicaid for nursing care one day, ask legal aid before leaving gifts blank.", law: [S("32C-2-201(a)")] });
  checks.push(...noTrustYet(c, trust));
  return checks;
}
