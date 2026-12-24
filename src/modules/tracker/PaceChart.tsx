import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { t, unit } from '../../i18n';
import { far, km, pace, unitMetres } from '../../lib/format';
import { paceRange, ticks, type PaceSeries } from '../../lib/pace';

interface Props { series: PaceSeries; total: number; /** seconds per kilometre */ average: number | null; height: number; live?: boolean; touch?: boolean }

/** Pace along the distance, faster at the top. Holes are pauses or lost signal. */
export function PaceChart({ series, total, average, height: H, live, touch }: Props) {
  const box = useRef<HTMLDivElement>(null), [W, setW] = useState(0), [at, setAt] = useState<number | null>(null);
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width))); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const u = unitMetres(), k = u / 1000;
  const g = useMemo(() => {
    const [lo, hi] = paceRange(series, k), max = Math.max(total, 200), L = 38, R = 8, T = 10, B = 24;
    const x = (m: number) => L + (m / max) * (W - L - R), y = (p: number) => T + ((p * k - lo) / (hi - lo || 1)) * (H - T - B);
    return { L, R, T, B, x, y, max, ys: ticks(lo, hi, [15, 30, 60, 120, 300, 600], H > 180 ? 5 : 3), xs: ticks(0, max / u, [0.1, 0.25, 0.5, 1, 2, 5, 10, 20], 5),
      d: series.map((s) => 'M' + s.map((p) => `${x(p.metres).toFixed(1)} ${y(p.pace).toFixed(1)}`).join('L')).join('') };
  }, [series, total, W, H, u]);
  const flat = series.flat(), end = flat.at(-1);
  const pick = at === null ? null : flat.reduce((a, p) => (Math.abs(p.metres - at) < Math.abs(a.metres - at) ? p : a));
  const move = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); setAt(((e.clientX - r.left - g.L) / (W - g.L - g.R)) * g.max); };
  const dot = pick ?? (live ? end : null);
  if (!end) return <div ref={box} className="chart empty-chart" style={{ height: H }}><p>{live ? t.chart.soon : t.chart.none}</p></div>;
  return (
    <div ref={box} className="chart" style={{ minHeight: H }}>
      {touch && <p className="read" aria-live="polite">{pick ? <><b>{pace(pick.pace)}</b> /{unit} · {far(pick.metres)}</> : t.chart.hint}</p>}
      {W > 0 && <svg width={W} height={H} role="img" aria-label={t.chart.label(average ? pace(average) : '–', unit)} {...(touch ? { onPointerDown: move, onPointerMove: move, style: { touchAction: 'pan-y' } } : {})}>
        <clipPath id={`clip${H}`}><rect x={g.L} y={g.T - 2} width={Math.max(0, W - g.L)} height={H - g.T - g.B + 4} /></clipPath>
        {g.ys.map((v) => <g key={v}><line className="grid" x1={g.L} x2={W - g.R} y1={g.y(v / k)} y2={g.y(v / k)} /><text x={g.L - 6} y={g.y(v / k) + 4} textAnchor="end">{pace(v / k)}</text></g>)}
        {g.xs.map((v) => <text key={v} x={g.x(v * u)} y={H - 6} textAnchor={v === 0 ? 'start' : g.x(v * u) > W - 26 ? 'end' : 'middle'}>{v === 0 ? `0 ${unit}` : km(v * u, v % 1 ? (v * 10) % 1 ? 2 : 1 : 0)}</text>)}
        <g clipPath={`url(#clip${H})`}>
          {average && <line className="avg" x1={g.L} x2={W - g.R} y1={g.y(average)} y2={g.y(average)} />}
          <path d={g.d} />
          {dot && <>{pick && <line className="cross" x1={g.x(dot.metres)} x2={g.x(dot.metres)} y1={g.T} y2={H - g.B} />}<circle cx={g.x(dot.metres)} cy={g.y(dot.pace)} r="5" /></>}
        </g>
      </svg>}
    </div>
  );
}
