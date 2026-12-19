import { describe, expect, it } from 'vitest';
import { compare, computeFixed, computeVariable, cubicFreqPower, parseFr, resolvePower, toWatts, validateSlots, variableInputForPump } from './engine';
import { DEFAULT_FIXED_SCHEDULE, DEFAULT_VARIABLE_PROFILE } from '../data/defaults';
import { INITIAL_CATALOG, genericVariablePump } from '../data/catalog';
import { validateCatalog } from '../storage/repository';
import type { Pump } from './types';

const T = 0.2001;
const pump = (sku: string) => INITIAL_CATALOG.find((p) => p.sku === sku)!;
const runPump = (p: Pump, tariff = T) => {
  const inp = variableInputForPump(p, DEFAULT_VARIABLE_PROFILE, tariff);
  if ('error' in inp) throw new Error(inp.error);
  return computeVariable(inp);
};
const close = (a: number, b: number, d = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(d);

describe('pompe fixe', () => {
  it('3176 h/an, 960 W → 3048,96 kWh, 610,096896 €', () => {
    const r = computeFixed(960, 'max', DEFAULT_FIXED_SCHEDULE, T);
    expect(r.hours).toBe(3176);
    close(r.kWh, 3048.96);
    close(r.cost, 610.096896);
    expect(DEFAULT_FIXED_SCHEDULE.filter((m) => !['Novembre', 'Décembre', 'Janvier', 'Février', 'Mars'].includes(m.month)).reduce((t, m) => t + m.days * m.hoursPerDay, 0)).toBe(2572);
    close(r.seasonKWh + r.winterKWh, r.kWh);
  });
  it('P1 non renseignée → non calculable, jamais 0', () => {
    const r = computeFixed(null, 'manquante', DEFAULT_FIXED_SCHEDULE, T);
    expect(r.ok).toBe(false);
    expect(Number.isNaN(r.kWh)).toBe(true);
  });
  it('durée hors 0–24 h refusée', () => {
    const s = DEFAULT_FIXED_SCHEDULE.map((m, i) => (i === 0 ? { ...m, hoursPerDay: 25 } : m));
    expect(computeFixed(960, 'max', s, T).ok).toBe(false);
  });
  it('changement de tarif', () => {
    close(computeFixed(960, 'max', DEFAULT_FIXED_SCHEDULE, 0.25).cost, 3048.96 * 0.25);
  });
});

describe('pompe variable', () => {
  it('profil générique 1 CV', () => {
    const r = runPump(genericVariablePump(1));
    close(r.seasons[0].kWh, 667);
    close(r.seasons[1].kWh, 439.2);
    close(r.seasons[2].kWh, 543.6);
    close(r.kWh, 1649.8);
    close(r.cost, 330.12498);
    close(r.seasons[0].avgSetpoint!, 62.083333, 1e-5);
    close(r.seasons[1].avgSetpoint!, 48.333333, 1e-5);
    expect(r.hours).toBe(8760);
  });
  it('Calita 2 VS : 40 % remplacé par 50 % → 1700,832 kWh', () => {
    const r = runPump(pump('441868'));
    expect(r.ok).toBe(true);
    close(r.kWh, 1700.832);
    close(r.cost, 340.3364832);
    expect(r.corrections.length).toBe(1);
    const mid = r.seasons[1];
    expect(mid.slots.filter((s) => s.used === 50).reduce((t, s) => t + s.hours, 0)).toBe(16);
    close(resolvePower(pump('441868').variableModel!, 60).watts, 251.4);
    close(resolvePower(pump('441868').variableModel!, 80).watts, 504.6);
  });
  it('Calita 2 VS : boost 105 % refusé par défaut', () => {
    expect(resolvePower(pump('441868').variableModel!, 105).ok).toBe(false);
    expect(resolvePower(pump('441868').variableModel!, 105, { allowBoost: true }).watts).toBe(1050);
  });
  it('MaxFlo VS / Super Pump VSTD / E-Flo VSTD', () => {
    close(runPump(pump('443047')).kWh, 1817.24);
    close(runPump(pump('428439')).kWh, 2393.8);
    const e = runPump(pump('440722'));
    close(e.kWh, 2930.2);
    expect(e.isEstimate).toBe(true);
    expect(e.warnings.some((w) => w.includes('exploratoire'))).toBe(true);
  });
  it('Silen Plus 1 et 2 (interpolation cubique de fréquence)', () => {
    close(runPump(pump('429675')).kWh, 1795.405982906, 1e-6);
    close(runPump(pump('429676')).kWh, 3355.594145299, 1e-6);
    close(cubicFreqPower(0.4, 100, 1100, 0.4), 100);
    close(cubicFreqPower(1, 100, 1100, 0.4), 1100);
    expect(resolvePower(pump('429675').variableModel!, 30).ok).toBe(false); // 15 Hz hors domaine
  });
  it('Noxplus / Repospool Plus : régimes constants → 1931,52 kWh', () => {
    for (const sku of ['440828', '443254']) {
      const r = runPump(pump(sku));
      close(r.kWh, 1931.52);
      close(r.cost, 386.497152);
      expect(r.avgSetpoint).toBeNull();
    }
  });
  it('profil incompatible : pourcentage demandé à une pompe à régimes', () => {
    expect(resolvePower(pump('440828').variableModel!, 50).ok).toBe(false);
  });
  it('extrapolation interdite sous 40 % (générique)', () => {
    const prof = { ...DEFAULT_VARIABLE_PROFILE, seasons: { ...DEFAULT_VARIABLE_PROFILE.seasons, winter: [{ start: 0, end: 24, setpoint: 30 }] } };
    const r = computeVariable({ model: genericVariablePump(1).variableModel!, profile: prof, tariff: T });
    expect(r.ok).toBe(false);
  });
  it('pompe variable sans modèle de puissance → erreur explicite', () => {
    const p = { ...pump('443047'), variableModel: undefined };
    expect('error' in variableInputForPump(p, DEFAULT_VARIABLE_PROFILE, T)).toBe(true);
  });
});

describe('plages horaires', () => {
  it('passage de minuit accepté', () => expect(validateSlots(DEFAULT_VARIABLE_PROFILE.seasons.high)).toEqual([]));
  it('trou détecté', () => expect(validateSlots([{ start: 0, end: 10, setpoint: 50 }, { start: 11, end: 24, setpoint: 50 }]).length).toBeGreaterThan(0));
  it('chevauchement détecté', () => expect(validateSlots([{ start: 20, end: 8, setpoint: 50 }, { start: 7, end: 20, setpoint: 50 }]).length).toBeGreaterThan(0));
});

describe('comparaison et retour sur investissement', () => {
  const f = computeFixed(960, 'max', DEFAULT_FIXED_SCHEDULE, T);
  const v = runPump(pump('441868'));
  it('Calita 2 fixe vs Calita 2 VS', () => {
    const c = compare(381.92, 1033.97, f, v);
    close(c.D, 652.05);
    close(c.S, 269.7604128);
    expect(c.status).toBe('payback');
    close(c.paybackYears!, 652.05 / 269.7604128);
    expect(c.paybackYears!.toFixed(2)).toBe('2.42');
    close(c.horizons[2].net, 2045.554128);
    expect(c.cumulative.length).toBe(11);
    expect(c.cumulative[0]).toEqual({ n: 0, fixed: 381.92, variable: 1033.97 });
    expect(c.intersection).not.toBeNull();
  });
  it('surcoût négatif + économie positive → avantage dès le départ', () => {
    expect(compare(800, 700, f, v).status).toBe('advantage_from_start');
  });
  it('économie nulle ou négative avec surcoût → pas d’amortissement', () => {
    expect(compare(0, 1000, f, { ...f }).status).toBe('no_payback');
    expect(compare(0, 1000, v, f).status).toBe('no_payback');
  });
  it('surcoût négatif + économie négative → avantage d’achat qui s’érode', () => {
    const c = compare(1000, 500, v, f);
    expect(c.status).toBe('purchase_advantage_erodes');
    expect(c.paybackYears).toBeNull();
  });
  it('P1 inconnue → non calculable, pourcentage non calculable', () => {
    const c = compare(0, 1000, computeFixed(null, 'manquante', DEFAULT_FIXED_SCHEDULE, T), v);
    expect(c.status).toBe('not_computable');
    expect(c.pct).toBeNull();
  });
});

describe('saisies et catalogue', () => {
  it('W / kW', () => {
    expect(toWatts(1.5, 'kW')).toBe(1500);
    expect(toWatts(-1, 'W')).toBeNull();
    expect(toWatts(NaN, 'W')).toBeNull();
  });
  it('nombres au format français', () => {
    expect(parseFr('0,2001')).toBe(0.2001);
    expect(parseFr('1 033,97')).toBe(1033.97);
    expect(parseFr('')).toBeNull();
    expect(parseFr('abc')).toBeNull();
  });
  it('catalogue initial valide, clés uniques, P1 manquantes non nulles', () => {
    expect(validateCatalog(INITIAL_CATALOG)).toEqual([]);
    expect(INITIAL_CATALOG.filter((p) => p.p1W === 0).length).toBe(0);
    expect(pump('433641').p1W).toBeNull();
  });
  it('nouveau produit ajouté sans modifier le moteur', () => {
    const nouveau: Pump = { ...pump('443047'), sku: 'TEST-1', range: 'Pompe test', variableModel: { kind: 'points', unit: 'pct_rpm', belowMin: 'error', points: [40, 100].map((s, i) => ({ setpoint: s, unit: 'pct_rpm' as const, watts: [100, 1000][i], dataType: 'mesuree' as const })) } };
    expect(validateCatalog([...INITIAL_CATALOG, nouveau])).toEqual([]);
    expect(runPump(nouveau).ok).toBe(true);
    expect(validateCatalog([...INITIAL_CATALOG, { ...nouveau, sku: '443047' }]).length).toBeGreaterThan(0);
  });
});
