import { SOURCES } from '../data/sources';
import { DISCLAIMER } from '../data/defaults';

export function Methodology({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Méthodologie et sources">
      <div className="modal-box wide">
        <header className="modal-head">
          <h2>Méthodologie et sources</h2>
          <button className="btn" onClick={onClose}>Fermer</button>
        </header>
        <section className="prose">
          <h3>Hypothèses</h3>
          <ul>
            <li>Année standard de 365 jours, hivernage actif, tarif unique constant (hors abonnement, eau, entretien, pièces, renouvellement, financement et évolution du tarif).</li>
            <li>Tarif de référence : 0,2001 €/kWh TTC, Tarif Bleu EDF option Base 6 kVA, décembre 2026. Ce n'est pas la moyenne statistique de toutes les offres françaises. Modifiable dans les paramètres.</li>
            <li>Pompe fixe : programme mensuel par défaut de 3 176 h/an (avril–octobre : 214 jours et 2 572 h ; novembre–mars : 151 jours et 604 h). Calcul mois par mois.</li>
            <li>Pompe variable : fonctionnement continu (8 760 h). Les pourcentages sont des pourcentages de vitesse de rotation, sauf pour les ESPA Silen Plus (pourcentage de fréquence).</li>
            <li>Les P1 documentées sont des valeurs de référence, parfois des maxima, pas des mesures de consommation en exploitation. Une P1 mesurée au wattmètre peut être saisie et est signalée comme telle.</li>
            <li>Ordre de priorité des données : mesure au wattmètre, puis valeurs et courbes constructeur, puis interpolations et estimations (toujours signalées). Une valeur inconnue n'est jamais 0 W. La P1 n'est jamais déduite du simple produit tension × intensité.</li>
            <li>La loi d'affinité (puissance hydraulique ~ cube de la vitesse) n'est qu'une approximation à conditions hydrauliques comparables ; les watts réels dépendent des rendements et du réseau.</li>
            <li>Calita 2 VS : plage standard 50–100 %, le 40 % de mi-saison est remplacé par 50 % ; 60 % et 80 % sont interpolés linéairement (251,4 W et 504,6 W) ; boost 105 % exclu par défaut.</li>
            <li>MaxFlo VS : points partiels lus approximativement sur les courbes fabricant et arrondis prudemment. Super Pump VSTD et E-Flo VSTD : points partiels extrapolés proportionnellement à la P1 max (hypothèses, pas des données constructeur propres à ces modèles). E-Flo VSTD : calcul exploratoire tant que les limites de régime ne sont pas confirmées.</li>
            <li>Silen Plus 1 et 2 : interpolation cubique estimative entre les bornes ESPA (100/1100 W et 170/2200 W), de 20 à 50 Hz. Scénario à valider selon le cycle Evopool et les réglages réellement programmables ; les dix niveaux ne sont pas dix pourcentages de RPM.</li>
            <li>Noxplus et Repospool Plus : trois régimes (bas 160 W, moyen 400 W, haut 1100 W). Scénario de référence : régime moyen 24 h/j en haute saison, bas sinon. Aucune vitesse intermédiaire fictive. Noxplus : 160 W retenus provisoirement au bas régime (100 W sur une plaque d'exemple de la notice).</li>
            <li>Mode générique 1 ; 1,5 ; 2 CV : valeurs d'illustration, ni mesures ni moyennes statistiques.</li>
            <li>Retour sur investissement : A = coût initial fixe (0 si la pompe existante est conservée), B = coût initial variable, D = B − A, S = coût électrique fixe − coût électrique variable. Amortissement simple D / S seulement si D &gt; 0 et S &gt; 0. Pas d'actualisation, pas de durée de vie garantie.</li>
          </ul>
          <p><strong>{DISCLAIMER}</strong></p>
          <p>Les points partiels estimés, interpolations, profils saisonniers et paramètres génériques sont des hypothèses de simulation, pas des valeurs officiellement validées par les fabricants.</p>
          <h3>Sources</h3>
          <ul className="sources">
            {SOURCES.map((s) => (
              <li key={s.id}>
                <code>{s.id}</code> — {s.label}
                {s.url && <> : <a href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a></>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
