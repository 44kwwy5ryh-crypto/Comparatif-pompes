// Moteur de calcul pur : aucune dépendance au rendu, aucun arrondi intermédiaire.
import {
  DataType,
  ESTIMATE_TYPES,
  Extra,
  FixedMonth,
  ProfilePeriod,
  Pump,
  SeasonDef,
  SeasonId,
  Slot,
  SpeedProfile,
  VariableModel,
  STOP,
} from './types';

export const SEASONS: SeasonDef[] = [
  { id: 'high', label: 'Haute saison', months: 'juin – août', days: 92 },
  { id: 'mid', label: 'Mi-saison', months: 'avril, mai, septembre, octobre', days: 122 },
  { id: 'winter', label: 'Hivernage actif', months: 'novembre – mars', days: 151 },
];

/** Mois d'avril à octobre (saison) vs novembre à mars (hivernage) */
export const SEASON_MONTHS = ['Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre'];

/** Périodes d'un programme : ses périodes propres si elles existent, sinon les trois saisons. */
export function profilePeriods(profile: SpeedProfile): ProfilePeriod[] {
  if (profile.periods && profile.periods.length) return profile.periods;
  return SEASONS.map((s) => ({ key: s.id, season: s.id, label: s.label, months: s.months, days: s.days, slots: profile.seasons[s.id] ?? [] }));
}

export const isStop = (setpoint: number | string) => setpoint === STOP;

// ---------------------------------------------------------------- validation

export function isFiniteNonNeg(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0;
}

/** Convertit une saisie W ou kW en W. Renvoie null si la saisie n'est pas un nombre fini ≥ 0. */
export function toWatts(value: number | null | undefined, unit: 'W' | 'kW'): number | null {
  if (value === null || value === undefined || !isFiniteNonNeg(value)) return null;
  return unit === 'kW' ? value * 1000 : value;
}

/** Analyse un nombre saisi en français (« 0,2001 », « 1 033,97 »). Vide → null. */
export function parseFr(input: string): number | null {
  const s = input.replace(/\s|\u00a0|\u202f/g, '').replace(',', '.');
  if (s === '') return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function slotDuration(s: Slot): number {
  if (s.end === s.start) return 24;
  return s.end > s.start ? s.end - s.start : s.end + 24 - s.start;
}

/** Vérifie que les plages couvrent exactement 24 h sans trou ni chevauchement (passage de minuit compris). */
export function validateSlots(slots: Slot[]): string[] {
  const errors: string[] = [];
  if (slots.length === 0) return ['Aucune plage horaire.'];
  for (const s of slots) {
    if (!isFiniteNonNeg(s.start) || !isFiniteNonNeg(s.end) || s.start > 24 || s.end > 24)
      errors.push(`Plage invalide (${s.start} h – ${s.end} h).`);
  }
  if (errors.length) return errors;
  const segs: [number, number][] = [];
  for (const s of slots) {
    const st = s.start % 24;
    const d = slotDuration(s);
    if (st + d <= 24) segs.push([st, st + d]);
    else {
      segs.push([st, 24]);
      segs.push([0, st + d - 24]);
    }
  }
  segs.sort((a, b) => a[0] - b[0]);
  const eps = 1e-9;
  let cursor = 0;
  for (const [a, b] of segs) {
    if (a > cursor + eps) errors.push(`Trou entre ${fmtH(cursor)} et ${fmtH(a)}.`);
    if (a < cursor - eps) errors.push(`Chevauchement autour de ${fmtH(a)}.`);
    cursor = Math.max(cursor, b);
  }
  if (cursor < 24 - eps) errors.push(`Trou entre ${fmtH(cursor)} et 24 h.`);
  const total = slots.reduce((t, s) => t + slotDuration(s), 0);
  if (Math.abs(total - 24) > eps && !errors.length) errors.push(`Durée totale ${total} h ≠ 24 h.`);
  return errors;
}

function fmtH(h: number) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm ? `${hh} h ${String(mm).padStart(2, '0')}` : `${hh} h`;
}

