import { roleOf } from "@kumiren/engine/estateAdvice";
import { BLANK, stateIn, type Ask, type Block, type Check, type Draft, type DraftFacts, type Packet, type Particulars } from "@kumiren/engine/estateDrafts";
import { couldFix } from "@kumiren/engine/papers/longTrust";
import { DRAFT_STATES } from "@kumiren/engine/papers/states";
import { byWill, EARLY, draftFactsOf, type Role } from "@kumiren/engine/estatePlan";
import { dateLong, estimate, plural, stateName } from "@kumiren/engine/format";
import { Field, Segmented } from "@kumiren/ui/fields";
import { Fold } from "@kumiren/ui/Fold";
import { ArrowLeft } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { listed, namer } from "./model";
import { Entry, Head, NextPage, PrintIt, Warn } from "./parts";
import { agree, cap, setPlan, type PlanProps } from "./view";

/** Each kind of paper, by the first word of a draft's id. */
const KINDS: Record<string, { name: string; for: string }> = {
  trust: { name: "Living trust", for: "The main paper in your plan. It holds what you move into it: for you while you live, then for the people you chose." },
  certificate: { name: "Certification of trust", for: "Shows a bank the trust is real, without showing who gets what." },
  fill: { name: "How to fill the trust", for: "What to do with each thing you own, once it's signed. It isn't signed itself; some of the forms it asks for are." },
  will: { name: "Will", for: "Who gets what, and who sees to it." },
  list: { name: "List of belongings", for: "Who gets particular things. You fill it in by hand." },
  power: { name: "Power of attorney for money", for: "Who handles your money if you can't." },
  health: { name: "Health care", for: "Who speaks to doctors if you can't." },
  living: { name: "Living will", for: "What you want at the end of your life." },
  release: { name: "Release of health records", for: "Who may see them." },
  guardian: { name: "Who raises your children", for: "Filed with the court before it's ever needed." },
};
const NOTES = "Notes on these papers";
const GUARDIAN = KINDS.guardian.name;
const TRUST = "Your living trust";
/** Which row says why a paper isn't written. */
const rowOf = (papers: string) => (papers === GUARDIAN ? "guardian" : papers === TRUST ? "trust" : "will");
const kindOf = (d: Draft) => d.id.split("-")[0];
const part = (percent: number) => (percent === 50 ? "half" : "a quarter");
/** What a paper is called in the state it is written for. */
const nameOf = (k: string, packet: Packet) => (k === "health" ? packet.health : KINDS[k].name);

/* ------------------------------------------------------------------ on paper */

/** The words of a paper, with each blank as a line to fill. */
function Words({ text }: { text: string }) {
  return text.split("\n").map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line.split(BLANK).map((part, n) => (n % 2 ? <span key={n} className="es-blank">{part}</span> : part))}
    </Fragment>
  ));
}

function Piece({ b }: { b: Block }) {
  if (b.is === "heading") return <h3><Words text={b.text} /></h3>;
  if (b.is === "act") return <p className="es-deed__act">{b.text}</p>;
  if (b.is === "words") return <div className="es-deed__words"><small>{b.as}</small><p><Words text={b.text} /></p></div>;
  if (b.is === "text") return <p><Words text={b.text} /></p>;
  if (b.is === "item") return <div className="es-deed__item" data-mark={b.mark} data-under={b.mark.startsWith("(")}><span>{b.mark}</span><p><Words text={b.text} /></p></div>;
  if (b.is === "initial") return <div className="es-deed__mark"><span className="es-deed__line">Initials</span><p><Words text={b.text} /></p></div>;
  if (b.is === "choice") return <div className="es-deed__mark es-deed__mark--two"><span className="es-deed__line">Yes</span><span className="es-deed__line">No</span><p><Words text={b.text} /></p></div>;
  if (b.is === "fields") return <dl className="es-deed__fields">{b.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><Words text={v} /></dd></div>)}</dl>;
  if (b.is === "sign") return <div className="es-deed__sign">{b.lines.map((l, i) => <span key={i} className="es-deed__line"><Words text={l} /></span>)}</div>;
  if (b.is === "together") return <div className="es-deed__together">{b.blocks.map((x, i) => <Piece key={i} b={x} />)}</div>;
  if (b.is === "recording") return <div className="es-deed__clerk"><p>Prepared by: <Words text={b.prepared} /></p><span>Space for {b.keeper ?? "the county clerk"}</span></div>;
  return <div className="es-deed__break" />;
}

/** Whose paper it is, at the foot of every page of it: two matching wills are easy to mix up. */
const Feet = ({ drafts, today }: { drafts: Draft[]; today: Date }) => (
  <style>{drafts.map((d) => `@page ${d.id} { margin: 1.1in 1in 0.9in; @top-left { content: "Draft of ${dateLong(today)}, for an attorney to check. Not ready to sign." } @bottom-left { content: ${JSON.stringify(`${d.foot ?? d.name}. Page `)} counter(page) " of " counter(pages) } }`).join("\n")}</style>
);

/** One paper as it would be printed. */
const Deed = ({ draft }: { draft: Draft }) => (
  <article className="sec es-deed" data-ours={draft.id === "fill"} aria-label={draft.name} style={{ page: draft.id } as CSSProperties}>
    {draft.blocks.map((b, i) => <Piece key={i} b={b} />)}
  </article>
);

