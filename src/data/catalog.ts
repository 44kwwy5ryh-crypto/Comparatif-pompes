// Catalogue initial (§5 et §6). Données de départ modifiables ; le moteur ne dépend d'aucune référence précise.
// « ? » du cahier des charges = null : jamais converti en 0.
import type { DataType, Phase, Pump, VariableModel } from '../engine/types';

export const CATALOG_VERSION = 2;

/**
 * Mises à jour à appliquer aux catalogues déjà enregistrés sur les appareils.
 * Une fiche n'est modifiée que si sa P1 est encore celle livrée à l'origine (aucune correction locale écrasée).
 */
export const CATALOG_MIGRATIONS: { toVersion: number; sku: string; from: { p1W: number | null; p1Type: DataType }; to: { p1W: number; p1Type: DataType; status: string } }[] = [
  { toVersion: 2, sku: '433641', from: { p1W: null, p1Type: 'manquante' }, to: { p1W: 720, p1Type: 'estimee', status: 'estimation (P1 non publiée)' } },
  { toVersion: 2, sku: '433642', from: { p1W: null, p1Type: 'manquante' }, to: { p1W: 980, p1Type: 'estimee', status: 'estimation (P1 non publiée)' } },
  { toVersion: 2, sku: '435779', from: { p1W: null, p1Type: 'manquante' }, to: { p1W: 1400, p1Type: 'estimee', status: 'estimation (P1 non publiée)' } },
  { toVersion: 2, sku: '433645', from: { p1W: null, p1Type: 'manquante' }, to: { p1W: 1800, p1Type: 'estimee', status: 'estimation (P1 non publiée)' } },
  { toVersion: 2, sku: '433646', from: { p1W: null, p1Type: 'manquante' }, to: { p1W: 1800, p1Type: 'estimee', status: 'estimation (P1 non publiée)' } },
  { toVersion: 2, sku: '430844', from: { p1W: null, p1Type: 'manquante' }, to: { p1W: 1020, p1Type: 'nominale', status: 'constructeur' } },
  { toVersion: 2, sku: '421377', from: { p1W: null, p1Type: 'manquante' }, to: { p1W: 2560, p1Type: 'provisoire', status: 'provisoire, version mono supposée' } },
  { toVersion: 2, sku: '429327', from: { p1W: 1100, p1Type: 'nominale' }, to: { p1W: 1100, p1Type: 'nominale', status: 'constructeur (catalogue ESPA)' } },
  { toVersion: 2, sku: '433486', from: { p1W: 1400, p1Type: 'provisoire' }, to: { p1W: 1400, p1Type: 'nominale', status: 'constructeur' } },
];
export const PRICE_DATE = '2026-12-19';

type FixedRow = [sku: string, brand: string, range: string, cv: number | null, phase: Phase | null, price: number, p1: number | null, q: number | null, h: number | null, status: string];

