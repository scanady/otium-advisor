import { isSigned } from "@kumiren/engine/estateSteps";
import { Avatar } from "@kumiren/ui/Avatar";
import { DESIGN, heirWords, termOf } from "@kumiren/engine/estateAdvice";
import { placeOf } from "@kumiren/engine/rules/placing";
import { live, livesTo, usualLife } from "@kumiren/engine/estateLife";
import { estimate } from "@kumiren/engine/format";
import { useMemo, type ReactNode } from "react";
import { Head, NextPage, NotYet, TabName } from "./parts";
import { cap, type PlanProps } from "./view";

type Moment = "now" | "ill" | "one" | "gone" | "later";
const LATER = 25;
const SHORT: Record<Moment, string> = { now: "Signed", ill: "Illness", one: "One dies", gone: "Both die", later: "Later" };

interface Box {
  title: string;
  face?: { letter: string; tone: number };
  amount?: number;
  text: string;
  at?: string;
  outside?: boolean;
}

function BoxView({ title, face, amount, text, at, outside }: Box) {
  const inner: ReactNode = (
    <>
      {face && (
        <Avatar index={face.tone % 5} name={face.letter} size={36} />
      )}
      <b>{title}</b>
      {amount !== undefined && <span className="es-box__amount num">{estimate(amount)}</span>}
      <span>{text}</span>
    </>
  );
  const look = `es-box${outside ? " es-box--outside" : ""}`;
  return at ? (
    <a className={look} href={at}>
      {inner}
    </a>
  ) : (
    <div className={look}>{inner}</div>
  );
}

