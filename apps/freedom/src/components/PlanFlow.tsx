import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { retireMonth, TIER_LABEL, type Result, type Tier } from "@kumiren/engine";
import { estimate } from "@kumiren/engine/format";
import { hasRoomToSpare } from "../narrative";
import { hasPricedGoal, type Plan } from "@kumiren/engine/plan";
import "./PlanFlow.css";

/**
 * Where the money for freedom comes from and what it pays for, as one Sankey in today's
 * dollars at the freedom date (present values, so every band is comparable):
 * sources → kinds of spending → each goal and built-in cost. Money is poured in the order
 * the plan protects things (built-in costs, needs, then the household's own cut order backwards), so a shortfall
 * shows up exactly where it would bite.
 */

type SourceId = "income" | "assets" | "saved" | "future" | "growth" | "shortfall";
type UseId = Tier | "legacy" | "cushion";

interface FlowNode {
  id: string;
  label: string;
  value: number;
  col: 0 | 1 | 2;
  kind: SourceId | UseId;
  /** Share of this node the plan pays for (uses only): how much of its bar is solid. */
  funded?: number;
  /** Whether the plan pays for it, in the words every page uses (`Result.onPlan`). The share itself is said once, by the tier bar. */
  state?: string;
}

interface FlowLink {
  source: string;
  target: string;
  value: number;
  kind: SourceId | UseId;
}

const SOURCE_LABEL: Record<SourceId, string> = {
  income: "Income",
  assets: "Rent, distributions and sales",
  saved: "Saved so far",
  future: "Saving until freedom",
  growth: "Investment growth",
  shortfall: "Not yet funded",
};

const USE_LABEL: Record<UseId, string> = { ...TIER_LABEL, legacy: "Set aside to leave", cushion: "Room to spare" };
/** Most protected first: built-in costs and needs, then the household's cut order backwards. */
const payOrder = (plan: Plan): UseId[] => ["base", "need", ...[...plan.cutOrder].reverse(), "cushion"];
const stateOf = (funded: number): string => (funded >= 0.995 ? "funded" : funded <= 0.005 ? "not funded" : "partly funded");

/** What the income band is made of, named from the plan: pay (only if someone still works past freedom), Social Security, anything else. */
export function incomeBandLabel(plan: Plan, freedom: number): string {
  const parts: string[] = [];
  if (plan.people.some((p) => p.workIncome > 0 && retireMonth(p) > freedom)) parts.push("Pay");
  if (plan.income.some((i) => i.kind === "social-security" && i.amount > 0)) parts.push("Social Security");
  if (plan.income.some((i) => i.kind === "other" && i.amount > 0)) parts.push("other income");
  if (parts.length === 0) return "Other income";
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return text[0].toUpperCase() + text.slice(1);
}

