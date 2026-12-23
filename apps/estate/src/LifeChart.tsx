import type { Outcome, Year } from "@kumiren/engine/estateLife";
import { axisMoney } from "@kumiren/engine/format";
import { useEffect, useRef, useState } from "react";

const LAYERS: { id: keyof Year; label: (left: string | null) => string }[] = [
  { id: "property", label: (left) => (left ? "Homes and property" : "Home and property") },
  { id: "own", label: (left) => (left ? `Savings: yours, then ${left}'s` : "Your savings") },
  { id: "locked", label: () => "Locked for the family" },
  { id: "place", label: () => "The place you keep" },
  { id: "trust", label: () => "In trust for them" },
  { id: "hands", label: () => "In their own hands" },
];
const H = 250;
const M = { top: 50, right: 14, bottom: 38, left: 52 };

/** Who holds the money, year by year: one band each, stepping where someone dies. */
export function LifeChart({ out, names, marker }: { out: Outcome; names: { first: string; left: string | null }; marker: { name: string; age: number } | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { years, life } = out;
  const total = (y: Year) => LAYERS.reduce((a, l) => a + y[l.id], 0);
  const most = Math.max(...years.map(total), 1);
  const pow = 10 ** Math.floor(Math.log10(most / 4));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((f) => f * 4 >= most)!;
  const top = Math.ceil(most / step) * step;
  const x = (y: number) => Math.round((M.left + (y / (years.length - 1)) * (width - M.left - M.right)) * 10) / 10;
  const y = (v: number) => Math.round((H - M.bottom - (v / top) * (H - M.top - M.bottom)) * 10) / 10;
  const steps = new Set([life.y1, life.y2]);
  const edge = (vs: number[]) => vs.flatMap((v, i) => (i > 0 && steps.has(i) ? [`${x(i)} ${y(vs[i - 1])}`, `${x(i)} ${y(v)}`] : [`${x(i)} ${y(v)}`]));
  let base = years.map(() => 0);
  const bands = LAYERS.map((l) => {
    const upper = years.map((yr, i) => base[i] + yr[l.id]);
    const d = `M${edge(upper).join("L")}L${edge(base).reverse().join("L")}Z`;
    base = upper;
    return { ...l, d, shown: years.some((yr) => yr[l.id] > 1) };
  }).filter((b) => b.shown);
  const every = width < 480 ? 20 : 10;
  const ticks = years.flatMap((_, i) => (i % every === 0 ? [i] : []));
  // A very long name would run off the chart; the first part says who.
  const short = (n: string) => (n.length > 14 ? n.split(" ")[0] : n);
  const deaths = names.left === null || life.y1 === life.y2 ? [{ at: life.y2, says: names.left === null ? "You die" : "You both die" }] : [{ at: life.y1, says: `${short(names.first)} dies` }, { at: life.y2, says: `${short(names.left)} dies` }];
  return (
    <div ref={wrap}>
      <svg className="es-life" width={width} height={H} role="img" aria-label={`Who holds the money over ${years.length - 1} years.${out.ranOut !== null ? ` Savings run out in ${out.ranOut} years.` : ""}`}>
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}>
            <line className="es-life__grid" x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} />
            <text x={M.left - 8} y={y(v) + 4} textAnchor="end">
              {axisMoney(v)}
            </text>
          </g>
        ))}
        {bands.map((b) => (
          <path key={b.id} className={`es-life__${b.id}`} d={b.d} />
        ))}
        {deaths.map((d, i) => {
          const before = i === 0 && deaths.length > 1 && x(d.at) > M.left + 90;
          return (
            <g key={d.says}>
              <line className="es-life__death" x1={x(d.at)} x2={x(d.at)} y1={i === 0 && !before && deaths.length > 1 ? 24 : 12} y2={H - M.bottom} />
              <text className="es-life__says" x={x(d.at) + (before ? -5 : 5)} y={i === 0 && !before && deaths.length > 1 ? 32 : 16} textAnchor={before ? "end" : "start"}>
                {d.says}
              </text>
            </g>
          );
        })}
        {out.ranOut !== null && (
          <g>
            <line className="es-life__out" x1={x(out.ranOut)} x2={x(out.ranOut)} y1={42} y2={H - M.bottom} />
            <text className="es-life__says es-life__says--out" x={x(out.ranOut) + (x(out.ranOut) > width - 150 ? -5 : 5)} y={46} textAnchor={x(out.ranOut) > width - 150 ? "end" : "start"}>
              Savings run out
            </text>
          </g>
        )}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - M.bottom + 16} textAnchor={t === years.length - 1 ? "end" : "middle"}>
            {t === 0 ? "Now" : `${t} yr`}
          </text>
        ))}
        {marker && ticks.slice(1).map((t) => (
          <text key={t} x={x(t)} y={H - M.bottom + 31} textAnchor={t === years.length - 1 ? "end" : "middle"}>
            {marker.age + t}
          </text>
        ))}
      </svg>
      <ul className="es-key">
        {bands.map((b) => (
          <li key={b.id} className={`es-key__${b.id}`}>
            {b.label(names.left)}
          </li>
        ))}
        {marker && <li className="es-key__age">Lower row: {marker.name}'s age</li>}
      </ul>
    </div>
  );
}
