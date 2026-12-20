// Modèle de données du moteur de calcul. Aucune dépendance au rendu.

/** Nature d'une donnée de puissance. "manquante" n'a jamais de valeur numérique. */
export type DataType =
  | 'nominale'
  | 'max'
  | 'courbe'
  | 'mesuree'
  | 'plaque'
  | 'interpolee'
  | 'estimee'
  | 'generique'
  | 'provisoire'
  | 'manquante';

export const DATA_TYPE_LABEL: Record<DataType, string> = {
  nominale: 'nominale constructeur',
  max: 'P1 max constructeur',
  courbe: 'lecture de courbe constructeur',
  mesuree: 'mesure wattmètre',
  plaque: 'plaque signalétique',
  interpolee: 'interpolation',
  estimee: 'estimation',
  generique: 'valeur générique d’illustration',
  provisoire: 'provisoire, à confirmer',
  manquante: 'manquante',
};

/** Types de données considérés comme non constructeur (le résultat est marqué « estimation »). */
export const ESTIMATE_TYPES: DataType[] = ['interpolee', 'estimee', 'generique', 'provisoire'];

export type Phase = 'mono' | 'tri';
export type SetpointUnit = 'pct_rpm' | 'pct_freq' | 'level';

export interface PowerPoint {
  /** consigne : pourcentage (vitesse ou fréquence) ou identifiant de régime */
  setpoint: number | string;
  unit: SetpointUnit;
  watts: number;
  dataType: DataType;
  source?: string;
  date?: string;
  conditions?: string;
  /** point réservé à un usage ponctuel (ex. boost 105 %), exclu par défaut */
  boostOnly?: boolean;
}

export interface LevelDef {
  id: string;
  label: string;
  watts: number;
  dataType: DataType;
  note?: string;
}

export type SeasonId = 'high' | 'mid' | 'winter';

export type VariableModel =
  | {
      kind: 'points';
      unit: 'pct_rpm';
      points: PowerPoint[];
      /** comportement si la consigne demandée est sous le plus petit point documenté */
      belowMin: 'raise' | 'error';
      /** calcul exploratoire seulement (limites de régime non confirmées) */
      exploratory?: string;
    }
  | {
      kind: 'cubic_freq';
      unit: 'pct_freq';
      nominalHz: number;
      sMin: number; // 0.4 = 20 Hz / 50 Hz
      pMinW: number;
      pMaxW: number;
      dataType: DataType; // type des bornes
    }
  | {
      kind: 'levels';
      unit: 'level';
      levels: LevelDef[];
      defaultBySeason: Record<SeasonId, string>;
    };

export interface Pump {
  sku: string; // référence magasin, clé unique
  brand: string;
  range: string; // gamme / modèle
  manufacturerRef?: string | null;
  type: 'fixed' | 'variable';
  cv: number | null; // P2 en CV
  phase: Phase | null;
  priceTTC: number | null;
  priceDate: string;
  /** P1 de référence (pleine vitesse pour une variable). null = manquante, jamais 0 */
  p1W: number | null;
  p1Type: DataType;
  flowM3h: number | null;
  flowNote?: string;
  headMCE: number | null;
  speedRange?: { min: number; max: number; unit: 'rpm' | 'hz' | 'pct'; confirmed: boolean } | null;
  variableModel?: VariableModel;
  status: string;
  notes?: string;
  warranty?: string | null;
  fittings?: string | null;
  photoUrl?: string | null;
  sourceIds: string[];
  active: boolean;
}

export interface FixedMonth {
  month: string;
  days: number;
  hoursPerDay: number;
}

export interface Slot {
  start: number; // heure décimale 0..24
  end: number; // heure décimale 0..24 ; end <= start = passage de minuit ; end == start = 24 h
  setpoint: number | string;
}

export interface SeasonDef {
  id: SeasonId;
  label: string;
  months: string;
  days: number;
}

/** Période de programme plus fine que la saison (ex. « Juillet et août »), rattachée à une saison. */
export interface ProfilePeriod {
  key: string;
  season: SeasonId;
  label: string;
  months: string;
  days: number;
  slots: Slot[];
}

export interface SpeedProfile {
  id: string;
  name: string;
  seasons: Record<SeasonId, Slot[]>;
  /** Facultatif : programme par périodes (ex. mois par mois). S'il est présent, il remplace `seasons` dans le calcul. */
  periods?: ProfilePeriod[];
}

/** Consigne « arrêt » : pompe arrêtée sur la plage (0 W, aucun débit). */
export const STOP = 'arret';

export interface Extra {
  label: string;
  hoursPerYear: number;
  watts: number;
}

export interface Tariff {
  eurPerKWh: number;
  label: string;
  date: string;
}