const Signing = ({ draft }: { draft: Draft }) => (
  <ol className="es-steps">
    {draft.signing.map((x) => <li key={x.says}>{x.says}</li>)}
  </ol>
);

const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.is === "together" ? flat(b.blocks) : [b]));
/** Every blank left in a paper, by its label, once each. */
function blanksIn(draft: Draft): string[] {
  const text = flat(draft.blocks).flatMap((b) => ("text" in b ? [b.text] : "rows" in b ? b.rows.map(([, v]) => v) : "lines" in b ? b.lines : "prepared" in b ? [b.prepared] : []));
  return [...new Set(text.flatMap((t) => [...t.matchAll(BLANK)].map((m) => m[1])))];
}

/** What an attorney would want first: what to look at, what isn't written or is blank, how each is signed, and the law. */
/** The things to check, by what to do with them. */
const CHECKS: { on: Check["on"]; title: string }[] = [
  { on: "settle", title: "Settle these with the attorney" },
  { on: "tell", title: "Tell the attorney if this is you" },
  { on: "chose", title: "What we chose for you" },
  { on: undefined, title: "Good to know" },
];

function Notes({ packet, today, paper }: { packet: Packet; today: Date; /** Printed: nothing folded. */ paper?: boolean }) {
  const missing = packet.asks.filter((a) => !a.has);
  const once = packet.drafts.filter((d, i) => packet.drafts.findIndex((x) => kindOf(x) === kindOf(d)) === i);
  const signing = (
    <div>
      {once.map((d) => (
        <section key={d.id}>
          <h3>{nameOf(kindOf(d), packet)}</h3>
          <Signing draft={d} />
        </section>
      ))}
    </div>
  );
  const law = (
    <div>
      {once.map((d) => (
        <section key={d.id}>
          <h3>{nameOf(kindOf(d), packet)}</h3>
          <ul className="es-law">
            {flat(d.blocks).flatMap((b, i) => ("law" in b && b.law?.length && "text" in b ? [
              <li key={i}>
                <span>{"mark" in b ? `${b.mark} ` : ""}{b.text.replace(BLANK, "____").split(" ").slice(0, 9).join(" ")}…</span>
                <span>{b.law.join("; ")}</span>
              </li>,
            ] : []))}
          </ul>
        </section>
      ))}
    </div>
  );
  return (
    <article className="sec es-paper es-notes" aria-label={NOTES}>
      {paper && <h2 className="es-paper__title">{NOTES}</h2>}
      <p>
        Drafted by Kumiren from this household's answers on {dateLong(today)}. The clauses were read against {packet.statutes} on {dateLong(new Date(`${packet.checked}T12:00`))}. No attorney has reviewed them. "You" is whoever signs.
      </p>
      {CHECKS.map(({ on, title }, g) => {
        const of = packet.checks.filter((c) => c.on === on);
        // Numbered straight through, so either side of a table can say "number seven".
        const before = CHECKS.slice(0, g).reduce((k, x) => k + packet.checks.filter((c) => c.on === x.on).length, 0);
        const list = (
          <ol start={before + 1}>
            {of.map((c) => (
              <li key={c.about}>
                <b>{c.about}.</b> {c.says} {c.law.length > 0 && <small>{c.law.join("; ")}</small>}
              </li>
            ))}
          </ol>
        );
        if (of.length === 0) return null;
        // Nothing to do about these, so they wait behind their name on a screen.
        return on === undefined && before > 0 && !paper ? <Fold key={title} label={title} note={`${of.length} more`}>{list}</Fold> : <Fragment key={title}><h2 className="es-notes__head">{title}</h2>{list}</Fragment>;
      })}
      {packet.stops.length > 0 && (
        <>
          <h2 className="es-notes__head">Not written</h2>
          <ul>
            {packet.stops.map((x) => (
              <li key={x.why}>
                <b>{x.papers}.</b> {x.why}
              </li>
            ))}
          </ul>
        </>
      )}
      <h2 className="es-notes__head">Still blank</h2>
      <p>{missing.length > 0 && `${missing.map((a) => a.label).join("; ")}. `}Initials, dates, signatures and Social Security numbers are written in by hand.</p>
      {paper ? <><h2 className="es-notes__head">How each paper is signed</h2>{signing}</> : <Fold label="How each paper is signed">{signing}</Fold>}
      {paper ? <><h2 className="es-notes__head">What each clause rests on</h2>{law}</> : <Fold label="What each clause rests on" note="The law, clause by clause">{law}</Fold>}
    </article>
  );
}

/* ------------------------------------------------------------------ what they need */

interface Line {
  id: string;
  short: string;
  /** The page's button and the form's name: "Add Alex's details". */
  act: string;
  said: string[];
  has: boolean;
  quiet?: boolean;
  body: ReactNode;
}
/** The name on its own line, and the rest on one. */
const joined = (said: string[]) => (said.length > 2 ? [said[0], said.slice(1).join(", ")] : said);
/** Each job in a word or two, beside whoever has it. */
const JOB: Record<Role, string> = { ill: "money", health: "health", first: "settles things", next: "backup", guardian: "raises the children", guardianNext: "backup for the children" };
const firstName = (name: string) => name.trim().split(/\s+/)[0];
const FACTS: (keyof Particulars)[] = ["fullName", "born", "address", "phone"];

