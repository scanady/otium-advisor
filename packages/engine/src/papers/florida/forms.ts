import type { Block, Draft } from "../../estateDrafts.ts";
import { COMPANY, type Role } from "../../estatePlan.ts";
import { blank } from "../../estateDrafts.ts";
import { and, WITNESS_LINES, type Case } from "../case.ts";
import { speakersOf } from "../release.ts";
import type { TrustPapers } from "../trust.ts";
import { notarized, S, WITNESSES } from "./signing.ts";

/* Florida's own papers: the power of attorney, the choice of someone to speak for your health, a living will, and who raises the children. */

export function floridaForms(c: Case, trust: TrustPapers | null) {
  const { s, facts, year, need, nobody, full, address, phone, born, called, chosen, tooYoung, minors, signLine } = c;
  const speakers = speakersOf(c);

  /* ---- money, if they can't manage */
  const powerFor = (id: string): Draft => {
    const spouse = s.married ? s.people.find((p) => p.id !== id)!.id : null;
    const partner = s.two ? s.people.find((p) => p.id !== id)!.id : null;
    const ill = chosen("ill");
    const agents = [...(partner ? [partner] : []), ...(ill && ill !== COMPANY ? [ill] : [])];
    /** Who takes over the checking once the successor is the one being checked. */
    const other = [facts.watch, ...(["first", "next", "health", "guardian", "guardianNext"] as const).map(chosen)].find((x) => x !== null && x !== COMPANY && !agents.includes(x) && !tooYoung(x)) ?? null;
    const b: Block[] = [];
    let n = 0;
    const say = (text: string, ...law: string[]) => { n++; b.push({ is: "item", mark: `${n}.`, text, law }); };
    const lead = agents.length ? full(agents[0]) : nobody("Who looks after your money if you can't", "ill");
    const checker = other ? full(other) : need("Who checks on whoever handles your money", undefined, { fact: "watch" });
    const successor = partner ? (agents[1] ? full(agents[1]) : nobody("Who looks after your money if your first choice can't", "ill")) : null;
    const watch = successor ?? checker;
    const watchNext = successor ? checker : null;
    b.push(
      { is: "recording", prepared: `${full(id)}, ${address(id)}` },
      { is: "heading", text: `Durable Power of Attorney of ${full(id)}` },
      { is: "text", text: "Read this first. It lets someone else use your money and property, starting the day you sign, while you are well and after you aren't. Florida doesn't allow one that waits until you're ill. Sign it only if you would trust this person with everything you have.", law: [S("709.2108")] },
      { is: "text", text: "Nobody may make you sign this. Read it alone, or with someone who gains nothing from it. You can cancel it while you still have the capacity to: sign a written cancellation, and give it to your agent and to everyone relying on this paper. A bank has five business days to act on it, and needs your address and the last four digits of your Social Security number. If your agent misuses it, that can be a crime. The Florida Abuse Hotline is 1-800-962-2873.", law: [S("709.2110"), S("709.2121"), S("825.103")] },
      { is: "heading", text: "Who acts for me" },
    );
    say(`I, ${full(id)}, of ${address(id)}, appoint ${lead}${agents.length ? `, of ${address(agents[0])},` : ""} as my agent.`, S("709.2105(1)"));
    if (successor) say(`If ${lead} dies, resigns, becomes incapacitated, isn't qualified, declines to serve, is removed by a court, or loses authority for any other reason${spouse || c.partners ? ", including under paragraph 4" : ""}, I appoint ${successor}, of ${agents[1] ? address(agents[1]) : blank("Their address")}, as successor agent, with the same authority. Anyone may rely on the sworn statement of ${successor} that this has happened, unless they have notice it isn't true.`, S("709.2111(2)"), S("709.2109(1)(g)"), S("709.2119(2)"));
    say("This durable power of attorney is not terminated by subsequent incapacity of the principal except as provided in chapter 709, Florida Statutes.", S("709.2104"));
    if (spouse) say("If either of us files for divorce, annulment or legal separation, my spouse's authority ends that day.", S("709.2109(2)(b)"));
    else if (partner && c.partners) say(`If either of us tells the other in a dated, signed paper that we are no longer together, ${lead}'s authority ends that day, and my successor agent acts.`, S("709.2109(4)"), S("709.2111(2)"));
    const RECEIVES = "Naming or changing who receives them at my death needs my initials beside Yes below. In a rollover or replacement, my agent must keep the same people, as far as the new account or policy allows.";
    b.push({ is: "heading", text: "What my agent may do" });
    say("Banking. My agent has authority to conduct banking transactions as provided in section 709.2208(1), Florida Statutes.", S("709.2208(1)"));
    say("Investments. My agent has authority to conduct investment transactions as provided in section 709.2208(2), Florida Statutes.", S("709.2208(2)"));
    say("Safe-deposit box. My agent may open and enter any safe-deposit box of mine, and must list what is inside each time.", S("709.2114(1)(d)"));
    say(`Land and buildings. My agent may buy, sell, convey, mortgage, lease, insure, repair and manage any real property I own now or later, wherever it is, and sign deeds and other papers for it. This includes my homestead. If I am married then, my spouse must join in as Florida law requires.${spouse ? " My agent may also join for me in a deed or mortgage of a homestead my spouse owns." : ""}`, S("709.2201(2)(b)"), S("709.2201(5)"), S("689.111(2)"));
    say("Belongings and vehicles. My agent may buy, sell, trade, pledge, insure, store, move and repair my personal property, and sign title, registration and lien papers for vehicles, boats and mobile homes. Giving things away needs my initials beside Yes below.");
    say("Debts. My agent may borrow for my needs, sign notes, and pay, refinance or settle what I owe.");
    say(`Retirement plans. My agent may manage, invest, roll over and take money from my retirement plans and accounts, including any payment the law requires me to take. ${RECEIVES}`, S("709.2202(1)(e)"), S("709.2202(5)")); // words-ok: the legal term
    say(`Insurance and annuities. My agent may buy, keep, change, borrow against and collect insurance and annuities, and may cancel life insurance only if I can't afford it or no longer need it. ${RECEIVES}`, S("709.2202(1)(e)"));
    say("Benefits. My agent may apply for, receive and appeal decisions on Social Security, Medicare, Medicaid, veterans' and other public or private benefits, and act for me in planning for them. Social Security won't use this paper for managing payments: my agent must ask to be made my representative payee. The VA has its own process.");
    say(`Taxes. My agent may prepare and file my tax returns, sign them when federal or state law allows an agent to, get my tax records, pay what I owe, claim refunds, and represent me before the Internal Revenue Service and any state or local tax office. This covers federal tax matters: income tax (Form 1040 series), gift tax (Form 709), employment tax (Forms 940, 941 and Schedule H) and related penalties, for tax years ${year - 10} through ${year + 3}, and any other tax or year the law allows. My agent may sign IRS Forms 2848 and 8821 for me, including to supply anything missing here, and may appoint a tax professional.`, "26 CFR §601.503");
    say("Claims. My agent may bring, defend, settle or drop claims and court cases, and accept or pay money for them.");
    say("Estates and trusts. My agent may claim and receive what is due to me from an estate, trust or policy, and may ask a court to approve choices I have as a surviving husband or wife.", S("732.401(2)(a)"));
    if (trust) say(`My living trust. My agent may move property I own alone, with no form saying who gets it when I die, into ${trust.name}, dated ____________________, ________, sign what that takes, and deal with its trustee for me, even if my agent is a trustee of it or can be paid from it. What was my part stays my part. My agent may not change or cancel the trust.`, S("736.0602(5)"), S("709.2202(5)"));
    say("Businesses. My agent may run, sell or close a business I own, and use my rights in one I share. This doesn't include work only I can do myself.", S("709.2201(3)(a)"));
    say(`My household. My agent may pay for my care and support, and keep up the way of life I'm used to, for me${s.two ? `, ${spouse ? "my spouse" : full(partner!)}` : ""}, my children under 18, and anyone else I was already supporting when I signed, at about the same level. Anything more is a gift and needs my initials beside Yes below.`, S("709.2202(1)(c)"));
    say("Health bills. My agent may get the health and billing information needed to pay my bills, make claims and apply for benefits.");
    say("Online accounts. I give my agent authority over my digital assets, including the content of electronic communications I sent or received, and I consent to disclosure of all of them to my agent.", S("740.003(2)"), S("740.008"));
    say("Mail and help. My agent may collect and redirect my mail, hire and pay people to help, and sign whatever is needed to do anything this paper allows.", S("709.2201(1)"));
    b.push(
      { is: "heading", text: "Powers that count only with my initials" },
      { is: "text", text: "These can change who gets what you own. Put your initials beside Yes for the ones you mean to give, and beside No for the rest, so nobody can fill in a line later. Only initials beside Yes give a power. Initials beside No, beside both, or nowhere give none.", law: [S("709.2202(1)")] },
      { is: "choice", text: "Create a trust during my lifetime, and put my income or property into it, including a qualified income trust for Medicaid.", law: [S("709.2202(1)(a)")] },
      { is: "choice", text: "Amend, modify, revoke or terminate a trust I created, but only if the trust itself says my agent may.", law: [S("709.2202(1)(b)")] },
      { is: "choice", text: `Make gifts, up to the federal annual gift tax exclusion for each person each year${spouse ? ", and agree to split gifts with my spouse" : ""}.`, law: [S("709.2202(1)(c)"), S("709.2202(4)")] },
      ...(spouse ? [{ is: "choice", text: "Transfer any of my property to my spouse, in any amount, to help me qualify for benefits. This is very powerful.", law: [S("709.2202(1)(c)")] } satisfies Block] : []),
      ...(trust ? [{ is: "choice", text: spouse ? "Move into my living trust property I own with my spouse, or an account with a form on it, even though that ends survivorship or changes who receives it at my death. This line counts by itself, even if I mark No on the next two." : "Move into my living trust an account with a form on it, even though that changes who receives it at my death.", law: [S("709.2202(1)(d)"), S("709.2202(1)(e)")] } satisfies Block] : []),
      { is: "choice", text: "Create or change rights of survivorship.", law: [S("709.2202(1)(d)")] },
      { is: "choice", text: "Create or change a beneficiary designation, including repeating my existing choices on a new account or policy. Marked No, my agent may still move an account, but can't fill in this part.", law: [S("709.2202(1)(e)")] },
      { is: "choice", text: "Waive my right to be a beneficiary of a joint and survivor annuity, including a survivor benefit under a retirement plan.", law: [S("709.2202(1)(f)")] }, // words-ok: the legal term
      { is: "choice", text: "Disclaim property and powers of appointment.", law: [S("709.2202(1)(g)")] },
      { is: "heading", text: "Rules for my agent" },
    );
    say("My agent must act in good faith and in my interest, not act against what they know I'd want, stay within this paper, keep my money apart from their own except for what we already own together, keep records of everything they receive and spend, and try to keep to the plans I've made for who gets what I own, as far as they know them.", S("709.2114(1)"));
    say(`My agent may not buy, borrow or take my property for themselves, or sell it to their family, unless a court approves. ${spouse ? `These are allowed even when my spouse is my agent: shared household spending, being paid back under paragraph ${n + 5}, and, where I put my initials beside Yes, gifts to my spouse within the yearly limit and transfers to my spouse.` : `Being paid back under paragraph ${n + 5} is allowed${partner ? `, and so is ordinary shared household spending with ${full(partner)}` : ""}.`}`, S("709.2114(2)"));
    say(`Once a year, and within 30 days of being asked, my agent must give ${watch} a list of what came in, what went out and what I own.${watchNext ? ` If ${watch} is acting as my agent or can't do this, it goes to ${watchNext}.` : ""}${spouse ? " It never goes to my spouse while a case described in paragraph 4 is open." : ""}`, S("709.2114(6)"));
    say(`Before selling my home, my agent must give at least 14 days' written notice to the person in paragraph ${n}. A buyer doesn't have to check this.`);
    say("My agent may not vote for me in a public election, make or cancel a will or codicil for me, swear to things only I know, or act for me as a trustee or in another job a court gave me.", S("709.2201(3)"));
    say("My agent may be paid back what they spend for me. They may be paid a reasonable amount for their time only if Florida law counts them as a qualified agent.", S("709.2112"));
    say("Health care decisions aren't part of this paper. I've made that choice in my designation of health care surrogate, and that paper decides if the two ever disagree.", S("709.2109(3)(b)"));
    say("Signing this doesn't cancel any other power of attorney.", S("709.2110"));
    say("Anyone given a copy may rely on it as if it were the original, unless they have notice that it has ended. Florida law governs it, wherever it is used.", S("709.2106(5)"), S("709.2107(2)"), S("709.2119(1)"));
    b.push(
      { is: "together", blocks: [
        { is: "sign", lines: signLine(id) },
        { is: "text", text: address(id) },
        { is: "text", text: `We saw ${full(id)} sign this Durable Power of Attorney, and we sign as witnesses.`, law: [S("709.2105(2)")] },
        ...WITNESS_LINES,
      ] },
      { is: "together", blocks: [{ is: "heading", text: "Notary's certificate" }, ...notarized(full(id), `the Durable Power of Attorney of ${full(id)}`)] },
    );
    return {
      id: `power-${id}`,
      name: `${called(id)}'s power of attorney for money`,
      whose: [id],
      blocks: b,
      signing: [
        { says: "Mark every special power Yes or No with your initials before the witnesses sign. Then photograph every page.", law: [S("709.2202(1)")] },
        { says: `You need two witnesses and a notary. The safe way: ${WITNESSES.charAt(0).toLowerCase()}${WITNESSES.slice(1)} The notary then confirms your signature.`, law: [S("709.2105(2)")] },
        { says: "Your agent, your successor agent and their relatives shouldn't be witnesses, or in the room. The law doesn't ban it, but it protects you.", law: [] },
        { says: "Don't use online witnesses. Banks may refuse the paper, and the special powers wouldn't count.", law: [S("709.2120(4)(d)"), S("709.2202(6)")] },
        { says: "Sign at least two originals: one may have to be recorded if a home is ever sold with it.", law: [S("709.2106(5)")] },
        { says: "You can keep every original and copy yourself until help is needed. Anyone holding a copy can use it.", law: [S("709.2106(5)")] },
        { says: "If someone asks a court to rule on your capacity, your agent's power stops until the court decides. A husband, wife, parent, child or grandchild keeps it, unless the person asking also swears to reasons to stop them.", law: [S("709.2109(3)"), S("744.3203")] },
        ...(s.married ? [{ says: "If either of you files for divorce and the case is later dropped, sign a new one: this doesn't come back by itself.", law: [S("709.2109(2)(b)")] }] : []),
        { says: "For the IRS, your agent attaches Form 2848 and a signed statement that this paper is valid in Florida.", law: ["26 CFR §601.503(b)(3)"] },
        ...(ill === COMPANY ? [{ says: "We left out the company you chose. Ask it whether it serves as an agent, and on what terms.", law: [S("709.2105(1)")] }] : []),
        { says: "If you can't physically sign, the notary may sign or initial for you if you tell them to, in front of two witnesses who gain nothing from it. The notary has set words to write.", law: [S("709.2105(3)"), S("709.2202(2)")] },
      ],
    };
  };

  /* ---- health */
  const person = (id: string | undefined, missingName: string, role: Role): [string, string][] => [
    ["Name", id ? full(id) : nobody(missingName, role)],
    ["Address", id ? address(id) : blank("Their address")],
    ["Phone", id ? phone(id) : blank("Their phone")],
  ];
  /** A filing ends one spouse's part in all of these on the same day. */
  const TELL = { says: "If either of you files for divorce, tell your doctors and everyone named here in writing that day. If the case is dropped, sign new papers.", law: [S("765.104(3)")] };
  const HEALTH_SIGNING = [
    { says: WITNESSES, law: [S("765.202(1)"), S("765.302(1)")] },
    { says: "Nobody you name in it may be a witness. At least one witness must not be your husband or wife, or related to you by blood.", law: [S("765.202(2)"), S("765.302(1)")] },
    { says: "It needs no notary.", law: [S("765.202(1)"), S("765.302(1)")] },
    { says: "Give a copy to each person you name, and to your doctor.", law: [S("765.202(1)"), S("765.302(2)")] },
    ...(s.married ? [TELL] : []),
  ];
  const surrogateFor = (id: string): Draft => {
    const [first, second] = speakers(id);
    return {
      id: `health-${id}`,
      name: `${called(id)}'s health care surrogate form`,
      whose: [id],
      blocks: [
        { is: "heading", text: "Designation of Health Care Surrogate" },
        { is: "text", text: `I, ${full(id)}, designate as my health care surrogate under s. 765.202, Florida Statutes:`, law: [S("765.203")] },
        { is: "fields", rows: person(first, "Who speaks for your health", "health") },
        { is: "text", text: "If my health care surrogate is not willing, able, or reasonably available to perform his or her duties, I designate as my alternate health care surrogate:", law: [S("765.202(3)")] },
        { is: "fields", rows: person(second, first ? "Who speaks for your health if your first choice can't" : "Who speaks for your health", "health") },
        ...(c.partners && first ? [{ is: "text", text: `If either of us tells the other in a dated, signed paper that we are no longer together, ${full(first)} stops being my surrogate that day and my alternate serves. This counts whether or not I initial any line below.`, law: [S("765.202(3)")] } satisfies Block] : []),
        ...(s.married && first ? [{ is: "text", text: `If ${full(first)} or I file for divorce, annulment or legal separation, ${full(first)} stops being my surrogate that day and my alternate serves. This counts whether or not I initial any line below.`, law: [S("765.104(2)"), S("765.202(3)")] } satisfies Block] : []),
        { is: "heading", text: "Instructions for health care" },
        { is: "text", text: "I authorize my health care surrogate to:" },
        { is: "initial", text: "Receive any of my health information, whether oral or recorded in any form or medium, that:\n1. Is created or received by a health care provider, health care facility, health plan, public health authority, employer, life insurer, school or university, or health care clearinghouse; and\n2. Relates to my past, present, or future physical or mental health or condition; the provision of health care to me; or the past, present, or future payment for the provision of health care to me." },
        { is: "text", text: "I further authorize my health care surrogate to:" },
        { is: "initial", text: "Make all health care decisions for me, which means he or she has the authority to:\n1. Provide informed consent, refusal of consent, or withdrawal of consent to any and all of my health care, including life-prolonging procedures.\n2. Apply on my behalf for private, public, government, or veterans' benefits to defray the cost of health care.\n3. Access my health information reasonably necessary for the health care surrogate to make decisions involving my health care and to apply for benefits for me.\n4. Decide to make an anatomical gift pursuant to part V of chapter 765, Florida Statutes." },
        { is: "initial", text: "Specific instructions and restrictions: ____________________________________________________________" },
        { is: "text", text: "While I have decisionmaking capacity, my wishes are controlling and my physicians and health care providers must clearly communicate to me the treatment plan or any change to the treatment plan prior to its implementation." },
        { is: "text", text: "To the extent I am capable of understanding, my health care surrogate shall keep me reasonably informed of all decisions that he or she has made on my behalf and matters concerning me." },
        { is: "text", text: "THIS HEALTH CARE SURROGATE DESIGNATION IS NOT AFFECTED BY MY SUBSEQUENT INCAPACITY EXCEPT AS PROVIDED IN CHAPTER 765, FLORIDA STATUTES." },
        { is: "text", text: "PURSUANT TO SECTION 765.104, FLORIDA STATUTES, I UNDERSTAND THAT I MAY, AT ANY TIME WHILE I RETAIN MY CAPACITY, REVOKE OR AMEND THIS DESIGNATION BY:\n(1) SIGNING A WRITTEN AND DATED INSTRUMENT WHICH EXPRESSES MY INTENT TO AMEND OR REVOKE THIS DESIGNATION;\n(2) PHYSICALLY DESTROYING THIS DESIGNATION THROUGH MY OWN ACTION OR BY THAT OF ANOTHER PERSON IN MY PRESENCE AND UNDER MY DIRECTION;\n(3) VERBALLY EXPRESSING MY INTENTION TO AMEND OR REVOKE THIS DESIGNATION; OR\n(4) SIGNING A NEW DESIGNATION THAT IS MATERIALLY DIFFERENT FROM THIS DESIGNATION." },
        { is: "text", text: "MY HEALTH CARE SURROGATE'S AUTHORITY BECOMES EFFECTIVE WHEN MY PRIMARY PHYSICIAN DETERMINES THAT I AM UNABLE TO MAKE MY OWN HEALTH CARE DECISIONS UNLESS I INITIAL EITHER OR BOTH OF THE FOLLOWING BOXES:", law: [S("765.202(6)")] },
        { is: "text", text: "IF I INITIAL THIS BOX [        ], MY HEALTH CARE SURROGATE'S AUTHORITY TO RECEIVE MY HEALTH INFORMATION TAKES EFFECT IMMEDIATELY." },
        { is: "text", text: "IF I INITIAL THIS BOX [        ], MY HEALTH CARE SURROGATE'S AUTHORITY TO MAKE HEALTH CARE DECISIONS FOR ME TAKES EFFECT IMMEDIATELY. PURSUANT TO SECTION 765.204(3), FLORIDA STATUTES, ANY INSTRUCTIONS OR HEALTH CARE DECISIONS I MAKE, EITHER VERBALLY OR IN WRITING, WHILE I POSSESS CAPACITY SHALL SUPERSEDE ANY INSTRUCTIONS OR HEALTH CARE DECISIONS MADE BY MY SURROGATE THAT ARE IN MATERIAL CONFLICT WITH THOSE MADE BY ME." },
        { is: "together", blocks: [
          { is: "sign", lines: signLine(id) },
          { is: "fields", rows: [["Address", address(id)]] },
          { is: "heading", text: "Signatures of witnesses" },
          { is: "text", text: `We saw ${full(id)} sign this Designation of Health Care Surrogate.` },
          ...WITNESS_LINES,
          { is: "sign", lines: ["Date, first witness", "Date, second witness"] },
        ] },
      ],
      signing: [
        { says: "Before you sign, initial the first two lines. Without your initials, a hospital may say your surrogate has no power. Initial the third line only if you write something on it.", law: [S("765.203")] },
        { says: "Near the end, initial the first box if your surrogate may see your records now, and the second if they may also decide for you now. Leave both blank to wait until a doctor finds you can't decide.", law: [S("765.202(6)")] },
        { says: "Some things a surrogate can't agree to unless you write it in: sterilization, abortion, electroshock, psychosurgery, unapproved experimental treatment, admission to a mental health facility, or ending life support during pregnancy before the baby could survive.", law: [S("765.113")] },
        { says: "If you can't physically sign, someone else may write your name for you, in front of the witnesses, because you ask them to.", law: [S("765.202(1)")] },
        ...HEALTH_SIGNING,
      ],
    };
  };
  const livingWillFor = (id: string): Draft => {
    const [first, second] = speakers(id);
    return {
      id: `living-${id}`,
      name: `${called(id)}'s living will`,
      whose: [id],
      blocks: [
        { is: "heading", text: "Living Will" },
        { is: "text", text: `Declaration made this ______ day of ____________________, ________, I, ${full(id)}, willfully and voluntarily make known my desire that my dying not be artificially prolonged under the circumstances set forth below, and I do hereby declare that, if at any time I am incapacitated and`, law: [S("765.303")] },
        { is: "initial", text: "I have a terminal condition", law: [S("765.101(22)")] },
        { is: "initial", text: "or I have an end-stage condition", law: [S("765.101(4)")] },
        { is: "initial", text: "or I am in a persistent vegetative state", law: [S("765.101(15)")] },
        { is: "text", text: "and if my primary physician and another consulting physician have determined that there is no reasonable medical probability of my recovery from such condition, I direct that life-prolonging procedures be withheld or withdrawn when the application of such procedures would serve only to prolong artificially the process of dying, and that I be permitted to die naturally with only the administration of medication or the performance of any medical procedure deemed necessary to provide me with comfort care or to alleviate pain." },
        { is: "text", text: "It is my intention that this declaration be honored by my family and physician as the final expression of my legal right to refuse medical or surgical treatment and to accept the consequences for such refusal." },
        { is: "text", text: "In the event that I have been determined to be unable to provide express and informed consent regarding the withholding, withdrawal, or continuation of life-prolonging procedures, I wish to designate, as my surrogate to carry out the provisions of this declaration:" },
        { is: "fields", rows: person(first, "Who speaks for your health", "health") },
        { is: "text", text: "I understand the full import of this declaration, and I am emotionally and mentally competent to make this declaration." },
        { is: "text", text: `Additional Instructions (optional): ${second ? `If ${full(first)} is not willing, able, or reasonably available${s.married ? ", or if either of us files for divorce, annulment or legal separation" : ""}, I name ${full(second)}, ${address(second)}, ${phone(second)}, instead. ` : ""}This adds to my designation of health care surrogate and doesn't replace it.\n________________________________________________________________________________`, law: [S("765.104(1)(d)")] },
        { is: "together", blocks: [
          { is: "sign", lines: signLine(id) },
          { is: "text", text: `We saw ${full(id)} sign this Living Will.` },
          ...WITNESS_LINES,
          { is: "sign", lines: ["Phone, first witness", "Phone, second witness"] },
        ] },
      ],
      signing: [{ says: "Initial each condition you want it to cover. One left blank isn't covered, but your surrogate may still decide. If you want treatment to go on, write that in. \"Life-prolonging\" includes food and water given by tube.", law: [S("765.303"), S("765.305"), S("765.101(12)")] }, { says: "Paramedics won't follow this paper. If you want them not to restart your heart, ask your doctor about Florida's do-not-resuscitate form.", law: [S("401.45(3)")] }, { says: "If you can't physically sign, one of the witnesses signs your name, in front of you, because you ask them to.", law: [S("765.302(1)")] }, ...HEALTH_SIGNING],
    };
  };
  /* ---- who raises the children */
  const guardianDraft = (): Draft => {
    const g = chosen("guardian");
    const g2 = chosen("guardianNext");
    const parents = s.people.map((p) => p.id);
    return {
      id: "guardian",
      name: "Who raises your children",
      whose: parents,
      blocks: [
        { is: "heading", text: "Declaration of Preneed Guardian for Minor Children" },
        { is: "text", text: `${parents.length > 1 ? `We, ${and(parents.map(full))}, the parents` : `I, ${full(parents[0])}, the last living parent`} of the children named below, make this declaration under section 744.3046, Florida Statutes.`, law: [S("744.3046(1)")] },
        ...minors.map((m): Block => ({ is: "fields", rows: [["Child's full name, as on the birth certificate", full(m.id)], ["Date of birth", born(m.id)], ["Social Security number (write it on the original before you sign, or \"none\")", "______ - ____ - ________"]] })),
        { is: "text", text: `If the last of ${parents.length > 1 ? "us" : "the parents"} living dies or becomes incapacitated while a child named here is a minor, ${parents.length > 1 ? "we name" : "I name"} as preneed guardian of the person of each child:` },
        { is: "fields", rows: person(g ?? undefined, "Who raises your children", "guardian") },
        { is: "text", text: "If that person refuses to serve, renounces the appointment, dies or becomes incapacitated, the alternate is:" },
        { is: "fields", rows: person(g2 ?? undefined, "Who raises your children if the first can't", "guardianNext") },
        { is: "text", text: `This covers who cares for the children. ${trust ? "What our trust holds for them stays with its trustee. For anything that comes to them directly, such as a share of our home, we name" : `Money left to them goes to any custodian named in a will. ${parents.length > 1 ? "We name" : "I name"}`} ${chosen("first") ? full(chosen("first")!) : nobody("Who looks after money for a child", "first")} as preneed guardian of the property of each child${chosen("next") ? `, and ${full(chosen("next")!)} as alternate` : ""}.`, law: [S("744.3046(1)")] },
        { is: "together", blocks: [
          ...parents.map((p): Block => ({ is: "sign", lines: signLine(p) })),
          { is: "text", text: `We were both present at the same time, and saw ${and(parents.map(full))} sign this Declaration of Preneed Guardian.`, law: [S("744.3046(2)")] },
          ...WITNESS_LINES,
        ] },
      ],
      signing: [
        { says: `${parents.length > 1 ? "You both sign" : "You sign"} in front of two witnesses who are there at the same time.`, law: [S("744.3046(2)")] },
        { says: "Then file it with the clerk of the circuit court in your county. It doesn't do its job until it's filed.", law: [S("744.3046(3)")] },
        { says: "The law asks for each child's Social Security number. Write it on the original by hand, file a \"Notice of Confidential Information within Court Filing\" with it, and keep the number off every copy.", law: [S("744.3046(2)"), "Fla. R. Gen. Prac. & Jud. Admin. 2.420(d)"] },
        { says: "The court has the last word. It gives your choice great weight, and asks a child who is 14 or older what they want.", law: [S("744.3046(4)"), S("744.312(3)(b)")] },
      ],
    };
  };
  return { power: powerFor, health: surrogateFor, living: livingWillFor, guardian: guardianDraft };
}
