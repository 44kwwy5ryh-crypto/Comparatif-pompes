import { SEASONS, validateFixedSchedule, validateSlots } from '../engine/engine';
import type { Extra, SeasonId, Slot } from '../engine/types';
import { DEFAULT_FIXED_SCHEDULE, DEFAULT_TARIFF, DEFAULT_VARIABLE_PROFILE } from '../data/defaults';
import { NumField } from './NumField';
import type { Settings } from './simulation';
import { num } from './format';
import { DEFAULT_TURNOVER_TARGETS } from '../engine/hydraulics';

export function SettingsPanel({ settings, set, onClose }: { settings: Settings; set: (s: Settings) => void; onClose: () => void }) {
  const t = settings.tariff;
  const fixedErr = validateFixedSchedule(settings.fixedSchedule);
  const totalH = settings.fixedSchedule.reduce((a, m) => a + m.days * m.hoursPerDay, 0);
  const setSlots = (id: SeasonId, slots: Slot[]) => set({ ...settings, profile: { ...settings.profile, seasons: { ...settings.profile.seasons, [id]: slots } } });
  const setExtras = (k: 'extrasFixed' | 'extrasVariable', ex: Extra[]) => set({ ...settings, [k]: ex });

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Paramètres avancés">
      <div className="modal-box wide">
        <header className="modal-head">
          <h2>Paramètres avancés</h2>
          <button className="btn" onClick={onClose}>Fermer</button>
        </header>

        <section>
          <h3>Tarif de l'électricité</h3>
          <div className="row wrap">
            <label className="field">Prix TTC du kWh (€)
              <NumField value={t.eurPerKWh} allowEmpty={false} onChange={(v) => v !== null && set({ ...settings, tariff: { ...t, eurPerKWh: v } })} />
            </label>
            <label className="field grow">Libellé
              <input value={t.label} onChange={(e) => set({ ...settings, tariff: { ...t, label: e.target.value } })} />
            </label>
            <label className="field">Date
              <input type="month" value={t.date} onChange={(e) => set({ ...settings, tariff: { ...t, date: e.target.value } })} />
            </label>
          </div>
          <p className="small muted">Référence : Tarif Bleu EDF option Base 6 kVA, 0,2001 €/kWh TTC en décembre 2026 (pas une moyenne de toutes les offres françaises). Tarif unique, constant, hors abonnement. Les heures pleines / creuses sont prévues pour une version ultérieure.</p>
          <button className="btn ghost" onClick={() => set({ ...settings, tariff: DEFAULT_TARIFF })}>Tarif de référence</button>
        </section>

        <section>
          <h3>Programme de la pompe fixe</h3>
          <div className="scroll">
            <table className="tbl num compact">
              <thead><tr><th>Mois</th><th>Jours</th><th>h/jour</th><th>h/mois</th></tr></thead>
              <tbody>
                {settings.fixedSchedule.map((m, i) => (
                  <tr key={m.month}>
                    <td>{m.month}</td><td>{m.days}</td>
                    <td><NumField value={m.hoursPerDay} max={24} allowEmpty={false} label={`${m.month} heures par jour`} onChange={(v) => v !== null && set({ ...settings, fixedSchedule: settings.fixedSchedule.map((x, j) => (j === i ? { ...x, hoursPerDay: v } : x)) })} /></td>
                    <td>{num(m.days * m.hoursPerDay)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th>Total</th><th>365</th><th>{num(totalH / 365, 2)} moy.</th><th>{num(totalH)}</th></tr></tfoot>
            </table>
          </div>
          {fixedErr.map((e) => <p key={e} className="alert bad small">{e}</p>)}
          <button className="btn ghost" onClick={() => set({ ...settings, fixedSchedule: DEFAULT_FIXED_SCHEDULE })}>Programme par défaut</button>
        </section>

        <section>
          <h3>Profil saisonnier des pompes variables (% de vitesse de rotation ; % de fréquence pour Silen Plus)</h3>
          <p className="small muted">Les plages doivent couvrir 24 h sans trou ni chevauchement (passage de minuit autorisé). Le profil est adapté automatiquement à chaque modèle (ex. Calita 2 VS : 40 % → 50 %) ; l'adaptation est affichée dans les résultats.</p>
          <div className="seasons-edit">
            {SEASONS.map((s) => {
              const slots = settings.profile.seasons[s.id];
              const errs = validateSlots(slots);
              return (
                <div key={s.id} className="season-edit">
                  <h4>{s.label} <span className="muted small">({s.months}, {s.days} j)</span></h4>
                  <table className="tbl compact">
                    <thead><tr><th>Début (h)</th><th>Fin (h)</th><th>Consigne %</th><th></th></tr></thead>
                    <tbody>
                      {slots.map((sl, i) => {
                        const upd = (p: Partial<Slot>) => setSlots(s.id, slots.map((x, j) => (j === i ? { ...x, ...p } : x)));
                        return (
                          <tr key={i}>
                            <td><NumField value={sl.start} max={24} allowEmpty={false} label="début" onChange={(v) => v !== null && upd({ start: v })} /></td>
                            <td><NumField value={sl.end} max={24} allowEmpty={false} label="fin" onChange={(v) => v !== null && upd({ end: v })} /></td>
                            <td><NumField value={typeof sl.setpoint === 'number' ? sl.setpoint : null} max={105} allowEmpty={false} label="consigne" onChange={(v) => v !== null && upd({ setpoint: v })} /></td>
                            <td><button className="btn icon" aria-label="Supprimer la plage" onClick={() => setSlots(s.id, slots.filter((_, j) => j !== i))}>✕</button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <button className="btn ghost small" onClick={() => setSlots(s.id, [...slots, { start: 0, end: 0, setpoint: 50 }])}>+ plage</button>
                  {errs.map((e) => <p key={e} className="alert bad small">{e}</p>)}
                </div>
              );
            })}
          </div>
          <button className="btn ghost" onClick={() => set({ ...settings, profile: DEFAULT_VARIABLE_PROFILE })}>Profil par défaut</button>
          <label className="check"><input type="checkbox" checked={settings.allowBoost} onChange={(e) => set({ ...settings, allowBoost: e.target.checked })} /> Autoriser le mode boost (Calita 2 VS 105 %) : usage ponctuel uniquement, hors simulation par défaut</label>
        </section>

        <section>
          <h3>Objectifs de renouvellement du bassin (optimisation des programmes)</h3>
          <p className="small muted">Nombre de fois où le volume du bassin est filtré chaque jour. Objectifs indicatifs, utilisés par « Adapter au volume du bassin » et pour colorer la qualité de filtration ; à valider par le vendeur selon le bassin et sa fréquentation.</p>
          <div className="row wrap">
            {SEASONS.map((ss) => (
              <label key={ss.id} className="field">{ss.label} ({ss.months}) : renouvellements / jour
                <NumField value={settings.turnoverTargets[ss.id]} allowEmpty={false} min={0.1} max={24} onChange={(v) => v !== null && v > 0 && set({ ...settings, turnoverTargets: { ...settings.turnoverTargets, [ss.id]: v } })} />
              </label>
            ))}
            <button className="btn ghost" onClick={() => set({ ...settings, turnoverTargets: DEFAULT_TURNOVER_TARGETS })}>Objectifs par défaut (3 / 2 / 1)</button>
          </div>
        </section>

        <section>
          <h3>Pompes à trois régimes (Noxplus, Repospool Plus)</h3>
          <p className="small muted">Scénario de référence : régime constant 24 h/j par période (moyen en haute saison, bas sinon). Si le débit bas est insuffisant, choisir le régime adapté. Les plannings multi-régimes nécessitent la confirmation de la capacité du contrôleur ou une intervention manuelle.</p>
          <div className="row wrap">
            {SEASONS.map((s) => (
              <label key={s.id} className="field">{s.label}
                <select value={settings.levelBySeason[s.id] ?? ''} onChange={(e) => set({ ...settings, levelBySeason: { ...settings.levelBySeason, [s.id]: e.target.value || undefined } })}>
                  <option value="">Par défaut du modèle</option>
                  <option value="bas">bas</option>
                  <option value="moyen">moyen</option>
                  <option value="haut">haut</option>
                </select>
              </label>
            ))}
          </div>
        </section>

        <section>
          <h3>Ajouts personnalisés (démarrages, skimming, contre-lavages, antigel renforcé…)</h3>
          <p className="small muted">Non inclus par défaut. Les ajouts sont additionnés aux totaux annuels et signalés dans les résultats.</p>
          <div className="row wrap top">
            {(['extrasFixed', 'extrasVariable'] as const).map((k) => (
              <div key={k} className="grow">
                <h4>{k === 'extrasFixed' ? 'Pompe fixe / existante' : 'Pompe variable'}</h4>
                {settings[k].map((ex, i) => {
                  const upd = (p: Partial<Extra>) => setExtras(k, settings[k].map((x, j) => (j === i ? { ...x, ...p } : x)));
                  return (
                    <div key={i} className="row">
                      <input value={ex.label} aria-label="libellé" onChange={(e) => upd({ label: e.target.value })} />
                      <NumField value={ex.hoursPerYear} suffix="h/an" allowEmpty={false} label="heures par an" onChange={(v) => v !== null && upd({ hoursPerYear: v })} />
                      <NumField value={ex.watts} suffix="W" allowEmpty={false} label="watts" onChange={(v) => v !== null && upd({ watts: v })} />
                      <button className="btn icon" aria-label="Supprimer l'ajout" onClick={() => setExtras(k, settings[k].filter((_, j) => j !== i))}>✕</button>
                    </div>
                  );
                })}
                <button className="btn ghost small" onClick={() => setExtras(k, [...settings[k], { label: 'Contre-lavage', hoursPerYear: 0, watts: 0 }])}>+ ajout</button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
