import { estateTaxFree, isMinor, receiptsOf, toSettle, whoGetsWhat, type Gift, type Receipt, type Settle } from "@kumiren/engine/estate";
import { isSigned, stepsFor } from "@kumiren/engine/estateSteps";
import type { PlanProps } from "./view";
import { estimate, percent } from "@kumiren/engine/format";
import { Fold } from "@kumiren/ui/Fold";
import { useState } from "react";
import { Head } from "./parts";
import { listed, namer, settleAt, taxer, willOf, type PageProps } from "./model";

/** The two answers nobody chose. */
const NOBODY = { state: "State law decides", unsaid: "You haven't said yet" } as const;

function how(g: Gift, props: PageProps, name: (id: string) => string): string {
  if (g.to === "unsaid") return g.how === "form" ? "Say who its form names" : willOf(props.doc.estate, g.from).document === null ? `Say what ${name(g.from)} has signed` : `Say who ${name(g.from)}'s ${willOf(props.doc.estate, g.from).document} names`;
  if (g.to === "state") return g.lapsed ? "Nobody named is living" : `${name(g.from)} has no will`;
  if (g.how === "owner") return "You own it together";
  if (g.how === "form") return "Named on its form";
  const by = `By ${name(g.from)}'s ${willOf(props.doc.estate, g.from).document}`;
  return `${by}${g.held ? ", held in a trust" : g.lapsed ? ", because nobody its form names is living" : ""}`;
}