/** The plan as a picture, at five moments: who is in charge, who benefits, what is protected. */
export function Works(props: PlanProps & { at: string | null }) {
  const { view, doc } = props;
  const { s, design, trust, terms, who, advice } = view;
  const today = useMemo(() => live(s, doc.estate, design, { ...usualLife(s), y1: 0, y2: 0 }), [s, doc.estate, design]);
  const long = useMemo(() => live(s, doc.estate, design, usualLife(s)), [s, doc.estate, design]);
  if (view.blocked) return <NotYet title="How it works" holds="Who is in charge, who benefits and what is protected, from today to long after you've gone." view={view} />;

  const letter = (n: string) => (Array.from(n)[0] ?? "?").toUpperCase();
  const you = s.people.map((p, i) => ({ ...p, face: { letter: letter(p.name), tone: i } }));
  const heirFace = (i: number, n: string) => ({ letter: letter(n), tone: i + 2 });
  const [one, two] = you;
  const life = usualLife(s);
  const gone = you.find((p) => p.id === life.first)!;
  const left = you.find((p) => p.id !== life.first);
  const place = (key: string) => placeOf([...s.things, ...s.planned].find((t) => t.key === key)!, s, doc.estate).place;
  const sum = (test: (t: (typeof s.things)[number]) => boolean) => s.things.filter(test).reduce((a, t) => a + t.value, 0);
  const inside = trust ? sum((t) => place(t.key) === "in") : 0;
  const term = (id: string) => { const t = terms.find((x) => x.id === id); return t ? termOf(t, doc.estate).value : null; };
  const first = who("first");
  const runner: Box = { title: first ? cap(first) : "Not chosen yet", face: first ? { letter: letter(cap(first)), tone: 4 } : undefined, text: "", at: "#/who" };
  const open = term("extra") === "alone";
  const locks = trust && s.two && term("first") === "income";
  // Something they only plan to buy isn't in a picture of today.
  const kept = s.place !== null && trust && today.place > 0 && place(s.place.key) === "in";
  const heirs = heirWords(s);
  const court = sum((t) => t.sort !== "retirement" && t.sort !== "policy" && t.route.by !== "form");
  const outside: Box[] = [
    { title: "Retirement accounts", amount: sum((t) => t.sort === "retirement" && place(t.key) !== "in"), text: "Go by their own forms", at: "#/in", outside: true },
    { title: "Life insurance", amount: sum((t) => t.sort === "policy"), text: trust && s.things.some((t) => t.sort === "policy" && place(t.key) === "form") ? "Paid at a death, into the trust" : "Paid at a death, to whoever its form names", at: "#/in", outside: true },
    { title: trust ? "Everything else outside" : "Everything else", amount: sum((t) => t.sort !== "retirement" && t.sort !== "policy" && (!trust || place(t.key) !== "in")), text: s.two ? "What you own together passes to the other" : "Goes through court, by your will", at: "#/in", outside: true },
  ].filter((b) => b.amount > 0);

  const y = today.years[LATER];
  const each = (i: number, held: number) => held * s.heirs[i].share;
  const aged = (i: number, more: number) => (s.heirs[i].age === null ? "" : `${s.heirs[i].age! + more}`);
  const ages = (term("ages") ?? "").split(",").map(Number);
  const heirBox = (i: number, later: boolean): Box => {
    const h = s.heirs[i];
    const amount = later ? each(i, y.trust + y.hands) : (today.gets[i]?.amount ?? 0);
    const face = heirFace(i, h.name);
    if (h.charity) return { title: h.name, face, amount: today.gets[i]?.amount ?? 0, text: "A gift, all at once, and free of tax" };
    if (h.benefits) return { title: `${h.name}'s trust`, face, amount, text: "A special needs trust, so benefits carry on", at: "#/terms" };
    if (design === "long") return { title: `${h.name}'s trust`, face, amount, text: later ? `${aged(i, LATER) ? `${h.name} is ${aged(i, LATER)}. ` : ""}Still helping${open ? "" : ", still protected"}` : term("pay") === "none" ? "Paid when they ask" : `Pays about ${estimate(amount * (Number(term("pay")) / 100))} a year`, at: "#/terms" };
    if (design === "stage") {
      const age = h.age === null ? null : h.age + (later ? LATER : 0);
      const due = age === null ? ages.length : ages.filter((a) => age >= a).length;
      return { title: due === ages.length ? h.name : `${h.name}'s trust`, face, amount, text: age === null ? `Counted as theirs outright, until you add ${h.name}'s birth year` : due === ages.length ? `${age}, and it's all in their own name` : due > 0 ? `${due === 1 ? "A third" : "Two thirds"} is theirs now, at ${age}` : `All still in trust: ${h.name} is ${age}`, at: "#/terms" };
    }
    return { title: h.name, face, amount, text: later ? "If about 4% a year was spent" : `Theirs outright${aged(i, 0) ? `, at ${aged(i, 0)}` : ""}` };
  };
  const heirBoxes = (later: boolean): Box[] => {
    const all = s.heirs.length <= 4 ? s.heirs.map((_, i) => heirBox(i, later)) : [{ title: `${s.heirs.length} people`, amount: later ? y.trust + y.hands : today.passed, text: design === "long" ? "A trust for each" : "Their shares", at: "#/matters" }];
    if (s.place && kept) all.unshift({ title: s.place.label, amount: later ? y.place : s.place.value + today.fund, text: later ? (today.fundYears >= LATER || today.fund === 0 ? "Still in the family, under your rules" : `The money to run it lasted ${today.fundYears} years`) : today.fund > 0 ? "Held together, with money to run it" : "Held together, under your rules", at: "#/terms" });
    return all;
  };

  const scene: Record<Moment, { top: Box[]; core: Box; low: Box[]; says: string }> = {
    now: {
      top: you.map((p) => ({ title: p.name, face: p.face, text: trust ? "Made it, runs it, uses it" : "Owns what's in their name" })),
      core: trust ? { title: "Your living trust", amount: inside, text: "Change it or cancel it any time. Taxed as yours, as now", at: "#/in" } : { title: s.two ? "Two wills" : "A will", text: "Does nothing while you're alive", at: "#/terms" },
      low: outside,
      says: trust ? "Daily life doesn't change. It saves no tax, and your own creditors can still reach it. It's ready for what comes later." : "Nothing changes today, and nothing helps today either.",
    },
    ill: {
      top: s.two ? [{ title: gone.name, face: gone.face, text: "Can't manage" }, { title: left!.name, face: left!.face, text: trust ? "Carries on alone, the same day" : "Needs a power of attorney, bank by bank" }] : [{ title: one.name, face: one.face, text: "Can't manage, and is looked after" }],
      core: trust ? { title: "Your living trust", amount: inside, text: `${s.two ? `If ${left!.name} can't either, ` : ""}${who("ill") ?? "someone you still have to choose"} ${s.two ? "steps in" : "takes over"}, with no court`, at: "#/who" } : { title: "The will does nothing here", text: "It only works after a death", at: "#/who" },
      low: [{ title: trust ? "Everything outside it" : "Everything you own", amount: sum((t) => t.sort !== "policy" && (!trust || place(t.key) !== "in")), text: "Needs a power of attorney, so sign those too", at: "#/who", outside: true }],
      says: trust ? "This is the likeliest reason you'd ever need it." : "Without powers of attorney, the family may have to ask a court.",
    },
    one: {
      top: left ? [{ title: left.name, face: left.face, text: trust ? "Runs both parts, and lives as before" : "Owns everything outright" }] : [],
      core: trust ? { title: locks ? "The trust divides in two" : "The trust passes to whoever is left", text: locks ? `${gone.name}'s wishes can't be changed now` : "Free to change all of it", at: "#/terms" } : { title: `${gone.name}'s will is finished`, text: `${left?.name}'s will now decides everything, and can change`, at: "#/terms" },
      low: !left ? [] : locks ? [
        { title: `${left.name}'s own`, amount: today.free, text: "To use, change or leave to anyone", at: "#/in" },
        { title: "The locked part", amount: today.locked, text: `${s.married ? "A marital trust: the" : "The"} income is ${left.name}'s, and the rest must reach ${heirs}`, at: "#/terms" },
      ] : [{ title: `${left.name}'s own`, amount: today.free, text: `All of it. ${cap(heirs)} ${s.heirs.length > 1 ? "depend" : "depends"} on a will that can still change` }],
      says: !left ? "" : locks ? (s.place && kept && today.placeSafe < 0.995 ? `Only ${gone.name}'s share can lock, and it doesn't cover all of ${s.place.called}. ${estimate(s.place.value * (1 - today.placeSafe))} of it stays ${left.name}'s.` : `If ${left.name} marries again, the locked part still goes to ${heirs}.`) : `Simple for ${left.name}. Nothing makes sure ${heirs} ${s.heirs.length > 1 ? "get" : "gets"} anything.`,
    },
    gone: {
      top: [{ ...runner, text: trust ? "Runs it from the first day, with no court" : "Settles everything. Usually a year or so" }],
      core: trust ? { title: design === "long" ? "Permanent now: nobody can cancel it" : "Permanent until everyone is old enough", text: design === "long" ? open ? "But they can take it at any time, so others may reach it" : "Much harder for a divorce or a lawsuit to reach" : "Pays for school, health and a home meanwhile", at: "#/terms" } : { title: s.elsewhere.length ? "Two courts, then it's over" : "Court, then it's over", text: `${estimate(court)} goes through court first`, at: "#/in" },
      low: heirBoxes(false),
      says: trust ? (design === "long" ? "One set of rules: yours." : "Nobody is handed everything before they're ready.") : "They own it outright, whatever their age.",
    },
    later: {
      top: [{ ...runner, text: trust && (design === "long" || kept || today.years[LATER].trust > 1) ? `Still in charge, or replaced by ${who("next") ?? "a backup you still have to choose"}` : "Finished long ago" }],
      core: trust ? { title: design === "long" ? "Still running" : y.trust > 1 ? "Still holding a share" : "Finished", text: design === "long" ? "Under the same rules, with whoever is in charge by then" : y.trust > 1 ? "For whoever isn't old enough yet, or needs it for life" : kept ? `Only ${s.place!.called} stays in trust` : "Everyone owns their share", at: "#/terms" } : { title: "Nothing left to protect it", text: "It belongs to them, their marriages and their creditors" },
      low: heirBoxes(true),
      says: design === "long" ? open ? "Still working, but no more protected than their own money." : "Still working, and still protected." : trust ? (y.trust > 1 ? "It lasts for as long as someone needs it." : "The trust did its job.") : s.place && s.heirs.length > 1 ? `Any one of them could have asked a court to sell ${s.place.called} by now.` : "What they have now is up to them.",
    },
  };
  const LABEL: Record<Moment, string> = { now: isSigned(s, doc.estate, design) ? "Today" : "Once it's signed", ill: s.two ? "One of you is ill" : "You're ill", one: "One of you has died", gone: s.two ? "You've both died" : "You've died", later: `${LATER} years after that` };
  const moments = (Object.keys(LABEL) as Moment[]).filter((m) => m !== "one" || two);
  const at = moments.find((m) => m === props.at) ?? "now";
  const now = scene[at];
  // One amount, two moments: the same share at the end of long lives, the one Our advice compares.
  const paid = s.heirs.filter((h) => !h.charity && !h.benefits);
  const ofEach = (r: typeof today) => r.gets.filter((g) => paid.some((h) => h.id === g.id)).reduce((a, g) => a + g.amount, 0) / Math.max(1, paid.length);
  const later = at === "gone" && paid.length > 0 && Math.abs(ofEach(long) - ofEach(today)) > ofEach(today) * 0.2 ? ofEach(long) : null;
  const died = s.two ? "you both died" : "you died";
  const WHEN: Record<Moment, string> = { now: "Today's amounts", ill: "Today's amounts", one: `If ${gone.name} died today`, gone: `If ${died} today, after income tax`, later: `${LATER} years on, if ${died} today, after income tax` };
  return (
    <div className="stack">
      <Head title="How it works">{trust && !isSigned(s, doc.estate, design) ? "This is the plan. None of it exists until it's signed. " : ""}Move through time to see who is in charge, who benefits and what is protected.</Head>
      <nav className="page-tabs page-tabs--short" aria-label="When">
        {moments.map((m) => (
          <a key={m} className="page-tab" href={`#/plan/${m}`} aria-current={m === at ? "page" : undefined}>
            <TabName label={LABEL[m]} short={m === "gone" && !two ? "You die" : m === "now" && isSigned(s, doc.estate, design) ? "Today" : SHORT[m]} />
          </a>
        ))}
      </nav>
      <section className="sec" aria-label="How it works">
        <h2 className="sec__title">{WHEN[at]}</h2>
        <div className="es-chart" aria-live="polite">
          <div className="es-tier">{now.top.map((b, i) => <BoxView key={i} {...b} />)}</div>
          <span className="es-wire" aria-hidden />
          <div className="es-core">
            <BoxView {...now.core} />
          </div>
          {now.low.length > 0 && (
            <>
              <span className="es-wire" aria-hidden />
              <div className="es-tier">{now.low.map((b, i) => <BoxView key={i} {...b} />)}</div>
            </>
          )}
        </div>
        <p>
          <b>{now.says}</b>{" "}
          {later !== null && (
            <>
              {cap(livesTo(s, life))}, it would be {later < 1 ? "nothing" : `about ${estimate(later)}`}{paid.length > 1 && later >= 1 ? " each" : ""}{long.kept && s.place && !kept ? `, plus ${s.place.called},` : ""} instead{later < ofEach(today) ? ", because you'd have lived on the rest" : ""}.{" "}
              <a className="link" href="#/advice">
                See Our advice
              </a>
              .{" "}
            </>
          )}
          {at !== "now" && s.place && s.planned.includes(s.place) ? ` ${cap(s.place.called)} isn't here because you don't own it yet. What if includes it.` : ""}
        </p>
      </section>
      <section className="sec" aria-label="The kind of plan">
          <h2 className="sec__title">{DESIGN[design].name}</h2>
          <p>{DESIGN[design].type}.</p>
          <p className="es-note">
            {advice?.design === design ? "This is what we suggested." : `You chose this over our suggestion: ${DESIGN[advice!.design].name.toLowerCase()}.`}{" "}
            <a className="link" href="#/advice">
              Compare it with the others
            </a>
          </p>
      </section>
      <NextPage {...props} from="plan" />
    </div>
  );
}