/** Everything the papers need, one line for each person or question. */
function linesOf({ doc, view, update, today }: PlanProps, packet: Packet): { title: string; lines: Line[] }[] {
  const { s, plan, roles } = view;
  const { asks } = packet;
  const facts = draftFactsOf(doc.estate);
  const name = namer(doc);
  const set = (change: (f: DraftFacts) => DraftFacts) => update((d) => ({ ...d, estate: { ...d.estate, plan: { ...d.estate.plan, facts: change(d.estate.plan.facts) } } }));
  const own = new Set(s.people.map((p) => p.id));
  const put = (id: string, fact: keyof Particulars, value: string) =>
    // A named person's phone lives with who to call, on Important details.
    fact === "phone" && !own.has(id)
      ? update((d) => ({ ...d, estate: { ...d.estate, plan: { ...d.estate.plan, start: { ...d.estate.plan.start, [`job:${id}`]: { what: d.estate.plan.start[`job:${id}`]?.what ?? "", phone: value } } } } }))
      : set((f) => ({ ...f, of: { ...f.of, [id]: { ...f.of[id], [fact]: value } } }));
  const ask = (fact: Ask["fact"]) => asks.find((a) => a.fact === fact);

  const person = (id: string): Line => {
    const wanted = FACTS.filter((f) => asks.some((a) => a.about === id && a.fact === f));
    const said = facts.of[id] ?? {};
    const year = doc.household.people.find((p) => p.id === id)?.birthYear ?? doc.estate.relatives.find((r) => r.id === id)?.birthYear ?? null;
    const charity = doc.estate.relatives.find((r) => r.id === id)?.relation === "charity";
    const near = s.people.find((p) => p.id !== id && facts.of[p.id]?.address?.trim());
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const input = (fact: keyof Particulars, more = {}) => <input type="text" className="text-input" autoComplete="off" value={said[fact] ?? ""} onChange={(e) => put(id, fact, e.target.value)} {...more} />;
    return {
      id,
      short: name(id),
      act: `Add ${firstName(name(id))}'s details`,
      said: joined(wanted.flatMap((f) => { const v = said[f]?.trim(); return v ? [f === "born" ? `born ${dateLong(new Date(`${v}T12:00`))}` : f === "phone" ? v.replace(/ /g, "\u00a0").replace(/-/g, "\u2011") : v] : []; })),
      has: wanted.every((f) => said[f]?.trim()),
      body: (
        <div className="es-entry__fields es-entry__fields--facts">
          {wanted.includes("fullName") && <Field label={charity ? "Full legal name" : "Full name"} hint={charity ? undefined : "As on a driver's license or birth certificate."}>{input("fullName")}</Field>}
          {wanted.includes("born") && (
            <Field label="Birthday" hint={said.born && year && Number(said.born.slice(0, 4)) !== year ? <Warn>{`People says ${year}. Check which is right.`}</Warn> : undefined}>
              {input("born", { type: "date", min: "1900-01-01", max: day })}
            </Field>
          )}
          {wanted.includes("address") && (
            <Field
              label="Address"
              hint={
                said.address?.trim() ? (stateIn(said.address) ? undefined : "End with the state and ZIP code, like FL 33600.") : near ? (
                  <button type="button" className="link" onClick={() => put(id, "address", facts.of[near.id]!.address!)}>
                    Same as {near.name}
                  </button>
                ) : "Street, city, state and ZIP code."
              }
            >
              {input("address")}
            </Field>
          )}
          {wanted.includes("phone") && <Field label="Phone">{input("phone", { type: "tel" })}</Field>}
        </div>
      ),
    };
  };

  const open = asks.filter((a) => a.fact === "job");
  const offered = roles.filter((r) => !plan.roles[r.role]).flatMap((r) => { const id = roleOf(r, doc.estate); return id ? [{ role: r.role, title: r.title, id }] : []; });
  const jobs: Line = {
    id: "jobs",
    short: "Who does each job",
    act: "Say who does each job",
    said: [...(s.two && Object.keys(plan.roles).length > 0 ? ["Each other first"] : []), ...[...new Set(Object.values(plan.roles))].map((id) => `${cap(view.name(id))}: ${(Object.keys(JOB) as Role[]).filter((r) => plan.roles[r] === id).map((r) => JOB[r]).join(", ")}${id === plan.roles.next && packet.drafts.some((d) => d.id === "trust") ? ", sees the trust's accounts" : ""}`)],
    quiet: offered.length > 0,
    has: open.length === 0,
    body: (
      <>
        {open.length === 0 ? <p className="es-note">{s.two ? "The papers put each of you first for the other. " : ""}Everyone else they need has been chosen.</p> : <p className="es-note">{s.two ? "The papers put each of you first for the other. After that, they name only people you've chosen." : "The papers name only people you've chosen."}</p>}
        {offered.length > 0 && (
          <dl className="es-deed__fields">
            {offered.map((o) => (
              <div key={o.role}>
                <dt>{o.title}</dt>
                <dd>{cap(view.name(o.id))}, suggested</dd>
              </div>
            ))}
          </dl>
        )}
        {open.length > offered.length && <p className="es-note">Not chosen: {listed(open.filter((a) => !offered.some((o) => o.role === a.role)).map((a) => a.label.charAt(0).toLowerCase() + a.label.slice(1)))}.</p>}
        <div className="es-foot-row">
          {offered.length > 0 && (
            <button type="button" className="btn btn--sm" onClick={() => setPlan(update, { roles: { ...plan.roles, ...Object.fromEntries(offered.map((o) => [o.role, o.id])) } }, "Chose the people we suggested")}>
              Choose {offered.length > 1 ? "these people" : cap(view.name(offered[0].id))}
            </button>
          )}
          <a className="link" href="#/who">
            {open.length > offered.length ? "Choose the rest" : offered.length > 0 ? "Choose someone else" : "See who does what"}
          </a>
        </div>
      </>
    ),
  };

  const kids = doc.estate.relatives.filter((r) => r.relation === "child");
  const unsaid = plan.blended ? kids.filter((r) => r.childOf === undefined) : [];
  /** Whose child each one is, is settled. */
  const wholes = plan.blended !== null && unsaid.length === 0;
  /** Whoever has children the other doesn't, and what goes by that one's will as things stand. */
  const early = s.people.flatMap((p) => { const of = kids.filter((r) => r.childOf === p.id); return of.length ? [{ p, who: listed(of.map((r) => name(r.id))), many: of.length > 1, goes: byWill(s, p.id) }] : []; });
  // In the order People has them, whatever order the papers asked in.
  const place = (id: string) => doc.estate.relatives.findIndex((r) => r.id === id);
  const others = [...new Set(asks.flatMap((a) => (a.about && !own.has(a.about) ? [a.about] : [])))].sort((a, b) => place(a) - place(b));
  const questions: (Line | false)[] = [
    (ask("county") !== undefined || facts.county !== "") && { id: "county", short: "Your county", act: "Add your county", said: [facts.county.trim()].filter(Boolean), has: Boolean(facts.county.trim()), body: <div className="es-entry__fields"><Field label="The county you live in"><input type="text" className="text-input" autoComplete="off" placeholder="Hillsborough" value={facts.county} onChange={(e) => set((f) => ({ ...f, county: e.target.value.replace(/ county$/i, "") }))} /></Field></div> },
    ask("blended") !== undefined && {
      // One line for both: whose child each is matters only once some are from another relationship.
      id: "blended", short: "Your children", quiet: !wholes, has: wholes,
      act: unsaid.length ? `Say whose child ${listed(unsaid.map((r) => name(r.id)))} ${unsaid.length > 1 ? "are" : "is"}` : "Say if either of you has children from another relationship",
      said: plan.blended === null ? [] : !plan.blended ? ["All of both of you"] : [...unsaid.map((r) => `${name(r.id)}: not said yet`), ...s.people.flatMap((p) => { const of = kids.filter((r) => r.childOf === p.id); return of.length ? [`${listed(of.map((r) => name(r.id)))}: ${p.name}'s`] : []; }), ...[kids.filter((r) => r.childOf === "both")].flatMap((of) => (of.length ? [`${listed(of.map((r) => name(r.id)))}: both of yours`] : []))],
      body: (
        <>
          <div className="field">
            <span className="field__label">Does either of you have children from another relationship?</span>
            <Segmented label="Does either of you have children from another relationship?" value={plan.blended === null ? null : plan.blended ? "some" : "none"} options={[{ value: "none", label: "No" }, { value: "some", label: "Yes" }]} onChange={(v) => setPlan(update, { blended: v === "some" })} />
          </div>
          {plan.blended && kids.map((r) => (
            <div className="field" key={r.id}>
              <span className="field__label">Whose child is {name(r.id)}?</span>
              <Segmented label={`Whose child is ${name(r.id)}?`} value={r.childOf ?? null} options={[...s.people.map((p) => ({ value: p.id, label: p.name })), { value: "both", label: "Both of you" }]} onChange={(v) => update((d) => ({ ...d, estate: { ...d.estate, relatives: d.estate.relatives.map((x) => (x.id === r.id ? { ...x, childOf: v } : x)) } }))} />
            </div>
          ))}
        </>
      ),
    },
    ask("early") !== undefined && {
      id: "early", short: "At the first death", quiet: facts.early === null, act: `Say what ${listed(early.map((x) => x.who))} ${early.length > 1 || early[0]?.many ? "get" : "gets"} first`, has: facts.early !== null,
      // What would really happen comes first: a share of a will that reaches nothing is nothing.
      said: facts.early === null ? [] : facts.early === 0 ? [`Nothing yet for ${listed(early.map((x) => x.who))}`] : early.flatMap((x) => (x.goes < 1 ? [`Nothing for ${x.who} by the will today`, `It says ${part(facts.early!)}, but nothing ${x.p.name} owns goes by it`] : [`About ${estimate((x.goes * facts.early!) / 100)} for ${x.who}`, `${cap(part(facts.early!))} of what goes by ${x.p.name}'s will`])),
      body: (
        <>
          {early.map((x) => (
            <p className="es-note" key={x.p.id}>
              {x.goes < 1 ? "Nothing" : `About ${estimate(x.goes)}`} goes by {x.p.name}'s will today. What you own together, and anything with a form on it, goes its own way. <a className="link" href="#/things">See what goes where</a>
            </p>
          ))}
          <div className="field">
            <span className="field__label">{early.length === 1 ? `If ${early[0].p.name} dies first, how much of what goes by the will should ${early[0].who} get then?` : "When one of you dies first, how much of what goes by the will should that one's own children get then?"}</span>
            <Segmented label="How much should they get at the first death?" value={facts.early === null ? null : String(facts.early)} options={EARLY.map((n) => ({ value: String(n), label: n === 0 ? "Nothing yet" : n === 25 ? "A quarter" : "Half" }))} onChange={(v) => set((f) => ({ ...f, early: Number(v) }))} />
            <p className="field__hint">Yours to settle. The rest goes to whoever is left, whose own will can still leave them a share, but who could change it.</p>
          </div>
        </>
      ),
    },
    ask("deed") !== undefined && {
      id: "deed", short: "Your home's deed", quiet: facts.survivorDeed === null, act: "Say how you own your home", has: facts.survivorDeed !== null, said: facts.survivorDeed === null ? [] : [facts.survivorDeed ? "Goes to whoever lives longer" : "Doesn't, or not sure"],
      body: (
        <>
          <p className="es-note">{s.married ? 'It goes to whoever lives longer if you were married when you both went on the deed, or if the deed says "right of survivorship" or "tenants by the entirety".' : 'It goes to whoever lives longer only if the deed says "right of survivorship". If not, half belongs to each of you.'}</p>
          <Segmented label="What happens to the home when one of you dies?" value={facts.survivorDeed === null ? null : facts.survivorDeed ? "goes" : "not"} options={[{ value: "goes", label: "Goes to whoever lives longer" }, { value: "not", label: "Doesn't, or not sure" }]} onChange={(v) => set((f) => ({ ...f, survivorDeed: v === "goes" }))} />
        </>
      ),
    },
    ask("single") !== undefined && {
      id: "single", short: s.two ? "Married to someone else" : "Married or not", quiet: facts.single === null, act: s.two ? "Say if either of you is married to someone else" : "Say whether you're married", has: facts.single !== null, said: facts.single === null ? [] : [facts.single ? (s.two ? "No" : "Not married") : s.two ? "Yes, one of you" : "Married, or separated"],
      body: (
        <>
          <p className="es-note">{s.two && "Is either of you still married to someone else? "}Being separated still counts as married. A husband or wife has rights no will can take away.</p>
          <Segmented label={s.two ? "Is either of you still married to someone else?" : "Are you married to anyone?"} value={facts.single === null ? null : facts.single ? "single" : "married"} options={[{ value: "single", label: s.two ? "No" : "Not married" }, { value: "married", label: s.two ? "Yes, one or both of us" : "Married, or separated" }]} onChange={(v) => set((f) => ({ ...f, single: v === "single" }))} />
        </>
      ),
    },
    ask("company") !== undefined && { id: "company", short: "The trust company", act: "Name the trust company", said: [facts.company.trim()].filter(Boolean), has: Boolean(facts.company.trim()), body: <div className="es-entry__fields"><Field label="Its full name" hint="Ask it first whether it takes on estates of this size."><input type="text" className="text-input" autoComplete="off" value={facts.company} onChange={(e) => set((f) => ({ ...f, company: e.target.value }))} /></Field></div> },
  ];
  // After the jobs: choosing those people often answers it.
  const watch: Line | false = (ask("watch") !== undefined || facts.watch !== null) && {
    id: "watch", short: "Who checks the money", act: "Say who checks the money", said: facts.watch ? [name(facts.watch)] : [], has: !ask("watch"),
    body: (
      <>
        <p className="es-note">They get a list once a year of what came in and what went out, so whoever handles your money is never the only one who sees it.</p>
        <div className="es-entry__fields">
          <Field label="Someone who doesn't handle it" hint={<a className="link" href="#/people">Add someone to choose from</a>}>
            <select value={facts.watch ?? ""} onChange={(e) => set((f) => ({ ...f, watch: e.target.value || null }))}>
              <option value="">Choose someone</option>
              {doc.estate.relatives.filter((r) => r.relation !== "charity" && r.id !== plan.roles.ill && (r.birthYear === null || s.year - r.birthYear > 18)).map((r) => (
                <option key={r.id} value={r.id}>{name(r.id)}</option>
              ))}
            </select>
          </Field>
        </div>
      </>
    ),
  };
  const fixer: Line | false = ask("fixer") !== undefined && {
    id: "fixer", short: "Who can fix the trust later", act: "Say who can fix the trust later", said: facts.fixer && ask("fixer")!.has ? [name(facts.fixer)] : [], has: ask("fixer")!.has,
    body: (
      <>
        <p className="es-note">If the law changes, or a clause doesn't work as you meant, they can correct the wording{plan.terms.replace === "court" ? "" : ", replace whoever runs the trust"} and move it to another state. They can't change who gets what. Ask them first. If you name nobody, the attorney can add a name before you sign.</p>
        <div className="es-entry__fields">
          <Field label="Someone who doesn't share in it or run it" hint={<a className="link" href="#/people">Add someone to choose from, such as your attorney</a>}>
            <select value={ask("fixer")!.has ? (facts.fixer ?? "") : ""} onChange={(e) => set((f) => ({ ...f, fixer: e.target.value || null }))}>
              <option value="">Choose someone</option>
              {doc.estate.relatives.filter((r) => couldFix(r, s.year, [...s.heirs.map((h) => h.id), ...(plan.heirs?.backup ?? [])], [plan.roles.first, plan.roles.next])).map((r) => (
                <option key={r.id} value={r.id}>{name(r.id)}</option>
              ))}
            </select>
          </Field>
        </div>
      </>
    ),
  };
  return [
    { title: s.two ? "About the two of you" : "About you", lines: [...questions.filter((x): x is Line => x !== false && x.id !== "county" && x.id !== "company"), ...s.people.map((p) => person(p.id)), ...questions.filter((x): x is Line => x !== false && (x.id === "county" || x.id === "company"))] },
    { title: "About the people you name", lines: [jobs, ...(watch ? [watch] : []), ...(fixer ? [fixer] : []), ...others.map(person)] },
  ];
}

