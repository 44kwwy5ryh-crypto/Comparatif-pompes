// Outils purs pour la personnalisation des programmes et l'estimation hydraulique.
// Aucune dépendance au rendu. Le débit n'est JAMAIS déduit de la puissance en CV.
import { profilePeriods, SEASONS, slotDuration } from './engine';
import type { FixedMonth, SeasonId, Slot, SpeedProfile, VariableModel } from './types';
import { STOP } from './types';

export interface SetpointLimits {
  min: number;
  max: number;
  unit: 'pct_rpm' | 'pct_freq';
}

/** Domaine de consigne autorisé par les données du modèle (pas d'extrapolation, boost exclu sauf autorisation). */
export function setpointLimits(model: VariableModel, allowBoost = false): SetpointLimits | null {
  if (model.kind === 'levels') return null;
  if (model.kind === 'cubic_freq') return { min: model.sMin * 100, max: 100, unit: 'pct_freq' };
  const pts = model.points.filter((p) => typeof p.setpoint === 'number' && (allowBoost || !p.boostOnly)).map((p) => p.setpoint as number);
  if (!pts.length) return null;
  return { min: Math.min(...pts), max: Math.max(...pts), unit: 'pct_rpm' };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Plages d'une période (clé = id de saison, ou clé de période pour un programme par périodes). */
export function getPeriodSlots(profile: SpeedProfile, key: string): Slot[] {
  return profilePeriods(profile).find((p) => p.key === key)?.slots ?? [];
}

/** Remplace les plages d'une période, quel que soit le format du programme. */
export function setPeriodSlots(profile: SpeedProfile, key: string, slots: Slot[]): SpeedProfile {
  if (profile.periods && profile.periods.length) return { ...profile, periods: profile.periods.map((p) => (p.key === key ? { ...p, slots } : p)) };
  return { ...profile, seasons: { ...profile.seasons, [key]: slots } };
}

const clampSlot = (sl: Slot, limits: SetpointLimits | null): Slot => ({
  ...sl,
  setpoint: limits && typeof sl.setpoint === 'number' ? clamp(sl.setpoint, limits.min, limits.max) : sl.setpoint,
});

/** Copie du programme, consignes ramenées dans les limites du modèle (point de départ du mode personnalisé). */
export function clampProfile(profile: SpeedProfile, limits: SetpointLimits | null, name = 'Programme personnalisé'): SpeedProfile {
  const seasons = {} as Record<SeasonId, Slot[]>;
  for (const s of SEASONS) seasons[s.id] = (profile.seasons[s.id] ?? []).map((sl) => clampSlot(sl, limits));
  const out: SpeedProfile = { id: 'custom', name, seasons };
  if (profile.periods && profile.periods.length) out.periods = profile.periods.map((p) => ({ ...p, slots: p.slots.map((sl) => clampSlot(sl, limits)) }));
  return out;
}

/** Décale toutes les consignes d'une période de `delta` points, dans les limites du modèle (les arrêts restent des arrêts). */
export function shiftSeason(profile: SpeedProfile, season: SeasonId | string, delta: number, limits: SetpointLimits): SpeedProfile {
  const slots = getPeriodSlots(profile, season).map((sl) => (typeof sl.setpoint === 'number' ? { ...sl, setpoint: clamp(sl.setpoint + delta, limits.min, limits.max) } : sl));
  return setPeriodSlots(profile, season, slots);
}

/** Ajoute une plage en coupant la plus longue en deux : la couverture 24 h est conservée. */
export function splitLongestSlot(slots: Slot[]): Slot[] {
  if (!slots.length) return [{ start: 0, end: 24, setpoint: 50 }];
  let idx = 0;
  slots.forEach((s, i) => { if (slotDuration(s) > slotDuration(slots[idx])) idx = i; });
  const s = slots[idx];
  const d = slotDuration(s);
  if (d < 1) return slots;
  const mid = (s.start + Math.round(d / 2)) % 24;
  return [...slots.slice(0, idx), { ...s, end: mid }, { ...s, start: mid }, ...slots.slice(idx + 1)];
}

/** Supprime une plage et rend sa durée à la plage précédente (ordre circulaire) : pas de trou créé. */
export function removeSlot(slots: Slot[], i: number): Slot[] {
  if (slots.length <= 1) return slots;
  const prev = (i - 1 + slots.length) % slots.length;
  const out = slots.map((s) => ({ ...s }));
  out[prev].end = slots[i].end;
  out.splice(i, 1);
  if (out.length === 1) out[0] = { ...out[0], start: 0, end: 24 };
  return out;
}

/** Modifie la fin d'une plage et le début de la suivante ensemble (ou le début et la fin de la précédente). */
export function moveBoundary(slots: Slot[], i: number, edge: 'start' | 'end', hour: number): Slot[] {
  const out = slots.map((s) => ({ ...s }));
  const n = out.length;
  if (edge === 'end') {
    out[i].end = hour;
    if (n > 1) out[(i + 1) % n].start = hour;
  } else {
    out[i].start = hour;
    if (n > 1) out[(i - 1 + n) % n].end = hour;
  }
  return out;
}

// ---------------------------------------------------------------- débit et renouvellements

/** Débit estimé à une consigne : loi d'affinité Q ∝ vitesse (ou fréquence), à partir du débit à pleine vitesse. */
export function flowAt(setpointPct: number, qFull: number): number {
  return (qFull * setpointPct) / 100;
}

export interface SeasonFlow {
  season: SeasonId;
  /** clé de période (= id de saison pour un programme saisonnier) */
  key?: string;
  days?: number;
  m3PerDay: number;
  turnovers: number | null;
}

/** Volume filtré par jour pour chaque période d'un programme variable. null si le débit ne peut pas être estimé. */
export function variableDailyFlow(profile: SpeedProfile, model: VariableModel, qFull: number | null, volume: number | null): SeasonFlow[] | null {
  if (model.kind === 'levels' || qFull === null || !(qFull > 0)) return null;
  return profilePeriods(profile).map((p) => {
    const m3 = p.slots.reduce((t, sl) => (sl.setpoint === STOP ? t : typeof sl.setpoint === 'number' ? t + flowAt(sl.setpoint, qFull) * slotDuration(sl) : NaN), 0);
    return { season: p.season, key: p.key, days: p.days, m3PerDay: m3, turnovers: volume && volume > 0 && Number.isFinite(m3) ? m3 / volume : null };
  });
}

/** Mois de chaque période (identique aux périodes du profil variable). */
export const SEASON_OF_MONTH: Record<string, SeasonId> = {
  Janvier: 'winter', Février: 'winter', Mars: 'winter', Avril: 'mid', Mai: 'mid', Juin: 'high', Juillet: 'high', Août: 'high', Septembre: 'mid', Octobre: 'mid', Novembre: 'winter', Décembre: 'winter',
};

/** Volume filtré par jour (moyenne de la période) pour la pompe fixe : Q documenté × heures/jour. */
export function fixedDailyFlow(schedule: FixedMonth[], qFull: number | null, volume: number | null): SeasonFlow[] | null {
  if (qFull === null || !(qFull > 0)) return null;
  return SEASONS.map((s) => {
    const months = schedule.filter((m) => SEASON_OF_MONTH[m.month] === s.id);
    const days = months.reduce((t, m) => t + m.days, 0);
    const hours = months.reduce((t, m) => t + m.days * m.hoursPerDay, 0);
    const m3 = days > 0 ? (qFull * hours) / days : NaN;
    return { season: s.id, key: s.id, days, m3PerDay: m3, turnovers: volume && volume > 0 ? m3 / volume : null };
  });
}

// ---------------------------------------------------------------- optimisation facultative

export type Targets = Record<SeasonId, number>;
/** Objectifs de renouvellements par jour : hypothèses de départ modifiables, à valider par le vendeur. */
export const DEFAULT_TURNOVER_TARGETS: Targets = { high: 3, mid: 2, winter: 1 };

export interface OptimizeResult {
  profile: SpeedProfile | null;
  notes: string[];
  theoretical: boolean;
}

/**
 * Propose des consignes pour atteindre un nombre de renouvellements par jour, période par période.
 * Conserve la forme du programme (les écarts relatifs entre plages), ajuste toutes les consignes
 * proportionnellement, puis les borne aux limites documentées du modèle.
 */
export function optimizeForVolume(
  base: SpeedProfile,
  model: VariableModel,
  qFull: number | null,
  volume: number | null,
  targets: Targets,
  opts: { allowBoost?: boolean; headKnown: boolean; flowFromUser: boolean }
): OptimizeResult {
  const notes: string[] = [];
  if (!volume || !(volume > 0)) return { profile: null, notes: ['Renseigner le volume du bassin (m³) pour optimiser.'], theoretical: true };
  if (model.kind === 'levels') return { profile: null, notes: ['Optimisation impossible : le débit de chaque régime (bas, moyen, haut) n’est pas documenté. Choisir le régime manuellement, après vérification du débit réel.'], theoretical: true };
  if (qFull === null || !(qFull > 0)) return { profile: null, notes: ['Optimisation impossible sans débit de la pompe : saisir le débit à pleine vitesse (donnée complémentaire). Le débit n’est jamais déduit de la puissance en CV.'], theoretical: true };
  const limits = setpointLimits(model, opts.allowBoost);
  if (!limits) return { profile: null, notes: ['Limites de fonctionnement du modèle inconnues.'], theoretical: true };

  const seasons = {} as Record<SeasonId, Slot[]>;
  for (const s of SEASONS) {
    const slots = base.seasons[s.id].filter((sl) => typeof sl.setpoint === 'number');
    const target = targets[s.id];
    if (!(target > 0) || slots.length !== base.seasons[s.id].length) {
      seasons[s.id] = base.seasons[s.id];
      continue;
    }
    const needM3 = target * volume;
    // vitesse moyenne pondérée requise : Σ(q × s/100 × h) = besoin → s_moy = besoin × 100 / (q × 24)
    const needAvg = (needM3 * 100) / (qFull * 24);
    let k = 1;
    let out = slots.map((sl) => ({ ...sl }));
    for (let it = 0; it < 30; it++) {
      out = slots.map((sl) => ({ ...sl, setpoint: Math.round(clamp((sl.setpoint as number) * k, limits.min, limits.max)) }));
      const avg = out.reduce((t, sl) => t + (sl.setpoint as number) * slotDuration(sl), 0) / 24;
      if (Math.abs(avg - needAvg) < 0.5) break;
      if (avg <= 0) break;
      k *= needAvg / avg;
      if (!Number.isFinite(k)) break;
    }
    const avg = out.reduce((t, sl) => t + (sl.setpoint as number) * slotDuration(sl), 0) / 24;
    const got = (qFull * avg * 24) / 100 / volume;
    const label = s.label.toLowerCase();
    if (out.every((sl) => sl.setpoint === limits.max) && got < target - 0.05)
      notes.push(`${s.label} : même à vitesse maximale, ${fmt(got)} renouvellement(s)/jour au lieu de ${fmt(target)} visés. Pompe insuffisante pour ce volume ou objectif à revoir.`);
    else if (out.every((sl) => sl.setpoint === limits.min) && got > target + 0.05)
      notes.push(`${s.label} : la vitesse minimale documentée (${limits.min} %) donne déjà ${fmt(got)} renouvellement(s)/jour (objectif ${fmt(target)}).`);
    else notes.push(`${s.label} : consignes ajustées pour ≈ ${fmt(got)} renouvellement(s)/jour (objectif ${fmt(target)}) en ${label}.`);
    seasons[s.id] = out;
  }
  notes.push(`Consignes bornées aux limites documentées du modèle (${limits.min}–${limits.max} %${limits.unit === 'pct_freq' ? ' de fréquence' : ''}).`);
  const theoretical = true;
  notes.push(
    `Optimisation théorique : débit estimé par la loi d’affinité (débit proportionnel à la ${limits.unit === 'pct_freq' ? 'fréquence' : 'vitesse'}) à partir ${opts.flowFromUser ? 'du débit saisi' : 'du débit catalogue'}${opts.headKnown ? '' : ' donné sans hauteur manométrique'}. Le débit réel dépend des pertes de charge de l’installation : vérifier le débit minimal du filtre, des skimmers, du traitement et de la PAC.`
  );
  return { profile: { id: 'custom', name: 'Programme personnalisé (optimisé selon le volume)', seasons }, notes, theoretical };
}

const fmt = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Moyenne par saison (pondérée par les jours) de volumes filtrés calculés par période. */
export function flowBySeason(rows: SeasonFlow[] | null, volume: number | null): SeasonFlow[] | null {
  if (!rows) return null;
  return SEASONS.map((s) => {
    const r = rows.filter((x) => x.season === s.id);
    const days = r.reduce((t, x) => t + (x.days ?? 0), 0);
    const m3 = days > 0 ? r.reduce((t, x) => t + x.m3PerDay * (x.days ?? 0), 0) / days : r.length === 1 ? r[0].m3PerDay : NaN;
    return { season: s.id, key: s.id, days, m3PerDay: m3, turnovers: volume && volume > 0 && Number.isFinite(m3) ? m3 / volume : null };
  });
}