export function validateFixedSchedule(months: FixedMonth[]): string[] {
  const errors: string[] = [];
  const days = months.reduce((t, m) => t + m.days, 0);
  if (days !== 365) errors.push(`Le programme couvre ${days} jours au lieu de 365.`);
  for (const m of months) {
    if (!isFiniteNonNeg(m.hoursPerDay) || m.hoursPerDay > 24) errors.push(`${m.month} : durée ${m.hoursPerDay} h/j hors 0–24 h.`);
  }
  return errors;
}

// ---------------------------------------------------------------- pompe fixe

export interface FixedMonthRow extends FixedMonth {
  hoursPerMonth: number;
  p1W: number;
  kWh: number;
  cost: number;
}

export interface EnergyResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  hours: number;
  kWh: number;
  cost: number;
  seasonKWh: number; // avril – octobre
  winterKWh: number; // novembre – mars
  seasonCost: number;
  winterCost: number;
  avgPowerW: number;
  extrasKWh: number;
  isEstimate: boolean;
}

export interface FixedResult extends EnergyResult {
  months: FixedMonthRow[];
  p1W: number | null;
  p1Type: DataType;
}

export function computeFixed(
  p1W: number | null,
  p1Type: DataType,
  schedule: FixedMonth[],
  tariff: number,
  extras: Extra[] = []
): FixedResult {
  const errors = [...validateFixedSchedule(schedule)];
  if (p1W === null || !isFiniteNonNeg(p1W)) errors.push('Puissance électrique absorbée (P1) non renseignée : calcul impossible.');
  if (!isFiniteNonNeg(tariff)) errors.push('Tarif invalide.');
  const warnings: string[] = [];
  const p = p1W ?? NaN;
  const months: FixedMonthRow[] = schedule.map((m) => {
    const hoursPerMonth = m.days * m.hoursPerDay;
    const kWh = (p / 1000) * m.days * m.hoursPerDay;
    return { ...m, hoursPerMonth, p1W: p, kWh, cost: kWh * tariff };
  });
  const ex = extrasEnergy(extras, errors);
  const hours = months.reduce((t, m) => t + m.hoursPerMonth, 0);
  const baseKWh = months.reduce((t, m) => t + m.kWh, 0);
  const seasonKWh = months.filter((m) => SEASON_MONTHS.includes(m.month)).reduce((t, m) => t + m.kWh, 0);
  const winterKWh = baseKWh - seasonKWh;
  const kWh = baseKWh + ex;
  if (p1Type === 'max') warnings.push('P1 maximale constructeur : la consommation réelle en exploitation peut être inférieure.');
  if (ESTIMATE_TYPES.includes(p1Type)) warnings.push('P1 provisoire ou estimée : résultat à confirmer.');
  if (ex > 0) warnings.push('Ajouts personnalisés inclus (démarrages, contre-lavages, extras…).');
  const ok = errors.length === 0;
  return {
    ok,
    errors,
    warnings,
    months,
    p1W,
    p1Type,
    hours,
    kWh: ok ? kWh : NaN,
    cost: ok ? kWh * tariff : NaN,
    seasonKWh,
    winterKWh,
    seasonCost: seasonKWh * tariff,
    winterCost: winterKWh * tariff,
    avgPowerW: hours > 0 ? (baseKWh * 1000) / hours : NaN,
    extrasKWh: ex,
    isEstimate: ESTIMATE_TYPES.includes(p1Type),
  };
}

function extrasEnergy(extras: Extra[], errors: string[]): number {
  let t = 0;
  for (const e of extras) {
    if (!isFiniteNonNeg(e.hoursPerYear) || !isFiniteNonNeg(e.watts)) {
      errors.push(`Ajout « ${e.label} » invalide.`);
      continue;
    }
    t += (e.watts / 1000) * e.hoursPerYear;
  }
  return t;
}