/** Nothing left that they could answer. */
export const finished = (packet: Packet) => packet.asks.every((a) => a.has) && packet.stops.every((x) => x.at === undefined);

/** The page each answer is on, as a button. */
const AT: Record<string, string> = { matters: "Finish What matters", people: "Finish People", who: "Choose someone else" };

/* ------------------------------------------------------------------ the page */

function Reading({ props, draft, packet }: { props: PlanProps; draft: Draft | null; packet: Packet }) {
  const all = packet.drafts;
  const next = draft && all[all.indexOf(draft) + 1];
  const title = draft?.name ?? NOTES;
  const blanks = draft ? blanksIn(draft) : [];
  const first = packet.asks.find((a) => blanks.includes(a.label));
  return (
    <div className="stack">
      <div className="no-print">
        <a className="link es-back" href="#/papers">
          <ArrowLeft size={16} strokeWidth={2.2} aria-hidden /> Your papers
        </a>
        <Head
          title={title}
          action={
            <div className="es-head__do">
              {first && (
                <a className="btn" href={`#/papers/${first.about ?? (first.fact === "job" ? "jobs" : first.fact)}`}>
                  Fill in {blanks.length} {plural(blanks.length, "blank", "blanks")}
                </a>
              )}
              <PrintIt />
            </div>
          }
        >
          {draft?.id === "fill" ? "For after the trust is signed. Go through it with the attorney before you move anything." : draft ? `A draft for an attorney ${draft.id === "trust" && props.view.plan.design === "long" ? "who writes long trusts " : ""}to check. It isn't ready to sign.` : "Print this with the papers. It says what to check first, and why each clause is there."}
        </Head>
      </div>
      {draft ? (
        <div className="es-split es-split--paper">
          <Deed draft={draft} />
          <div className="stack no-print">
            <section className="sec es-about" aria-label="About this paper">
              <h2 className="sec__title">What it's for</h2>
              <p>{KINDS[kindOf(draft)].for}{draft.gist && ` ${draft.gist}`}</p>
              {draft.says && (
                <>
                  <h3 className="es-sub">What you decided, and where it says so</h3>
                  <ul className="es-decided">
                    {draft.says.map((x) => (
                      <li key={x.text}>
                        <span>{x.text}</span>
                        <button type="button" className="link" aria-label={`Go to ${x.mark}: ${x.text}`} onClick={() => document.querySelector(`.es-deed [data-mark="${x.mark}"]`)?.scrollIntoView({ block: "center" })}>
                          {x.mark}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {blanks.length > 0 && (
                <>
                  <h3 className="es-sub">Still blank</h3>
                  <ul className="es-bullets">
                    {blanks.map((b) => <li key={b}>{b}</li>)}
                  </ul>
                </>
              )}
              {draft.id === "fill" ? (
                <p>
                  Mark each one done on{" "}
                  <a className="link" href="#/real/todo">
                    Make it real
                  </a>
                  , once you've seen the proof.
                </p>
              ) : (
                <Fold label="When it's time to sign" note={`${draft.signing.length} ${plural(draft.signing.length, "step", "steps")}`}>
                  <Signing draft={draft} />
                </Fold>
              )}
            </section>
          </div>
        </div>
      ) : (
        <>
          <div className="no-print">
            <Notes packet={packet} today={props.today} />
          </div>
          <div className="es-print-only">
            <Notes packet={packet} today={props.today} paper />
          </div>
        </>
      )}
      {draft && <Feet drafts={[draft]} today={props.today} />}
      <div className="es-foot-row es-foot-row--page no-print">
        {draft ? (
          <a className="btn btn--line" href={`#/papers/${next ? next.id : "notes"}`}>
            Next: {next?.name ?? NOTES}
          </a>
        ) : (
          // Reading these is what finishes the page, once nothing is left to answer.
          <button type="button" className="btn" onClick={() => (finished(packet) ? agree(props, "papers", "#/real") : void (location.hash = "#/papers"))}>
            {finished(packet) ? "Next: Make it real" : "Back to your papers"}
          </button>
        )}
      </div>
    </div>
  );
}

/** The papers written from their answers, and the few facts only the papers need. */
export function Papers(props: PlanProps & { at: string | null }) {
  const { view, at, today } = props;
  const packet = view.papers;
  const sheet = useRef<HTMLDivElement>(null);
  const groups = packet ? linesOf(props, packet) : [];
  const lines = groups.flatMap((g) => g.lines);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (at !== null) setOpen(at);
  }, [at]);
  useEffect(() => {
    if (open) sheet.current?.querySelector<HTMLElement>(".es-entry__body :is(input:not([type=radio]), select), [data-open=true] .es-entry__head")?.focus();
  }, [open]);
  if (!packet)
    return (
      <div className="stack">
        <Head title="Your papers">A trust or wills, powers of attorney and health papers.</Head>
        <section className="sec sec--start" aria-labelledby="es-no-papers">
          <h2 className="sec__title" id="es-no-papers">
            {view.s.state === null ? "Which state do you live in?" : `We can only write these for ${listed(DRAFT_STATES.map(stateName))} so far`}
          </h2>
          <p>{view.s.state === null ? "Each state has its own words and its own rules for signing." : "Papers made for another state could fail in yours. An attorney where you live can work from your brief instead."}</p>
          <a className="btn" href={view.s.state === null ? "#/people" : "#/real/brief"}>
            {view.s.state === null ? "Say where you live" : "Open your brief"}
          </a>
        </section>
      </div>
    );
  if (Object.keys(view.plan.died).length > 0)
    return (
      <div className="stack">
        <Head title="Your papers">A trust or wills, powers of attorney and health papers.</Head>
        <section className="sec sec--start" aria-labelledby="es-papers-later">
          <h2 className="sec__title" id="es-papers-later">
            These can wait
          </h2>
          <p>What's already signed is what counts now. The guide says what to do first.</p>
          <a className="btn" href="#/after">
            Open the guide
          </a>
        </section>
      </div>
    );
  const draft = packet.drafts.find((d) => d.id === at);
  if (draft || at === "notes") return <Reading props={props} draft={draft ?? null} packet={packet} />;

  const left = lines.filter((l) => !l.has);
  const close = (id: string) => {
    setOpen(null);
    requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>(`[data-ask="${CSS.escape(id)}"] .es-entry__head`)?.focus());
  };
  // What holds a paper up comes before its blanks: first what is answered on another page, then what is answered here.
  const elsewhere = packet.stops.find((x) => x.at !== undefined && !x.at.startsWith("papers/"));
  /** Lines a will can't be written without. */
  const waits = left.filter((l) => packet.stops.some((x) => x.at === `papers/${l.id}`));
  const ask = waits[0] ?? left.find((l) => l.id !== open) ?? left[0];
  const unread = finished(packet) && !view.plan.agreed.includes("papers");
  // Every paper keeps its place, written or not.
  const rows = Object.keys(KINDS).filter((k) => (k === "trust" && view.plan.design !== null && view.trust) || ((k === "certificate" || k === "fill") && view.plan.design !== null && view.trust) || k === "will" || k === "list" || packet.drafts.some((d) => kindOf(d) === k) || (k === "guardian" && packet.stops.some((x) => x.papers === GUARDIAN)));
  const hasTrust = packet.drafts.some((d) => d.id === "trust");
  /** What there is to do something about; the rest is good to know. */
  const toCheck = packet.checks.filter((c) => c.on !== undefined).length || packet.checks.length;
  /** The kind they chose isn't one we can write. */
  const refused = packet.stops.some((x) => x.papers === TRUST && x.at === undefined);
  /** Their plan is a trust and we haven't written it, so the wills stand on their own. */
  const direct = view.plan.design !== null && view.trust && !hasTrust;
  return (
    <div className="stack">
      <div className="no-print">
        <Head
          title="Your papers"
          action={
            <div className="es-head__do">
              {refused && left.length === 0 ? (
                <a className={open === null ? "btn" : "btn btn--line"} href="#/real/brief">
                  Open your brief for the attorney
                </a>
              ) : elsewhere ? (
                <a className={open === null ? "btn" : "btn btn--line"} href={`#/${elsewhere.at}`}>
                  {AT[elsewhere.at!] ?? "Finish your answers"}
                </a>
              ) : unread ? (
                <a className={open === null ? "btn" : "btn btn--line"} href="#/papers/notes">
                  Read the {toCheck} {plural(toCheck, "thing", "things")} to check
                </a>
              ) : (
                ask && (
                  <button type="button" className={open === null ? "btn" : "btn btn--line"} onClick={() => setOpen(ask.id)}>
                    {ask.act}
                  </button>
                )
              )}
              <PrintIt label="Print all" />
            </div>
          }
        >
          {refused && <b>Your living trust needs an attorney: we can't write the kind you chose. The papers that don't depend on it are here. </b>}
          Written from your answers, for an attorney to check. No attorney has reviewed them yet, so please don't sign them.
        </Head>
      </div>
      <div className="es-sheet no-print" ref={sheet}>
        <section className="sec" aria-label="The papers">
          <h2 className="sec__title">The papers</h2>
          <ul className="es-rows">
            {rows.map((k) => {
              const of = packet.drafts.filter((d) => kindOf(d) === k);
              // What takes an attorney comes first: answering the rest won't get the paper written.
              const why = packet.stops.filter((x) => rowOf(x.papers) === k).sort((a, b) => Number(a.at !== undefined) - Number(b.at !== undefined));
              return (
                <li key={k} className="es-row es-row--paper">
                  <div>
                    <b>{nameOf(k, packet)}</b>
                    <p className="es-note">{k === "will" && hasTrust ? "Sends whatever was left out to the trust." : KINDS[k].for}{of[0]?.gist && ` ${of[0].gist}`}</p>
                    {k === "trust" && of[0] && blanksIn(of[0]).length > 0 && <p className="es-note">{blanksIn(of[0]).length} still blank: {listed(blanksIn(of[0]).slice(0, 2).map((b) => b.charAt(0).toLowerCase() + b.slice(1)))}{blanksIn(of[0]).length > 2 && ", and more"}.</p>}
                    {k === "will" && of.length > 0 && direct && <p className="es-note">For now, until the trust is signed. These leave things to people directly.</p>}
                    {of.length === 0 && (k === "list" || (k === "trust" && why.length === 0)) && <p className="es-note">Comes with the {view.s.two ? "wills" : "will"}.</p>}
                    {of.length === 0 && (k === "certificate" || k === "fill") && <p className="es-note">Comes with the trust.</p>}
                    {k !== "list" && of.length === 0 && why.length > 0 && (
                      <div className="es-stopped">
                        <Warn>{why.some((x) => x.at === undefined) ? "Needs an attorney" : "Not written yet"}</Warn>
                        {why.map((x) => {
                          const line = x.at?.startsWith("papers/") ? lines.find((l) => l.id === x.at!.slice(7)) : undefined;
                          return line ? (
                            <button key={x.why} type="button" className="link" onClick={() => setOpen(line.id)}>
                              {line.act}
                            </button>
                          ) : (
                            <p key={x.why}>
                              {x.why} {x.at ? <a className="link" href={`#/${x.at}`}>{x.instead.replace(/\.$/, "")}</a> : x.instead}
                              {x.chose && <> <a className="link" href={`#/${x.chose.at}`}>{x.chose.label}</a></>}
                            </p>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="chips">
                    {k === "trust" && of.length === 0 && why.length > 0 && (
                      <a className="btn btn--line btn--sm" href="#/real/brief">
                        Your brief
                      </a>
                    )}
                    {of.map((d) => (
                      <a key={d.id} className="btn btn--line btn--sm" href={`#/papers/${d.id}`} aria-label={`Read ${d.name}`}>
                        {of.length > 1 ? `${firstName(view.s.people.find((p) => p.id === d.whose[0])!.name)}'s` : "Read"}
                      </a>
                    ))}
                  </div>
                </li>
              );
            })}
            <li className="es-row es-row--paper">
              <div>
                <b>{NOTES}</b>
                <p className="es-note">
                  {toCheck} {plural(toCheck, "thing", "things")} to look at first, and the law behind each clause, for you and the attorney.
                </p>
              </div>
              <div className="chips">
                <a className="btn btn--line btn--sm" href="#/papers/notes" aria-label="Read the notes on these papers">
                  Read
                </a>
              </div>
            </li>
          </ul>
        </section>
        <section className="sec" aria-label="What goes in them">
          <h2 className="sec__title">What goes in them</h2>
          <p className="es-note">{left.length ? `${left.length} ${plural(left.length, "line", "lines")} still to fill in. ${waits.length ? `The ${view.s.two ? "wills need" : "will needs"} ${waits.length === 1 ? "one" : waits.length} of them first. Anything else can be left blank and written on the paper.` : "You can leave any blank and write on the paper."}` : refused ? "Everything the papers we can write need is here." : "Everything these papers need is here."}</p>
          {groups.map((g) => (
            <div key={g.title} className="es-group">
              <h3 className="es-sub">{g.title}</h3>
              <ul className="es-entries">
                {g.lines.map((l) => {
                  const after = open === l.id ? (waits.find((x) => x.id !== l.id) ?? lines.slice(lines.indexOf(l) + 1).find((x) => !x.has) ?? left.find((x) => x.id !== l.id)) : undefined;
                  return (
                    <Entry key={l.id} id={l.id} label={l.short} title={l.act} said={l.said.length > 0 && <span className="es-said"><b>{l.said[0]}</b>{l.said.slice(1).map((x) => <span key={x}>{x}</span>)}</span>} has={l.has} first={false} open={open === l.id} quiet={l.quiet} next={after && { short: after.short, go: () => setOpen(after.id) }} onOpen={() => setOpen(l.id)} onClose={() => close(l.id)}>
                      {l.body}
                    </Entry>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      </div>
      <NextPage {...props} from="papers" quiet={left.length > 0 || open !== null || elsewhere !== undefined || unread} open={waits.length ? `Your ${view.s.two ? "wills aren't" : "will isn't"} written yet.` : left.length ? "You can fill in the rest later." : unread ? "Read the things to check first." : undefined} />
      <div className="es-print-only">
        <Feet drafts={packet.drafts} today={today} />
        <Notes packet={packet} today={today} paper />
        {packet.drafts.map((d) => <Deed key={d.id} draft={d} />)}
      </div>
    </div>
  );
}