export function buildFlow(plan: Plan, r: Result): Flow {
  const order = payOrder(plan);
  const layer = new Map(r.onPlan.layers.map((l) => [l.layer, l.funded]));
  const planState = (u: UseId) => (u === "cushion" ? undefined : stateOf(layer.get(u === "base" || u === "need" ? "needs" : u) ?? 1));
  // One home left out of a kind the plan otherwise pays for is said of the home, not of the kind.
  const paid = new Map(r.onPlan.layers.flatMap((l) => l.items).map((i) => [i.id, i.funded]));
  const itemState = (id: string, tier: Tier) => {
    const f = tier === "want" || tier === "wish" ? (paid.get(id) ?? paid.get(plan.assets.find((a) => `loan-${a.id}` === id)?.purchaseGoal ?? "")) : undefined;
    return f === undefined ? planState(tier) : stateOf(f);
  };
  const t = r.timeline;
  const req = r.requirement;
  const scale = plan.legacy.mode === "preserve" && req.spendingPV > 0 ? req.nestEgg / req.spendingPV : 1;
  const unscaled = (n: number) => n / scale;

  // Uses: each goal and built-in cost, with tax folded in proportionally.
  // Grouped by tier in the order the plan protects them, biggest first, so bands don't cross.
  const items = r.costs
    .filter((c) => c.group === "base" || c.group === "need" || c.group === "want" || c.group === "wish")
    .sort((a, b) => order.indexOf(a.group as UseId) - order.indexOf(b.group as UseId) || b.nestEggShare - a.nestEggShare);
  const itemTotal = items.reduce((a, c) => a + Math.max(0, unscaled(c.nestEggShare)), 0);
  const tax = Math.max(0, unscaled(r.costs.find((c) => c.id === "tax")?.nestEggShare ?? 0));
  const taxFactor = itemTotal > 0 ? 1 + tax / itemTotal : 1;
  const itemValue = (c: (typeof items)[number]) => Math.max(0, unscaled(c.nestEggShare)) * taxFactor;

  const income = Math.max(0, -unscaled(r.costs.find((c) => c.id === "income")?.nestEggShare ?? 0));
  const assets = Math.max(0, -unscaled(r.costs.find((c) => c.id === "assets")?.nestEggShare ?? 0));
  const legacy = Math.max(0, req.legacyPV);

  const useValue: Record<UseId, number> = { base: 0, need: 0, want: 0, wish: 0, legacy, cushion: 0 };
  for (const c of items) useValue[c.group as Tier] += itemValue(c);

  // Sources: what's projected at freedom, split into its origins, plus income.
  const projected = Math.max(0, r.projectedAtFreedom);
  const months = Math.max(0, t.freedom - t.start);
  let saved = Math.max(0, plan.savings.balance);
  let future = Math.max(0, plan.savings.monthlyContribution * months);
  let growth = projected - saved - future;
  if (growth < 0) {
    // Goals paid before freedom ate into it: shrink the origins to what's left.
    const k = projected / Math.max(1, saved + future);
    saved *= k;
    future *= k;
    growth = 0;
  }
  const usesTotal = order.reduce((a, u) => a + useValue[u], 0);
  const have = income + assets + projected;
  const shortfall = Math.max(0, usesTotal - have);
  useValue.cushion = Math.max(0, have - usesTotal);
  const roomy = hasRoomToSpare(have, usesTotal);

  const sourceValue: Record<SourceId, number> = { income, assets, saved, future, growth, shortfall };
  const SOURCES: SourceId[] = ["income", "assets", "saved", "future", "growth", "shortfall"];

  // Pour sources into uses in the order the plan protects them.
  const links: FlowLink[] = [];
  const remaining = { ...sourceValue };
  const shortTo: Record<UseId, number> = { base: 0, need: 0, want: 0, wish: 0, legacy: 0, cushion: 0 };
  let si = 0;
  for (const u of order) {
    let need = useValue[u];
    while (need > 1e-6 && si < SOURCES.length) {
      const s = SOURCES[si];
      const take = Math.min(need, remaining[s]);
      if (take > 1e-6) {
        links.push({ source: `s-${s}`, target: `u-${u}`, value: take, kind: s });
        if (s === "shortfall") shortTo[u] += take;
        remaining[s] -= take;
        need -= take;
      }
      if (remaining[s] <= 1e-6) si++;
    }
  }

  const nodes: FlowNode[] = [];
  for (const s of SOURCES) if (sourceValue[s] > 1) nodes.push({ id: `s-${s}`, label: s === "income" ? incomeBandLabel(plan, t.freedom) : SOURCE_LABEL[s], value: sourceValue[s], col: 0, kind: s });
  for (const u of order) {
    if (useValue[u] <= 1) continue;
    // What is held beyond everything is "room to spare" only when the margin is clear; a sliver is just what is left over.
    nodes.push({ id: `u-${u}`, label: u === "cushion" && !roomy ? "Left over" : USE_LABEL[u], value: useValue[u], col: 1, kind: u, funded: 1 - shortTo[u] / useValue[u], state: planState(u) });
  }
  for (const c of items) {
    const v = itemValue(c);
    if (v <= 1) continue;
    const tier = c.group as Tier;
    nodes.push({ id: `i-${c.id}`, label: c.label, value: v, col: 2, kind: tier, funded: 1 - shortTo[tier] / Math.max(1, useValue[tier]), state: itemState(c.id, tier) });
    links.push({ source: `u-${tier}`, target: `i-${c.id}`, value: v, kind: tier });
  }
  return { nodes, links, total: Math.max(usesTotal, have), shortfall, roomy, income: income + assets, projected };
}