// ---------------------------------------------------------------- puissance d'une pompe variable

export interface ResolvedPower {
  ok: boolean;
  setpointUsed: number | string;
  watts: number;
  dataType: DataType;
  display: string; // consigne affichée (%, Hz, tr/min, régime)
  correction?: string;
  error?: string;
}

/** Puissance cubique ESPA Silen Plus entre bornes, s = fréquence / fréquence nominale. */
export function cubicFreqPower(s: number, pMin: number, pMax: number, sMin: number): number {
  return pMin + (pMax - pMin) * ((s ** 3 - sMin ** 3) / (1 - sMin ** 3));
}

export function resolvePower(
  model: VariableModel,
  setpoint: number | string,
  opts: { allowBoost?: boolean; maxRpm?: number | null } = {}
): ResolvedPower {
  if (setpoint === STOP) return { ok: true, setpointUsed: STOP, watts: 0, dataType: 'nominale', display: 'arrêt' };
  if (model.kind === 'levels') {
    const lvl = model.levels.find((l) => l.id === setpoint);
    if (!lvl) return { ok: false, setpointUsed: setpoint, watts: NaN, dataType: 'manquante', display: String(setpoint), error: `Régime « ${setpoint} » non disponible sur ce modèle (régimes : ${model.levels.map((l) => l.label).join(', ')}).` };
    return { ok: true, setpointUsed: lvl.id, watts: lvl.watts, dataType: lvl.dataType, display: `régime ${lvl.label}` };
  }
  if (typeof setpoint !== 'number' || !Number.isFinite(setpoint))
    return { ok: false, setpointUsed: setpoint, watts: NaN, dataType: 'manquante', display: String(setpoint), error: `Consigne « ${setpoint} » incompatible : ce modèle attend un pourcentage.` };

  if (model.kind === 'cubic_freq') {
    const s = setpoint / 100;
    const hz = s * model.nominalHz;
    if (s < model.sMin - 1e-9 || s > 1 + 1e-9)
      return { ok: false, setpointUsed: setpoint, watts: NaN, dataType: 'manquante', display: `${fmtNum(hz)} Hz`, error: `${fmtNum(hz)} Hz hors domaine documenté (${model.sMin * model.nominalHz}–${model.nominalHz} Hz).` };
    const atBound = Math.abs(s - model.sMin) < 1e-9 || Math.abs(s - 1) < 1e-9;
    return {
      ok: true,
      setpointUsed: setpoint,
      watts: cubicFreqPower(s, model.pMinW, model.pMaxW, model.sMin),
      dataType: atBound ? model.dataType : 'estimee',
      display: `${fmtNum(setpoint)} % fréq. (${fmtNum(hz)} Hz)`,
    };
  }

  // points documentés + interpolation linéaire, jamais d'extrapolation
  const pts = model.points.filter((p) => typeof p.setpoint === 'number' && (opts.allowBoost || !p.boostOnly)).sort((a, b) => (a.setpoint as number) - (b.setpoint as number));
  if (pts.length === 0) return { ok: false, setpointUsed: setpoint, watts: NaN, dataType: 'manquante', display: `${setpoint} %`, error: 'Aucun point de puissance renseigné.' };
  const lo = pts[0].setpoint as number;
  const hi = pts[pts.length - 1].setpoint as number;
  let sp = setpoint;
  let correction: string | undefined;
  if (sp < lo - 1e-9) {
    if (model.belowMin === 'raise') {
      correction = `${fmtNum(setpoint)} % remplacé par ${fmtNum(lo)} % (minimum documenté, pas d'extrapolation).`;
      sp = lo;
    } else {
      return { ok: false, setpointUsed: setpoint, watts: NaN, dataType: 'manquante', display: `${setpoint} %`, error: `${fmtNum(setpoint)} % sous le plus bas point documenté (${lo} %) : pas d'extrapolation.` };
    }
  }
  if (sp > hi + 1e-9) return { ok: false, setpointUsed: setpoint, watts: NaN, dataType: 'manquante', display: `${setpoint} %`, error: `${fmtNum(setpoint)} % au-dessus du plus haut point documenté (${hi} %).` };
  const rpmTxt = opts.maxRpm ? ` (≈ ${fmtNum(Math.round((sp / 100) * opts.maxRpm))} tr/min)` : '';
  const exact = pts.find((p) => Math.abs((p.setpoint as number) - sp) < 1e-9);
  if (exact) return { ok: true, setpointUsed: sp, watts: exact.watts, dataType: exact.dataType, display: `${fmtNum(sp)} % vitesse${rpmTxt}`, correction };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const xa = a.setpoint as number, xb = b.setpoint as number;
    if (sp >= xa && sp <= xb) {
      const w = a.watts + ((b.watts - a.watts) * (sp - xa)) / (xb - xa);
      return { ok: true, setpointUsed: sp, watts: w, dataType: 'interpolee', display: `${fmtNum(sp)} % vitesse${rpmTxt}`, correction };
    }
  }
  return { ok: false, setpointUsed: sp, watts: NaN, dataType: 'manquante', display: `${sp} %`, error: 'Interpolation impossible.' };
}

