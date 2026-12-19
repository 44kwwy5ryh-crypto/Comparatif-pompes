# Ajouter ou corriger une pompe

## Depuis l'application (recommandé en magasin)

1. Icône d'engrenage → **Catalogue** → **+ Pompe fixe** ou **+ Pompe variable** (ou **Dupliquer** une fiche proche).
2. Renseigner la **référence magasin** (clé unique, texte), la marque, le modèle, les CV (P2), la phase, le prix TTC et sa date.
3. **P1** : laisser vide si inconnue (type « manquante »). Ne jamais saisir 0. Choisir le type de donnée : plaque, mesure wattmètre, P1 max constructeur, etc.
4. **Débit Q** seulement avec la **hauteur H** (mCE) si elle est documentée ; sinon noter « max annoncé » dans la note débit.
5. Pompe variable : choisir le type de pilotage :
   - **Points % de vitesse** : un point par consigne documentée (W, type, source). Interpolation linéaire entre points, aucune extrapolation. « Sous le plus bas point » : refuser, ou remonter au minimum (la correction est affichée).
   - **Bornes de fréquence** : P min / P max et fréquence minimale (interpolation cubique estimative).
   - **Régimes discrets** : un régime par ligne (identifiant, libellé, W) et le régime par défaut de chaque saison.
6. **Enregistrer la fiche**. Les erreurs (doublon de référence, valeur négative, P1 à 0, etc.) bloquent l'enregistrement.
7. **Exporter JSON** pour sauvegarder et transférer vers les autres appareils (**Importer** sur chacun).

Un prix modifié dans une simulation (remise, promotion) **ne modifie pas le catalogue**, sauf clic explicite sur « Enregistrer ce prix dans le catalogue ». De même pour une P1 relevée sur plaque ou mesurée.

## Dans le code (catalogue livré par défaut)

Ajouter une entrée dans `src/data/catalog.ts` (`FIXED_ROWS` pour une fixe, `variablePumps` pour une variable), et ses sources dans `src/data/sources.ts`. Le moteur n'a pas à être modifié. Lancer `npm test` : le test « catalogue initial valide » vérifie l'unicité des références et la cohérence des unités. Pour transmettre une correction aux appareils qui ont déjà un catalogue enregistré : incrémenter `CATALOG_VERSION` et ajouter une entrée dans `CATALOG_MIGRATIONS` (référence, valeur d'origine, nouvelle valeur). La fiche n'est mise à jour que si l'appareil a encore la valeur d'origine ; une correction locale est conservée.

Pour qu'une pompe variable puisse être optimisée selon le volume, renseigner son débit à pleine vitesse (et la hauteur H si connue) ; sinon la vendeuse peut saisir le débit dans « Personnaliser la filtration ».

## Format CSV

Séparateur `;`, point décimal accepté (virgule aussi). Colonnes : `sku;brand;range;manufacturerRef;type;cv;phase;priceTTC;priceDate;p1W;p1Type;flowM3h;flowNote;headMCE;status;notes;photoUrl;active;sourceIds;speedRange;variableModel`. Cellule vide = donnée manquante. `sourceIds` séparés par `|`. `speedRange` et `variableModel` en JSON. Le plus simple : partir d'un export CSV de l'application.

## Photos

Uniquement des photos propres au magasin ou dont l'usage est autorisé : déposer le fichier dans `public/photos/` et renseigner `photos/nom.jpg` dans le champ photo. Sans photo, un emplacement neutre est affiché.
