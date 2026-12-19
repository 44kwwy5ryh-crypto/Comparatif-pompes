import { useEffect, useMemo, useRef, useState } from 'react';
import type { Pump } from '../engine/types';
import { DATA_TYPE_LABEL } from '../engine/types';
import { cvTxt, eur, num } from './format';
import { Icon } from './Kit';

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

/**
 * Sélecteur compact : un champ de recherche qui déroule la liste (filtres marque / puissance / phase
 * repliés derrière un bouton). Une fois la pompe choisie, `children` (carte de la pompe) remplace le champ.
 */
export function PumpPicker({ pumps, value, onChange, label, placeholder, children }: {
  pumps: Pump[];
  value: string | null;
  onChange: (sku: string | null) => void;
  label: string;
  placeholder?: string;
  children?: (change: () => void) => React.ReactNode;
}) {
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [cv, setCv] = useState('');
  const [phase, setPhase] = useState('');
  const [filters, setFilters] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const brands = useMemo(() => [...new Set(pumps.map((p) => p.brand))].sort(), [pumps]);
  const cvs = useMemo(() => [...new Set(pumps.map((p) => p.cv).filter((c): c is number => c !== null))].sort((a, b) => a - b), [pumps]);
  const list = pumps.filter((p) => {
    const t = `${p.sku} ${p.brand} ${p.range} ${p.manufacturerRef ?? ''} ${p.cv ?? ''} cv`.toLowerCase();
    return q.toLowerCase().split(/\s+/).every((w) => !w || t.includes(w.replace(',', '.'))) && (!brand || p.brand === brand) && (!cv || String(p.cv) === cv) && (!phase || p.phase === phase);
  });
  const sel = pumps.find((p) => p.sku === value) ?? null;
  const nFilters = [brand, cv, phase].filter(Boolean).length;

  useEffect(() => {
    if (!listOpen) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { setListOpen(false); if (sel) setEditing(false); } };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [listOpen, sel]);

  if (sel && !editing && children) return <>{children(() => { setEditing(true); setListOpen(true); setTimeout(() => inputRef.current?.focus(), 0); })}</>;

  return (
    <div className="picker" ref={ref}>
      <div className="picker-bar">
        <span className="picker-search">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            type="search"
            placeholder={placeholder ?? 'Rechercher une référence, une marque…'}
            value={q}
            onFocus={() => setListOpen(true)}
            onChange={(e) => { setQ(e.target.value); setListOpen(true); }}
            onKeyDown={(e) => { if (e.key === 'Escape') { setListOpen(false); if (sel) setEditing(false); } if (e.key === 'Enter' && list.length === 1) { onChange(list[0].sku); setListOpen(false); setEditing(false); } }}
            aria-label={`${label} : recherche`}
            aria-expanded={listOpen}
            role="combobox"
          />
        </span>
        <button className={`btn small filter-btn ${filters || nFilters ? 'on' : ''}`} onClick={() => { setFilters(!filters); setListOpen(true); }} aria-expanded={filters} aria-label="Filtres marque, puissance, phase">
          <Icon name="sliders" size={16} /> Filtres{nFilters ? ` (${nFilters})` : ''}
        </button>
      </div>
      {filters && (
        <div className="picker-filters">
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
      )}
      {listOpen && (
        <ul className="picker-list" role="listbox" aria-label={label}>
          {list.length === 0 && <li className="muted pad">Aucune pompe ne correspond.</li>}
          {list.map((p) => (
            <li key={p.sku}>
              <button
                role="option"
                aria-selected={p.sku === value}
                className={`pick-item ${p.sku === value ? 'on' : ''}`}
                onClick={() => { onChange(p.sku); setListOpen(false); setEditing(false); setQ(''); }}
              >
                <PumpPhoto pump={p} size={36} />
                <span className="pick-main">
                  <strong>{p.brand} {p.range}</strong>
                  <span className="muted small">{cvTxt(p.cv)} · {p.phase ?? 'phase ?'} · réf. {p.sku}</span>
                </span>
                <span className="pick-side">
                  <strong>{eur(p.priceTTC)}</strong>
                  <span className={`small ${p.p1W === null ? 'warn-text' : 'muted'}`}>{p.p1W === null ? 'P1 à relever' : `${num(p.p1W)} W${p.p1Type === 'estimee' || p.p1Type === 'provisoire' ? ` (${DATA_TYPE_LABEL[p.p1Type]})` : ''}`}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
