import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { axisMoney, estimate } from "@kumiren/engine/format";
import "./BalanceChart.css";

export type Tone = "ink" | "blue" | "green" | "amber" | "grey" | "red";

export interface ChartSeries {
  id: string;
  label: string;
  /** One value per entry in `years`; null = no point. */
  values: (number | null)[];
  kind: "area" | "line" | "dashed";
  tone: Tone;
}

export interface ChartMarker {
  year: number;
  label: string;
  tone?: Tone;
}

interface Props {
  years: number[];
  series: ChartSeries[];
  /** Range of outcomes, e.g. 10th–90th percentile of simulated markets. */
  band?: { low: number[]; high: number[]; label: string };
  markers?: ChartMarker[];
  /** A single target point, e.g. the nest egg needed at freedom. */
  target?: { year: number; value: number; label: string };
  /** A point on the balance itself, e.g. what is projected at the freedom date. */
  reached?: { year: number; value: number; label: string };
  /** Age rows under the year axis. */
  ages?: { name: string; ages: number[] }[];
  /** Notes shown in the hover readout, by year. */
  notes?: Record<number, string[]>;
  /** Where the vertical axis tops out, when the page knows better than "the largest value": paths above it run off the top. */
  scaleTo?: number;
  /** How far past the paths the band may stretch the axis before it runs off the top. */
  bandRoom?: number;
  height?: number;
  ariaLabel: string;
}

const TONE: Record<Tone, string> = {
  ink: "var(--ink)",
  blue: "var(--primary)",
  green: "var(--green)",
  amber: "var(--amber)",
  grey: "var(--grey-mid)",
  red: "var(--red)",
};

const M = { top: 22, right: 18, left: 64, bottom: 30 };
const ageGutter = M.left - 14;
const readoutWidth = 244;

function niceStep(max: number, count: number): number {
  const raw = max / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const f of [1, 2, 2.5, 5, 10]) if (f * pow >= raw) return f * pow;
  return 10 * pow;
}

/** The top of the axis for a largest value: the next round step above it. */
export function axisTop(max: number): number {
  const step = niceStep(Math.max(max, 1), 4);
  return Math.ceil(Math.max(max, 1) / step) * step;
}

