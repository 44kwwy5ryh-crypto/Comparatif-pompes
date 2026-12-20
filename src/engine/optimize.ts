// Optimisation des programmes de filtration (pur, sans rendu).
// Principe : pour chaque période, atteindre un volume d'eau filtré par jour visé avec le programme
// le moins énergivore, dans les limites documentées de la pompe et les contraintes de l'installation.
// Le débit n'est JAMAIS déduit des CV : il vient du catalogue (débit à une hauteur donnée) ou d'une saisie.
//   pompe fixe   : volume/jour = débit × heures de marche
//   pompe variable : débit estimé = débit nominal × % vitesse / 100 (loi d'affinité)
//                    volume/jour = Σ débit × durée des plages ; énergie/jour = Σ puissance × durée des plages
import { resolvePower, SEASONS } from './engine';
import { flowAt, SEASON_OF_MONTH, setpointLimits, Targets } from './hydraulics';
import type { FixedMonth, ProfilePeriod, SeasonId, Slot, SpeedProfile, VariableModel } from './types';
import { STOP } from './types';

export type OptimMode = 'standard' | 'reference' | 'volume';

/** Besoin de filtration d'une période : volume d'eau à filtrer par jour. */
export interface Need {
  key: string;
  season: SeasonId;
  label: string;
  months: string;
  days: number;
  m3PerDay: number;
  /** durée de marche de la pompe de référence (mode « adapter à la pompe de référence ») */
  refHours?: number;
}

export interface OptimOptions {
  /** autoriser des périodes d'arrêt (sinon marche 24 h/24) */
  allowStops: boolean;
  /** débit minimal à respecter en marche (skimmers, électrolyseur, PAC…), m³/h ; null = aucun */
  minFlow: number | null;
  /** durée minimale de marche par jour (traitement, électrolyseur…), h */
  minHours: number;
  /** hivernage actif : marche continue, sans arrêt */
  winterNoStop: boolean;
  allowBoost?: boolean;
  /** centre des plages de marche (heures chaudes de la journée) */
  centerHour?: number;
}

export const DEFAULT_OPTIM_OPTIONS: OptimOptions = { allowStops: false, minFlow: null, minHours: 0, winterNoStop: false, centerHour: 14 };

export interface PeriodPlan extends Need {
  speed: number; // % de vitesse (ou de fréquence)
  hours: number; // heures de marche par jour
  watts: number; // puissance absorbée à cette consigne
  achieved: number; // m³ filtrés par jour
  ratio: number; // achieved / besoin
  status: 'ok' | 'excess' | 'insufficient';
}

export interface VariablePlan {
  profile: SpeedProfile | null;
  plans: PeriodPlan[];
  error?: string;
  minSpeed?: number;
  maxSpeed?: number;
}

const MONTHS = Object.keys(SEASON_OF_MONTH);
const WINTER = ['Novembre', 'Décembre', 'Janvier', 'Février', 'Mars'];

function monthsLabel(months: string[]): string {
  if (months.length === WINTER.length && WINTER.every((m) => months.includes(m))) return 'Novembre à mars';
  const sorted = [...months].sort((a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b));
  if (sorted.length === 1) return sorted[0];
  return sorted.slice(0, -1).join(', ') + ' et ' + sorted[sorted.length - 1].toLowerCase();
}

/** Besoins du mode « adapter à la pompe de référence » : le volume filtré chaque jour par la pompe fixe, mois par mois. */
export function needsFromFixed(schedule: FixedMonth[], qFixed: number): Need[] {
  const groups = new Map<string, { season: SeasonId; hours: number; months: string[]; days: number }>();
  for (const m of schedule) {
    const season = SEASON_OF_MONTH[m.month];
    const k = `${season}|${m.hoursPerDay}`;
    const g = groups.get(k) ?? { season, hours: m.hoursPerDay, months: [], days: 0 };
    g.months.push(m.month);
    g.days += m.days;
    groups.set(k, g);
  }
  return [...groups.entries()].map(([k, g]) => ({
    key: k,
    season: g.season,
    label: monthsLabel(g.months),
    months: SEASONS.find((s) => s.id === g.season)!.label,
    days: g.days,
    m3PerDay: qFixed * g.hours,
    refHours: g.hours,
  }));
}

/** Besoins du mode « adapter au volume du bassin » : objectif de renouvellements × volume, par saison. */
export function needsFromVolume(volume: number, targets: Targets): Need[] {
  return SEASONS.map((s) => ({ key: s.id, season: s.id, label: s.label, months: s.months, days: s.days, m3PerDay: targets[s.id] * volume }));
}

/** Plages d'une journée : marche centrée sur les heures chaudes, arrêt le reste du temps. */
export function windowSlots(speed: number, hours: number, center = 14): Slot[] {
  if (hours >= 24 - 1e-9) return [{ start: 0, end: 24, setpoint: speed }];
  if (hours <= 1e-9) return [{ start: 0, end: 24, setpoint: STOP }];
  const st = (((center - hours / 2) % 24) + 24) % 24;
  const en = (st + hours) % 24;
  return [{ start: st, end: en, setpoint: speed }, { start: en, end: st, setpoint: STOP }];
}

/**
 * Programme le moins énergivore pour une pompe variable.
 * Pour chaque période : vitesse constante, la plus économe par m³ filtré (puissance / débit minimale),
 * compatible avec la durée disponible (24 h, ou moins si les arrêts sont autorisés), la vitesse
 * minimale documentée et le débit minimal des équipements.
 */