function fmtNum(n: number) {
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

// ---------------------------------------------------------------- profil effectif

/** Profil de régimes constants par période pour les modèles à régimes discrets. */
export function levelProfileFor(model: Extract<VariableModel, { kind: 'levels' }>, bySeason?: Partial<Record<SeasonId, string>>): SpeedProfile {
  const pick = (id: SeasonId) => bySeason?.[id] ?? model.defaultBySeason[id];
  return {
    id: 'levels-constant',
    name: 'Régime constant par période, 24 h/j',
    seasons: {
      high: [{ start: 0, end: 24, setpoint: pick('high') }],
      mid: [{ start: 0, end: 24, setpoint: pick('mid') }],
      winter: [{ start: 0, end: 24, setpoint: pick('winter') }],
    },
  };
}

export interface SlotRow {
  start: number;
  end: number;
  hours: number;
  requested: number | string;
  used: number | string;
  display: string;
  watts: number;
  dataType: DataType;
  kWhPerDay: number;
  correction?: string;
  error?: string;
}

export interface SeasonResult {
  /** identifiant de la période (= id de saison pour un programme saisonnier) */
  key: string;
  season: SeasonDef;
  slots: SlotRow[];
  hoursPerDay: number;
  kWhPerDay: number;
  days: number;
  hours: number;
  kWh: number;
  cost: number;
  avgSetpoint: number | null; // moyenne pondérée de la consigne (% vitesse ou % fréquence), null pour les régimes
  avgPowerW: number;
}

export interface VariableResult extends EnergyResult {
  profileName: string;
  profileKind: 'pct_rpm' | 'pct_freq' | 'level';
  seasons: SeasonResult[];
  corrections: string[];
  avgSetpoint: number | null;
}

export interface VariableInput {
  model: VariableModel;
  profile: SpeedProfile;
  tariff: number;
  extras?: Extra[];
  allowBoost?: boolean;
  maxRpm?: number | null;
  exploratoryNote?: string;
  scenarioNote?: string;
}

export function computeVariable(input: VariableInput): VariableResult {
  const { model, profile, tariff } = input;
  const errors: string[] = [];
  const warnings: string[] = [];
  const corrections: string[] = [];
  if (!isFiniteNonNeg(tariff)) errors.push('Tarif invalide.');
  const periods = profilePeriods(profile);
  const totalDays = periods.reduce((t, s) => t + s.days, 0);
  if (totalDays !== 365) errors.push('Les périodes ne couvrent pas 365 jours.');
  let anyEstimate = false;

  const seasons: SeasonResult[] = periods.map((per) => {
    const season: SeasonDef = { id: per.season, label: per.label, months: per.months, days: per.days };
    const slotsIn = per.slots;
    const v = validateSlots(slotsIn);
    v.forEach((e) => errors.push(`${season.label} : ${e}`));
    const slots: SlotRow[] = slotsIn.map((s) => {
      const r = resolvePower(model, s.setpoint, { allowBoost: input.allowBoost, maxRpm: input.maxRpm });
      const hours = slotDuration(s);
      if (r.error) errors.push(`${season.label} ${fmtH(s.start)}–${fmtH(s.end)} : ${r.error}`);
      if (r.correction) corrections.push(`${season.label} ${fmtH(s.start)}–${fmtH(s.end)} : ${r.correction}`);
      if (ESTIMATE_TYPES.includes(r.dataType)) anyEstimate = true;
      return {
        start: s.start,
        end: s.end,
        hours,
        requested: s.setpoint,
        used: r.setpointUsed,
        display: r.display,
        watts: r.watts,
        dataType: r.dataType,
        kWhPerDay: (r.watts * hours) / 1000,
        correction: r.correction,
        error: r.error,
      };
    });
    // heures de marche : les plages « arrêt » ne comptent pas
    const running = slots.filter((s) => !isStop(s.used));
    const hoursPerDay = running.reduce((t, s) => t + s.hours, 0);
    const kWhPerDay = slots.reduce((t, s) => t + s.kWhPerDay, 0);
    const kWh = kWhPerDay * season.days;
    const numeric = running.every((s) => typeof s.used === 'number');
    const avgSetpoint = numeric && hoursPerDay > 0 ? running.reduce((t, s) => t + (s.used as number) * s.hours, 0) / hoursPerDay : null;
    return {
      key: per.key,
      season,
      slots,
      hoursPerDay,
      kWhPerDay,
      days: season.days,
      hours: hoursPerDay * season.days,
      kWh,
      cost: kWh * tariff,
      avgSetpoint,
      avgPowerW: hoursPerDay > 0 ? (kWhPerDay * 1000) / hoursPerDay : NaN,
    };
  });

  const ex = extrasEnergy(input.extras ?? [], errors);
  if (ex > 0) warnings.push('Ajouts personnalisés inclus (démarrages, cycles, contre-lavages…).');
  const hours = seasons.reduce((t, s) => t + s.hours, 0);
  const baseKWh = seasons.reduce((t, s) => t + s.kWh, 0);
  const winterKWh = seasons.filter((s) => s.season.id === 'winter').reduce((t, s) => t + s.kWh, 0);
  const seasonKWh = baseKWh - winterKWh;
  const kWh = baseKWh + ex;
  const numericAll = seasons.every((s) => s.avgSetpoint !== null || s.hoursPerDay === 0);
  const avgSetpoint = numericAll && hours > 0 ? seasons.reduce((t, s) => t + (s.avgSetpoint ?? 0) * s.hours, 0) / hours : null;
  if (anyEstimate) warnings.push('Estimation : certaines puissances sont interpolées ou estimées, pas des données constructeur directes.');
  if (input.exploratoryNote) warnings.push(input.exploratoryNote);
  if (input.scenarioNote) warnings.push(input.scenarioNote);
  const ok = errors.length === 0;
  return {
    ok,
    errors,
    warnings,
    corrections,
    profileName: profile.name,
    profileKind: model.unit,
    seasons,
    hours,
    kWh: ok ? kWh : NaN,
    cost: ok ? kWh * tariff : NaN,
    seasonKWh,
    winterKWh,
    seasonCost: seasonKWh * tariff,
    winterCost: winterKWh * tariff,
    avgPowerW: hours > 0 ? (baseKWh * 1000) / hours : NaN,
    avgSetpoint,
    extrasKWh: ex,
    isEstimate: anyEstimate,
  };
}

/** Prépare l'entrée de calcul d'une pompe variable du catalogue, en adaptant le profil à ses fonctions réelles. */
export function variableInputForPump(
  pump: Pump,
  generalProfile: SpeedProfile,
  tariff: number,
  opts: { extras?: Extra[]; allowBoost?: boolean; levelBySeason?: Partial<Record<SeasonId, string>>; profileOverride?: SpeedProfile | null } = {}
): VariableInput | { error: string } {
  const model = pump.variableModel;
  if (!model) return { error: `La pompe ${pump.sku} n'a pas de modèle de puissance renseigné (points, fréquence ou régimes). Compléter la fiche dans le catalogue.` };
  const custom = opts.profileOverride ?? null;
  if (model.kind === 'levels') {
    return {
      model,
      profile: custom ?? levelProfileFor(model, opts.levelBySeason),
      tariff,
      extras: opts.extras,
      scenarioNote: 'Scénario de référence proposé (régime constant par période) : il ne prouve pas que ce régime suffit à filtrer le bassin. Si le débit est insuffisant, choisir le régime adapté.',
    };
  }
  if (model.kind === 'cubic_freq') {
    return {
      model,
      profile: custom ?? { ...generalProfile, name: `${generalProfile.name} (en % de fréquence)` },
      tariff,
      extras: opts.extras,
      scenarioNote: 'Scénario de simulation à valider selon le cycle Evopool et les réglages réellement programmables (puissances intermédiaires : interpolation cubique estimative entre les bornes ESPA).',
    };
  }
  const maxRpm = pump.speedRange?.unit === 'rpm' ? pump.speedRange.max : null;
  return {
    model,
    profile: custom ?? generalProfile,
    tariff,
    extras: opts.extras,
    allowBoost: opts.allowBoost,
    maxRpm,
    exploratoryNote: model.exploratory,
  };
}

// ---------------------------------------------------------------- comparaison et retour sur investissement

export type RoiStatus = 'payback' | 'advantage_from_start' | 'equal' | 'no_payback' | 'purchase_advantage_erodes' | 'not_computable';

export interface Comparison {
  ok: boolean;
  A: number;
  B: number;
  D: number;
  S: number;
  savedKWh: number;
  pct: number | null;
  status: RoiStatus;
  paybackYears: number | null;
  erodeYears: number | null;
  horizons: { years: number; gross: number; net: number }[];
  cumulative: { n: number; fixed: number; variable: number }[];
  intersection: { n: number; cost: number } | null;
}

export function compare(
  A: number,
  B: number,
  fixed: { kWh: number; cost: number; ok: boolean },
  variable: { kWh: number; cost: number; ok: boolean }
): Comparison {
  const D = B - A;
  const ok = fixed.ok && variable.ok && Number.isFinite(A) && Number.isFinite(B);
  const S = fixed.cost - variable.cost;
  const savedKWh = fixed.kWh - variable.kWh;
  const pct = ok && fixed.kWh > 0 ? ((fixed.kWh - variable.kWh) / fixed.kWh) * 100 : null;
  let status: RoiStatus = 'not_computable';
  let paybackYears: number | null = null;
  let erodeYears: number | null = null;
  if (ok) {
    if (D > 0 && S > 0) {
      status = 'payback';
      paybackYears = D / S;
    } else if (D <= 0 && S >= 0) status = D === 0 && S === 0 ? 'equal' : 'advantage_from_start';
    else if (D < 0 && S < 0) {
      status = 'purchase_advantage_erodes';
      erodeYears = D / S;
    } else status = 'no_payback'; // S ≤ 0 et D ≥ 0
  }
  const horizons = [1, 5, 10].map((y) => ({ years: y, gross: S * y, net: S * y - D }));
  const cumulative = Array.from({ length: 11 }, (_, n) => ({ n, fixed: A + n * fixed.cost, variable: B + n * variable.cost }));
  let intersection: Comparison['intersection'] = null;
  if (ok && S !== 0) {
    const n = D / S;
    if (n > 0 && n <= 10) intersection = { n, cost: A + n * fixed.cost };
  }
  return { ok, A, B, D, S, savedKWh, pct, status, paybackYears, erodeYears, horizons, cumulative, intersection };
}
