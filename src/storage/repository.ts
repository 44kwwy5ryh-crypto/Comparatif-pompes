// Couche de stockage interchangeable. V1 : stockage local versionné du navigateur (pas de synchronisation entre appareils).
// Une future implémentation serveur (base partagée + espace admin authentifié) implémentera la même interface.
import { CATALOG_MIGRATIONS, CATALOG_VERSION, INITIAL_CATALOG } from '../data/catalog';
import type { DataType, Pump } from '../engine/types';
import { DATA_TYPE_LABEL } from '../engine/types';

export interface CatalogRepository {
  load(): Pump[];
  save(pumps: Pump[]): void;
  reset(): Pump[];
}

const KEY = 'irripiscine-comparateur:catalog';
const SETTINGS_KEY = 'irripiscine-comparateur:settings';

interface Stored<T> {
  version: number;
  savedAt: string;
  data: T;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export const localCatalogRepository: CatalogRepository = {
  load() {
    const raw = storage()?.getItem(KEY);
    if (!raw) return structuredClone(INITIAL_CATALOG);
    try {
      const s = JSON.parse(raw) as Stored<Pump[]>;
      if (!Array.isArray(s.data) || s.version > CATALOG_VERSION) return structuredClone(INITIAL_CATALOG);
      const data = s.version < CATALOG_VERSION ? migrateCatalog(s.data, s.version) : s.data;
      if (validateCatalog(data).length) return structuredClone(INITIAL_CATALOG);
      if (s.version < CATALOG_VERSION) this.save(data);
      return data;
    } catch {
      return structuredClone(INITIAL_CATALOG);
    }
  },
  save(pumps) {
    const s: Stored<Pump[]> = { version: CATALOG_VERSION, savedAt: new Date().toISOString(), data: pumps };
    storage()?.setItem(KEY, JSON.stringify(s));
  },
  reset() {
    storage()?.removeItem(KEY);
    return structuredClone(INITIAL_CATALOG);
  },
};

/** Applique les mises à jour de catalogue sans écraser les corrections locales (P1 modifiée par l'utilisateur). */
export function migrateCatalog(pumps: Pump[], fromVersion: number): Pump[] {
  return pumps.map((p) => {
    let out = p;
    for (const m of CATALOG_MIGRATIONS) {
      if (m.toVersion <= fromVersion || m.sku !== p.sku) continue;
      if (out.p1W === m.from.p1W && out.p1Type === m.from.p1Type) out = { ...out, ...m.to };
    }
    return out;
  });
}

// Les paramètres ont leur propre version, indépendante du catalogue.
const SETTINGS_VERSION = 1;

export function loadSettings<T>(fallback: T): T {
  try {
    const raw = storage()?.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const s = JSON.parse(raw) as Stored<T>;
    return s.version === SETTINGS_VERSION ? { ...fallback, ...s.data } : fallback;
  } catch {
    return fallback;
  }
}
export function saveSettings<T>(data: T) {
  storage()?.setItem(SETTINGS_KEY, JSON.stringify({ version: SETTINGS_VERSION, savedAt: new Date().toISOString(), data }));
}
export function clearSettings() {
  storage()?.removeItem(SETTINGS_KEY);
}

// ---------------------------------------------------------------- validation

const DATA_TYPES = Object.keys(DATA_TYPE_LABEL) as DataType[];
const nn = (x: unknown) => x === null || (typeof x === 'number' && Number.isFinite(x) && x >= 0);

export function validatePump(p: Pump): string[] {
  const e: string[] = [];
  const id = p?.sku || '(sans référence)';
  if (!p || typeof p !== 'object') return ['Entrée invalide.'];
  if (typeof p.sku !== 'string' || !p.sku.trim()) e.push('Référence magasin obligatoire (chaîne).');
  if (!p.brand) e.push(`${id} : marque obligatoire.`);
  if (!p.range) e.push(`${id} : modèle obligatoire.`);
  if (p.type !== 'fixed' && p.type !== 'variable') e.push(`${id} : type « fixed » ou « variable » attendu.`);
  if (p.phase !== null && p.phase !== 'mono' && p.phase !== 'tri') e.push(`${id} : phase mono, tri ou vide.`);
  for (const [k, label] of [['cv', 'CV'], ['priceTTC', 'prix'], ['p1W', 'P1 (W)'], ['flowM3h', 'débit'], ['headMCE', 'H (mCE)']] as const)
    if (!nn(p[k])) e.push(`${id} : ${label} doit être un nombre ≥ 0 ou vide.`);
  if (!DATA_TYPES.includes(p.p1Type)) e.push(`${id} : type de donnée P1 inconnu (${p.p1Type}).`);
  if (p.p1W === null && p.p1Type !== 'manquante') e.push(`${id} : P1 vide → type de donnée « manquante » attendu.`);
  if (p.p1W !== null && p.p1Type === 'manquante') e.push(`${id} : P1 renseignée mais marquée manquante.`);
  if (p.p1W === 0) e.push(`${id} : P1 à 0 W refusée (laisser vide si inconnue).`);
  if (p.type === 'variable' && p.variableModel) {
    const m = p.variableModel;
    if (m.kind === 'points') {
      if (!m.points.length) e.push(`${id} : aucun point de puissance.`);
      for (const pt of m.points) if (typeof pt.setpoint !== 'number' || !nn(pt.setpoint) || !nn(pt.watts) || pt.watts === 0) e.push(`${id} : point de puissance invalide.`);
    } else if (m.kind === 'cubic_freq') {
      if (!nn(m.pMinW) || !nn(m.pMaxW) || m.pMaxW <= m.pMinW || !(m.sMin > 0 && m.sMin < 1)) e.push(`${id} : bornes de fréquence invalides.`);
    } else if (m.kind === 'levels') {
      if (!m.levels.length) e.push(`${id} : aucun régime.`);
      for (const l of m.levels) if (!nn(l.watts) || l.watts === 0) e.push(`${id} : régime ${l.label} invalide.`);
      for (const s of Object.values(m.defaultBySeason)) if (!m.levels.some((l) => l.id === s)) e.push(`${id} : régime par défaut « ${s} » inconnu.`);
    } else e.push(`${id} : modèle de puissance inconnu.`);
  }
  return e;
}

export function validateCatalog(pumps: Pump[]): string[] {
  const e: string[] = [];
  const seen = new Set<string>();
  for (const p of pumps) {
    e.push(...validatePump(p));
    if (seen.has(p.sku)) e.push(`Référence en double : ${p.sku}.`);
    seen.add(p.sku);
  }
  return e;
}

// ---------------------------------------------------------------- import / export

export function exportJSON(pumps: Pump[]): string {
  return JSON.stringify({ format: 'irripiscine-catalogue', version: CATALOG_VERSION, exportedAt: new Date().toISOString(), pumps }, null, 2);
}

export function importJSON(text: string): { pumps?: Pump[]; errors: string[] } {
  try {
    const o = JSON.parse(text);
    const pumps: Pump[] = Array.isArray(o) ? o : o.pumps;
    if (!Array.isArray(pumps)) return { errors: ['Fichier JSON : tableau « pumps » attendu.'] };
    pumps.forEach((p) => (p.sku = String(p.sku)));
    const errors = validateCatalog(pumps);
    return errors.length ? { errors } : { pumps, errors };
  } catch (err) {
    return { errors: [`JSON illisible : ${(err as Error).message}`] };
  }
}

const CSV_COLS = ['sku', 'brand', 'range', 'manufacturerRef', 'type', 'cv', 'phase', 'priceTTC', 'priceDate', 'p1W', 'p1Type', 'flowM3h', 'flowNote', 'headMCE', 'status', 'notes', 'photoUrl', 'active', 'sourceIds', 'speedRange', 'variableModel'] as const;
const NUM_COLS = new Set(['cv', 'priceTTC', 'p1W', 'flowM3h', 'headMCE']);
const JSON_COLS = new Set(['speedRange', 'variableModel']);

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV séparé par « ; » (compatible tableur français). Nombres avec point décimal ; colonnes complexes en JSON. */
export function exportCSV(pumps: Pump[]): string {
  const rows = pumps.map((p) => CSV_COLS.map((c) => (c === 'sourceIds' ? csvCell(p.sourceIds.join('|')) : csvCell((p as unknown as Record<string, unknown>)[c]))).join(';'));
  return [CSV_COLS.join(';'), ...rows].join('\n');
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ';') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ''));
}

