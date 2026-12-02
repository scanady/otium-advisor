import "./viz.css";
import type { ReactNode } from "react";

/** Progress ring; `value` 0–1. Colours come from CSS so it works on light and on the hero. */
export function Ring({ value, size = 132, stroke = 12, className, children }: { value: number; size?: number; stroke?: number; className?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));
  return (
    <div className={`ring ${className ?? ""}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <circle
          className="ring__value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring__center">{children}</div>
    </div>
  );
}

/** Half-circle gauge for a probability, coloured by how safe it is. */
export function Gauge({ value, label }: { value: number; label: string }) {
  const v = Math.min(1, Math.max(0, Number.isNaN(value) ? 0 : value));
  const w = 200;
  const h = 112;
  const r = 86;
  const cx = w / 2;
  const cy = 98;
  const angle = Math.PI * (1 - v);
  const x = cx + r * Math.cos(angle);
  const y = cy - r * Math.sin(angle);
  const tone = v >= 0.75 ? "good" : v >= 0.5 ? "mid" : "bad";
  return (
    <svg className={`gauge gauge--${tone}`} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <path className="gauge__track" d={`M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`} fill="none" strokeWidth={14} strokeLinecap="round" />
      {v > 0.001 && (
        <path className="gauge__value" d={`M${cx - r},${cy} A${r},${r} 0 0 1 ${x.toFixed(2)},${y.toFixed(2)}`} fill="none" strokeWidth={14} strokeLinecap="round" />
      )}
      <circle className="gauge__knob" cx={x} cy={y} r={9} />
    </svg>
  );
}

export interface DonutSlice {
  id: string;
  value: number;
}

/** Donut of slices; colours by `.donut__slice--{id}`. */
export function Donut({ slices, size = 168, stroke = 22, label, children }: { slices: DonutSlice[]; size?: number; stroke?: number; label: string; children?: ReactNode }) {
  const part = (s: DonutSlice) => (s.value > 0 && Number.isFinite(s.value) ? s.value : 0);
  const total = slices.reduce((a, s) => a + part(s), 0) || 1;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = 3;
  let offset = 0;
  return (
    <div className="donut" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        {slices.map((s) => {
          const len = (part(s) / total) * c;
          const el = (
            <circle
              key={s.id}
              className={`donut__slice donut__slice--${s.id}`}
              cx={size / 2}
              cy={size / 2}
              r={r}
              strokeWidth={stroke}
              fill="none"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="donut__center">{children}</div>
    </div>
  );
}
