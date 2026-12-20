import { describe, expect, it } from 'vitest';
import { compare, computeFixed, computeVariable, validateSlots } from './engine';
import { DEFAULT_FIXED_SCHEDULE, DEFAULT_VARIABLE_PROFILE } from '../data/defaults';
import { INITIAL_CATALOG } from '../data/catalog';
import { DEFAULT_TURNOVER_TARGETS, variableDailyFlow } from './hydraulics';
import { DEFAULT_OPTIM_OPTIONS, needsFromFixed, needsFromVolume, planFixed, planVariable } from './optimize';
import { STOP } from './types';
import type { VariableModel } from './types';

const T = 0.2001;
const pump = (sku: string) => INITIAL_CATALOG.find((p) => p.sku === sku)!;
const close = (a: number, b: number, d = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(d);
const eflo = pump('440718'); // E-Flo 0,75 CV fixe : 800 W, 13,4 m³/h à 8 mCE, 539 €
const vstd = pump('440722'); // E-Flo VSTD 1,5 CV : 1520 W max, 21 m³/h à 10 mCE, 1299 €
const model = vstd.variableModel!;
const run = (profile = DEFAULT_VARIABLE_PROFILE) => computeVariable({ model, profile, tariff: T });

describe('exemple de contrôle : bassin 40 m³, E-Flo 0,75 CV fixe / E-Flo VSTD', () => {
  it('programmes standards : 508,41 €/an et 586,33 €/an', () => {
    expect(eflo.p1W).toBe(800);
    expect(eflo.flowM3h).toBe(13.4);
    expect(vstd.flowM3h).toBe(21);
    close(computeFixed(800, 'max', DEFAULT_FIXED_SCHEDULE, T).cost, 508.41, 0.005);
    close(run().cost, 586.33, 0.005);
  });

  it('40 % 24 h/24 : 324,28 €/an', () => {
    const flat = { id: 'flat', name: '40 %', seasons: { high: [{ start: 0, end: 24, setpoint: 40 }], mid: [{ start: 0, end: 24, setpoint: 40 }], winter: [{ start: 0, end: 24, setpoint: 40 }] } };
    close(run(flat).cost, 324.28, 0.005);
  });

  it('volume filtré équivalent à la pompe fixe, arrêts autorisés : ≈ 954 kWh, 191 €, 318 €/an, 62,5 %, 2,4 ans', () => {
    const needs = needsFromFixed(DEFAULT_FIXED_SCHEDULE, 13.4);
    const plan = planVariable(needs, model, 21, { ...DEFAULT_OPTIM_OPTIONS, allowStops: true }, 'optimisé');
    expect(plan.profile).not.toBeNull();
    const by = (label: string) => plan.plans.find((p) => p.label === label)!;
    // tableau de contrôle : durées et vitesses
    close(by('Novembre à mars').hours, (13.4 * 4) / 8.4); // 6 h 23
    expect(by('Novembre à mars').speed).toBe(40);
    close(by('Avril').hours, (13.4 * 8) / 8.4); // 12 h 46
    close(by('Mai et octobre').hours, (13.4 * 10) / 8.4); // 15 h 57
    close(by('Juin').hours, (13.4 * 12) / 8.4); // 19 h 09
    close(by('Septembre').hours, (13.4 * 12) / 8.4);
    close(by('Juillet et août').hours, 24);
    close(by('Juillet et août').speed, (13.4 * 16 * 100) / (21 * 24)); // 42,54 %
    for (const p of plan.plans) close(p.achieved, p.m3PerDay, 1e-9); // même volume que la pompe fixe
    for (const per of plan.profile!.periods!) expect(validateSlots(per.slots)).toEqual([]);

    const v = run(plan.profile!);
    expect(v.ok).toBe(true);
    close(v.kWh, 953.8, 0.5);
    close(v.cost, 191, 0.5);
    const f = computeFixed(800, 'max', DEFAULT_FIXED_SCHEDULE, T);
    const c = compare(539, 1299, f, v);
    close(c.S, 318, 1);
    close(c.pct!, 62.5, 0.1);
    close(c.paybackYears!, 2.4, 0.05);
    // le volume filtré calculé par le module hydraulique est bien celui de la pompe fixe
    const fl = variableDailyFlow(plan.profile!, model, 21, 40)!;
    close(fl.find((x) => x.key === needs.find((n) => n.label === 'Juillet et août')!.key)!.m3PerDay, 13.4 * 16, 1e-9);
  });

  it('sans arrêt : 24 h/24 à la vitesse minimale, filtration excédentaire signalée', () => {
    const plan = planVariable(needsFromFixed(DEFAULT_FIXED_SCHEDULE, 13.4), model, 21, DEFAULT_OPTIM_OPTIONS, 'optimisé');
    const w = plan.plans.find((p) => p.label === 'Novembre à mars')!;
    expect(w.hours).toBe(24);
    expect(w.speed).toBe(40);
    expect(w.status).toBe('excess');
    close(w.ratio, (8.4 * 24) / (13.4 * 4));
  });

  it('adapter au volume : mêmes objectifs (3 / 2 / 1) pour les deux pompes', () => {
    const fp = planFixed(DEFAULT_FIXED_SCHEDULE, 13.4, 40, DEFAULT_TURNOVER_TARGETS);
    close(fp.schedule.find((m) => m.month === 'Juillet')!.hoursPerDay, 120 / 13.4);
    close(fp.schedule.find((m) => m.month === 'Janvier')!.hoursPerDay, 40 / 13.4);
    const plan = planVariable(needsFromVolume(40, DEFAULT_TURNOVER_TARGETS), model, 21, { ...DEFAULT_OPTIM_OPTIONS, allowStops: true }, 'volume');
    for (const p of plan.plans) {
      close(p.achieved, DEFAULT_TURNOVER_TARGETS[p.season] * 40, 1e-9);
      expect(p.speed).toBe(40);
    }
    const f = computeFixed(800, 'max', fp.schedule, T);
    const v = run(plan.profile!);
    expect(f.ok && v.ok).toBe(true);
    close(v.kWh, (120 / 8.4) * 0.185 * 92 + (80 / 8.4) * 0.185 * 122 + (40 / 8.4) * 0.185 * 151, 1e-6);
  });
});

describe('optimisation : limites et contraintes', () => {
  it('pompe insuffisante : vitesse maximale 24 h/24, statut « insuffisant »', () => {
    const plan = planVariable(needsFromVolume(400, DEFAULT_TURNOVER_TARGETS), model, 21, DEFAULT_OPTIM_OPTIONS, 'x');
    const h = plan.plans.find((p) => p.season === 'high')!;
    expect(h.speed).toBe(100);
    expect(h.hours).toBe(24);
    expect(h.status).toBe('insufficient');
  });
  it('débit minimal des équipements : vitesse plancher', () => {
    const plan = planVariable(needsFromVolume(40, DEFAULT_TURNOVER_TARGETS), model, 21, { ...DEFAULT_OPTIM_OPTIONS, allowStops: true, minFlow: 10.5 }, 'x');
    for (const p of plan.plans) expect(p.speed).toBeGreaterThanOrEqual(50 - 1e-9);
  });
  it('durée minimale de marche et hivernage sans arrêt respectés', () => {
    const plan = planVariable(needsFromVolume(20, DEFAULT_TURNOVER_TARGETS), model, 21, { ...DEFAULT_OPTIM_OPTIONS, allowStops: true, minHours: 6, winterNoStop: true }, 'x');
    for (const p of plan.plans) expect(p.hours).toBeGreaterThanOrEqual(6 - 1e-9);
    expect(plan.plans.find((p) => p.season === 'winter')!.hours).toBe(24);
  });
  it('débit minimal supérieur au débit de la pompe : refusé', () => {
    expect(planVariable(needsFromVolume(40, DEFAULT_TURNOVER_TARGETS), model, 21, { ...DEFAULT_OPTIM_OPTIONS, minFlow: 30 }, 'x').error).toBeTruthy();
  });
  it('pompe à régimes ou débit inconnu : pas d’optimisation inventée', () => {
    expect(planVariable(needsFromVolume(40, DEFAULT_TURNOVER_TARGETS), pump('440828').variableModel!, 18, DEFAULT_OPTIM_OPTIONS, 'x').error).toBeTruthy();
    expect(planVariable(needsFromVolume(40, DEFAULT_TURNOVER_TARGETS), model, null, DEFAULT_OPTIM_OPTIONS, 'x').error).toBeTruthy();
  });
  it('plage « arrêt » : 0 W, ni heure de marche ni débit', () => {
    const prof = { id: 'p', name: 'p', seasons: { high: [{ start: 8, end: 20, setpoint: 50 }, { start: 20, end: 8, setpoint: STOP }], mid: [{ start: 0, end: 24, setpoint: 50 }], winter: [{ start: 0, end: 24, setpoint: 50 }] } };
    const v = run(prof);
    expect(v.ok).toBe(true);
    const h = v.seasons.find((s) => s.key === 'high')!;
    expect(h.hoursPerDay).toBe(12);
    close(h.kWhPerDay, 0.275 * 12);
    close(h.avgSetpoint!, 50);
    close(variableDailyFlow(prof, model, 21, 40)!.find((x) => x.season === 'high')!.m3PerDay, 10.5 * 12);
  });
  it('courbe non convexe : la vitesse la plus économe par m³ est retenue', () => {
    const m: VariableModel = { kind: 'points', unit: 'pct_rpm', belowMin: 'error', points: [{ setpoint: 40, unit: 'pct_rpm', watts: 300, dataType: 'estimee' }, { setpoint: 60, unit: 'pct_rpm', watts: 320, dataType: 'estimee' }, { setpoint: 100, unit: 'pct_rpm', watts: 1500, dataType: 'estimee' }] };
    const plan = planVariable([{ key: 'k', season: 'mid', label: 'k', months: '', days: 365, m3PerDay: 50 }], m, 20, { ...DEFAULT_OPTIM_OPTIONS, allowStops: true }, 'x');
    expect(plan.plans[0].speed).toBe(60); // 320/60 < 300/40
  });
});
