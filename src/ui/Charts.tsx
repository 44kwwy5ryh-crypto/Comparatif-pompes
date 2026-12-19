import type { Comparison, SeasonResult } from '../engine/engine';
import { eur, num } from './format';

const C_FIXED = '#7b8ba1';
const C_FIXED_W = '#b7c2d0';
const C_VAR = '#0a5ea8';
const C_VAR_W = '#7fb0de';

/** Coûts électriques annuels, saison (avril–octobre) et hivernage empilés. */
export function CostBars({ fixed, variable }: { fixed: { season: number; winter: number; label: string }; variable: { season: number; winter: number; label: string } }) {
  const max = Math.max(fixed.season + fixed.winter, variable.season + variable.winter, 1);
  const W = 520, H = 200, left = 130, barH = 46, gap = 30, top = 20;
  const sc = (v: number) => (v / max) * (W - left - 90);
  const rows = [
    { ...fixed, c1: C_FIXED, c2: C_FIXED_W },
    { ...variable, c1: C_VAR, c2: C_VAR_W },
  ];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Coût d'électricité annuel : ${fixed.label} ${eur(fixed.season + fixed.winter)}, ${variable.label} ${eur(variable.season + variable.winter)}`}>
        {rows.map((r, i) => {
          const y = top + i * (barH + gap);
          const w1 = sc(r.season), w2 = sc(r.winter);
          return (
            <g key={i}>
              <text x={left - 8} y={y + barH / 2 + 5} textAnchor="end" fontSize="13" fill="#24364b">{r.label.length > 18 ? r.label.slice(0, 17) + '…' : r.label}</text>
              <rect x={left} y={y} width={w1} height={barH} fill={r.c1} rx="3" />
              <rect x={left + w1} y={y} width={w2} height={barH} fill={r.c2} />
              <text x={left + w1 + w2 + 8} y={y + barH / 2 + 5} fontSize="14" fontWeight="700" fill="#24364b">{eur(r.season + r.winter)}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="legend">
        <span><i style={{ background: C_FIXED }} /><i style={{ background: C_VAR }} /> avril – octobre</span>
        <span><i style={{ background: C_FIXED_W }} /><i style={{ background: C_VAR_W }} /> hivernage (novembre – mars)</span>
      </figcaption>
    </figure>
  );
}

export function CumulativeChart({ c, labels }: { c: Comparison; labels: [string, string] }) {
  const W = 560, H = 260, L = 64, R = 16, T = 16, B = 34;
  const all = c.cumulative.flatMap((p) => [p.fixed, p.variable]);
  const max = Math.max(...all) * 1.05 || 1;
  const x = (n: number) => L + (n / 10) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (k: 'fixed' | 'variable') => c.cumulative.map((p, i) => `${i ? 'L' : 'M'}${x(p.n)},${y(p[k])}`).join(' ');
  const ticks = Array.from({ length: 5 }, (_, i) => (max / 4) * i);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Coût cumulé (achat + électricité) sur 10 ans, à tarif constant">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e3e9f0" />
            <text x={L - 6} y={y(t) + 4} fontSize="11" textAnchor="end" fill="#5b6b7f">{num(t, 0)} €</text>
          </g>
        ))}
        {c.cumulative.map((p) => (
          <text key={p.n} x={x(p.n)} y={H - 12} fontSize="11" textAnchor="middle" fill="#5b6b7f">{p.n}</text>
        ))}
        <text x={W - R} y={H - 1} fontSize="11" textAnchor="end" fill="#5b6b7f">années (0 = achat)</text>
        <path d={path('fixed')} fill="none" stroke={C_FIXED} strokeWidth="3" />
        <path d={path('variable')} fill="none" stroke={C_VAR} strokeWidth="3" />
        {c.cumulative.map((p) => (
          <g key={'d' + p.n}>
            <circle cx={x(p.n)} cy={y(p.fixed)} r="3" fill={C_FIXED} />
            <circle cx={x(p.n)} cy={y(p.variable)} r="3" fill={C_VAR} />
          </g>
        ))}
        {c.intersection && (
          <g>
            <circle cx={x(c.intersection.n)} cy={y(c.intersection.cost)} r="6" fill="none" stroke="#2fa84f" strokeWidth="3" />
            <text x={x(c.intersection.n)} y={y(c.intersection.cost) - 12} fontSize="12" textAnchor="middle" fill="#1f7a3a" fontWeight="700">≈ {num(c.intersection.n, 1)} an(s)</text>
          </g>
        )}
      </svg>
      <figcaption className="legend">
        <span><i style={{ background: C_FIXED }} /> {labels[0]}</span>
        <span><i style={{ background: C_VAR }} /> {labels[1]}</span>
        <span className="muted">Tarif constant, sans actualisation, sans hypothèse de durée de vie.</span>
      </figcaption>
    </figure>
  );
}

/** Graphique 24 h : puissance retenue par plage horaire pour une période. */
export function DayChart({ s, maxW }: { s: SeasonResult; maxW: number }) {
  const W = 480, H = 120, L = 40, R = 8, T = 8, B = 20;
  const x = (h: number) => L + (h / 24) * (W - L - R);
  const y = (w: number) => T + (1 - w / (maxW || 1)) * (H - T - B);
  const segs: { a: number; b: number; w: number }[] = [];
  for (const sl of s.slots) {
    if (!Number.isFinite(sl.watts)) continue;
    const st = sl.start % 24;
    if (st + sl.hours <= 24) segs.push({ a: st, b: st + sl.hours, w: sl.watts });
    else {
      segs.push({ a: st, b: 24, w: sl.watts });
      segs.push({ a: 0, b: st + sl.hours - 24, w: sl.watts });
    }
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="daychart" role="img" aria-label={`Puissance sur 24 h, ${s.season.label}`}>
      {[0, 6, 12, 18, 24].map((h) => (
        <text key={h} x={x(h)} y={H - 5} fontSize="10" textAnchor="middle" fill="#5b6b7f">{h} h</text>
      ))}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#c8d3df" />
      <text x={L - 4} y={y(maxW) + 8} fontSize="10" textAnchor="end" fill="#5b6b7f">{num(maxW, 0)} W</text>
      {segs.map((g, i) => (
        <g key={i}>
          <rect x={x(g.a)} y={y(g.w)} width={x(g.b) - x(g.a)} height={y(0) - y(g.w)} fill={C_VAR} opacity="0.85" />
          {x(g.b) - x(g.a) > 34 && <text x={(x(g.a) + x(g.b)) / 2} y={y(g.w) - 3} fontSize="10" textAnchor="middle" fill="#24364b">{num(g.w, 0)} W</text>}
        </g>
      ))}
    </svg>
  );
}
