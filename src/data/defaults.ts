// Paramètres préremplis (§2, §3, §4). Modifiables dans les paramètres avancés.
import type { FixedMonth, SpeedProfile, Tariff } from '../engine/types';

export const STORE_NAME = "Irripiscine L'Isle-Jourdain";

export const DEFAULT_TARIFF: Tariff = {
  eurPerKWh: 0.2001,
  label: 'Tarif Bleu EDF option Base 6 kVA (TTC, hors abonnement)',
  date: '2026-12',
};

export const DEFAULT_FIXED_SCHEDULE: FixedMonth[] = [
  { month: 'Janvier', days: 31, hoursPerDay: 4 },
  { month: 'Février', days: 28, hoursPerDay: 4 },
  { month: 'Mars', days: 31, hoursPerDay: 4 },
  { month: 'Avril', days: 30, hoursPerDay: 8 },
  { month: 'Mai', days: 31, hoursPerDay: 10 },
  { month: 'Juin', days: 30, hoursPerDay: 12 },
  { month: 'Juillet', days: 31, hoursPerDay: 16 },
  { month: 'Août', days: 31, hoursPerDay: 16 },
  { month: 'Septembre', days: 30, hoursPerDay: 12 },
  { month: 'Octobre', days: 31, hoursPerDay: 10 },
  { month: 'Novembre', days: 30, hoursPerDay: 4 },
  { month: 'Décembre', days: 31, hoursPerDay: 4 },
];

/** Profil saisonnier général : pourcentages de vitesse de rotation (ou de fréquence pour Silen Plus). */
export const DEFAULT_VARIABLE_PROFILE: SpeedProfile = {
  id: 'general',
  name: 'Profil saisonnier général',
  seasons: {
    high: [
      { start: 20, end: 7, setpoint: 50 },
      { start: 7, end: 10, setpoint: 60 },
      { start: 10, end: 18, setpoint: 80 },
      { start: 18, end: 20, setpoint: 60 },
    ],
    mid: [
      { start: 20, end: 8, setpoint: 40 },
      { start: 8, end: 10, setpoint: 50 },
      { start: 10, end: 18, setpoint: 60 },
      { start: 18, end: 20, setpoint: 50 },
    ],
    winter: [{ start: 0, end: 24, setpoint: 50 }],
  },
};

export const DISCLAIMER =
  'Simulation indicative, hors abonnement, entretien et remplacement ; les consommations réelles dépendent du modèle, du réseau hydraulique, des réglages et des équipements associés.';
