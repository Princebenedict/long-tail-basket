"use client";
import { useRef, useState } from "react";

const W = 820, H = 340, PL = 52, PR = 16, PT = 16, PB = 30;

const pct = (v) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;

export default function GapChart({ series }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  if (!series || series.length < 2) return null;

  const all = series.flatMap((d) => [d.theo, d.real, 0]);
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.12 || 0.02;
  lo -= pad; hi += pad;

  const x = (i) => PL + (i / (series.length - 1)) * (W - PL - PR);
  const y = (v) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
  const line = (key) => series.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join("");
  const gap =
    series.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.theo).toFixed(1)}`).join("") +
    [...series].reverse().map((d, i) => `L${x(series.length - 1 - i).toFixed(1)},${y(d.real).toFixed(1)}`).join("") + "Z";

  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const dayLabel = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  function onMove(e) {
    const r = ref.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PL) / (W - PL - PR)) * (series.length - 1));
    setHover(Math.max(0, Math.min(series.length - 1, i)));
  }

  const h = hover != null ? series[hover] : null;
  const last = series[series.length - 1];

  return (
    <div className="chartwrap">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="chart" onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img"
        aria-label="Theoretical versus realizable basket return over the lookback window">
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} className={Math.abs(t) < (hi - lo) / 40 ? "zero" : "grid"} />
            <text x={PL - 8} y={y(t) + 4} textAnchor="end" className="tick">{pct(t)}</text>
          </g>
        ))}
        <line x1={PL} x2={W - PR} y1={y(0)} y2={y(0)} className="zero" />
        <path d={gap} className="gapfill" />
        <path d={line("theo")} className="l-theo" />
        <path d={line("real")} className="l-real" />
        <text x={x(0)} y={H - 8} className="tick">{dayLabel(series[0].t)}</text>
        <text x={x(series.length - 1)} y={H - 8} textAnchor="end" className="tick">{dayLabel(last.t)}</text>
        {h && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PT} y2={H - PB} className="cross" />
            <circle cx={x(hover)} cy={y(h.theo)} r="4.5" className="dot-theo" />
            <circle cx={x(hover)} cy={y(h.real)} r="4.5" className="dot-real" />
          </g>
        )}
      </svg>
      <div className={"tip" + (h ? " on" : "")} style={h ? { left: `${(x(hover) / W) * 100}%` } : undefined}>
        {h && (
          <>
            <b>{dayLabel(h.t)}</b>
            <span className="t-theo">Paper {pct(h.theo)}</span>
            <span className="t-real">Realizable {pct(h.real)}</span>
            <span className="t-gap">Gap {((h.theo - h.real) * 100).toFixed(1)} pts</span>
          </>
        )}
      </div>
    </div>
  );
}