const FIXED_ROWS: FixedRow[] = [
  ['155005', 'Hayward', 'Super Pump', 1, 'mono', 650, 890, 13.5, 8, 'constructeur, génération à confirmer'],
  ['400110', 'Hayward', 'Super Pump', 1.5, 'mono', 745, 1140, 18, 8, 'constructeur, génération à confirmer'],
  ['441578', 'Hayward', 'E-Flo', 0.5, 'mono', 459, 635, 9.8, 8, 'constructeur P1 max'],
  ['440718', 'Hayward', 'E-Flo', 0.75, 'mono', 539, 800, 13.4, 8, 'constructeur P1 max'],
  ['440719', 'Hayward', 'E-Flo', 1, 'mono', 569, 1100, 18.6, 8, 'constructeur P1 max'],
  ['440720', 'Hayward', 'E-Flo', 1.5, 'mono', 589, 1615, 25, 8, 'constructeur P1 max'],
  ['440721', 'Hayward', 'E-Flo', 2, 'mono', 639, 1920, 27.8, 8, 'constructeur P1 max'],
  ['440782', 'Irripool Expert', 'Calita 2', 0.5, 'mono', 326.03, 560, 7, 10, 'notice P1 max'],
  ['440783', 'Irripool Expert', 'Calita 2', 0.75, 'mono', 361.22, 730, 10.5, 10, 'notice P1 max'],
  ['440784', 'Irripool Expert', 'Calita 2', 1, 'mono', 381.92, 960, 15.5, 10, 'notice P1 max'],
  ['440785', 'Irripool Expert', 'Calita 2', 1, 'tri', 381.92, 960, 15.5, 10, 'notice P1 max'],
  ['440786', 'Irripool Expert', 'Calita 2', 1.5, 'mono', 464.72, 1420, 20.5, 10, 'notice P1 max'],
  ['440787', 'Irripool Expert', 'Calita 2', 1.5, 'tri', 464.72, 1350, 20.5, 10, 'notice P1 max'],
  ['440788', 'Irripool Expert', 'Calita 2', 2, 'mono', 568.22, 1850, 25, 10, 'notice P1 max'],
  ['440789', 'Irripool Expert', 'Calita 2', 2, 'tri', 568.22, 1850, 25, 10, 'notice P1 max'],
  ['440790', 'Irripool Expert', 'Calita 2', 3, 'mono', 588.92, 2560, 31, 10, 'notice P1 max'],
  ['440791', 'Irripool Expert', 'Calita 2', 3, 'tri', 588.92, 2350, 31, 10, 'notice P1 max'],
  ['439492', 'AstralPool', 'Verdon', 0.5, 'mono', 299.3, 560, 7, 10, 'notice P1 max'],
  ['439494', 'AstralPool', 'Verdon', 1, 'mono', 349.6, 960, 15.5, 10, 'notice P1 max'],
  ['439497', 'AstralPool', 'Verdon', 1.5, 'tri', 592.02, 1350, 20.5, 10, 'notice P1 max'],
  ['433641', 'AstralPool', 'New Europa', 0.75, 'tri', 542.86, 720, 9.5, null, 'estimation (P1 non publiée)'],
  ['433642', 'AstralPool', 'New Europa', 1, 'mono', 632.18, 980, 15.5, null, 'estimation (P1 non publiée)'],
  ['435779', 'AstralPool', 'New Europa', 1.5, 'tri', 736.5, 1400, 19, null, 'estimation (P1 non publiée)'],
  ['433645', 'AstralPool', 'New Europa', 2, 'mono', 914.12, 1800, 23, null, 'estimation (P1 non publiée)'],
  ['433646', 'AstralPool', 'New Europa', 2, 'tri', 914.12, 1800, 23, null, 'estimation (P1 non publiée)'],
  ['429327', 'Espa', 'Silver 15 M', 0.75, 'mono', 414.5, 1100, 15, 8, 'constructeur (catalogue ESPA)'],
  ['433486', 'Espa', 'Silver 18 M', 1, 'mono', 328, 1400, 18, 8, 'constructeur'],
  ['400525', 'AstralPool', 'Victoria Plus Silent', 1, 'mono', 745.2, 980, 16, 10, 'constructeur P1 max'],
  ['430844', 'AstralPool', 'Victoria Plus', 1, 'tri', 745.2, 1020, null, null, 'constructeur'],
  ['442129', 'AstralPool', 'Victoria Plus Silent', 1.5, 'mono', 589, 1400, 21.5, 10, 'constructeur P1 max'],
  ['438220', 'AstralPool', 'Victoria Plus Silent', 1.5, 'tri', 840.42, 1400, 21.5, 10, 'constructeur P1 max'],
  ['421377', 'AstralPool', 'Victoria Plus 34 m³/h', 3, null, 963.8, 2560, 34, null, 'provisoire, version mono supposée'],
  ['430624', 'AstralPool', 'Victoria Plus Silent', 3, 'tri', 948.89, 2400, 35, 10, 'constructeur P1 max'],
];

function p1TypeFromStatus(status: string, p1: number | null): DataType {
  if (p1 === null) return 'manquante';
  if (status.startsWith('provisoire')) return 'provisoire';
  if (status.startsWith('estimation')) return 'estimee';
  if (status.includes('P1 max')) return 'max';
  return 'nominale';
}

