import { blank, type Block, type Draft, type Signing } from "../../estateDrafts.ts";
import { COMPANY } from "../../estatePlan.ts";
import type { Case } from "../case.ts";
import { speakersOf } from "../release.ts";
import type { TrustPapers } from "../trust.ts";
import { HEALTH_BEGINS, HEALTH_DOCTORS, HEALTH_NAMED, HEALTH_OPENS, HEALTH_SAYS, HEALTH_WITNESS, LIVING_OPENS, LIVING_SAYS, LIVING_WISH, LIVING_WITNESS, POWER_AGENT, POWER_CLOSES, POWER_GRANTS, POWER_NAMER, POWER_OPENS, POWER_SUBJECTS_OPEN } from "./official.ts";
import { notarized, S, sworn, WITNESSES } from "./signing.ts";

/* North Carolina's own papers, on the forms its statutes print (official.ts). What we add goes where each form leaves room for it. */

export function northCarolinaForms(c: Case, trust: TrustPapers | null) {
  const { s, facts, need, nobody, full, address, phone, called, chosen, tooYoung, signLine } = c;
  const speakers = speakersOf(c);

  /* ---- money, if they can't manage */
  const power = (id: string): Draft => {
    const partner = s.two ? s.people.find((p) => p.id !== id)!.id : null;
    const ill = chosen("ill");
    const agents = [...(partner ? [partner] : []), ...(ill && ill !== COMPANY ? [ill] : [])];
    const lead = agents.length ? full(agents[0]) : nobody("Who looks after your money if you can't", "ill");
    const successor = partner ? (agents[1] ? full(agents[1]) : nobody("Who looks after your money if your first choice can't", "ill")) : null;
    /** Who sees what the agent does: someone who isn't the agent then. */
    const other = [facts.watch, ...(["first", "next", "health", "guardian", "guardianNext"] as const).map(chosen)].find((x) => x !== null && x !== COMPANY && !agents.includes(x) && !tooYoung(x)) ?? null;
    const checker = other ? full(other) : need("Who checks on whoever handles your money", undefined, { fact: "watch" });
    const added: { text: string; law: string[] }[] = [
      ...(successor ? [{ text: `Anyone may rely on the sworn statement of ${successor} that ${lead} can't or won't act, unless they know it isn't true.`, law: [S("32C-1-119(d)")] }] : []),
      ...(s.married ? [{ text: "If either of us files for divorce, annulment or divorce from bed and board, or we sign a separation agreement, my spouse stops being my agent that day, and my successor agent acts.", law: [S("32C-1-110(a)(4)"), S("32C-1-110(b)(3)")] }] : partner && c.partners ? [{ text: `If either of us tells the other in a dated, signed paper that we are no longer together, ${lead} stops being my agent that day, and my successor agent acts.`, law: [S("32C-1-110(b)")] }] : []),
      { text: `Once a year, and within 30 days of being asked, my agent must give ${successor ? `${successor}, or if ${successor} is my agent, ${checker}` : checker} a list of what came in, what went out and what I own.`, law: [S("32C-1-114(h)")] },
      ...(trust ? [{ text: `My agent may move property I own alone, with no form saying who gets it when I die, into ${trust.name}, dated ____________________, ________, and deal with its trustee for me, even if my agent is a trustee of it or can be paid from it. My agent may not change or cancel the trust.`, law: [S("36C-6-602.1(a)(3)"), S("32C-2-201(a)(2)a")] }] : []),
      { text: "I consent to disclosure to my agent of my online accounts and other digital assets. The content of my electronic communications is included only if I initialed that line above.", law: [S("36F-4(b)"), S("36F-9"), S("36F-10"), S("32C-2-201(a)(1)h")] },
      { text: "My agent may pay themselves back from my money for what they spend for me, without asking the clerk of court. They are paid for their time only once I can't manage, in a reasonable amount the clerk of superior court sets.", law: [S("32C-1-112")] },
      { text: "Signing this doesn't cancel any other power of attorney.", law: [S("32C-1-110(f)")] },
    ];
    const blocks: Block[] = [
      { is: "recording", prepared: `${full(id)}, ${address(id)}`, keeper: "the register of deeds" },
      { is: "heading", text: "North Carolina Statutory Short Form Power of Attorney" },
      ...POWER_OPENS,
      { is: "heading", text: "DESIGNATION OF AGENT" },
      { is: "text", text: `I, ${full(id)}, name the following person as my agent:`, law: [S("32C-3-301")] },
      { is: "fields", rows: [["Name of Agent", lead], ["Address", agents[0] ? address(agents[0]) : blank("Their address")]] },
      ...(successor ? [
        { is: "heading", text: "DESIGNATION OF SUCCESSOR AGENT(S)" },
        { is: "text", text: "If my agent is unable or unwilling to act for me, I name as my successor agent:" },
        { is: "fields", rows: [["Name of Successor Agent", successor], ["Address", agents[1] ? address(agents[1]) : blank("Their address")]] },
      ] satisfies Block[] : []),
      ...POWER_NAMER,
      { is: "heading", text: "GRANT OF GENERAL AUTHORITY" },
      { is: "text", text: POWER_SUBJECTS_OPEN, law: [S("32C-2-201(d)")] },
      ...POWER_GRANTS,
      { is: "heading", text: "ADDITIONAL PROVISIONS AND EXCLUSIONS" },
      { is: "initial", text: "These are part of this power of attorney:" },
      ...added.map((x, i): Block => ({ is: "item", mark: `${i + 1}.`, text: x.text, law: x.law })),
      ...POWER_CLOSES,
      { is: "together", blocks: [{ is: "sign", lines: signLine(id) }, { is: "text", text: `${full(id)}\n${address(id)}` }, { is: "heading", text: "Notary's certificate" }, ...notarized(full(id), "a Power of Attorney")] },
      { is: "break" },
      ...POWER_AGENT,
    ];
    return {
      id: `power-${id}`,
      name: `${called(id)}'s power of attorney for money`,
      whose: [id],
      blocks,
      signing: [
        { says: "Initial each thing your agent may do before you sign. To give all the ordinary ones, initial only All Preceding Subjects. A line you leave blank gives no power.", law: [S("32C-3-301")] },
        { says: "Initial the special powers only if you mean them. Each could leave less, or nothing, for the people you've chosen.", law: [S("32C-2-201(a)")] },
        { says: "Initial the line under Additional Provisions, or what we wrote there may not count.", law: [S("32C-3-301")] },
        { says: "You sign in front of a notary. It needs no witnesses.", law: [S("32C-1-105")] },
        { says: "If you own land, sign two originals, printed on one side only. One has to be on record with the register of deeds before your agent sells or transfers any.", law: [S("47-28(a)")] },
        { says: "It starts the day you sign. You can keep every original yourself until help is needed: a copy works as well as the original.", law: [S("32C-1-109(a)"), S("32C-1-106(d)")] },
        { says: "To cancel it, sign a paper that says so in front of a notary. If it was never recorded, you can destroy it on purpose instead. If it was, record the paper that cancels it in the same office, with proof your agent was served with it. Either way, tell your agent and every bank that has a copy: until they know, it can still count.", law: [S("32C-1-110(g)"), S("32C-1-110(d)")] },
        { says: "For the IRS, your agent attaches Form 2848 and a signed statement that this paper is valid in North Carolina.", law: ["26 CFR §601.503(b)(3)"] },
        ...(ill === COMPANY ? [{ says: "We left out the company you chose. Ask it whether it serves as an agent, and on what terms.", law: [] }] : []),
        { says: "If you can't sign or make a mark, tell someone who gets nothing from this paper to sign your name in front of you, the notary and two witnesses who get nothing either. The witnesses sign beside your name, and the notary adds the words G.S. 10B-20(e) asks for.", law: [S("32C-1-105"), S("10B-20(e)")] },
      ],
    };
  };

  /* ---- health */
  /** Who can't be a witness, and who else has to be there: the same for both health papers. */
  const signing = (law: string): Signing[] => [
    { says: `You sign in front of two witnesses and a notary, all there together. ${WITNESSES}`, law: [law] },
    { says: "A witness can't be related to you or to your husband or wife, by blood or marriage, or stand to get anything when you die. Nor can they be your doctor, or work for your doctor or for a hospital, nursing home or care home you are in, or be someone you owe money to.", law: [law] },
    { says: "Give a copy to each person you name, and to your doctor. North Carolina's Secretary of State also keeps a registry you can file it with.", law: [law] },
    ...(s.married ? [{ says: "If you separate or divorce, sign new papers and tell your doctors in writing that day. Until a court order, the old ones may still count.", law: [S("32A-20(c)")] }] : []),
  ];
  const row = (id: string | undefined, missing: string): Block => ({ is: "fields", rows: [["Name", id ? full(id) : nobody(missing, "health")], ["Home address", id ? address(id) : blank("Their address")], ["Telephone", id ? phone(id) : blank("Their phone")]] });
  const witnesses = (name: string, states: string, law: string): Block[] => ["First", "Second"].flatMap((which): Block[] => [
    { is: "text", text: `I hereby state that ${name}${states}`, law: [law] },
    { is: "sign", lines: [`${which} witness: signature`, "Print name", "Date"] },
  ]);
  const health = (id: string): Draft => {
    const [first, second] = speakers(id);
    return {
      id: `health-${id}`,
      name: `${called(id)}'s health care power of attorney`,
      whose: [id],
      blocks: [
        { is: "heading", text: "Health Care Power of Attorney" },
        ...HEALTH_OPENS,
        { is: "heading", text: "1. Designation of Health Care Agent." },
        { is: "text", text: `I, ${full(id)}, being of sound mind, hereby appoint the following person(s) to serve as my health care agent(s) to act for me and in my name (in any way I could act in person) to make health care decisions for me as authorized in this document. My designated health care agent(s) shall serve alone, in the order named.`, law: [S("32A-25.1"), S("32A-18")] },
        row(first, "Who speaks for your health"),
        ...(first ? [row(second, "Who speaks for your health if your first choice can't")] : []),
        { is: "text", text: HEALTH_NAMED },
        { is: "heading", text: "2. Effectiveness of Appointment." },
        { is: "text", text: HEALTH_BEGINS, law: [S("32A-20(a)")] },
        { is: "sign", lines: ["Physician", "Physician"] },
        { is: "text", text: HEALTH_DOCTORS },
        ...HEALTH_SAYS,
        { is: "together", blocks: [{ is: "sign", lines: signLine(id) }] },
        ...witnesses(`the principal, ${full(id)}`, HEALTH_WITNESS, S("32A-16(6)")),
        { is: "together", blocks: sworn(full(id), S("32A-16(3)")) },
      ],
      signing: [
        { says: "Part 5 is for limits. Leave every line there blank if you want none: a line you initial with nothing written on it can take power away.", law: [S("32A-25.1")] },
        { says: "Part 6 is about giving organs. Nobody can give any for you without your initials there.", law: [S("32A-25.1")] },
        { says: "It starts only when a doctor finds you can't decide or say what you want. You may write in up to two doctors you trust to decide that.", law: [S("32A-20(a)")] },
        ...signing(S("32A-16")),
      ],
    };
  };
  const living = (id: string): Draft => ({
    id: `living-${id}`,
    name: `${called(id)}'s living will`,
    whose: [id],
    blocks: [
      { is: "heading", text: "Advance Directive for a Natural Death (\"Living Will\")" },
      ...LIVING_OPENS,
      { is: "text", text: `I, ${full(id)}${LIVING_WISH}`, law: [S("90-321(d1)")] },
      ...LIVING_SAYS,
      { is: "together", blocks: [{ is: "sign", lines: signLine(id) }, { is: "text", text: `Print Name: ${full(id)}` }] },
      ...witnesses(`the declarant, ${full(id)}`, LIVING_WITNESS, S("90-321(c)(3)")),
      { is: "together", blocks: sworn(full(id), S("90-321(c)(4)")) },
    ],
    signing: [
      { says: "In part 1, initial each condition you want it to cover. One left blank isn't covered.", law: [S("90-321(d1)")] },
      { says: "In part 2, initial only one line. \"May\" leaves it to your doctors, and \"shall\" doesn't.", law: [S("90-321(d1)")] },
      { says: "In part 6, choose who wins if whoever speaks for you disagrees with this paper. With neither line initialed, this paper does.", law: [S("90-321(d1)")] },
      { says: "Paramedics won't follow this paper. If you want them not to restart your heart, ask your doctor about North Carolina's do-not-resuscitate order.", law: [S("90-21.17")] },
      ...signing(S("90-321(c)")),
    ],
  });
  // Who raises the children is said in a will here, and nowhere else (§35A-1225).
  return { power, health, living, guardian: null };
}
