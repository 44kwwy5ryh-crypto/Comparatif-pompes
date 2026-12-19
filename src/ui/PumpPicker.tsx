import { useMemo, useState } from 'react';
import type { Pump } from '../engine/types';
import { DATA_TYPE_LABEL } from '../engine/types';
import { cvTxt, eur, num, watts } from './format';

export function PumpPhoto({ pump, size = 56 }: { pump: Pump | null; size?: number }) {
  if (pump?.photoUrl) return <img src={pump.photoUrl} alt={`${pump.brand} ${pump.range}`} width={size} height={size} className="photo" />;
  return (
    <div className="photo photo-empty" style={{ width: size, height: size }} aria-label="Photo non disponible" role="img">
      <svg viewBox="0 0 40 40" width={size * 0.6} height={size * 0.6} aria-hidden="true">
        <rect x="6" y="14" width="22" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="17" cy="22" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M28 18h6M28 26h6M12 14V9h10v5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </div>
  );
}

export function PumpPicker({ pumps, value, onChange, label }: { pumps: Pump[]; value: string | null; onChange: (sku: string | null) => void; label: string }) {
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [cv, setCv] = useState('');
  const [phase, setPhase] = useState('');
  const [open, setOpen] = useState(value === null);
  const brands = useMemo(() => [...new Set(pumps.map((p) => p.brand))].sort(), [pumps]);
  const cvs = useMemo(() => [...new Set(pumps.map((p) => p.cv).filter((c): c is number => c !== null))].sort((a, b) => a - b), [pumps]);
  const list = pumps.filter((p) => {
    const t = `${p.sku} ${p.brand} ${p.range} ${p.manufacturerRef ?? ''}`.toLowerCase();
    return (!q || t.includes(q.toLowerCase())) && (!brand || p.brand === brand) && (!cv || String(p.cv) === cv) && (!phase || p.phase === phase);
  });
  const sel = pumps.find((p) => p.sku === value) ?? null;

  if (sel && !open)
    return (
      <div className="picked">
        <PumpPhoto pump={sel} />
        <div className="picked-body">
          <div className="picked-title">{sel.brand} {sel.range} <span className="muted">· réf. {sel.sku}</span></div>
          <div className="muted small">
            {cvTxt(sel.cv)} · {sel.phase ?? 'phase ?'} · P1 {watts(sel.p1W)} {sel.p1W !== null && `(${DATA_TYPE_LABEL[sel.p1Type]})`} · {eur(sel.priceTTC)} TTC
          </div>
        </div>
        <button className="btn ghost" onClick={() => setOpen(true)}>Changer</button>
      </div>
    );

  return (
    <div className="picker">
      <div className="picker-filters">
        <input type="search" placeholder="Rechercher par référence, marque, modèle…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`${label} : recherche`} />
        <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="Filtre marque">
          <option value="">Toutes marques</option>
          {brands.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select value={cv} onChange={(e) => setCv(e.target.value)} aria-label="Filtre puissance">
          <option value="">Toutes puissances</option>
          {cvs.map((c) => <option key={c} value={String(c)}>{num(c)} CV</option>)}
        </select>
        <select value={phase} onChange={(e) => setPhase(e.target.value)} aria-label="Filtre phase">
          <option value="">Mono / tri</option>
          <option value="mono">Mono</option>
          <option value="tri">Tri</option>
        </select>
      </div>
      <ul className="picker-list" role="listbox" aria-label={label}>
        {list.length === 0 && <li className="muted pad">Aucune pompe ne correspond.</li>}
        {list.map((p) => (
          <li key={p.sku}>
            <button
              role="option"
              aria-selected={p.sku === value}
              className={`pick-item ${p.sku === value ? 'on' : ''}`}
              onClick={() => { onChange(p.sku); setOpen(false); }}
            >
              <PumpPhoto pump={p} size={40} />
              <span className="pick-main">
                <strong>{p.brand} {p.range}</strong>
                <span className="muted small">réf. {p.sku} · {cvTxt(p.cv)} · {p.phase ?? 'phase ?'}</span>
              </span>
              <span className="pick-side">
                <strong>{eur(p.priceTTC)}</strong>
                <span className={`small ${p.p1W === null ? 'warn-text' : 'muted'}`}>{p.p1W === null ? 'P1 à relever' : `P1 ${num(p.p1W)} W`}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {sel && <button className="btn ghost" onClick={() => setOpen(false)}>Garder {sel.range} ({sel.sku})</button>}
    </div>
  );
}