export function planVariable(needs: Need[], model: VariableModel, qFull: number | null, opts: OptimOptions, name: string): VariablePlan {
  if (model.kind === 'levels') return { profile: null, plans: [], error: 'Pompe à régimes (bas, moyen, haut) : le débit de chaque régime n’est pas documenté, l’optimisation n’est pas possible. Choisir le régime manuellement.' };
  if (qFull === null || !(qFull > 0)) return { profile: null, plans: [], error: 'Débit de la pompe variable inconnu : le saisir dans « Personnaliser la filtration » (il n’est jamais déduit de la puissance en CV).' };
  const lim = setpointLimits(model, opts.allowBoost);
  if (!lim) return { profile: null, plans: [], error: 'Limites de fonctionnement de la pompe inconnues.' };
  const floor = opts.minFlow && opts.minFlow > 0 ? (opts.minFlow * 100) / qFull : 0;
  const sMin = Math.max(lim.min, floor);
  if (sMin > lim.max + 1e-9) return { profile: null, plans: [], error: `Le débit minimal demandé (${fmt(opts.minFlow!)} m³/h) dépasse le débit de la pompe à pleine vitesse (${fmt(qFull)} m³/h).` };

  const P = (sp: number) => resolvePower(model, sp, { allowBoost: opts.allowBoost }).watts;
  // points de cassure de la courbe de puissance (interpolation linéaire) ; grille fine pour un modèle continu
  const breaks: number[] = model.kind === 'points'
    ? model.points.filter((p) => typeof p.setpoint === 'number' && (opts.allowBoost || !p.boostOnly)).map((p) => p.setpoint as number)
    : Array.from({ length: Math.round((lim.max - lim.min) * 2) + 1 }, (_, i) => lim.min + i / 2);

  const plans: PeriodPlan[] = needs.map((need) => {
    const V = need.m3PerDay;
    const stopsOk = opts.allowStops && !(opts.winterNoStop && need.season === 'winter');
    const tMin = stopsOk ? Math.min(24, Math.max(0, opts.minHours)) : 24;
    let speed: number;
    let hours: number;
    if (!(V > 0)) {
      speed = sMin;
      hours = tMin;
    } else {
      const s24 = (V * 100) / (qFull * 24); // vitesse pour filtrer V en 24 h
      const lo = Math.max(sMin, s24);
      if (lo > lim.max + 1e-9) {
        speed = lim.max;
        hours = 24;
      } else if (tMin >= 24) {
        speed = lo;
        hours = 24;
      } else {
        const hi = tMin > 0 ? Math.min(lim.max, (V * 100) / (qFull * tMin)) : lim.max;
        if (hi < lo - 1e-9) {
          speed = lo;
          hours = tMin;
        } else {
          const cands = [lo, hi, ...breaks.filter((b) => b > lo && b < hi)];
          speed = lo;
          let best = P(lo) / lo;
          for (const c of cands) {
            const e = P(c) / c; // énergie par m³ ∝ puissance / débit
            if (e < best - 1e-12 || (Math.abs(e - best) <= 1e-12 && c < speed)) { best = e; speed = c; }
          }
          hours = Math.min(24, (V * 100) / (qFull * speed));
        }
      }
    }
    const achieved = flowAt(speed, qFull) * hours;
    const ratio = V > 0 ? achieved / V : achieved > 0 ? Infinity : 1;
    const status: PeriodPlan['status'] = V > 0 && achieved < V * (1 - 1e-6) ? 'insufficient' : ratio > 1 + 1e-6 ? 'excess' : 'ok';
    return { ...need, speed, hours, watts: hours > 0 ? P(speed) : 0, achieved, ratio, status };
  });

  const periods: ProfilePeriod[] = plans.map((p) => ({ key: p.key, season: p.season, label: p.label, months: p.months, days: p.days, slots: windowSlots(p.speed, p.hours, opts.centerHour ?? 14) }));
  const seasons = {} as Record<SeasonId, Slot[]>;
  for (const s of SEASONS) seasons[s.id] = periods.find((p) => p.season === s.id)?.slots ?? [{ start: 0, end: 24, setpoint: STOP }];
  return { profile: { id: 'optimized', name, seasons, periods }, plans, minSpeed: sMin, maxSpeed: lim.max };
}

export interface FixedPlan {
  schedule: FixedMonth[];
  plans: { season: SeasonId; label: string; need: number; hours: number; achieved: number; ratio: number; status: 'ok' | 'excess' | 'insufficient' }[];
}

/** Pompe fixe en mode « adapter au volume » : durée de marche = besoin / débit, bornée entre la durée minimale et 24 h. */
export function planFixed(schedule: FixedMonth[], qFixed: number, volume: number, targets: Targets, minHours = 0): FixedPlan {
  const hoursFor = (season: SeasonId) => {
    const need = targets[season] * volume;
    return Math.min(24, Math.max(minHours, need / qFixed));
  };
  const out = schedule.map((m) => ({ ...m, hoursPerDay: hoursFor(SEASON_OF_MONTH[m.month]) }));
  const plans = SEASONS.map((s) => {
    const need = targets[s.id] * volume;
    const hours = hoursFor(s.id);
    const achieved = qFixed * hours;
    const ratio = need > 0 ? achieved / need : 1;
    return { season: s.id, label: s.label, need, hours, achieved, ratio, status: (achieved < need * (1 - 1e-6) ? 'insufficient' : ratio > 1 + 1e-6 ? 'excess' : 'ok') as 'ok' | 'excess' | 'insufficient' };
  });
  return { schedule: out, plans };
}

const fmt = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