export function importCSV(text: string): { pumps?: Pump[]; errors: string[] } {
  const rows = parseCSV(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) return { errors: ['CSV vide.'] };
  const head = rows[0].map((h) => h.trim());
  for (const c of ['sku', 'brand', 'range', 'type']) if (!head.includes(c)) return { errors: [`Colonne obligatoire manquante : ${c}.`] };
  const errors: string[] = [];
  const pumps: Pump[] = rows.slice(1).map((r, li) => {
    const o: Record<string, unknown> = {};
    head.forEach((h, i) => {
      const raw = (r[i] ?? '').trim();
      if (NUM_COLS.has(h)) {
        if (raw === '') o[h] = null;
        else {
          const n = Number(raw.replace(',', '.'));
          if (!Number.isFinite(n)) errors.push(`Ligne ${li + 2} : ${h} non numérique (« ${raw} »).`);
          o[h] = Number.isFinite(n) ? n : null;
        }
      } else if (JSON_COLS.has(h)) {
        try { o[h] = raw ? JSON.parse(raw) : undefined; } catch { errors.push(`Ligne ${li + 2} : ${h} JSON invalide.`); }
      } else if (h === 'active') o[h] = raw !== 'false' && raw !== '0';
      else if (h === 'sourceIds') o[h] = raw ? raw.split('|') : [];
      else if (h === 'phase') o[h] = raw === '' ? null : raw;
      else o[h] = raw === '' ? (h === 'manufacturerRef' || h === 'photoUrl' ? null : undefined) : raw;
    });
    o.sourceIds ??= [];
    o.active ??= true;
    o.p1Type ??= o.p1W === null || o.p1W === undefined ? 'manquante' : 'nominale';
    o.priceDate ??= '';
    o.status ??= '';
    for (const k of NUM_COLS) if (o[k] === undefined) o[k] = null;
    return o as unknown as Pump;
  });
  errors.push(...validateCatalog(pumps));
  return errors.length ? { errors } : { pumps, errors };
}
