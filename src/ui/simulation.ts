// Assemblage d'une simulation à partir des saisies : pur, sans rendu. Toutes les valeurs affichées en découlent.
import { genericVariablePump } from '../data/catalog';
import { compare, Comparison, computeFixed, computeVariable, FixedResult, parseFr, toWatts, variableInputForPump, VariableResult } from '../engine/engine';
import type { DataType, Extra, FixedMonth, Pump, SeasonId, SpeedProfile, Tariff } from '../engine/types';
import { DEFAULT_TURNOVER_TARGETS, fixedDailyFlow, flowBySeason, SeasonFlow, Targets, variableDailyFlow } from '../engine/hydraulics';
import { needsFromFixed, needsFromVolume, OptimMode, PeriodPlan, planFixed, planVariable } from '../engine/optimize';
import { SEASONS } from '../engine/engine';

export type Mode = 'home' | 'existing' | 'new';

export interface Settings {
  tariff: Tariff;
  fixedSchedule: FixedMonth[];
  profile: SpeedProfile;
  allowBoost: boolean;
  levelBySeason: Partial<Record<SeasonId, string>>;
  extrasFixed: Extra[];
  extrasVariable: Extra[];
  /** objectifs indicatifs de renouvellements par jour (paramètres avancés) */
  turnoverTargets: Targets;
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
  /** Débit de la pompe fixe au point de fonctionnement de l'installation (facultatif) ; '' = débit catalogue. */
  fixedFlow: string;
  /** Mode de programme : standard, adapté à la pompe de référence, adapté au volume du bassin. */
  optimMode: OptimMode;
  allowStops: boolean;
  /** contraintes des équipements associés */
  minFlow: string;
  minHours: string;
  winterNoStop: boolean;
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
  fixedFlow: '',
  optimMode: 'standard',
  allowStops: false,
  minFlow: '',
  minHours: '',
  winterNoStop: false,
};

export { DEFAULT_TURNOVER_TARGETS };

export interface Alert { tone: 'warn' | 'info'; text: string }

/** Résultat de l'optimisation des programmes (mode choisi, programmes retenus, alertes de dimensionnement). */
export interface OptimInfo {
  mode: OptimMode;
  /** un programme optimisé est effectivement appliqué */
  active: boolean;
  /** la pompe fixe suit aussi un programme optimisé (mode « adapter au volume ») */
  fixedOptimized: boolean;
  plans: PeriodPlan[] | null;
  fixedPlans: ReturnType<typeof planFixed>['plans'] | null;
  /** pourquoi le mode demandé ne peut pas s'appliquer */
  blocked: string | null;
  /** filtration excédentaire à vitesse minimale en 24 h/24 : proposer les périodes d'arrêt */
  suggestStops: boolean;
  alerts: Alert[];
}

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
  qFixedFromUser: boolean;
  volume: number | null;
  /** par période du programme (identique aux saisons pour un programme saisonnier) */
  variable: SeasonFlow[] | null;
  /** moyenne par saison (pondérée par les jours) */
  variableBySeason: SeasonFlow[] | null;
  fixed: SeasonFlow[] | null;
  reason: string | null; // pourquoi le volume filtré de la variable n'est pas estimable
}

export interface Simulation {
  mode: Mode;
  customActive: boolean;
  optim: OptimInfo;
  /** objectifs indicatifs de renouvellement utilisés */
  targets: Targets;
  /** programme effectivement utilisé pour la pompe fixe (standard, ou adapté au volume) */
  fixedSchedule: FixedMonth[];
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
  const targets = settings.turnoverTargets ?? DEFAULT_TURNOVER_TARGETS;
  const missing: string[] = [];

  // ---- pompes choisies
  const fPump = mode === 'new' ? catalog.find((p) => p.sku === sim.fixedSku) ?? null : null;
  const generic = mode === 'existing' && sim.varKind === 'generic';
  const vPump = generic ? genericVariablePump(sim.genericCv) : catalog.find((p) => p.sku === sim.varSku) ?? null;
  const customActive = !!(vPump && sim.custom && sim.custom.key === vPump.sku);