/** Year-indexed balance chart with a keyboard- and pointer-driven readout. */
export function BalanceChart({ years, series, band, markers = [], target, reached, ages = [], notes = {}, scaleTo, bandRoom = 1.4, height = 320, ariaLabel }: Props) {
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  const clip = useId();
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = height - M.top - M.bottom;

  const { yMax, ticks } = useMemo(() => {
    let max = scaleTo ?? target?.value ?? 0;
    if (scaleTo === undefined) {
      for (const s of series) for (const v of s.values) if (v !== null && Number.isFinite(v) && v > max) max = v;
      // The band's optimistic edge can dwarf everything; let it clip past `bandRoom` times the paths.
      const cap = max * bandRoom;
      if (band) for (const v of band.high) if (Number.isFinite(v) && v > max) max = Math.min(v, cap);
    }
    max = Math.max(max, 1);
    const step = niceStep(max, 4);
    const top = axisTop(max);
    const t: number[] = [];
    for (let v = 0; v <= top + 1e-6; v += step) t.push(v);
    return { yMax: top, ticks: t };
  }, [series, band, target, scaleTo, bandRoom]);

  const n = years.length;
  const x = (i: number) => M.left + (n <= 1 ? 0 : (i / (n - 1)) * plotW);
  const y = (v: number) => M.top + plotH - (Math.min(Math.max(Number.isNaN(v) ? 0 : v, 0), yMax) / yMax) * plotH;
  /** Where a line really is, even above the top: it is clipped there, so it leaves the chart instead of running flat along it. */
  const yLine = (v: number) => (v > yMax ? M.top + plotH - (v / yMax) * plotH : y(v));
  const indexOfYear = (year: number) => years.indexOf(year);

  const linePath = (values: (number | null)[]) => {
    let d = "";
    let pen = false;
    values.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${yLine(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const areaPath = (values: (number | null)[]) => {
    const pts = values.map((v, i) => (v === null ? null : ([x(i), y(v)] as const))).filter(Boolean) as [number, number][];
    if (!pts.length) return "";
    return `M${pts[0][0]},${y(0)}${pts.map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`).join("")}L${pts.at(-1)![0]},${y(0)}Z`;
  };
  const bandPath = band
    ? `M${band.high.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("L")}L${band.low
        .map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
        .reverse()
        .join("L")}Z`
    : "";

  const yearStep = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 64))));
  const xTicks = years.map((yr, i) => ({ yr, i })).filter(({ i }) => i % yearStep === 0);

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (n === 0) return;
    const rel = (e.clientX - rect.left) / rect.width;
    setHover(Math.min(n - 1, Math.max(0, Math.round(rel * (n - 1)))));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (n > 0 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      setHover((h) => Math.min(n - 1, Math.max(0, (h ?? 0) + (e.key === "ArrowRight" ? 1 : -1))));
    } else if (e.key === "Escape") setHover(null);
  };

  // Each label takes the first line where it doesn't overlap one already placed; near the right edge it sits left of its line.
  const markerLayout = (() => {
    const placed: { from: number; to: number; row: number }[] = [];
    return markers
      .map((mk) => ({ mk, i: indexOfYear(mk.year) }))
      .filter(({ i }) => i >= 0)
      .sort((a, b) => a.i - b.i)
      .map(({ mk, i }) => {
        const w = mk.label.length * 8;
        const flip = x(i) + 5 + w > width - M.right;
        const from = Math.max(0, flip ? x(i) - 5 - w : x(i) + 5);
        const to = from + w;
        let row = 0;
        while (placed.some((p) => p.row === row && p.from < to && from < p.to)) row++;
        placed.push({ from, to, row });
        return { mk, i, from, row };
      });
  })();

  // The target's label sits over its line, or under it where a marker's label is already there.
  const targetUnder = !!target && markerLayout.some((p) => p.from < M.left + 6 + target.label.length * 8 && Math.abs(M.top + 6 + p.row * 14 - (y(target.value) - 7)) < 14);

  const hx = hover !== null ? x(hover) : 0;
  const readoutLeft = hx + 12 + readoutWidth <= width ? hx + 12 : Math.max(0, hx - 12 - readoutWidth);

  return (
    <div className="bchart" ref={wrap} tabIndex={0} role="group" aria-label={`${ariaLabel} Use left and right arrow keys to read each year.`} onKeyDown={onKey} onBlur={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel}>
        <clipPath id={clip}>
          <rect x={M.left} y={M.top - 2} width={plotW + 2} height={Math.max(0, plotH + 4)} />
        </clipPath>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} className={v === 0 ? "bchart__base" : "bchart__grid"} />
            <text x={M.left - 10} y={y(v)} className="bchart__tick" textAnchor="end" dominantBaseline="middle">
              {axisMoney(v)}
            </text>
          </g>
        ))}
        {xTicks.map(({ yr, i }) => (
          <g key={yr}>
            <text x={x(i)} y={M.top + plotH + 18} className="bchart__tick" textAnchor="middle">
              {yr}
            </text>
          </g>
        ))}
        {band && <path d={bandPath} className="bchart__band" data-markets />}
        {series
          .filter((s) => s.kind === "area")
          .map((s) => (
            <path key={`${s.id}-a`} d={areaPath(s.values)} className={`bchart__area bchart__area--${s.tone}`} />
          ))}
        {markerLayout.map(({ mk, i }) => (
          <g key={`${mk.year}-${mk.label}`} className={`bchart__marker bchart__marker--${mk.tone ?? "ink"}`}>
            <line x1={x(i)} x2={x(i)} y1={M.top - 4} y2={M.top + plotH} />
          </g>
        ))}
        {series.map((s) => (
          <path
            key={s.id}
            d={linePath(s.values)}
            clipPath={`url(#${clip})`}
            fill="none"
            stroke={TONE[s.tone]}
            strokeWidth={s.kind === "dashed" ? 1.75 : 2}
            strokeDasharray={s.kind === "dashed" ? "6 4" : undefined}
            strokeLinejoin="round"
          />
        ))}
        {target && indexOfYear(target.year) >= 0 && (
          <g className="bchart__target">
            <line x1={M.left} x2={x(indexOfYear(target.year))} y1={y(target.value)} y2={y(target.value)} />
            <circle cx={x(indexOfYear(target.year))} cy={y(target.value)} r={4.5} />
            <text x={M.left + 6} y={y(target.value) + (targetUnder ? 16 : -7)}>
              {target.label}
            </text>
          </g>
        )}
        {reached && indexOfYear(reached.year) >= 0 && (
          <g className="bchart__reached">
            <circle cx={x(indexOfYear(reached.year))} cy={y(reached.value)} r={4.5} />
            <text x={Math.max(0, Math.min(x(indexOfYear(reached.year)) + 8, width - reached.label.length * 8))} y={y(reached.value) + 14}>
              {reached.label}
            </text>
          </g>
        )}
        {/* Labels come last so they sit over the lines, each with its halo. */}
        {markerLayout.map(({ mk, from, row }) => (
          <g key={`${mk.year}-${mk.label}-text`} className={`bchart__marker bchart__marker--${mk.tone ?? "ink"}`}>
            <text x={from} y={M.top + 6 + row * 14}>
              {mk.label}
            </text>
          </g>
        ))}
        {hover !== null && (
          <g className="bchart__hover" pointerEvents="none">
            <line x1={hx} x2={hx} y1={M.top} y2={M.top + plotH} />
            {series.map((s) => {
              const v = s.values[hover];
              return v === null ? null : <circle key={s.id} cx={hx} cy={y(v)} r={3.5} fill={TONE[s.tone]} />;
            })}
          </g>
        )}
        <rect
          x={M.left}
          y={M.top}
          width={plotW}
          height={Math.max(0, plotH)}
          fill="transparent"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {ages.map((row, r) => (
        <div key={r} className="bchart__ages">
          <b style={{ minWidth: ageGutter }}>{row.name}</b>
          <div style={{ width: `calc(100% - ${ageGutter}px)` }}>
            {xTicks.map(({ yr, i }) => (
              <span key={yr} style={{ left: x(i) - ageGutter }}>{row.ages[i]}</span>
            ))}
          </div>
        </div>
      ))}
      {hover !== null && (
        <div className="bchart__readout" style={{ left: readoutLeft, width: readoutWidth }} aria-live="polite">
          <p className="bchart__readout-year">
            {years[hover]}
            {ages.length > 0 && <span> · {ages.map((a) => `${a.name} ${a.ages[hover]}`).join(", ")}</span>}
          </p>
          <dl>
            {series.map((s) =>
              s.values[hover] === null ? null : (
                <div key={s.id}>
                  <dt>
                    <i className={`bchart__key bchart__key--${s.kind} bchart__key--${s.tone}`} />
                    {s.label}
                  </dt>
                  <dd>{estimate(Math.max(0, s.values[hover]!))}</dd>
                </div>
              ),
            )}
            {band && (
              <div>
                <dt>
                  <i className="bchart__key bchart__key--band" />
                  {band.label}
                </dt>
                <dd data-markets>
                  {estimate(band.low[hover])}–{estimate(band.high[hover])}
                </dd>
              </div>
            )}
          </dl>
          {notes[years[hover]]?.length ? (
            <ul>
              {notes[years[hover]].map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Legend row for a chart; mirrors the series styles. */
export function ChartLegend({ items }: { items: { label: string; kind: ChartSeries["kind"] | "band"; tone?: Tone }[] }) {
  return (
    <ul className="legend">
      {items.map((it) => (
        <li key={it.label}>
          <i className={`bchart__key bchart__key--${it.kind} bchart__key--${it.tone ?? "ink"}`} aria-hidden />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
