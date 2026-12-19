import { useEffect, useState } from 'react';
import { parseFr } from '../engine/engine';

/** Champ numérique au format français. Vide → null (jamais 0). Refuse les valeurs négatives ou non finies. */
export function NumField({ value, onChange, label, allowEmpty = true, min, max, className, suffix }: { value: number | null; onChange: (v: number | null) => void; label?: string; allowEmpty?: boolean; min?: number; max?: number; className?: string; suffix?: string }) {
  const fmt = (v: number | null) => (v === null ? '' : String(v).replace('.', ','));
  const [txt, setTxt] = useState(fmt(value));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (parseFr(txt) !== value) setTxt(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const commit = (t: string) => {
    setTxt(t);
    const n = parseFr(t);
    if (t.trim() === '') {
      if (allowEmpty) { setErr(null); onChange(null); } else setErr('obligatoire');
      return;
    }
    if (n === null || n < 0) return setErr('nombre ≥ 0');
    if (max !== undefined && n > max) return setErr(`≤ ${max}`);
    if (min !== undefined && n < min) return setErr(`≥ ${min}`);
    setErr(null);
    onChange(n);
  };
  const input = <input inputMode="decimal" value={txt} aria-label={label} aria-invalid={!!err} className={err ? 'invalid' : ''} onChange={(e) => commit(e.target.value)} />;
  return (
    <span className={`numfield ${className ?? ''}`}>
      {input}{suffix && <span className="suffix">{suffix}</span>}
      {err && <span className="err">{err}</span>}
    </span>
  );
}
