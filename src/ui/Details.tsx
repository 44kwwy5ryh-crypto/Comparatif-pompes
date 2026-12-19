import type { FixedResult, VariableResult } from '../engine/engine';
import { DATA_TYPE_LABEL } from '../engine/types';
import { DayChart } from './Charts';
import { eur, hour, num, watts } from './format';
import type { FlowInfo } from './simulation';

/** Détail des calculs : tout provient du moteur central (aucune valeur saisie en dur). */
export function Details({ fixed, variable, tariff, fixedLabel, variableLabel, flow }: { fixed: FixedResult | null; variable: VariableResult | null; tariff: number; fixedLabel: string; variableLabel: string; flow?: FlowInfo }) {
  return (
    <div className="details">
      <h3>Formules</h3>
      <ul className="small">
        <li>Pompe fixe, par mois : énergie (kWh) = P1 (W) / 1000 × jours × heures/jour ; coût = énergie × tarif ({num(tariff, 4)} €/kWh). Somme des 12 mois, sans arrondi intermédiaire.</li>
        <li>Pompe variable, par plage : kWh/jour = P1 de la plage (W) × durée (h) / 1000 ; somme des plages × jours de la période ; somme des périodes ; coût = kWh × tarif.</li>
        <li>La P1 maximale n'est jamais multipliée par la vitesse moyenne. Consigne moyenne (pondérée par les heures) et puissance moyenne (kWh × 1000 / heures) sont calculées séparément.</li>
        <li>Volume filtré (si débit connu) : débit à pleine vitesse × consigne (%) × durée, sommé sur la journée ; renouvellements = volume filtré / volume du bassin. Approximation (loi d'affinité) : le débit réel dépend des pertes de charge. Le débit n'est jamais déduit de la puissance en CV.</li>
        <li>Interpolation linéaire entre points documentés ; jamais d'extrapolation silencieuse hors domaine. Silen Plus : P(s) = Pmin + (Pmax − Pmin) × (s³ − 0,4³) / (1 − 0,4³), s = fréquence / 50 Hz.</li>
      </ul>

      {fixed && (
        <>
          <h3>{fixedLabel} : programme mensuel</h3>
          <div className="scroll">
            <table className="tbl num">
              <thead><tr><th>Mois</th><th>Jours</th><th>h/jour</th><th>h/mois</th><th>P1 (W)</th><th>kWh</th><th>Coût</th></tr></thead>
              <tbody>
                {fixed.months.map((m) => (
                  <tr key={m.month}><td>{m.month}</td><td>{m.days}</td><td>{num(m.hoursPerDay)}</td><td>{num(m.hoursPerMonth)}</td><td>{num(m.p1W, 1)}</td><td>{num(m.kWh, 2)}</td><td>{eur(m.cost)}</td></tr>
                ))}
              </tbody>
              <tfoot>
                <tr><th>Total</th><th>{fixed.months.reduce((t, m) => t + m.days, 0)}</th><th>{num(fixed.hours / 365, 2)} moy.</th><th>{num(fixed.hours)}</th><th>{DATA_TYPE_LABEL[fixed.p1Type]}</th><th>{num(fixed.kWh - fixed.extrasKWh, 2)}</th><th>{eur((fixed.kWh - fixed.extrasKWh) * tariff)}</th></tr>
                {fixed.extrasKWh > 0 && <tr><td colSpan={5}>Ajouts personnalisés</td><td>{num(fixed.extrasKWh, 2)}</td><td>{eur(fixed.extrasKWh * tariff)}</td></tr>}
              </tfoot>
            </table>
          </div>
        </>
      )}

      {variable && (
        <>
          <h3>{variableLabel} : {variable.profileName}</h3>
          {variable.corrections.length > 0 && <p className="alert warn small">Corrections appliquées : {variable.corrections.join(' ; ')}</p>}
          {variable.seasons.map((s, si) => {
            const fv = flow?.variable?.[si];
            const maxW = Math.max(...variable.seasons.flatMap((x) => x.slots.map((sl) => (Number.isFinite(sl.watts) ? sl.watts : 0))), 1);
            return (
              <div key={s.season.id} className="season-block">
                <h4>{s.season.label} ({s.season.months}) : {s.days} jours, {num(s.hours)} h</h4>
                <div className="scroll">
                  <table className="tbl num">
                    <thead><tr><th>Plage</th><th>Durée</th><th>Consigne demandée</th><th>Consigne utilisée</th><th>P1 retenue</th><th>Type de donnée</th><th>kWh/jour</th></tr></thead>
                    <tbody>
                      {s.slots.map((sl, i) => (
                        <tr key={i} className={sl.error ? 'row-bad' : sl.correction ? 'row-warn' : ''}>
                          <td>{hour(sl.start)} – {hour(sl.end)}</td>
                          <td>{num(sl.hours)} h</td>
                          <td>{typeof sl.requested === 'number' ? `${num(sl.requested)} %` : `régime ${sl.requested}`}</td>
                          <td>{sl.display}</td>
                          <td>{watts(sl.watts)}</td>
                          <td>{DATA_TYPE_LABEL[sl.dataType]}</td>
                          <td>{num(sl.kWhPerDay, 4)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th>Total / jour</th><th>{num(s.hoursPerDay)} h</th>
                        <th colSpan={2}>{s.avgSetpoint !== null ? `moyenne ${num(s.avgSetpoint, 6)} %` : 'régimes discrets (pas de %)'}</th>
                        <th>moy. {watts(s.avgPowerW)}</th><th></th><th>{num(s.kWhPerDay, 4)}</th>
                      </tr>
                      <tr><td colSpan={5}>Période : {num(s.kWhPerDay, 4)} kWh/j × {s.days} j</td><td>{num(s.kWh, 3)} kWh</td><td>{eur(s.cost)}</td></tr>
                    </tfoot>
                  </table>
                </div>
                {fv && <p className="small">Volume filtré estimé : Σ (débit {num(flow!.qFull)} m³/h × consigne % × durée) = {num(fv.m3PerDay, 1)} m³/jour{fv.turnovers != null && <>, soit {num(fv.turnovers, 2)} renouvellement(s) d'un bassin de {num(flow!.volume)} m³</>} (loi d'affinité, estimation théorique).</p>}
                <DayChart s={s} maxW={maxW} />
              </div>
            );
          })}
          <p className="small">
            <strong>Total annuel variable :</strong> {num(variable.hours)} h · {num(variable.kWh, 3)} kWh · {eur(variable.cost)}
            {variable.extrasKWh > 0 && <> (dont ajouts {num(variable.extrasKWh, 2)} kWh)</>}
            {variable.avgSetpoint !== null && <> · consigne moyenne annuelle {num(variable.avgSetpoint, 4)} %</>} · puissance moyenne {watts(variable.avgPowerW)}
          </p>
        </>
      )}
    </div>
  );
}