const H = 460;
const GAP = 8;
const BAR = 14;

let measurer: CanvasRenderingContext2D | null | undefined;
/** Width of a label as drawn (the page's own font), so labels are cut only where they really don't fit. */
function textWidth(text: string, px: number, weight: number): number {
  if (measurer === undefined) measurer = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measurer) return text.length * px * 0.54;
  measurer.font = `${weight} ${px}px ${getComputedStyle(document.body).fontFamily}`;
  return measurer.measureText(text).width * 1.03;
}

/** Breaks a name at spaces into at most `maxLines` lines no wider than `room`; what still doesn't fit ends in an ellipsis. */
function wrapName(name: string, room: number, px: number, weight: number, maxLines: number): string[] {
  const words = name.split(" ");
  const lines: string[] = [];
  let i = 0;
  while (i < words.length) {
    if (lines.length === maxLines - 1) {
      lines.push(words.slice(i).join(" "));
      break;
    }
    let line = words[i++];
    while (i < words.length && textWidth(`${line} ${words[i]}`, px, weight) <= room) line += ` ${words[i++]}`;
    lines.push(line);
  }
  let tail = lines[lines.length - 1];
  if (textWidth(tail, px, weight) > room) {
    while (tail.length > 1 && textWidth(`${tail}…`, px, weight) > room) tail = tail.slice(0, -1);
    lines[lines.length - 1] = `${tail.trimEnd()}…`;
  }
  return lines;
}

interface LabelLine {
  text: string;
  /** The figure follows the text on this line. */
  value?: string;
}

/** The lines a band's label is set in: name and figure on one line when they fit, else the name over two lines or the figure beneath it. */
function labelLines(n: FlowNode & { h: number }, room: number, px: number, weight: number): LabelLine[] {
  const value = estimate(n.value);
  const vw = textWidth(value, px, 700) + 6;
  if (textWidth(n.label, px, weight) + vw <= room) return [{ text: n.label, value }];
  if (n.h < 26) return [{ text: wrapName(n.label, room - vw, px, weight, 1)[0], value }];
  const lines = wrapName(n.label, room, px, weight, n.h >= 40 ? 2 : 1).map((text): LabelLine => ({ text }));
  const last = lines[lines.length - 1];
  if (textWidth(last.text, px, weight) + vw <= room) last.value = value;
  else lines.push({ text: "", value });
  return lines;
}

interface Positioned extends FlowNode {
  x: number;
  y: number;
  h: number;
  /** The label, set to the room beside the band. */
  lines: LabelLine[];
}

/** The flow drawn on Overview: bands (nodes), what passes between them (links) and the totals. */
export interface Flow {
  nodes: FlowNode[];
  links: FlowLink[];
  total: number;
  shortfall: number;
  /** What is held clears what everything costs by enough to say "room to spare". */
  roomy: boolean;
  income: number;
  projected: number;
}

/** Narrower than this the labels can't sit beside the bands without being cut, so the same figures are listed instead. */
const CHART_MIN = 720;