function Row({ receipt, tax, props, name }: { receipt: Receipt; tax: number | null; props: PageProps; name: (id: string) => string }) {
  const nobody = receipt.to === "state" || receipt.to === "unsaid";
  const who = nobody ? NOBODY[receipt.to as keyof typeof NOBODY] : name(receipt.to);
  const r = props.doc.estate.relatives.find((x) => x.id === receipt.to);
  const minor = r && isMinor(r, props.today.getFullYear());
  return (
    <li className={`es-get${nobody ? " es-get--nobody" : ""}`}>
      <div className="es-get__top">
        <b>
          {who}
          {minor && <span className="tag tag--now">Under 18</span>}
        </b>
        <span className="num">{estimate(receipt.total)}</span>
      </div>
      {tax !== null && <p className="es-get__tax">About {estimate(receipt.total - tax)} after the income tax they'd owe on it.</p>}
      <ul className="es-get__things">
        {receipt.gifts.map((g, i) => (
          <li key={`${g.key}-${i}`}>
            <span>{g.label}</span>
            <small>{how(g, props, name)}</small>
            <span className="num">{estimate(g.amount)}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}

function settleWords(s: Settle, { doc, things, today }: PageProps, name: (id: string) => string): { title: string; why: string; action: string; pro: boolean } {
  const who = name(s.about[0]);
  /** When it comes up, so a figure here doesn't seem to argue with the one above. */
  const if2 = (text: string) => (s.both ? `If you both died, ${text.charAt(0).toLowerCase() + text.slice(1)}` : text);
  const labels = s.about.map((k) => things.find((t) => t.key === k)?.label ?? "");
  const some = labels.length > 3 ? `${labels.slice(0, 2).join(", ")} and ${labels.length - 2} more` : listed(labels);
  switch (s.kind) {
    case "benefits":
      return { title: `Keep ${who}'s benefits safe`, why: `${estimate(s.amount)} would be handed straight to ${who}, which could end SSI or Medicaid. A special needs trust can hold it for them instead; then each form names the trust.`, action: "See what's signed", pro: true };
    case "minor":
      return { title: `Decide who looks after the money for ${listed(s.about.map(name))}`, why: `${estimate(s.amount)} would go straight to ${s.about.length > 1 ? "children" : "a child"} under 18. A court usually has to put someone in charge of it, and it is all theirs at 18 or soon after. A trust lets you choose who, and until when; then each form names the trust instead.`, action: "See what's signed", pro: true };
    case "state":
      return { title: `${who} has no will`, why: `${s.both ? "If you both died, state" : "State"} law would decide who gets ${estimate(s.amount)}. It may not be who you'd choose${doc.estate.married === false ? ", and it usually gives nothing to a partner you aren't married to" : ""}.`, action: "See what's signed", pro: true };
    case "will":
      if (willOf(doc.estate, s.about[0]).document !== null) return { title: `Say who ${who}'s ${willOf(doc.estate, s.about[0]).document} names`, why: if2(`${estimate(s.amount)} would go to whoever it says.`), action: "Say who", pro: false };
      return { title: `Say what ${who} has signed`, why: if2(`${estimate(s.amount)} ${doc.household.people.length > 1 && s.both ? `(${who}'s half of what you own together, and anything in ${who}'s name alone) ` : ""}would go by ${who}'s will or trust, or by state law if there isn't one.`), action: "Say what's signed", pro: false };
    case "form":
      return { title: labels.length === 1 ? `Say who gets ${labels[0]}` : `Say who gets ${labels.length} accounts and policies`, why: `${some}: ${estimate(s.amount)} goes to whoever the form names, whatever a will says.`, action: "Say who", pro: false };
    case "lapsed":
      return { title: `Name a backup in ${who}'s ${willOf(doc.estate, s.about[0]).document}`, why: `If everyone it names has died, state law decides who gets ${estimate(s.amount)}.`, action: "See what's signed", pro: true };
    case "backup":
      return { title: labels.length === 1 ? `Name a backup on ${labels[0]}` : `Name a backup on ${labels.length} forms`, why: `${some}: if the person named has died, it goes by will, through the court, instead of straight to someone. You can usually add a backup online.`, action: "See the form", pro: false };
    case "outside":
      return { title: labels.length === 1 ? `Check whether ${labels[0]} is in the trust` : `Check whether ${labels.length} things are in the trust`, why: `${some}: ${estimate(s.amount)}. A trust controls only what has been moved into it. The rest usually goes through court first.`, action: "Say what's in it", pro: false };
    case "tax":
      return { title: `Ask about federal estate tax on what ${who} leaves`, why: `It is ${estimate(s.amount)}, more than the ${estimate(estateTaxFree(today.getFullYear()))} one person can leave free of it. The tax isn't worked out here.`, action: "See what you own", pro: true };
  }
}

/** The page the app is for: who gets what if someone dies, and what to settle first. */
export function WhatIf(props: PlanProps & { at: string | null }) {
  const { doc, things, today, at } = props;
  const signed = doc.estate.plan.design !== null && isSigned(props.view.s, doc.estate, doc.estate.plan.design);
  const { people } = doc.household;
  const { relatives } = doc.estate;
  const name = namer(doc);
  const year = today.getFullYear();
  const [also, setAlso] = useState<string[]>([]);
  const cases = people.length > 1 ? [...people.map((p) => ({ id: p.id, label: `${name(p.id)} dies`, dead: [p.id] })), { id: "both", label: "You both die", dead: people.map((p) => p.id) }] : [{ id: people[0].id, label: "You die", dead: [people[0].id] }];
  const now = cases.find((c) => c.id === at) ?? cases[0];
  const gone = also.filter((id) => relatives.some((r) => r.id === id));
  const gifts = whoGetsWhat(things, doc.estate, new Set([...now.dead, ...gone]), year);
  const receipts = receiptsOf(gifts);
  const usual = receiptsOf(whoGetsWhat(things, doc.estate, new Set(now.dead), year));
  const shifts = [...new Set([...receipts, ...usual].map((r) => r.to))].map((to) => ({ to, by: (receipts.find((r) => r.to === to)?.total ?? 0) - (usual.find((r) => r.to === to)?.total ?? 0) })).filter((x) => Math.abs(x.by) >= 1 && !gone.includes(x.to)).sort((a, b) => a.by - b.by);
  const taxOf = taxer(doc, today);
  const taxed = (r: Receipt, kind: Gift["taxed"]) => r.gifts.filter((g) => g.taxed === kind).reduce((a, g) => a + g.amount, 0);
  const total = receipts.reduce((a, r) => a + r.total, 0);
  const sum = (to: string) => receipts.find((r) => r.to === to)?.total ?? 0;
  const chosen = total - sum("state") - sum("unsaid");
  const settle = toSettle(things, doc.household, doc.estate, year);
  // Once the plan is signed, a form or a move it asks for is settled by that step, the same one Make it real has next.
  const steps = signed ? stepsFor(props.view.s, doc.household, doc.estate, props.view.design, today).flatMap((g) => g.steps) : [];
  const [first, ...rest] = settle.map((s) => {
    const step = ["form", "backup", "outside"].includes(s.kind) ? steps.find((x) => x.state !== "done" && s.about.some((k) => x.id === `move-${k}`)) : undefined;
    const words = settleWords(s, props, name);
    return { s, ...words, at: step ? `#/real/todo/${step.id}` : settleAt(s), ...(step && { title: s.about.length === 1 ? step.text : `Finish the ${s.kind === "outside" ? "moves" : "new forms"} for ${s.about.length} of your things`, action: "See how" }) };
  });
  const who = now.id === "both" ? "you both" : people.length > 1 ? name(now.id) : "you";
  const people3 = receipts.filter((r) => r.to !== "state" && r.to !== "unsaid");

  if (things.length === 0)
    return (
      <div className="stack">
        <Head title="As signed today">Who would get what now, before your plan is signed.</Head>
        <section className="sec sec--start">
          <h2 className="sec__title">Nothing to show yet</h2>
          <p>First list what you own.</p>
          <a className="btn" href="#/setup">
            {doc.estate.setupDone ? "Add what you own" : "Set up your estate"}
          </a>
        </section>
      </div>
    );

  return (
    <div className="stack">
      <header className="page-head">
        <h1>As signed today</h1>
        <p>{signed ? "What would happen now, from what you've confirmed. At today's values." : "What would happen now, before your plan is signed. At today's values."}</p>
      </header>
      {cases.length > 1 && (
        <nav className="page-tabs" aria-label="Who dies">
          {cases.map((c) => (
            <a key={c.id} className="page-tab" href={`#/what-if/${c.id}`} aria-current={c.id === now.id ? "page" : undefined}>
              {c.label}
            </a>
          ))}
        </nav>
      )}
      <section className="sec es-answer es-band" aria-label="Who gets what">
        <h2 className="es-answer__words" aria-live="polite">
          {total === 0
            ? `If ${who} died today, nothing would change hands.`
            : chosen <= 0
              ? sum("unsaid") > 0
                ? `We can't say yet who would get ${estimate(sum("unsaid"))} if ${who} died today.`
                : `If ${who} died today, nobody you've chosen would get anything.`
              : `If ${who} died today, ${listed(people3.slice(0, 3).map((r) => `${estimate(r.total)} would go to ${name(r.to)}`))}${people3.length > 3 ? `, and more to ${people3.length - 3} others` : ""}.`}
          {sum("state") > 0 && ` State law would decide ${estimate(sum("state"))}.`}
          {sum("unsaid") > 0 && chosen > 0 && ` You haven't said who gets ${estimate(sum("unsaid"))}.`}
        </h2>
        {total > 0 && (
          <div className="es-bar" role="img" aria-label={`Of ${estimate(total)}: ${percent(chosen / total)} goes to people you've chosen, ${percent(sum("state") / total)} is left to state law, ${percent(sum("unsaid") / total)} you haven't said`}>
            {chosen > 0 && <span className="es-bar__chosen" style={{ flexGrow: chosen }} />}
            {sum("state") > 0 && <span className="es-bar__state" style={{ flexGrow: sum("state") }} />}
            {sum("unsaid") > 0 && <span className="es-bar__unsaid" style={{ flexGrow: sum("unsaid") }} />}
          </div>
        )}
        <ul className="es-gets">
          {receipts.map((r) => (
            <Row key={r.to} receipt={r} tax={r.to === "state" || r.to === "unsaid" ? null : taxOf(r.to, taxed(r, "pre-tax"), taxed(r, "hsa"))} props={props} name={name} />
          ))}
        </ul>
        {relatives.some((r) => r.relation !== "charity") && (
          <div className="es-also">
          <fieldset className="es-side">
            <legend>Test your backups</legend>
            <p className="es-note">Your wills and forms were written expecting everyone to be alive. Choose someone below to see who would get their share if they had died before {people.length > 1 ? (now.id === "both" ? "both of you" : name(now.id)) : "you"}.</p>
            <div className="chips">
              {relatives
                .filter((r) => r.relation !== "charity")
                .map((r) => (
                  <label key={r.id} className="chip" data-checked={gone.includes(r.id)}>
                    <input type="checkbox" className="sr-only" checked={gone.includes(r.id)} onChange={() => setAlso((all) => (all.includes(r.id) ? all.filter((x) => x !== r.id) : [...all, r.id]))} />
                    {name(r.id)}
                  </label>
                ))}
            </div>
            {gone.length > 0 && (
              <div className="es-callout" aria-live="polite">
                <p>
                  <b>If {listed(gone.map(name))} had already died:</b> {shifts.length === 0 ? "nothing changes. Nothing was going to them in this case." : ""}
                </p>
                {shifts.length > 0 && (
                  <ul className="es-bullets">
                    {shifts.map((x) => (
                      <li key={x.to}>
                        {x.to === "state" && x.by > 0 ? `State law would decide who gets ${estimate(x.by)}, because nobody else living is named for it. Add a backup.` : `${x.to === "state" ? "State law would decide" : x.to === "unsaid" ? "You haven't said who gets" : `${name(x.to)} would get`} ${estimate(Math.abs(x.by))} ${x.by > 0 ? "more" : "less"}.`}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </fieldset>
          </div>
        )}
        <Fold className="es-how" label="How this is worked out, and what it leaves out">
        <ul>
          <li>A form on an account or policy comes first, whatever a will says. If one of the people it names has died, the others share it; if they all have, the backup gets it; after that it goes by will.</li>
          <li>Under a will or trust, the share of someone who has died goes to their own children. Yours may say otherwise.</li>
          <li>If you both die, it counts as the same day: each of you leaves half of what you own together.</li>
          <li>The income tax is an estimate: each person is taken to have about {estimate(100_000)} of their own taxable income, and to empty a retirement account over ten years. It isn't estimated for anyone under 18.</li>
          <li>Left out: debts other than a loan on the home or property, funeral and court costs, state estate or inheritance tax, what a husband or wife can claim by law, and rules on who can be left a home. Florida limits that last one when there is a husband, a wife or a child under 18.</li>
        </ul>
        <p>This is planning help, not legal advice. An estate attorney where you live should check it.</p>
        </Fold>
      </section>

      <section className="sec" aria-label="What to settle">
        <h2 className="sec__title">What to settle{settle.length > 1 ? ` (${settle.length})` : ""}</h2>
        {!first ? (
          <p className="es-clear">
            <b>Nothing stands out.</b> Everything has someone to go to, and a backup. Look again after a birth, a death, a marriage, a divorce, a move, or a new account.
          </p>
        ) : (
          <ol className="es-settle">
            {[first, ...rest].map(({ s, title, why, action, pro, at: to }, i) => (
              <li key={s.id} className={i === 0 ? "is-first" : undefined}>
                <div>
                  <b>{title}</b>
                  <p>{why}</p>
                  {pro && <p className="es-settle__pro">An estate attorney can put this right.</p>}
                </div>
                <a className={i === 0 ? "btn" : "btn btn--quiet"} href={to}>
                  {action}
                </a>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

