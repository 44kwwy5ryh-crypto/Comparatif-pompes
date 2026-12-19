// Sources techniques (§10 du cahier des charges). Modifiables sans toucher au moteur.
export interface Source {
  id: string;
  label: string;
  url?: string;
}

export const SOURCES: Source[] = [
  { id: 'prix-magasin', label: 'Prix TTC : captures internes du catalogue magasin au 19/12/2026, fournis par Benjamin (pas les promotions Internet)' },
  { id: 'edf-tarif-bleu', label: 'EDF Tarif Bleu, option Base 6 kVA', url: 'https://particulier.edf.fr/fr/accueil/electricite-gaz/tarif-bleu.html' },
  { id: 'engie-trve', label: 'Confirmation datée décembre 2026 (Engie, prix TRVE)', url: 'https://particuliers.engie.fr/electricite/conseils-electricite/conseils-tarifs-electricite/prix-elec-trve-engie.html' },
  { id: 'hayward-pro-2025', label: 'Hayward catalogue pro 2025 (E-Flo, E-Flo VSTD)', url: 'https://cdn.hayward.fr/production/media/1/2/0/4/9/544c38.pdf' },
  { id: 'hayward-eflo', label: 'Hayward E-Flo fiche technique', url: 'https://www.hayward.fr/document/1736/fiches-techniques-pompe-piscine-e-flo.pdf' },
  { id: 'hayward-eflo-vstd', label: 'Hayward E-Flo VSTD fiche', url: 'https://cdn.hayward.fr/production/media/1/1/9/6/2/bb9719.pdf' },
  { id: 'hayward-superpump', label: 'Hayward Super Pump (classique, pas Pro)', url: 'https://www.hayward.fr/images/pdfs/pompes/doc_superpump_fr.pdf' },
  { id: 'hayward-superpump-vstd', label: 'Hayward Super Pump VSTD fiche produit', url: 'https://www.irripiscine.fr/media/akeneo_connector/media_files/4/2/428439_ficheproduit_superpump_vstd2022_1_5107.pdf' },
  { id: 'hayward-maxflo-vs', label: 'Hayward MaxFlo VS SP1811VS, courbes électriques et hydrauliques', url: 'https://cdn.hayward.fr/production/media/1/8/5/7/2/b32b58.pdf' },
  { id: 'hayward-maxflo-gamme', label: 'Hayward MaxFlo VS, gamme', url: 'https://www.hayward.fr/catalog/pompes-a-vitesses-variables-pour-piscine/pompe-piscine-max-flo-vs' },
  { id: 'calita2-notice', label: 'Calita 2 fixe, notice p. 75', url: 'https://www.irripiscine.fr/media/akeneo_connector/asset_files/4/4/440782_notice_pompe_calita_2_0.5_2024_1_656c.pdf' },
  { id: 'catalogue-magasin-2026', label: 'Catalogue magasin 2026', url: 'https://www.irripiscine.fr/media/catalogue/catalogue-2026.pdf' },
  { id: 'calita2vs-notice', label: 'Calita 2 VS, notice p. 23 (points P1)', url: 'https://www.irripiscine.fr/media/akeneo_connector/asset_files/4/4/441868_notice_calita2_vv_1cv_2025_1_543c.pdf' },
  { id: 'verdon', label: 'AstralPool Verdon, fiche constructeur (codes aussi dans la notice Calita fixe)', url: 'https://fluidra.bynder.com/m/47182bdfdec16b3f/original/leaflet_verdonespump_FR_2022_11.pdfLeaflet_73676_FR_2022_11.pdf' },
  { id: 'victoria-silent', label: 'AstralPool Victoria Plus Silent, fiche constructeur', url: 'https://fluidra.bynder.com/m/4cf084fe7ce9bcfa/original/leaflet_victoriaplussilentpump_FR_2022_11.pdfLeaflet_65557_FR_2022_11.pdf' },
  { id: 'new-europa', label: 'AstralPool New Europa (P1 non trouvées : courbes et P2 seulement)', url: 'https://www.les-bonnes-affaires-piscines.com/wp-content/uploads/2022/03/Fiche-produit-New-Europa.pdf' },
  { id: 'espa-silver', label: 'ESPA Silver, catalogue', url: 'https://www.espa.fr/flipbook/20/' },
  { id: 'espa-silver-notice', label: 'ESPA Silver, notice Irripiscine', url: 'https://www.irripiscine.fr/media/akeneo_connector/asset_files/P/O/POMPE_ESPA_SILVER_notice_pompe_flitration_silver_espa_2022_1__1__ffb9.pdf' },
  { id: 'espa-eduk-2025', label: 'ESPA catalogue fabricant 2025 (p. 67, 69, 70) : Silen Plus, Noxplus', url: 'https://www.espa.com/download/docs/7470/catalogue-eduk-2025.pdf' },
  { id: 'espa-fr-2025', label: 'ESPA catalogue français 2025 (Silen Plus 2)', url: 'https://www.espa.com/download/docs/7453/catalogue-espa-enterprise-2025-50hz-fr.pdf' },
  { id: 'espa-evopool', label: 'ESPA Silen Plus, réglages Evopool (notice)', url: 'https://belo-piscine.fr/wp-content/uploads/2024/01/Notice-dutilisation-pompe-vitesse-variable-silen-plus-espa.pdf' },
  { id: 'noxplus-notice', label: 'ESPA Noxplus, notice', url: 'https://www.irripiscine.fr/media/akeneo_connector/asset_files/4/4/440828_notice_pompe_noxplus_2024_1_4cba.pdf' },
  { id: 'repospool-2026', label: 'ESPA Repospool Plus, catalogue 2026 (p. 21)', url: 'https://www.espa.com/download/docs/7628/katalog-edg-2026-pool-du.pdf' },
  { id: 'repospool-notice', label: 'ESPA Repospool Plus, notice', url: 'https://www.irripiscina.es/media/akeneo_connector/asset_files/4/4/443253_notice_REPOSPOOL_REPOSPOOLPLUS_M10_2026_1_e15b.pdf' },
  { id: 'cahier-hypotheses', label: 'Hypothèses de simulation du cahier des charges (points partiels estimés, interpolations, profils saisonniers, valeurs génériques) : pas des valeurs validées par les fabricants' },
];