export function PlanFlow({ plan, result }: { plan: Plan; result: Result }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const flow = useMemo(() => buildFlow(plan, result), [plan, result]);

  const short = (state: string) => flow.nodes.filter((n) => n.col === 1 && n.state === state).map((n) => (n.kind === "legacy" ? "what you leave" : n.label.toLowerCase()));
  const partly = short("partly funded");
  const none = short("not funded");
  const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
  const missing = [partly.length ? `part of ${and(partly)}` : "", none.length ? `all of ${and(none)}` : ""].filter(Boolean).join(", and ");
  const story =
    flow.shortfall > 1
      ? `${estimate(flow.shortfall)} isn't funded yet${missing ? `: ${missing}` : ""}.`
      : `Every goal funded${flow.roomy ? ", with room to spare" : ""}.`;
  const addsDebts = flow.nodes.some((n) => n.col === 2 && n.kind === "need" && !plan.goals.some((g) => `i-${g.id}` === n.id));
  const priced = hasPricedGoal(plan);

  return (
    <div className="pflow" ref={wrap}>
      {!priced ? (
        <p className="pflow__story">Add a priced goal to see where the money goes and whether it is enough.</p>
      ) : (
        <>
          <p className="pflow__story">{story}{addsDebts ? " Needs here include loan payments and insurance premiums, which Goals doesn't count." : ""}</p>
          {width < CHART_MIN ? <FlowList flow={flow} /> : <FlowChart flow={flow} width={width} story={story} />}
        </>
      )}
    </div>
  );
}