function fixedSources(brand: string, range: string): string[] {
  const s = ['prix-magasin'];
  if (range === 'E-Flo') s.push('hayward-eflo', 'hayward-pro-2025');
  else if (range === 'Super Pump') s.push('hayward-superpump');
  else if (range === 'Calita 2') s.push('calita2-notice', 'catalogue-magasin-2026');
  else if (range === 'Verdon') s.push('verdon', 'calita2-notice');
  else if (range.startsWith('Victoria')) s.push('victoria-silent');
  else if (range === 'New Europa') s.push('new-europa');
  else if (brand === 'Espa') s.push('espa-silver', 'espa-silver-notice');
  return s;
}

const FIXED_NOTES: Record<string, string> = {
  '433641': 'P1 estimée (le fabricant ne publie que la P2) : à remplacer par la valeur de plaque ou une mesure dès que possible.',
  '433642': 'P1 estimée (le fabricant ne publie que la P2) : à remplacer par la valeur de plaque ou une mesure dès que possible.',
  '435779': 'P1 estimée (le fabricant ne publie que la P2) : à remplacer par la valeur de plaque ou une mesure dès que possible.',
  '433645': 'P1 estimée (le fabricant ne publie que la P2) : à remplacer par la valeur de plaque ou une mesure dès que possible.',
  '433646': 'P1 estimée (le fabricant ne publie que la P2) : à remplacer par la valeur de plaque ou une mesure dès que possible.',
  '421377': 'P1 2560 W provisoire, en supposant la version monophasée : phase et génération à confirmer sur plaque.',
  '433486': 'P1 1400 W constructeur (une ancienne notice indiquait 1300 W).',
};

const fixedPumps: Pump[] = FIXED_ROWS.map(([sku, brand, range, cv, phase, price, p1, q, h, status]) => ({
  sku,
  brand,
  range,
  manufacturerRef: null,
  type: 'fixed',
  cv,
  phase,
  priceTTC: price,
  priceDate: PRICE_DATE,
  p1W: p1,
  p1Type: p1TypeFromStatus(status, p1),
  flowM3h: q,
  headMCE: h,
  speedRange: null,
  status,
  notes: FIXED_NOTES[sku],
  photoUrl: null,
  sourceIds: fixedSources(brand, range),
  active: true,
}));

const pt = (setpoint: number, watts: number, dataType: DataType, source: string, extra: Partial<{ boostOnly: boolean; conditions: string }> = {}) => ({
  setpoint,
  unit: 'pct_rpm' as const,
  watts,
  dataType,
  source,
  date: PRICE_DATE,
  ...extra,
});

const calitaModel: VariableModel = {
  kind: 'points',
  unit: 'pct_rpm',
  belowMin: 'raise',
  points: [
    pt(50, 147, 'nominale', 'calita2vs-notice'),
    pt(75, 408, 'nominale', 'calita2vs-notice'),
    pt(100, 891, 'nominale', 'calita2vs-notice'),
    pt(105, 1050, 'nominale', 'calita2vs-notice', { boostOnly: true, conditions: 'mode boost ponctuel' }),
  ],
};

const estPoints = (w: [number, number, number, number, number], src: string, fullType: DataType): VariableModel => ({
  kind: 'points',
  unit: 'pct_rpm',
  belowMin: 'error',
  points: [
    pt(40, w[0], 'estimee', 'cahier-hypotheses'),
    pt(50, w[1], 'estimee', 'cahier-hypotheses'),
    pt(60, w[2], 'estimee', 'cahier-hypotheses'),
    pt(80, w[3], 'estimee', 'cahier-hypotheses'),
    pt(100, w[4], fullType, src),
  ],
});

const espaLevels = (lowNote?: string): VariableModel => ({
  kind: 'levels',
  unit: 'level',
  levels: [
    { id: 'bas', label: 'bas', watts: 160, dataType: lowNote ? 'provisoire' : 'nominale', note: lowNote },
    { id: 'moyen', label: 'moyen', watts: 400, dataType: 'nominale' },
    { id: 'haut', label: 'haut', watts: 1100, dataType: 'nominale' },
  ],
  defaultBySeason: { high: 'moyen', mid: 'bas', winter: 'bas' },
});

