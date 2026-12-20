# Comparateur énergétique de pompes – Irripiscine L'Isle-Jourdain

Web app (React + TypeScript + Vite) pour comparer honnêtement la consommation et le coût global de pompes de piscine, en magasin et pour les devis. Interface en français, sans compte, utilisable hors ligne une fois chargée (PWA).

## Lancer

```bash
npm install
npm run dev        # développement : http://localhost:5173
npm test           # tests du moteur de calcul (valeurs de référence du cahier des charges)
npm run build      # build de production dans dist/ (PWA installable, hors ligne)
npm run preview    # servir dist/ localement : http://localhost:4173
npm run build:single  # un seul fichier HTML autonome dans dist-single/index.html (aperçu, clé USB)
```

## Mise en production

### GitHub Pages (automatique)

Le workflow `.github/workflows/deploy.yml` lance les tests, construit l'application et la publie sur GitHub Pages à chaque envoi sur `main`. Une seule fois : dans le dépôt GitHub, **Settings → Pages → Build and deployment → Source : GitHub Actions**. L'adresse est ensuite `https://<compte>.github.io/<dépôt>/`.

### Autre hébergement

`dist/` est un site statique : le déposer sur n'importe quel hébergement HTTPS (serveur web du magasin, Netlify, GitHub Pages, OVH…). Aucun serveur applicatif, aucune API payante, aucune donnée client.
- La PWA (installation sur tablette, hors ligne) exige HTTPS (ou `localhost`).
- `dist-single/index.html` fonctionne en ouvrant simplement le fichier, mais sans mode hors ligne PWA.

## Interface

- Un seul écran pour le parcours rapide : choix de la situation (piscine neuve / remplacement, ou piscine existante), sélection des pompes à gauche, résultat à droite (économie par an, surcoût, retour sur investissement, gain sur 10 ans, coût d'électricité comparé, points essentiels).
- Prix, pose et P1 personnalisée : lien « Prix, pose » sur la carte de la pompe choisie.
- Sections dépliables sous le résultat : retour sur investissement, comparatif détaillé, personnalisation de la filtration, hydraulique et vigilance, « Comprendre le calcul de vos économies » (ouverte par défaut), détail technique.
- Icône d'engrenage : Paramètres, Catalogue, Méthodologie et sources.
- PDF : page 1 synthèse, page 2 explication client, détail technique en option ensuite.

## Personnaliser la filtration (facultatif)

La section dépliable « Personnaliser la filtration » permet, pour la simulation en cours et la pompe variable sélectionnée :
- de saisir le volume du bassin et, si besoin, le débit à pleine vitesse (donnée complémentaire, quand le catalogue ne le documente pas) ;
- de modifier les plages et les consignes de chaque période (curseur ou saisie, ±5 / ±10 points, ajout et suppression de plages sans trou ni chevauchement) ;
- de voir en temps réel vitesse moyenne, puissance moyenne, volume filtré, renouvellements, kWh, coût, économies et retour sur investissement ;
- d'« Optimiser selon le volume du bassin » : objectifs de renouvellements par jour (hypothèses modifiables, 3 / 2 / 1 par défaut), consignes bornées aux limites documentées de la pompe. Débit estimé par la loi d'affinité à partir du débit catalogue ou saisi, jamais à partir des CV. Impossible et signalé pour les pompes à régimes (débit par régime non documenté) ou sans débit.

Le mode standard (programmes de `src/data/defaults.ts` et des Paramètres) reste la base commune et n'est jamais modifié par ces réglages. « Revenir au programme standard » annule la personnalisation. La pompe fixe garde toujours son programme standard. Fonctions pures dans `src/engine/hydraulics.ts`.

## Modes de programme (sous le volume du bassin)

- **Programme standard** : programmes saisonniers par défaut (base de comparaison commune).
- **Adapter à la pompe de référence** : la pompe variable filtre chaque jour le même volume d'eau que la pompe fixe
  (débit fixe × durée), mois par mois, avec la consommation la plus faible possible dans ses limites de vitesse.
- **Adapter au volume du bassin** : les deux pompes visent les mêmes renouvellements par jour
  (3 / 2 / 1 par défaut, modifiables dans Paramètres).
- Débit variable = débit à pleine vitesse × % de vitesse (loi d'affinité) ; jamais déduit des CV.
- « Autoriser les périodes d'arrêt » : sinon la pompe tourne 24 h/24 (vitesse minimale pouvant alors filtrer trop).
- Contraintes (débit minimal, durée minimale, hivernage sans arrêt) dans « Personnaliser la filtration ».
- Alerte de surdimensionnement fondée sur les débits et les besoins, badge « Programme optimisé pour votre bassin »
  et tableau du programme retenu, à l'écran et dans le PDF.
- Moteur : `src/engine/optimize.ts` ; exemple de contrôle E-Flo 40 m³ dans `optimize.test.ts` et `src/ui/simulation.test.ts`.

## Données et stockage

- Catalogue initial : `src/data/catalog.ts`. Paramètres par défaut (tarif, programmes) : `src/data/defaults.ts`. Sources : `src/data/sources.ts`.
- Mises à jour du catalogue livré : `CATALOG_MIGRATIONS` (dans `catalog.ts`) complète les catalogues déjà enregistrés sur les appareils, sans écraser une P1 corrigée localement.
- Les modifications faites dans l'app (« Catalogue », « Paramètres ») sont enregistrées dans le **stockage local du navigateur de l'appareil**, versionné. **Pas de synchronisation automatique entre tablettes/PC** : utiliser Exporter / Importer (JSON ou CSV `;`).
- Synchronisation future : `src/storage/repository.ts` définit l'interface `CatalogRepository`. Une implémentation serveur (base partagée + espace admin authentifié côté serveur) peut la remplacer sans toucher au moteur. Ne jamais mettre d'identifiant ni de mot de passe dans le code client.

## Architecture

```
src/engine/       moteur de calcul pur (aucun rendu) + tests
  types.ts        modèle de données (pompes, points de puissance, profils)
  engine.ts       fixe mois par mois, variable par plage, profils adaptés, comparaison/ROI, validations
src/data/         catalogue, paramètres par défaut, sources
src/storage/      stockage local, validation, import/export JSON/CSV
src/ui/           composants (sélecteur, résultats, graphiques, détail, paramètres, catalogue, méthodologie)
```

La section « Comprendre le calcul de vos économies » (`src/ui/Explainer.tsx`), visible par défaut et imprimée en page 2 du PDF, présente au client les programmes, puissances, heures, kWh et le tarif réellement utilisés.

Tous les tableaux, graphiques et textes sont calculés à partir du moteur central (`runSimulation` → `computeFixed` / `computeVariable` / `compare`) ; rien n'est saisi en dur à côté des résultats. Aucun arrondi intermédiaire : l'arrondi n'intervient qu'à l'affichage.

## Règles appliquées

- Une donnée inconnue reste `null` (« manquante », « P1 à relever ») et n'est jamais remplacée par 0 W ; le calcul concerné est alors signalé non calculable.
- Pas d'extrapolation silencieuse : une consigne hors des points documentés est refusée, sauf règle explicite du modèle (Calita 2 VS : 40 % → 50 %, correction affichée).
- Types de données affichés : constructeur (nominale / max / courbe), plaque, mesure wattmètre, interpolation, estimation, générique, provisoire.
- Pompes à régimes (Noxplus, Repospool Plus) : régimes affichés, pas de pourcentage inventé. Silen Plus : scénario en % de fréquence, signalé estimatif.

Voir `docs/AJOUT_POMPE.md` pour ajouter une pompe.