  // ---- débits (jamais déduits des CV) et volume
  const volume = parseFr(sim.volume);
  const vol = volume !== null && volume > 0 ? volume : null;
  const userQ = parseFr(sim.flowFull);
  const qFromUser = userQ !== null && userQ > 0;
  const qFull = qFromUser ? userQ : vPump?.flowM3h ?? null;
  const fixedQ = parseFr(mode === 'new' ? sim.fixedFlow : sim.exFlow);
  const qFixedFromUser = fixedQ !== null && fixedQ > 0;
  const qFixed = qFixedFromUser ? fixedQ : mode === 'new' ? fPump?.flowM3h ?? null : null;

  // ---- programmes : standard ou optimisés
  const optim: OptimInfo = { mode: sim.optimMode, active: false, fixedOptimized: false, plans: null, fixedPlans: null, blocked: null, suggestStops: false, alerts: [] };
  const minFlow = parseFr(sim.minFlow);
  const minHours = Math.min(24, Math.max(0, parseFr(sim.minHours) ?? 0));
  const opts = { allowStops: sim.allowStops, minFlow: minFlow !== null && minFlow > 0 ? minFlow : null, minHours, winterNoStop: sim.winterNoStop, allowBoost: settings.allowBoost, centerHour: 14 };
  let fixedSchedule = settings.fixedSchedule;
  let optimizedProfile: SpeedProfile | null = null;
  const needFixedQ = mode === 'existing' ? 'Débit de la pompe actuelle inconnu : le saisir (m³/h) pour adapter le programme.' : 'Débit de la pompe fixe non documenté : le saisir dans « Personnaliser la filtration ».';
  if (sim.optimMode !== 'standard' && vPump) {
    const vModel = vPump.variableModel;
    if (sim.optimMode === 'reference') {
      if (qFixed === null) optim.blocked = needFixedQ;
      else if (vModel) {
        const plan = planVariable(needsFromFixed(settings.fixedSchedule, qFixed), vModel, qFull, opts, 'Programme optimisé : même volume filtré que la pompe de référence');
        if (plan.error) optim.blocked = plan.error;
        else { optimizedProfile = plan.profile; optim.plans = plan.plans; }
      }
    } else {
      if (vol === null) optim.blocked = 'Renseigner le volume du bassin pour adapter les programmes.';
      else if (vModel) {
        const plan = planVariable(needsFromVolume(vol, targets), vModel, qFull, opts, 'Programme optimisé pour le volume du bassin');
        if (plan.error) optim.blocked = plan.error;
        else { optimizedProfile = plan.profile; optim.plans = plan.plans; }
        if (!plan.error) {
          if (qFixed === null) optim.alerts.push({ tone: 'info', text: `${needFixedQ.replace(' pour adapter le programme.', '')} : ${mode === 'existing' ? 'la pompe actuelle' : 'la pompe fixe'} garde son programme standard.` });
          else {
            const fp = planFixed(settings.fixedSchedule, qFixed, vol, targets, minHours);
            fixedSchedule = fp.schedule;
            optim.fixedOptimized = true;
            optim.fixedPlans = fp.plans;
          }
        }
      }
    }
    optim.active = !!optimizedProfile && !customActive;
  }

  // ---- côté fixe
  let fixed: Simulation['fixed'];
  if (mode === 'existing') {
    const p1 = toWatts(num(sim.exP1), sim.exUnit);
    if (p1 === null || p1 === 0) missing.push('Puissance électrique absorbée (P1) de la pompe en place');
    const p1Type: DataType = sim.exP1Kind === 'mesuree' ? 'mesuree' : 'plaque';
    const r = p1 && p1 > 0 ? computeFixed(p1, p1Type, fixedSchedule, tariff, settings.extrasFixed) : null;
    fixed = { label: 'Pompe existante conservée', pump: null, price: 0, priceIsOverride: false, install: 0, initial: 0, p1W: p1 && p1 > 0 ? p1 : null, p1Type, result: r, kept: true };
  } else {
    const pump = fPump;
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
    const r = pump && p1 !== null ? computeFixed(p1, p1Type, fixedSchedule, tariff, settings.extrasFixed) : null;
    fixed = { label: pump ? `${pump.brand} ${pump.range}` : 'Pompe fixe', pump, price, priceIsOverride: override !== null && override !== pump?.priceTTC, install: inst, initial: price === null ? NaN : price + inst, p1W: p1, p1Type, result: r, kept: false };
  }