const silen = (pMin: number, pMax: number): VariableModel => ({ kind: 'cubic_freq', unit: 'pct_freq', nominalHz: 50, sMin: 0.4, pMinW: pMin, pMaxW: pMax, dataType: 'nominale' });

const v = (p: Omit<Pump, 'type' | 'phase' | 'priceDate' | 'active' | 'manufacturerRef' | 'photoUrl'>): Pump => ({
  ...p,
  type: 'variable',
  phase: 'mono',
  priceDate: PRICE_DATE,
  manufacturerRef: null,
  photoUrl: null,
  active: true,
});

const variablePumps: Pump[] = [
  v({ sku: '441868', brand: 'Irripool Expert', range: 'Calita 2 VS', cv: 1, priceTTC: 1033.97, p1W: 891, p1Type: 'nominale', flowM3h: 17.8, headMCE: 8, speedRange: { min: 50, max: 100, unit: 'pct', confirmed: true }, variableModel: calitaModel, status: 'notice : 50 % 147 W ; 75 % 408 W ; 100 % 891 W ; boost 105 % 1050 W', notes: 'Plage standard 50–100 %. Le 40 % du profil général est remplacé par 50 % (pas d’extrapolation). Boost 105 % exclu par défaut.', sourceIds: ['prix-magasin', 'calita2vs-notice'] }),
  v({ sku: '429675', brand: 'Espa', range: 'Silen Plus 1 Evopool', cv: 1, priceTTC: 1190, p1W: 1100, p1Type: 'nominale', flowM3h: 20.4, flowNote: 'max annoncé', headMCE: null, speedRange: { min: 20, max: 50, unit: 'hz', confirmed: true }, variableModel: silen(100, 1100), status: 'bornes ESPA 100 / 1100 W ; intermédiaires estimés', notes: 'Les dix niveaux Evopool ne sont pas dix pourcentages de RPM. Puissance active non déduite des intensités.', sourceIds: ['prix-magasin', 'espa-eduk-2025', 'espa-evopool'] }),
  v({ sku: '429676', brand: 'Espa', range: 'Silen Plus 2 Evopool', cv: 2, priceTTC: 1430, p1W: 2200, p1Type: 'nominale', flowM3h: 25.5, flowNote: 'max annoncé', headMCE: null, speedRange: { min: 20, max: 50, unit: 'hz', confirmed: true }, variableModel: silen(170, 2200), status: 'bornes ESPA 170 / 2200 W ; intermédiaires estimés', notes: 'Les dix niveaux Evopool ne sont pas dix pourcentages de RPM.', sourceIds: ['prix-magasin', 'espa-fr-2025', 'espa-evopool'] }),
  v({ sku: '440828', brand: 'Espa', range: 'Noxplus', cv: 1, priceTTC: 740, p1W: 1100, p1Type: 'nominale', flowM3h: null, flowNote: 'voir courbe', headMCE: null, speedRange: null, variableModel: espaLevels('Une plaque d’exemple de la notice Irripiscine indique 100 W au minimum ; 160 W (catalogue ESPA) retenu provisoirement.'), status: 'trois régimes : bas 160 W, moyen 400 W, haut 1100 W', notes: 'Pas de vitesses intermédiaires. Bas ≠ 50 % RPM.', sourceIds: ['prix-magasin', 'espa-eduk-2025', 'noxplus-notice'] }),
  v({ sku: '443254', brand: 'Espa', range: 'Repospool Plus', cv: 1, priceTTC: 1090, p1W: 1100, p1Type: 'nominale', flowM3h: 22, flowNote: 'max annoncé', headMCE: null, speedRange: null, variableModel: espaLevels(), status: 'trois régimes : bas 160 W, moyen 400 W, haut 1100 W', notes: 'Pas de vitesses intermédiaires. Bas ≠ 50 % RPM.', sourceIds: ['prix-magasin', 'repospool-2026', 'repospool-notice'] }),
  v({ sku: '428439', brand: 'Hayward', range: 'Super Pump VSTD', cv: 1.5, priceTTC: 1350, p1W: 1240, p1Type: 'max', flowM3h: 18, headMCE: 8, speedRange: { min: 600, max: 3000, unit: 'rpm', confirmed: true }, variableModel: estPoints([150, 225, 355, 695, 1240], 'hayward-superpump-vstd', 'max'), status: 'P1 max 1240 W ; points partiels extrapolés (hypothèse)', notes: 'Points à vitesse partielle : hypothèses proportionnelles à la P1 max, pas des données constructeur. Remplacer par données fabricant ou mesures dès disponibilité.', sourceIds: ['prix-magasin', 'hayward-superpump-vstd', 'cahier-hypotheses'] }),
  v({ sku: '440722', brand: 'Hayward', range: 'E-Flo VSTD', cv: 1.5, priceTTC: 1299, p1W: 1520, p1Type: 'max', flowM3h: 21, headMCE: 10, speedRange: null, variableModel: { ...(estPoints([185, 275, 435, 850, 1520], 'hayward-eflo-vstd', 'max') as Extract<VariableModel, { kind: 'points' }>), exploratory: 'Calcul exploratoire : limites exactes de régime de la génération E-Flo VSTD à confirmer avant d’appliquer des vitesses réelles.' }, status: 'P1 max 1520 W ; points partiels extrapolés (hypothèse)', notes: 'Programmation multi-plages. Limites de régime à confirmer.', sourceIds: ['prix-magasin', 'hayward-eflo-vstd', 'hayward-pro-2025', 'cahier-hypotheses'] }),
  v({ sku: '443047', brand: 'Hayward', range: 'MaxFlo VS', cv: 1, priceTTC: 699, p1W: 950, p1Type: 'courbe', flowM3h: 15, headMCE: 8, speedRange: { min: 900, max: 3000, unit: 'rpm', confirmed: true }, variableModel: estPoints([115, 170, 270, 530, 950], 'hayward-maxflo-vs', 'courbe'), status: 'points partiels : lectures approximatives de courbes, arrondis prudents', notes: 'Relevé prudent proche de la partie haute des courbes (1000, 1500, 2000, 2400, 3000 tr/min) : pas une mesure en situation réelle.', sourceIds: ['prix-magasin', 'hayward-maxflo-vs', 'hayward-maxflo-gamme', 'cahier-hypotheses'] }),
];

