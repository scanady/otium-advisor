import { useEffect, useMemo, useRef, useState } from "react";
import { TIER_LABEL, type Result, type Tier } from "../engine";
import { money, percent } from "../format";
import type { Plan } from "../plan";
import "./PlanFlow.css";

/**
 * Where the money for freedom comes from and what it pays for, as one Sankey in today's
 * dollars at the freedom date (present values, so every band is comparable):
 * sources → kinds of spending → each goal and built-in cost. Money is poured in the order
 * the plan protects things (built-in costs, needs, wants, wishes, legacy), so a shortfall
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
  /** Share of this node the plan pays for (uses only). */
  funded?: number;
}

interface FlowLink {
  source: string;
  target: string;
  value: number;
  kind: SourceId | UseId;
}

const SOURCE_LABEL: Record<SourceId, string> = {
  income: "Social Security & income",
  assets: "Rent, distributions and sales",
  saved: "Saved so far",
  future: "Saving until freedom",
  growth: "Investment growth",
  shortfall: "Not yet funded",
};

const USE_LABEL: Record<UseId, string> = { ...TIER_LABEL, legacy: "Set aside to leave", cushion: "Room to spare" };
const USE_ORDER: UseId[] = ["base", "need", "want", "wish", "legacy", "cushion"];

export function buildFlow(plan: Plan, r: Result) {
  const t = r.timeline;
  const req = r.requirement;
  const scale = plan.legacy.mode === "preserve" && req.spendingPV > 0 ? req.nestEgg / req.spendingPV : 1;
  const unscaled = (n: number) => n / scale;

  // Uses: each goal and built-in cost, with tax folded in proportionally.
  // Grouped by tier in the order the plan protects them, biggest first, so bands don't cross.
  const items = r.costs
    .filter((c) => c.group === "base" || c.group === "need" || c.group === "want" || c.group === "wish")
    .sort((a, b) => USE_ORDER.indexOf(a.group as UseId) - USE_ORDER.indexOf(b.group as UseId) || b.nestEggShare - a.nestEggShare);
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
  const usesTotal = USE_ORDER.reduce((a, u) => a + useValue[u], 0);
  const have = income + assets + projected;
  const shortfall = Math.max(0, usesTotal - have);
  useValue.cushion = Math.max(0, have - usesTotal);

  const sourceValue: Record<SourceId, number> = { income, assets, saved, future, growth, shortfall };
  const SOURCES: SourceId[] = ["income", "assets", "saved", "future", "growth", "shortfall"];

  // Pour sources into uses in the order the plan protects them.
  const links: FlowLink[] = [];
  const remaining = { ...sourceValue };
  const shortTo: Record<UseId, number> = { base: 0, need: 0, want: 0, wish: 0, legacy: 0, cushion: 0 };
  let si = 0;
  for (const u of USE_ORDER) {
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
  for (const s of SOURCES) if (sourceValue[s] > 1) nodes.push({ id: `s-${s}`, label: SOURCE_LABEL[s], value: sourceValue[s], col: 0, kind: s });
  for (const u of USE_ORDER) {
    if (useValue[u] <= 1) continue;
    nodes.push({ id: `u-${u}`, label: USE_LABEL[u], value: useValue[u], col: 1, kind: u, funded: 1 - shortTo[u] / useValue[u] });
  }
  for (const c of items) {
    const v = itemValue(c);
    if (v <= 1) continue;
    const tier = c.group as Tier;
    nodes.push({ id: `i-${c.id}`, label: c.label, value: v, col: 2, kind: tier, funded: 1 - shortTo[tier] / Math.max(1, useValue[tier]) });
    links.push({ source: `u-${tier}`, target: `i-${c.id}`, value: v, kind: tier });
  }
  return { nodes, links, total: Math.max(usesTotal, have), shortfall, income: income + assets, projected };
}

const H = 460;
const GAP = 8;
const BAR = 14;

interface Positioned extends FlowNode {
  x: number;
  y: number;
  h: number;
}

export function PlanFlow({ plan, result }: { plan: Plan; result: Result }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(640, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const flow = useMemo(() => buildFlow(plan, result), [plan, result]);

  const layout = useMemo(() => {
    // Below ~900px the label gutters shrink and the middle layer's labels stack, so nothing runs under a band or another label.
    const narrow = width < 900;
    const labelL = narrow ? 190 : 220;
    // Room for a 24-character name and a figure with cents ($2,226,163.58).
    const labelR = narrow ? 250 : 310;
    const xs = [labelL, Math.round(labelL + (width - labelL - labelR) * (narrow ? 0.3 : 0.42)), width - labelR - BAR];
    const cols = [0, 1, 2].map((c) => flow.nodes.filter((n) => n.col === c));
    const maxCount = Math.max(...cols.map((c) => c.length));
    const k = (H - (maxCount - 1) * GAP) / Math.max(1, flow.total);
    const pos: Record<string, Positioned> = {};
    for (const col of cols) {
      const used = col.reduce((a, n) => a + n.value * k, 0) + (col.length - 1) * GAP;
      let y = (H - used) / 2;
      for (const n of col) {
        const h = Math.max(2, n.value * k);
        pos[n.id] = { ...n, x: xs[n.col], y, h };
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
      const x0 = s.x + BAR;
      const x1 = tg.x;
      const xm = (x0 + x1) / 2;
      const d = `M${x0},${y0}C${xm},${y0} ${xm},${y1} ${x1},${y1}L${x1},${y1 + h}C${xm},${y1 + h} ${xm},${y0 + h} ${x0},${y0 + h}Z`;
      return { ...l, d, h };
    });
    return { pos, paths };
  }, [flow, width]);

  const related = (l: { source: string; target: string }) => focus === null || l.source === focus || l.target === focus;
  const nodeRelated = (id: string) =>
    focus === null || id === focus || layout.paths.some((p) => (p.source === focus && p.target === id) || (p.target === focus && p.source === id));
  const focused = focus ? layout.pos[focus] : null;

  const story =
    flow.shortfall > 1
      ? `${money(flow.shortfall)} isn't funded yet. Poured in the order the plan protects things, it falls on ${
          flow.nodes
            .filter((n) => n.col === 1 && (n.funded ?? 1) < 0.995)
            .map((n) => n.label.toLowerCase())
            .join(", ") || "the last layers"
        }.`
      : "Everything funded, with room to spare.";

  return (
    <div className="pflow" ref={wrap}>
      <p className="pflow__story">{story}</p>
      <svg width={width} height={H + 24} role="img" aria-label={`Where the money comes from and what it pays for. ${story}`}>
        <defs>
          <pattern id="pflow-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#fde3e4" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#e5787c" strokeWidth="2" />
          </pattern>
        </defs>
        <g transform="translate(0,12)">
          {layout.paths.map((p) => (
            <path
              key={`${p.source}-${p.target}`}
              d={p.d}
              className={`pflow__link pflow__link--${p.kind}${related(p) ? "" : " is-dim"}`}
              fill={p.kind === "shortfall" ? "url(#pflow-hatch)" : undefined}
              onMouseEnter={() => setFocus(p.target)}
              onMouseLeave={() => setFocus(null)}
            >
              <title>{`${layout.pos[p.source].label} → ${layout.pos[p.target].label}: ${money(p.value)}`}</title>
            </path>
          ))}
          {Object.values(layout.pos).map((n) => {
            const unfunded = n.funded !== undefined ? 1 - n.funded : 0;
            const labelLeft = n.col === 0;
            const narrow = width < 900;
            const stacked = narrow && n.col !== 2 && n.h >= 30;
            const lx = labelLeft ? n.x - 10 : n.x + BAR + 8;
            const limit = narrow ? 18 : 24;
            const name = n.col === 2 && n.label.length > limit ? `${n.label.slice(0, limit - 2).trimEnd()}…` : n.label;
            const showValue = !(narrow && n.col === 1 && !stacked);
            return (
              <g
                key={n.id}
                className={`pflow__node pflow__node--${n.kind}${nodeRelated(n.id) ? "" : " is-dim"}`}
                tabIndex={0}
                role="button"
                aria-label={`${n.label}: ${money(n.value)}${n.funded !== undefined ? `, ${percent(n.funded)} funded` : ""}`}
                onMouseEnter={() => setFocus(n.id)}
                onMouseLeave={() => setFocus(null)}
                onFocus={() => setFocus(n.id)}
                onBlur={() => setFocus(null)}
              >
                <rect x={n.x} y={n.y} width={BAR} height={n.h} rx={3} className="pflow__bar" />
                {unfunded > 0.005 && <rect x={n.x} y={n.y + n.h * (1 - unfunded)} width={BAR} height={n.h * unfunded} rx={3} fill="url(#pflow-hatch)" />}
                {(n.h >= 11 || focus === n.id) && (
                  <text
                    x={lx}
                    y={n.y + n.h / 2}
                    textAnchor={labelLeft ? "end" : "start"}
                    dominantBaseline="middle"
                    className={`pflow__label${n.col === 1 ? " pflow__label--tier" : ""}`}
                  >
                    <tspan className="pflow__name" x={stacked ? lx : undefined} dy={stacked ? "-0.6em" : undefined}>
                      {name}
                    </tspan>
                    {showValue && (
                      <tspan className="pflow__value" x={stacked ? lx : undefined} dx={stacked ? undefined : 6} dy={stacked ? "1.25em" : undefined}>
                        {money(n.value)}
                      </tspan>
                    )}
                  </text>
                )}
              </g>
            );
          })}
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
        <p className="pflow__focus" aria-live="polite">
          {focused
            ? `${focused.label}: ${money(focused.value)}${focused.funded !== undefined ? ` · ${percent(Math.max(0, focused.funded))} funded` : ""}`
            : "Values at the freedom date in today's dollars, tax included. Point at any band."}
        </p>
      </div>
    </div>
  );
}

/** One hundred possible futures as dots: how often everything is funded, made countable. */
export function Futures({ lasts, needsLast }: { lasts: number; needsLast: number }) {
  const green = Math.round(Math.max(0, Math.min(1, lasts)) * 100);
  const amber = Math.max(0, Math.round(Math.max(0, Math.min(1, needsLast)) * 100) - green);
  return (
    <div className="futures">
      <div className="futures__grid" role="img" aria-label={`Of 100 possible futures: ${green} fund everything, ${amber} keep needs safe but cut wants, ${100 - green - amber} leave needs short.`}>
        {Array.from({ length: 100 }, (_, i) => (
          <i key={i} className={`futures__dot ${i < green ? "is-lasts" : i < green + amber ? "is-needs" : "is-short"}`} style={{ transitionDelay: `${i * 4}ms` }} />
        ))}
      </div>
      <ul className="futures__key">
        <li>
          <i className="futures__dot is-lasts" /> <b>{green}</b> everything funded
        </li>
        <li>
          <i className="futures__dot is-needs" /> <b>{amber}</b> needs safe, wants cut
        </li>
        <li>
          <i className="futures__dot is-short" /> <b>{100 - green - amber}</b> needs not safe
        </li>
      </ul>
    </div>
  );
}