  // ---- côté variable
  if (!vPump) missing.push('Pompe à vitesse variable à choisir');
  const vOverride = num(sim.varPrice);
  const vPrice = vOverride ?? vPump?.priceTTC ?? null;
  if (vPump && vPrice === null) missing.push(generic ? 'Prix TTC de la pompe variable (mode générique : à saisir)' : 'Prix de la pompe variable');
  const vInst = install(sim.varInstall);
  let vRes: VariableResult | null = null;
  let vErr: string | undefined;
  const profileUsed: SpeedProfile | null = customActive ? sim.custom!.profile : optimizedProfile;
  if (vPump) {
    const inp = variableInputForPump(vPump, settings.profile, tariff, { extras: settings.extrasVariable, allowBoost: settings.allowBoost, levelBySeason: settings.levelBySeason, profileOverride: profileUsed });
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

  // ---- débit, volume filtré, renouvellements (estimations théoriques)
  let reason: string | null = null;
  let vFlow: SeasonFlow[] | null = null;
  if (vPump?.variableModel && vRes) {
    if (vPump.variableModel.kind === 'levels') reason = 'Débit par régime (bas, moyen, haut) non documenté : volume filtré non estimable.';
    else if (qFull === null) reason = 'Débit de la pompe variable non documenté : saisir le débit à pleine vitesse pour estimer le volume filtré.';
    else vFlow = variableDailyFlow(effectiveProfile(vRes), vPump.variableModel, qFull, vol);
  }
  const flow: FlowInfo = {
    qFull,
    qFromUser,
    headKnown: qFromUser || (vPump?.headMCE ?? null) !== null,
    qFixed,
    qFixedFromUser,
    volume: vol,
    variable: vFlow,
    variableBySeason: flowBySeason(vFlow, vol),
    fixed: fixedDailyFlow(fixedSchedule, qFixed, vol),
    reason,
  };

  // ---- alertes de dimensionnement (sur les débits et les besoins, jamais sur les seuls CV)
  sizingAlerts(optim, flow, targets, sim, vPump, fixed.kept);

  return { mode, customActive, optim, targets, fixedSchedule, flow, fixed, variable, comparison, missing, hydraulic };
}

const fr = (n: number, d = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: d });
const hm = (h: number) => {
  const t = Math.round(h * 60);
  return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, '0')}`;
};
const OVERSIZE = 'Cette pompe présente un débit important au regard des besoins de votre piscine. Une adaptation de sa programmation est recommandée.';

function sizingAlerts(optim: OptimInfo, flow: FlowInfo, targets: Targets, sim: SimInput, vPump: Pump | null, kept: boolean) {
  const A = optim.alerts;
  const seasonLabel = (id: SeasonId) => SEASONS.find((s) => s.id === id)!.label.toLowerCase();
  if (optim.mode === 'standard' || optim.blocked) {
    // programme standard : comparer le volume filtré en haute saison à l'objectif du bassin
    if (flow.volume !== null) {
      const vh = flow.variableBySeason?.find((x) => x.season === 'high');
      if (vh?.turnovers != null && vh.turnovers >= 2 * targets.high)
        A.push({ tone: 'warn', text: `${OVERSIZE} (${fr(vh.turnovers)} renouvellements par jour en haute saison pour ${fr(targets.high)} visés.)` });
      const fh = flow.fixed?.find((x) => x.season === 'high');
      if (fh?.turnovers != null && fh.turnovers >= 2 * targets.high)
        A.push({ tone: 'warn', text: `${kept ? 'Pompe actuelle' : 'Pompe fixe'} : débit important au regard des besoins (${fr(fh.turnovers)} renouvellements par jour en haute saison pour ${fr(targets.high)} visés). Une adaptation de sa programmation est recommandée.` });
    }
    return;
  }
  const plans = optim.plans ?? [];
  const insufficient = plans.filter((p) => p.status === 'insufficient');
  if (insufficient.length)
    A.push({ tone: 'warn', text: `Même à vitesse maximale 24 h/24, la pompe variable n’atteint pas le volume visé (${insufficient.map((p) => p.label.toLowerCase()).join(', ')}). Sélectionner un modèle plus adapté.` });
  const excess = plans.filter((p) => p.status === 'excess' && p.ratio >= 1.5);
  if (excess.length) {
    const worst = excess.reduce((a, b) => (b.ratio > a.ratio ? b : a));
    if (!sim.allowStops) {
      optim.suggestStops = true;
      A.push({ tone: 'warn', text: `${OVERSIZE} À sa vitesse minimale (${fr(worst.speed, 2)} %), elle filtre jusqu’à ${fr(worst.ratio)} fois le volume visé en fonctionnant 24 h/24 (${worst.label.toLowerCase()}). Cocher « Autoriser les périodes d’arrêt » pour réduire sa durée de fonctionnement.` });
    } else {
      A.push({ tone: 'warn', text: `Même optimisée, cette pompe filtre jusqu’à ${fr(worst.ratio)} fois le volume visé (${worst.label.toLowerCase()}), à cause de ses limites (vitesse minimale ${fr(worst.speed, 2)} %) ou des contraintes de l’installation. Un modèle de débit plus faible serait plus adapté.` });
    }
  }
  const short = sim.allowStops ? plans.filter((p) => p.hours > 0 && p.hours < 2) : [];
  if (short.length)
    A.push({ tone: 'warn', text: `Durée de marche très courte (${short.map((p) => `${hm(p.hours)} ${p.label.toLowerCase()}`).join(', ')}) : vérifier les besoins du traitement (électrolyseur, régulation) ; un modèle plus petit peut être plus adapté.` });
  for (const p of optim.fixedPlans ?? []) {
    if (p.status === 'insufficient') A.push({ tone: 'warn', text: `${kept ? 'Pompe actuelle' : 'Pompe fixe'} : même 24 h/24, objectif non atteint en ${seasonLabel(p.season)} (${fr(p.achieved / (flow.volume ?? 1))} renouvellement(s) pour ${fr(targets[p.season])}).` });
    else if (p.hours < 2 && p.hours > 0) A.push({ tone: 'info', text: `${kept ? 'Pompe actuelle' : 'Pompe fixe'} : ${hm(p.hours)} de marche par jour suffisent en ${seasonLabel(p.season)} ; débit important au regard du bassin.` });
  }
  if (vPump && sim.allowStops) A.push({ tone: 'info', text: 'Périodes d’arrêt : prévoir l’amorçage à chaque redémarrage (non inclus, ajoutable dans Paramètres › ajouts) et la protection hors gel (mode hors gel de la pompe ou thermostat), qu’un programme ne garantit pas.' });
}

/** Programme effectivement utilisé par le moteur (consignes après adaptation au modèle). */
export function effectiveProfile(r: VariableResult): SpeedProfile {
  const seasons = {} as SpeedProfile['seasons'];
  for (const ss of r.seasons) if (!seasons[ss.season.id]) seasons[ss.season.id] = ss.slots.map((sl) => ({ start: sl.start, end: sl.end, setpoint: sl.used }));
  const byPeriods = r.seasons.length !== 3 || r.seasons.some((ss) => ss.key !== ss.season.id);
  const out: SpeedProfile = { id: 'effective', name: r.profileName, seasons };
  if (byPeriods)
    out.periods = r.seasons.map((ss) => ({ key: ss.key, season: ss.season.id, label: ss.season.label, months: ss.season.months, days: ss.days, slots: ss.slots.map((sl) => ({ start: sl.start, end: sl.end, setpoint: sl.used })) }));
  return out;
}

/** Débit cible théorique pour un volume et une durée de renouvellement saisis par le vendeur. */
export function targetFlow(sim: SimInput): number | null {
  const v = parseFr(sim.volume);
  const t = parseFr(sim.turnoverH);
  if (v === null || t === null || v <= 0 || t <= 0) return null;
  return v / t;
}
