import { describe, expect, it } from 'vitest';
import { INITIAL_CATALOG } from '../data/catalog';
import { DEFAULT_FIXED_SCHEDULE, DEFAULT_TARIFF, DEFAULT_VARIABLE_PROFILE } from '../data/defaults';
import { DEFAULT_TURNOVER_TARGETS } from '../engine/hydraulics';
import { EMPTY_SIM, runSimulation, Settings, SimInput } from './simulation';

const settings: Settings = {
  tariff: DEFAULT_TARIFF,
  fixedSchedule: DEFAULT_FIXED_SCHEDULE,
  profile: DEFAULT_VARIABLE_PROFILE,
  allowBoost: false,
  levelBySeason: {},
  extrasFixed: [],
  extrasVariable: [],
  turnoverTargets: DEFAULT_TURNOVER_TARGETS,
};
// Exemple de contrôle : bassin 40 m³, E-Flo fixe 0,75 CV (440718) vs E-Flo VSTD (440722)
const base: SimInput = { ...EMPTY_SIM, fixedSku: '440718', varSku: '440722', volume: '40' };
const run = (p: Partial<SimInput>) => runSimulation('new', { ...base, ...p }, settings, INITIAL_CATALOG)!;

describe('modes de programme (simulation complète)', () => {
  it('programme standard : 508,41 € / 586,33 €, alerte de surdimensionnement', () => {
    const s = run({});
    expect(s.fixed.result!.cost).toBeCloseTo(508.41, 2);
    expect(s.variable.result!.cost).toBeCloseTo(586.33, 2);
    expect(s.optim.active).toBe(false);
    expect(s.optim.alerts.some((a) => a.text.startsWith('Cette pompe présente un débit important'))).toBe(true);
  });

  it('adapter à la pompe de référence, sans arrêt : 40 % 24 h/24 (42,54 % en juillet-août), proposer les arrêts', () => {
    const s = run({ optimMode: 'reference' });
    expect(s.optim.active).toBe(true);
    // 40 % 24 h/24 toute l'année = 324,28 € ; mais en juillet-août 40 % ne filtre que 201,6 m³/j < 214,4 m³/j
    // de la pompe fixe : 42,54 % sur ces 62 jours → + 34,0 kWh
    expect(s.variable.result!.cost).toBeCloseTo(331.09, 2);
    expect(s.optim.suggestStops).toBe(true);
    expect(s.fixed.result!.cost).toBeCloseTo(508.41, 2); // pompe fixe inchangée
  });

  it('adapter à la pompe de référence, arrêts autorisés : ≈ 954 kWh, 191 €, −62,5 %, 2,4 ans', () => {
    const s = run({ optimMode: 'reference', allowStops: true });
    const c = s.comparison!;
    expect(s.variable.result!.kWh).toBeCloseTo(953.8314, 3);
    expect(s.variable.result!.cost).toBeCloseTo(190.86, 2);
    expect(c.S).toBeCloseTo(317.55, 2);
    expect(c.pct).toBeCloseTo(62.46, 2);
    expect(c.paybackYears).toBeCloseTo(2.393, 3);
    // volume filtré identique à celui de la pompe fixe chaque mois
    const fixedJuly = s.flow.fixed!.find((x) => x.season === 'high')!;
    expect(fixedJuly.m3PerDay).toBeGreaterThan(0);
    const juil = s.optim.plans!.find((p) => p.label === 'Juillet et août')!;
    expect(juil.hours).toBe(24);
    expect(juil.speed).toBeCloseTo(42.54, 2);
  });

  it('adapter au volume : les deux pompes visent les mêmes renouvellements', () => {
    const s = run({ optimMode: 'volume', allowStops: true });
    expect(s.optim.fixedOptimized).toBe(true);
    const fh = s.flow.fixed!.find((x) => x.season === 'high')!;
    const vh = s.flow.variableBySeason!.find((x) => x.season === 'high')!;
    expect(fh.turnovers).toBeCloseTo(3, 6);
    expect(vh.turnovers).toBeCloseTo(3, 6);
    // pompe fixe : 3 × 40 / 13,4 h par jour en haute saison
    expect(s.fixedSchedule.find((m) => m.month === 'Juillet')!.hoursPerDay).toBeCloseTo(120 / 13.4, 9);
  });

  it('adapter au volume sans volume : programme standard conservé et signalé', () => {
    const s = run({ optimMode: 'volume', volume: '' });
    expect(s.optim.active).toBe(false);
    expect(s.optim.blocked).toMatch(/volume du bassin/);
    expect(s.variable.result!.cost).toBeCloseTo(586.33, 2);
  });

  it('un programme modifié à la main remplace le programme optimisé', () => {
    const opt = run({ optimMode: 'reference', allowStops: true });
    const custom = { key: '440722', profile: { ...DEFAULT_VARIABLE_PROFILE, id: 'custom', name: 'Programme personnalisé' }, multiLevelConfirmed: false, optimized: false, notes: [] };
    const s = run({ optimMode: 'reference', allowStops: true, custom });
    expect(s.customActive).toBe(true);
    expect(s.optim.active).toBe(false);
    expect(s.variable.result!.cost).not.toBeCloseTo(opt.variable.result!.cost, 1);
  });
});
