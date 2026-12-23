import { AIMS, DESIGN, heirWords, MATTER, placeOf, placesFor, rolesFor, termOf } from "@kumiren/engine/estateAdvice";
import { CHANGES, DESIGNS, jobs, questionsFor, todosFor } from "@kumiren/engine/estateNext";
import { dateLong, estimate, money, percent } from "@kumiren/engine/format";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { goesWords, listed, namer, RELATION, willOf } from "./model";
import { Head, NotYet } from "./parts";
import { cap, setPlan, type PlanProps } from "./view";

const TABS = [
  { id: "todo", label: "What to do" },
  { id: "plan", label: "In plain words" },
  { id: "brief", label: "For your attorney" },
  { id: "people", label: "For the people you name" },
  { id: "letter", label: "To your family" },
  { id: "keep", label: "Keep it current" },
] as const;

/** A page to print or hand over. */
function Paper({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sec es-paper" aria-label={title}>
      <h2 className="es-paper__title">{title}</h2>
      {children}
    </section>
  );
}

const PrintIt = () => (
  <div className="no-print">
    <button type="button" className="btn btn--line" onClick={() => print()}>
      <Printer size={16} strokeWidth={2} aria-hidden /> Print this
    </button>
  </div>
);

function Todos(props: PlanProps) {
  const { view, doc, update } = props;
  const { plan, s, design } = view;
  const groups = todosFor(s, doc.household, doc.estate, design);
  const all = groups.flatMap((g) => g.todos);
  const left = all.filter((t) => !plan.done.includes(t.id)).length;
  return (
    <section className="sec" aria-label="What to do">
      <p>
        <b>{left === 0 ? "All done." : left === all.length ? `${all.length} things, in this order.` : `${left} of ${all.length} still to do.`}</b> Tick each one as it happens.
      </p>
      {groups.map((g) => (
        <div key={g.title} className="es-todos">
          <h2 className="es-block__title">{g.title}</h2>
          {g.note && <p className="es-warn">{g.note}</p>}
          <ul className="es-rows">
            {g.todos.map((t) => {
              const done = plan.done.includes(t.id);
              return (
                <li key={t.id} className="es-row es-todo" data-done={done}>
                  <label>
                    <input type="checkbox" checked={done} onChange={() => setPlan(update, { done: done ? plan.done.filter((x) => x !== t.id) : [...plan.done, t.id] })} />
                    <span>
                      <b>{t.text}</b>
                      <small>{t.why}</small>
                    </span>
                  </label>
                  {t.at && !done && (
                    <a className="link" href={t.at}>
                      Open it
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function PlainWords({ view, doc }: PlanProps) {
  const { s, trust, terms, who, design } = view;
  const at = (want: string) => s.things.filter((t) => t.value > 0 && placeOf(t, s, doc.estate).place === want).map((t) => t.label);
  const someone = (x: string | null) => x ?? "someone you still have to choose";
  return (
    <Paper title={trust ? "Your trust, in plain words" : s.two ? "Your wills, in plain words" : "Your will, in plain words"}>
      <p>{view.advice?.design === design ? view.advice.summary : `${DESIGN[design].type}.`}</p>
      {trust && (
        <>
          <h3>While you live</h3>
          <ul>
            <li>It's yours. Use it, change it or cancel it.</li>
            <li>If you can't manage, {s.two ? `the other runs it alone. After that, ${someone(who("ill"))}` : someone(who("ill"))}.</li>
          </ul>
          <h3>Its instructions</h3>
          <ol>
            {terms.map((t) => (
              <li key={t.id}>{termOf(t, doc.estate).says}</li>
            ))}
          </ol>
        </>
      )}
      <h3>Who gets it</h3>
      <p>
        {s.two && !trust ? "Each other first. Then " : ""}
        {listed(s.heirs.map((h) => (s.heirs.every((x) => Math.abs(x.share - h.share) < 0.001) ? h.name : `${h.name} ${percent(h.share)}`)))}
        {s.heirs.length > 1 && s.heirs.every((h) => Math.abs(h.share - s.heirs[0].share) < 0.001) ? ", equally" : ""}.{" "}
        {doc.estate.plan.heirs?.backup.length ? `If none of them is living, ${listed(doc.estate.plan.heirs.backup.map(view.name))}.` : "If none of them is living, you haven't said who."}
      </p>
      <h3>Who is in charge</h3>
      <ul>
        <li>After you: {someone(who("first"))}, then {someone(who("next"))}.</li>
        <li>Money, if you can't: {s.two ? "each other, then " : ""}{someone(who("ill"))}.</li>
        <li>Health, if you can't: {s.two ? "each other, then " : ""}{someone(who("health"))}.</li>
        {view.roles.some((r) => r.role === "guardian") && <li>Raising the children: {someone(who("guardian"))}, then {someone(who("guardianNext"))}.</li>}
      </ul>
      {trust && (
        <>
          <h3>What it holds</h3>
          <ul>
            <li>Now: {listed(at("in")) || "nothing yet"}.</li>
            {at("form").length > 0 && <li>Later, by a form: {listed(at("form"))}.</li>}
            {at("later").length > 0 && <li>Moved in by whoever is left: {listed(at("later"))}.</li>}
            {at("out").length > 0 && <li>Left out: {listed(at("out"))}.</li>}
          </ul>
        </>
      )}
      <PrintIt />
    </Paper>
  );
}

function Brief(props: PlanProps) {
  const { view, doc } = props;
  const { s, design, trust, terms, plan, roles } = view;
  const name = namer(doc);
  const differ = [
    ...(view.advice && view.advice.design !== design ? [`We chose ${DESIGN[design].name.toLowerCase()} over ${DESIGN[view.advice.design].name.toLowerCase()}, which Kumiren suggested.`] : []),
    ...terms.filter((t) => termOf(t, doc.estate).value !== t.suggested).map((t) => `${t.title}: ${termOf(t, doc.estate).label.toLowerCase()}.`),
    ...(trust ? s.things.filter((t) => t.value > 0 && placeOf(t, s, doc.estate).place !== placesFor(t, s)[0].place).map((t) => `${t.label}: ${placeOf(t, s, doc.estate).label}.`) : []),
  ];
  const turned: Record<string, string> = { will: "No protection once we're gone, and nothing we could rule on after that.", stage: design === "will" ? "More to set up than we need." : "It ends, and at our likely ages it may protect nothing.", long: "More years of cost and paperwork than we want." };
  return (
    <Paper title="Brief for your attorney">
      <p>
        {listed(s.people.map((p) => `${p.name}, ${p.age}`))}
        {s.two ? (doc.estate.married === null ? ". Married or not: not said" : s.married ? ". Married" : ". Not married") : ""}. About {estimate(s.total)} in all, after loans on property.
      </p>
      <h3>What {s.two ? "we" : "I"} want</h3>
      <ul>
        <li>
          {AIMS[plan.aim!].label}: {DESIGN[design].type.toLowerCase()}.
        </li>
        <li>It goes to {listed(s.heirs.map((h) => h.name))} in the end.</li>
        {s.people.flatMap((p) => [
          ...(plan.matters[p.id]?.length ? [<li key={`m${p.id}`}>{p.name}'s priorities: {listed(plan.matters[p.id].map((m) => MATTER[m].toLowerCase()))}.</li>] : []),
          ...(plan.worries[p.id]?.trim() ? [<li key={`w${p.id}`}>{p.name}'s biggest worry: “{plan.worries[p.id].trim()}”</li>] : []),
        ])}
      </ul>
      <h3>What {s.two ? "we" : "I"} turned down</h3>
      <ul>
        {DESIGNS.filter((d) => d !== design).map((d) => (
          <li key={d}>
            {DESIGN[d].name}: {turned[d].charAt(0).toLowerCase() + turned[d].slice(1)}
          </li>
        ))}
      </ul>
      {differ.length > 0 && (
        <>
          <h3>Where {s.two ? "we" : "I"} went against a suggestion</h3>
          <ul>
            {differ.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </>
      )}
      <h3>Please answer</h3>
      <ol>
        {questionsFor(s, doc.estate, design).map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ol>
      {trust && (
        <>
          <h3>The terms</h3>
          <ol>
            {terms.map((t) => (
              <li key={t.id}>{termOf(t, doc.estate).says}</li>
            ))}
          </ol>
        </>
      )}
      <h3>Who</h3>
      <ul>
        {roles.map((r) => (
          <li key={r.role}>
            {r.title}: {view.who(r.role) ?? "not chosen yet"}.
          </li>
        ))}
        {doc.estate.relatives.map((r) => (
          <li key={r.id}>
            {name(r.id)}: {RELATION[r.relation].toLowerCase()}
            {r.birthYear !== null && `, about ${s.year - r.birthYear}`}
            {r.benefits && ", gets SSI or Medicaid"}.
          </li>
        ))}
      </ul>
      <h3>What {s.two ? "we" : "I"} own, and where it goes today</h3>
      <ul className="es-owns">
        {s.things.filter((t) => t.value > 0).map((t) => (
          <li key={t.key}>
            <b>{t.label}</b>
            <span className="num">{money(t.value)}</span>
            <span>
              {t.owners.length > 1 ? "Owned together. " : s.two ? `${s.people.find((p) => p.id === t.owners[0])?.name}'s. ` : ""}
              Today: {goesWords(t, doc, name).text}.{trust && ` Wanted: ${placeOf(t, s, doc.estate).label}.`}
            </span>
          </li>
        ))}
      </ul>
      <p>
        Signed today:{" "}
        {listed(s.people.map((p) => { const d = willOf(doc.estate, p.id).document; return `${p.name}, ${d === null ? "not said" : d === "none" ? "nothing" : d === "will" ? "a will" : "a living trust"}`; }))}.
      </p>
      <PrintIt />
    </Paper>
  );
}

function PeopleSheets({ view, doc }: PlanProps) {
  const { s, design } = view;
  const all = jobs(s, doc.estate, design);
  const info = rolesFor(s, doc.estate, design);
  const from = listed(s.people.map((p) => p.name));
  if (all.length === 0)
    return (
      <section className="sec es-start">
        <p>You haven't chosen anyone yet, so there's nobody to write to.</p>
        <a className="btn" href="#/who">
          Choose who is in charge
        </a>
      </section>
    );
  return (
    <>
      {all.map((p) => (
        <Paper key={p.id} title={`${p.name}: what ${from} would like to ask you`}>
          <ul>
            {p.roles.map((r) => {
              const i = info.find((x) => x.role === r)!;
              const when: Record<string, string> = { first: `Once ${s.two ? "they have both" : "they have"} died`, next: "As the backup, if the first person can't", ill: `Money, if ${s.two ? "neither of them can manage" : "they can't manage"}`, health: `Health, if ${s.two ? "the other can't speak for them" : "they can't speak for themselves"}`, guardian: "Raising their children, if neither parent can", guardianNext: "Raising their children, if the first person can't" };
              const what: Record<string, string> = { first: design === "will" ? "Settle what they leave: pay the bills and hand everything over. Usually a year or so." : "Run their trust: pay the bills, invest it sensibly, and pay people what its terms allow.", next: design === "will" ? "The same job as the first person." : "The same job: run their trust.", ill: "Pay their bills and look after what they own.", health: "Speak to the doctors, and say what they'd want.", guardian: "Give them a home.", guardianNext: "Give them a home." };
              return (
                <li key={r}>
                  <b>{when[r] ?? i.title}.</b> {what[r]}
                </li>
              );
            })}
          </ul>
          <h3>Before you say yes</h3>
          <ul>
            <li>Could you find the time, perhaps a few hours a month for a year or more?</li>
            {p.roles.some((r) => r === "first" || r === "next" || r === "ill") && <li>Would you keep careful records, and keep their money apart from yours?</li>}
            {p.roles.some((r) => r === "health") && <li>Could you speak up for what they'd want, even if you'd choose differently?</li>}
            <li>Could you work with the others they've named?</li>
          </ul>
          <p>
            <b>You can say no.</b> Saying it now is far better than stepping away later. You can be paid for your time, and you can hire help.
          </p>
        </Paper>
      ))}
      <PrintIt />
    </>
  );
}

function Letter({ view, update, doc }: PlanProps) {
  const { s, plan, who, trust, design, terms } = view;
  const stage = terms.find((t) => t.id === "ages");
  const first = who("first");
  return (
    <Paper title={`To ${heirWords(s)}`}>
      <p>
        If you're reading this, we can't tell you ourselves. {first ? `Start by calling ${first}.` : ""} Our attorney has the signed papers.
      </p>
      {trust && (
        <p>
          <b>Why we did it this way.</b> {s.place ? `${cap(s.place.called)} means more to us than what it's worth, so we made sure it can stay with you. ` : ""}
          {design === "long" ? "It's held in trust for you. That isn't about whether we trust you. It's so that a divorce, a lawsuit or one bad year can't undo it." : `You'll own it ${termOf(stage!, doc.estate).label.toLowerCase()}. That isn't about whether we trust you. It's so that one bad year can't undo it all.`}
        </p>
      )}
      <label className="field__label no-print" htmlFor="es-letter">
        Your own words
      </label>
      <textarea id="es-letter" className="text-input es-letter" rows={9} value={plan.letter} placeholder="What you hope they'll do with it. What you'd want them to know. This is the part they'll keep." onChange={(e) => setPlan(update, { letter: e.target.value })} />
      <p className="es-letter__print">{plan.letter}</p>
      <p>{listed(s.people.map((p) => p.name))}</p>
      <PrintIt />
    </Paper>
  );
}

function Keep({ view, update, today, at }: PlanProps & { at: string | null }) {
  const { plan } = view;
  const change = CHANGES.find((c) => c.id === at);
  const pad = (n: number) => String(n).padStart(2, "0");
  const last = plan.reviewed ? new Date(`${plan.reviewed}T12:00`) : null;
  const next = last ? new Date(last.getFullYear() + 1, last.getMonth(), last.getDate()) : null;
  const due = next !== null && next <= today;
  const isToday = last !== null && last.toDateString() === today.toDateString();
  return (
    <>
      <section className="sec" aria-label="Has something changed?">
        <h2 className="sec__title">Has something changed?</h2>
        <div className="es-chips">
          {CHANGES.map((c) => (
            <a key={c.id} className="es-chip" data-checked={c.id === at} aria-current={c.id === at ? "true" : undefined} href={`#/real/keep/${c.id}`}>
              {c.label}
            </a>
          ))}
        </div>
        {change && (
          <div className="es-callout" aria-live="polite">
            <ul className="es-bullets">
              {change.does.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <a className="link" href={change.at}>
              Go to what it affects
            </a>
          </div>
        )}
      </section>
      <section className="sec es-start" aria-label="Your yearly look">
        <h2 className="sec__title">{next === null ? "Look it over once a year" : due ? "It's time to look it over" : `Look again around ${dateLong(next)}`}</h2>
        <p>Ten minutes. Are the people still right? Do the forms still match? Is anything new outside the trust? Does it still sound like you?</p>
        {last && <p className="es-note">Last looked over: {dateLong(last)}.</p>}
        {!isToday && (
          <button type="button" className="btn" onClick={() => setPlan(update, { reviewed: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}` }, "Marked as looked over today")}>
            We've looked it over today
          </button>
        )}
      </section>
    </>
  );
}

/** From a plan to something signed: what to do, and every page to hand over. */
export function Real(props: PlanProps & { at: string | null; sub: string | null }) {
  const { view, at, sub } = props;
  if (view.blocked) return <NotYet title="Make it real" view={view} />;
  const tab = TABS.find((t) => t.id === at)?.id ?? "todo";
  return (
    <div className="stack">
      <div className="no-print">
        <Head title="Make it real">{view.trust ? "A trust is signed once, then filled. Both halves matter." : "Sign, then bring every form up to date."}</Head>
      </div>
      <nav className="page-tabs no-print" aria-label="Make it real">
        {TABS.map((t) => (
          <a key={t.id} className="page-tab" href={`#/real/${t.id}`} aria-current={t.id === tab ? "page" : undefined}>
            {t.label}
          </a>
        ))}
      </nav>
      {tab === "todo" && <Todos {...props} />}
      {tab === "plan" && <PlainWords {...props} />}
      {tab === "brief" && <Brief {...props} />}
      {tab === "people" && <PeopleSheets {...props} />}
      {tab === "letter" && <Letter {...props} />}
      {tab === "keep" && <Keep {...props} at={sub} />}
    </div>
  );
}