export const INITIAL_CATALOG: Pump[] = [...fixedPumps, ...variablePumps];

// Mode générique hors catalogue (§6E) : valeurs d'illustration, pas des mesures.
export const GENERIC_CV = [1, 1.5, 2] as const;
const GENERIC_W: Record<string, [number, number, number, number, number]> = {
  '1': [90, 150, 240, 550, 1000],
  '1.5': [126, 210, 336, 770, 1400],
  '2': [162, 270, 432, 990, 1800],
};

export function genericVariablePump(cv: number): Pump {
  const w = GENERIC_W[String(cv)];
  return {
    sku: `GENERIQUE-${cv}CV`,
    brand: 'Générique',
    range: `Pompe variable générique ${String(cv).replace('.', ',')} CV`,
    type: 'variable',
    cv,
    phase: null,
    priceTTC: null,
    priceDate: PRICE_DATE,
    p1W: w[4],
    p1Type: 'generique',
    flowM3h: null,
    headMCE: null,
    speedRange: null,
    variableModel: {
      kind: 'points',
      unit: 'pct_rpm',
      belowMin: 'error',
      points: [40, 50, 60, 80, 100].map((s, i) => ({ setpoint: s, unit: 'pct_rpm' as const, watts: w[i], dataType: 'generique' as const, source: 'cahier-hypotheses' })),
    },
    status: 'mode générique hors catalogue',
    notes: 'Valeurs génériques d’illustration, ni mesures ni moyennes statistiques de toutes les marques.',
    photoUrl: null,
    sourceIds: ['cahier-hypotheses'],
    active: true,
  };
}
