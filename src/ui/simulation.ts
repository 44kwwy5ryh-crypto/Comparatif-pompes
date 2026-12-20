// Assemblage d'une simulation à partir des saisies : pur, sans rendu. Toutes les valeurs affichées en découlent.
import { genericVariablePump } from '../data/catalog';
import { compare, Comparison, computeFixed, computeVariable, FixedResult, parseFr, toWatts, variableInputForPump, VariableResult } from '../engine/engine';
import type { DataType, Extra, FixedMonth, Pump, SeasonId, SpeedProfile, Tariff } from '../engine/types';
import { DEFAULT_TURNOVER_TARGETS, fixedDailyFlow, SeasonFlow, Targets, variableDailyFlow } from '../engine/hydraulics';

export type Mode = 'home' | 'existing' | 'new';

export interface Settings {
  tariff: Tariff;
  fixedSchedule: FixedMonth[];
  profile: SpeedProfile;
  allowBoost: boolean;
  levelBySeason: Partial<Record<SeasonId, string>>;
  extrasFixed: Extra[];
  extrasVariable: Extra[];
}

export interface SimInput {
  exP1: string;
  exUnit: 'W' | 'kW';
  exP1Kind: 'plaque' | 'mesuree';
  varKind: 'catalog' | 'generic';
  varSku: string | null;
  genericCv: number;
  varPrice: string; // '' = prix catalogue
  varInstall: string;
  fixedSku: string | null;
  fixedPrice: string;
  fixedInstall: string;
  fixedP1: string; // P1 personnalisée (plaque ou mesure) ; '' = donnée catalogue
  fixedP1Unit: 'W' | 'kW';
  fixedP1Kind: 'plaque' | 'mesuree';
  volume: string;
  turnoverH: string;
  validated: boolean;
  printDetail: boolean;
  /** Programme personnalisé, lié à la pompe variable pour laquelle il a été créé. null = programme standard. */
  custom: CustomFiltration | null;
  /** Débit à pleine vitesse saisi (donnée complémentaire) ; '' = débit catalogue. */
  flowFull: string;
  /** Débit de la pompe actuelle (mode piscine existante), facultatif ; '' = inconnu. */
  exFlow: string;
  targets: Targets;
}

export interface CustomFiltration {
  key: string; // référence de la pompe variable
  profile: SpeedProfile;
  multiLevelConfirmed: boolean;
  optimized: boolean;
  notes: string[];
}

export const EMPTY_SIM: SimInput = {
  exP1: '',
  exUnit: 'W',
  exP1Kind: 'plaque',
  varKind: 'catalog',
  varSku: null,
  genericCv: 1,
  varPrice: '',
  varInstall: '',
  fixedSku: null,
  fixedPrice: '',
  fixedInstall: '',
  fixedP1: '',
  fixedP1Unit: 'W',
  fixedP1Kind: 'mesuree',
  volume: '',
  turnoverH: '',
  validated: false,
  printDetail: false,
  custom: null,
  flowFull: '',
  exFlow: '',
  targets: DEFAULT_TURNOVER_TARGETS,
};

export interface Side<R> {
  label: string;
  pump: Pump | null;
  price: number | null; // prix pompe retenu pour la simulation
  priceIsOverride: boolean;
  install: number;
  initial: number; // coût initial (A ou B), NaN si prix manquant
  p1W: number | null;
  p1Type: DataType;
  result: R | null;
  error?: string;
}

export interface FlowInfo {
  qFull: number | null; // débit pompe variable à pleine vitesse (m³/h)
  qFromUser: boolean;
  headKnown: boolean;
  qFixed: number | null;
  volume: number | null;
  variable: SeasonFlow[] | null;
  fixed: SeasonFlow[] | null;
  reason: string | null; // pourquoi le volume filtré de la variable n'est pas estimable
}

export interface Simulation {
  mode: Mode;
  customActive: boolean;
  flow: FlowInfo;
  fixed: Side<FixedResult> & { kept: boolean };
  variable: Side<VariableResult> & { generic: boolean };
  comparison: Comparison | null;
  missing: string[];
  hydraulic: string[];
}