/** The same flow as plain lists, for narrow screens: where the money comes from, then what it pays for with each goal under its kind. */
function FlowList({ flow }: { flow: Flow }) {
  const total = Math.max(1, flow.total);
  const share = (n: FlowNode) => ({ "--share": `${Math.min(100, (n.value / total) * 100)}%`, "--funded": `${Math.max(0, n.funded ?? 1) * 100}%` }) as CSSProperties;
  const sources = flow.nodes.filter((n) => n.col === 0);
  const uses = flow.nodes.filter((n) => n.col === 1);
  const fundedText = (n: FlowNode) => (n.state === undefined ? null : <span className={`pflow-list__funded${n.state === "funded" ? "" : " is-short"}`}>{n.state}</span>);
  const row = (n: FlowNode) => (
    <div className="pflow-list__row">
      <span className="pflow-list__name">{n.label}</span>
      <b className="pflow-list__value">{estimate(n.value)}</b>
      {fundedText(n)}
      <i className="pflow-list__bar" style={share(n)} aria-hidden />
    </div>
  );
  return (
    <div className="pflow-list">
      <section aria-labelledby="pflow-from">
        <p className="pflow-list__title" id="pflow-from">
          Where the money comes from
        </p>
        <ul>
          {sources.map((n) => (
            <li key={n.id} className={`pflow-list__node pflow-list__node--${n.kind}`}>
              {row(n)}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="pflow-to">
        <p className="pflow-list__title" id="pflow-to">
          Where it goes
        </p>
        <ul>
          {uses.map((u) => {
            const items = flow.nodes.filter((n) => n.col === 2 && n.kind === u.kind);
            return (
              <li key={u.id} className={`pflow-list__node pflow-list__node--${u.kind}`}>
                {row(u)}
                {items.length > 0 && (
                  <ul className="pflow-list__items" aria-label={`${u.label}, one by one`}>
                    {items.map((n) => (
                      <li key={n.id}>
                        <span className="pflow-list__name">{n.label}</span>
                        <span className="pflow-list__value">{estimate(n.value)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <p className="pflow__focus">Values at the freedom date in today's dollars, tax included, before income pays its share. Overview counts after income, so its shares can differ.</p>
    </div>
  );
}

function FlowChart({ flow, width, story }: { flow: Flow; width: number; story: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [focus, setFocus] = useState<string | null>(null);
  // The one band that is a tab stop; arrow keys move it (roving tabindex), so the chart is a single stop in the page's tab order.
  const [active, setActive] = useState<string | null>(null);

  const layout = useMemo(() => {
    // Below ~900px the label gutters and the middle layer shrink.
    const narrow = width < 900;
    const labelL = narrow ? 170 : 210;
    const labelR = narrow ? 230 : 300;
    // The middle layer is a band with a flat stretch beside it that carries its label, so no label sits on a flowing line.
    const tier = narrow ? 144 : 150;
    const right = width - labelR - BAR;
    const xs = [labelL, Math.round(labelL + BAR + (right - labelL - BAR - tier) / 2), right];
    const cols = [0, 1, 2].map((c) => flow.nodes.filter((n) => n.col === c));
    const maxCount = Math.max(...cols.map((c) => c.length));
    const k = (H - (maxCount - 1) * GAP) / Math.max(1, flow.total);
    const pos: Record<string, Positioned> = {};
    for (const col of cols) {
      const used = col.reduce((a, n) => a + n.value * k, 0) + (col.length - 1) * GAP;
      let y = (H - used) / 2;
      for (const n of col) {
        const h = Math.max(2, n.value * k);
        const room = n.col === 0 ? labelL - 10 : n.col === 1 ? tier - BAR - 12 : labelR - 8;
        pos[n.id] = { ...n, x: xs[n.col], y, h, lines: labelLines({ ...n, h }, room, n.col === 1 ? 13.5 : 12.5, n.col === 1 ? 700 : 400) };
        y += h + GAP;
      }
    }
    // Stack links within each node, in node order, so bands never cross inside a node.
    const outOff: Record<string, number> = {};
    const inOff: Record<string, number> = {};
    const order = (id: string) => flow.nodes.findIndex((n) => n.id === id);
    const sorted = [...flow.links].sort((a, b) => order(a.source) - order(b.source) || order(a.target) - order(b.target));
    const paths = sorted.map((l) => {
      const s = pos[l.source];
      const tg = pos[l.target];
      const h = l.value * k;
      const y0 = s.y + (outOff[l.source] ?? 0);
      const y1 = tg.y + (inOff[l.target] ?? 0);
      outOff[l.source] = (outOff[l.source] ?? 0) + h;
      inOff[l.target] = (inOff[l.target] ?? 0) + h;
      const x0 = s.x + (s.col === 1 ? tier : BAR);
      const x1 = tg.x;
      const xm = (x0 + x1) / 2;
      const d = `M${x0},${y0}C${xm},${y0} ${xm},${y1} ${x1},${y1}L${x1},${y1 + h}C${xm},${y1 + h} ${xm},${y0 + h} ${x0},${y0 + h}Z`;
      return { ...l, d, h };
    });
    return { pos, paths, tier };
  }, [flow, width]);

  const related = (l: { source: string; target: string }) => focus === null || l.source === focus || l.target === focus;
  const nodeRelated = (id: string) =>
    focus === null || id === focus || layout.paths.some((p) => (p.source === focus && p.target === id) || (p.target === focus && p.source === id));
  const focused = focus ? layout.pos[focus] : null;

  const nodes = Object.values(layout.pos);
  const tabStop = nodes.some((n) => n.id === active) ? active : nodes[0]?.id;
  const goTo = (id: string | undefined) => {
    if (!id) return;
    setActive(id);
    svg.current?.querySelector<SVGGElement>(`[data-node="${CSS.escape(id)}"]`)?.focus();
  };
  /** The band a link leads to in the next column (dir 1) or came from in the previous one (dir -1). */
  const across = (n: Positioned, dir: 1 | -1) => {
    const link = layout.paths.find((p) => (dir === 1 ? p.source === n.id : p.target === n.id));
    return link ? (dir === 1 ? link.target : link.source) : undefined;
  };
  const onKeyDown = (e: KeyboardEvent<SVGGElement>, n: Positioned) => {
    const i = nodes.findIndex((x) => x.id === n.id);
    let to: string | undefined;
    switch (e.key) {
      case "ArrowDown":
        to = nodes[i + 1]?.id;
        break;
      case "ArrowUp":
        to = nodes[i - 1]?.id;
        break;
      case "ArrowRight":
        to = across(n, 1);
        break;
      case "ArrowLeft":
        to = across(n, -1);
        break;
      case "Home":
        to = nodes[0]?.id;
        break;
      case "End":
        to = nodes[nodes.length - 1]?.id;
        break;
      default:
        return;
    }
    e.preventDefault();
    goTo(to);
  };

  return (
    <>
      <svg ref={svg} width={width} height={H + 24} role="group" aria-label={`Where the money comes from and where it goes. ${story}`}>
        <defs>
          <pattern id="pflow-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--red-soft)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--red-mid)" strokeWidth="2" />
          </pattern>
        </defs>
        <g transform="translate(0,12)">
          <g aria-hidden>
            {layout.paths.map((p) => (
              <path
                key={`${p.source}-${p.target}`}
                d={p.d}
                className={`pflow__link pflow__link--${p.kind}${related(p) ? "" : " is-dim"}`}
                fill={p.kind === "shortfall" ? "url(#pflow-hatch)" : undefined}
                onMouseEnter={() => setFocus(p.target)}
                onMouseLeave={() => setFocus(null)}
              >
                <title>{`${layout.pos[p.source].label} → ${layout.pos[p.target].label}: ${estimate(p.value)}`}</title>
              </path>
            ))}
          </g>
          <g role="listbox" aria-label="Bands, from where the money comes from to where it goes. Arrow keys move between them.">
            {nodes.map((n) => {
              const unfunded = n.funded !== undefined ? 1 - n.funded : 0;
              const left = n.col === 0;
              const lx = left ? n.x - 10 : n.x + BAR + 8;
              return (
                <g
                  key={n.id}
                  data-node={n.id}
                  className={`pflow__node pflow__node--${n.kind}${nodeRelated(n.id) ? "" : " is-dim"}`}
                  tabIndex={n.id === tabStop ? 0 : -1}
                  role="option"
                  aria-selected={n.id === tabStop}
                  aria-label={`${n.label}: ${estimate(n.value)}${n.state ? `, ${n.state}` : ""}`}
                  onMouseEnter={() => setFocus(n.id)}
                  onMouseLeave={() => setFocus(null)}
                  onFocus={() => {
                    setFocus(n.id);
                    setActive(n.id);
                  }}
                  onBlur={() => setFocus(null)}
                  onKeyDown={(e) => onKeyDown(e, n)}
                >
                  <rect x={n.x} y={n.y} width={BAR} height={n.h} rx={3} className="pflow__bar" />
                  {n.col === 1 && <rect x={n.x + BAR} y={n.y} width={layout.tier - BAR} height={n.h} className={`pflow__stub pflow__stub--${n.kind}`} />}
                  {unfunded > 0.005 && <rect x={n.x} y={n.y + n.h * (1 - unfunded)} width={BAR} height={n.h * unfunded} rx={3} fill="url(#pflow-hatch)" />}
                  {(n.h >= 11 || focus === n.id) && (
                    <text
                      x={lx}
                      y={n.y + n.h / 2}
                      textAnchor={left ? "end" : "start"}
                      dominantBaseline="middle"
                      className={`pflow__label${n.col === 1 ? " pflow__label--tier" : ""}`}
                    >
                      {n.lines.map((line, i) => (
                        <tspan key={i} x={lx} dy={i === 0 ? `${-(n.lines.length - 1) * 0.6}em` : "1.2em"}>
                          <tspan className="pflow__name">{line.text}</tspan>
                          {line.value && (
                            <tspan className="pflow__value" dx={line.text ? 6 : 0}>
                              {line.value}
                            </tspan>
                          )}
                        </tspan>
                      ))}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <div className="pflow__foot">
        <ul className="pflow__key">
          <li>
            <i className="pflow__swatch pflow__swatch--income" /> Income
          </li>
          <li>
            <i className="pflow__swatch pflow__swatch--saved" /> Your savings
          </li>
          <li>
            <i className="pflow__swatch pflow__swatch--growth" /> Growth
          </li>
          <li>
            <i className="pflow__swatch pflow__swatch--shortfall" /> Not yet funded
          </li>
        </ul>
        <p className="pflow__focus">
          {focused
            ? `${focused.label}: ${estimate(focused.value)}${focused.state ? ` · ${focused.state}` : ""}`
            : "Values at the freedom date in today's dollars, tax included, before income pays its share. Overview counts after income, so its shares can differ. Point at any band, or Tab in and use the arrow keys."}
        </p>
      </div>
    </>
  );
}