const num = (s: string) => parseFr(s);
const install = (s: string) => {
  const n = num(s);
  return n !== null && n >= 0 ? n : 0;
};

export function runSimulation(mode: Mode, sim: SimInput, settings: Settings, catalog: Pump[]): Simulation | null {
  if (mode === 'home') return null;
  const tariff = settings.tariff.eurPerKWh;
  const missing: string[] = [];

  // ---- côté fixe
  let fixed: Simulation['fixed'];
  if (mode === 'existing') {
    const p1 = toWatts(num(sim.exP1), sim.exUnit);
    if (p1 === null || p1 === 0) missing.push('Puissance électrique absorbée (P1) de la pompe en place');
    const p1Type: DataType = sim.exP1Kind === 'mesuree' ? 'mesuree' : 'plaque';
    const r = p1 && p1 > 0 ? computeFixed(p1, p1Type, settings.fixedSchedule, tariff, settings.extrasFixed) : null;
    fixed = { label: 'Pompe existante conservée', pump: null, price: 0, priceIsOverride: false, install: 0, initial: 0, p1W: p1 && p1 > 0 ? p1 : null, p1Type, result: r, kept: true };
  } else {
    const pump = catalog.find((p) => p.sku === sim.fixedSku) ?? null;
    if (!pump) missing.push('Pompe fixe à choisir');
    const custom = toWatts(num(sim.fixedP1), sim.fixedP1Unit);
    const useCustom = custom !== null && custom > 0;
    const p1 = useCustom ? custom : pump?.p1W ?? null;
    const p1Type: DataType = useCustom ? (sim.fixedP1Kind === 'mesuree' ? 'mesuree' : 'plaque') : pump?.p1Type ?? 'manquante';
    if (pump && p1 === null) missing.push(`P1 de la pompe fixe ${pump.sku} (donnée manquante : saisir la valeur de plaque ou une mesure)`);
    const override = num(sim.fixedPrice);
    const price = override ?? pump?.priceTTC ?? null;
    if (pump && price === null) missing.push('Prix de la pompe fixe');
    const inst = install(sim.fixedInstall);
    const r = pump && p1 !== null ? computeFixed(p1, p1Type, settings.fixedSchedule, tariff, settings.extrasFixed) : null;
    fixed = { label: pump ? `${pump.brand} ${pump.range}` : 'Pompe fixe', pump, price, priceIsOverride: override !== null && override !== pump?.priceTTC, install: inst, initial: price === null ? NaN : price + inst, p1W: p1, p1Type, result: r, kept: false };
  }

  // ---- côté variable
  const generic = mode === 'existing' && sim.varKind === 'generic';
  const vPump = generic ? genericVariablePump(sim.genericCv) : catalog.find((p) => p.sku === sim.varSku) ?? null;
  if (!vPump) missing.push('Pompe à vitesse variable à choisir');
  const vOverride = num(sim.varPrice);
  const vPrice = vOverride ?? vPump?.priceTTC ?? null;
  if (vPump && vPrice === null) missing.push(generic ? 'Prix TTC de la pompe variable (mode générique : à saisir)' : 'Prix de la pompe variable');
  const vInst = install(sim.varInstall);
  const customActive = !!(vPump && sim.custom && sim.custom.key === vPump.sku);
  let vRes: VariableResult | null = null;
  let vErr: string | undefined;
  if (vPump) {
    const inp = variableInputForPump(vPump, settings.profile, tariff, { extras: settings.extrasVariable, allowBoost: settings.allowBoost, levelBySeason: settings.levelBySeason, profileOverride: customActive ? sim.custom!.profile : null });
    if ('error' in inp) vErr = inp.error;
    else vRes = computeVariable(inp);
  }
  const variable: Simulation['variable'] = {
    label: vPump ? `${vPump.brand === 'Générique' ? '' : vPump.brand + ' '}${vPump.range}` : 'Pompe variable',
    pump: vPump,
    price: vPrice,
    priceIsOverride: !generic && vOverride !== null && vOverride !== vPump?.priceTTC,
    install: vInst,
    initial: vPrice === null ? NaN : vPrice + vInst,
    p1W: vPump?.p1W ?? null,
    p1Type: vPump?.p1Type ?? 'manquante',
    result: vRes,
    error: vErr,
    generic,
  };

  let comparison: Comparison | null = null;
  if (fixed.result && vRes) comparison = compare(fixed.initial, variable.initial, fixed.result, vRes);

  // ---- hydraulique
  const hydraulic: string[] = [];
  const fp = fixed.pump;
  if (vPump && fp) {
    if (fp.headMCE !== null && vPump.headMCE !== null && fp.headMCE !== vPump.headMCE)
      hydraulic.push(`Débits documentés à des hauteurs différentes (${fp.headMCE} mCE et ${vPump.headMCE} mCE) : ne pas comparer simplement les débits.`);
    if (fp.headMCE === null || vPump.headMCE === null) hydraulic.push('Au moins un débit est donné sans hauteur manométrique documentée : il ne sert pas de comparaison directe.');
    if (fp.cv !== vPump.cv) hydraulic.push('Puissances nominales (CV) différentes.');
  }
  hydraulic.push('L’égalité des CV n’établit pas une équivalence hydraulique : vérifier le dimensionnement (débit minimal skimmers, filtre, traitement, PAC, conditions de gel).');
  if (vRes && vRes.profileKind !== 'level') hydraulic.push('Une basse vitesse ou un programme de 4 h/j ne garantit pas la protection contre le gel.');
  if (vPump && vPump.phase === 'mono' && fp?.phase === 'tri') hydraulic.push('Pompe fixe triphasée / pompe variable monophasée : vérifier l’alimentation électrique.');

  // ---- débit, volume filtré, renouvellements (estimations théoriques, jamais déduites des CV)
  const volume = parseFr(sim.volume);
  const vol = volume !== null && volume > 0 ? volume : null;
  const userQ = parseFr(sim.flowFull);
  const qFromUser = userQ !== null && userQ > 0;
  const qFull = qFromUser ? userQ : vPump?.flowM3h ?? null;
  const exQ = parseFr(sim.exFlow);
  const qFixed = mode === 'new' ? fixed.pump?.flowM3h ?? null : exQ !== null && exQ > 0 ? exQ : null;
  let reason: string | null = null;
  let vFlow: SeasonFlow[] | null = null;
  if (vPump?.variableModel && vRes) {
    if (vPump.variableModel.kind === 'levels') reason = 'Débit par régime (bas, moyen, haut) non documenté : volume filtré non estimable.';
    else if (qFull === null) reason = 'Débit de la pompe variable non documenté : saisir le débit à pleine vitesse pour estimer le volume filtré.';
    else vFlow = variableDailyFlow(customActive ? sim.custom!.profile : effectiveProfile(vRes), vPump.variableModel, qFull, vol);
  }
  const flow: FlowInfo = {
    qFull,
    qFromUser,
    headKnown: qFromUser || (vPump?.headMCE ?? null) !== null,
    qFixed,
    volume: vol,
    variable: vFlow,
    fixed: fixedDailyFlow(settings.fixedSchedule, qFixed, vol),
    reason,
  };

  return { mode, customActive, flow, fixed, variable, comparison, missing, hydraulic };
}

/** Programme effectivement utilisé par le moteur (consignes après adaptation au modèle). */
export function effectiveProfile(r: VariableResult): SpeedProfile {
  const seasons = {} as SpeedProfile['seasons'];
  for (const ss of r.seasons) seasons[ss.season.id] = ss.slots.map((sl) => ({ start: sl.start, end: sl.end, setpoint: sl.used }));
  return { id: 'effective', name: r.profileName, seasons };
}

/** Débit cible théorique pour un volume et une durée de renouvellement saisis par le vendeur. */
export function targetFlow(sim: SimInput): number | null {
  const v = parseFr(sim.volume);
  const t = parseFr(sim.turnoverH);
  if (v === null || t === null || v <= 0 || t <= 0) return null;
  return v / t;
}
