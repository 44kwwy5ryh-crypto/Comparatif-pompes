import type { Comparison, EnergyResult } from '../engine/engine';
import { DATA_TYPE_LABEL } from '../engine/types';
import { DISCLAIMER } from '../data/defaults';
import { CostBars, CumulativeChart } from './Charts';
import { cvTxt, eur, kwh, num, ok, pct, watts } from './format';
import type { Side, SimInput, Simulation } from './simulation';
import { targetFlow } from './simulation';
import type { Settings } from './simulation';
import { Explainer } from './Explainer';

export function headline(c: Comparison, estimate: boolean, kept: boolean): { tone: 'good' | 'bad' | 'neutral'; title: string; text: string } {
  const est = estimate ? ' (estimation)' : '';
  const D = Math.abs(c.D);
  const what = kept ? 'Le remplacement' : 'La pompe variable';
  switch (c.status) {
    case 'payback':
      return {
        tone: 'good',
        title: `Économie d'électricité de ${eur(c.S)} par an${est}`,
        text: `${what} coûte ${eur(D)} de plus à l'achat${kept ? ' (pompe + pose renseignée)' : ''}. À tarif constant, ce surcoût est compensé par l'électricité économisée en environ ${num(c.paybackYears, 1)} an(s), dans ce scénario.`,
      };
    case 'advantage_from_start':
      return {
        tone: 'good',
        title: c.S > 0 ? `Économie d'électricité de ${eur(c.S)} par an${est}` : 'Même coût d’électricité',
        text: `La pompe variable n'est pas plus chère à l'achat (${c.D < 0 ? eur(D) + ' de moins' : 'même coût initial'}) : avantage dès le départ dans ce scénario.`,
      };
    case 'equal':
      return { tone: 'neutral', title: 'Coûts équivalents', text: 'Coût initial et coût d’électricité identiques dans ce scénario.' };
    case 'no_payback':
      return {
        tone: 'bad',
        title: c.S < 0 ? `Surcoût d'électricité de ${eur(-c.S)} par an${est}` : 'Pas d’économie d’électricité',
        text: `Dans ce scénario, la pompe variable ne consomme pas moins : son surcoût à l'achat (${eur(c.D)}) n'est pas amorti par l'électricité. Vérifier le programme, le régime retenu et le dimensionnement plutôt que de garantir une économie.`,
      };
    case 'purchase_advantage_erodes':
      return {
        tone: 'bad',
        title: `Surcoût d'électricité de ${eur(-c.S)} par an${est}`,
        text: `La pompe variable est moins chère à l'achat (${eur(D)}), mais consomme davantage dans ce scénario : cet avantage d'achat disparaît après environ ${num(c.erodeYears, 1)} an(s).`,
      };
    default:
      return { tone: 'neutral', title: 'Comparaison non calculable', text: 'Des données manquent pour conclure.' };
  }
}

function SideCard({ side, tone, kept, generic, custom }: { side: Side<EnergyResult>; tone: 'fixed' | 'variable'; kept?: boolean; generic?: boolean; custom?: boolean }) {
  const r = side.result;
  const p = side.pump;
  return (
    <section className={`card side ${tone}`}>
      <header>
        <span className="tag">{tone === 'fixed' ? (kept ? 'Pompe en place' : 'Vitesse fixe') : 'Vitesse variable'}</span>
        <h3>{side.label}</h3>
        {p && !generic && <div className="muted small">réf. magasin {p.sku}</div>}
        {generic && <div className="warn-text small">Mode générique hors catalogue : valeurs d’illustration</div>}
        {custom && <span className="badge">programme personnalisé</span>}
      </header>
      <dl className="kv">
        <dt>Prix d'achat TTC</dt>
        <dd>{kept ? 'conservée (0 €)' : side.price === null ? <span className="warn-text">à saisir</span> : <>{eur(side.price)}{side.priceIsOverride && <span className="badge">prix simulation</span>}</>}</dd>
        {!kept && side.install > 0 && (<><dt>Pose</dt><dd>{eur(side.install)}</dd></>)}
        {p && (<><dt>Puissance nominale</dt><dd>{cvTxt(p.cv)}{p.phase ? ` · ${p.phase}` : ''}</dd></>)}
        <dt>{tone === 'fixed' ? 'P1 retenue' : 'P1 de référence pleine vitesse'}</dt>
        <dd>{watts(side.p1W)}{side.p1W !== null && <span className="muted small"> · {DATA_TYPE_LABEL[side.p1Type]}</span>}</dd>
        {tone === 'variable' && r && (<><dt>Puissance absorbée moyenne</dt><dd>{watts(r.avgPowerW)} <span className="muted small">(kWh × 1000 / heures)</span></dd></>)}
        {p && (p.flowM3h !== null || p.flowNote) && (
          <>
            <dt>Débit documenté</dt>
            <dd>{p.flowM3h !== null ? `${num(p.flowM3h)} m³/h` : ''} {p.headMCE !== null ? `à ${num(p.headMCE)} mCE` : <span className="muted small">{p.flowNote ?? ''} (H non précisée)</span>}</dd>
          </>
        )}
        <dt>Heures / an</dt>
        <dd>{r ? num(r.hours, 0) + ' h' : '—'}</dd>
        <dt>Avril – octobre</dt>
        <dd>{r ? `${kwh(r.seasonKWh)} · ${eur(r.seasonCost)}` : '—'}</dd>
        <dt>Hivernage (nov. – mars)</dt>
        <dd>{r ? `${kwh(r.winterKWh)} · ${eur(r.winterCost)}` : '—'}</dd>
        {r && r.extrasKWh > 0 && (<><dt>Ajouts personnalisés</dt><dd>{kwh(r.extrasKWh)}</dd></>)}
      </dl>
      <div className="big-row">
        <div><div className="big">{r && r.ok ? kwh(r.kWh) : '—'}</div><div className="muted small">par an</div></div>
        <div><div className="big">{r && r.ok ? eur(r.cost) : '—'}</div><div className="muted small">électricité / an</div></div>
      </div>
      {side.error && <p className="alert bad">{side.error}</p>}
      {r && r.errors.map((e) => <p key={e} className="alert bad">{e}</p>)}
      {r && r.isEstimate && <p className="badge est">estimation</p>}
    </section>
  );
}

export function Results({ s, sim, setSim, settings }: { s: Simulation; sim: SimInput; setSim: (p: Partial<SimInput>) => void; settings: Settings }) {
  const f = s.fixed, v = s.variable;
  const c = s.comparison;
  const estimate = !!(v.result?.isEstimate || f.result?.isEstimate);
  const tf = targetFlow(sim);
  return (
    <div className="results">
      {s.missing.length > 0 && (
        <div className="alert warn" role="status">
          <strong>Données à compléter :</strong>
          <ul>{s.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}

      {c && c.ok && (() => {
        const h = headline(c, estimate, f.kept);
        return (
          <section className={`hero ${h.tone}`} aria-live="polite">
            <h2>{h.title}</h2>
            <p>{h.text}</p>
            <div className="hero-stats">
              <div><span className="lbl">Économie d'énergie</span><strong>{ok(c.savedKWh) ? `${num(c.savedKWh, 0)} kWh/an` : '—'}</strong><span className="lbl">{pct(c.pct)}</span></div>
              <div><span className="lbl">Coût initial {f.kept ? 'conservation' : 'fixe'} (A)</span><strong>{eur(c.A)}</strong></div>
              <div><span className="lbl">Coût initial variable (B)</span><strong>{eur(c.B)}</strong></div>
              <div><span className="lbl">{c.D >= 0 ? 'Surcoût réel D = B − A' : 'Avantage à l’achat'}</span><strong>{eur(Math.abs(c.D))}</strong></div>
            </div>
          </section>
        );
      })()}
      {c && !c.ok && v.result && f.result && <div className="alert warn">Comparaison non calculable : {[...(f.result.errors ?? []), ...(v.result.errors ?? [])].join(' ') || 'prix manquant.'}</div>}

      <div className="sides">
        <SideCard side={f} tone="fixed" kept={f.kept} />
        <SideCard side={v} tone="variable" generic={v.generic} custom={s.customActive} />
      </div>

      <div className="charts-row">
      {f.result?.ok && v.result?.ok && (
        <section className="card">
          <h3>Coût d'électricité annuel</h3>
          <CostBars
            fixed={{ label: f.kept ? 'Pompe en place' : 'Vitesse fixe', season: f.result.seasonCost, winter: f.result.winterCost }}
            variable={{ label: 'Vitesse variable', season: v.result.seasonCost, winter: v.result.winterCost }}
          />
          {(f.result.extrasKWh > 0 || v.result.extrasKWh > 0) && <p className="muted small">Les ajouts personnalisés ne figurent pas dans l’histogramme saisonnier ; ils sont inclus dans les totaux annuels.</p>}
        </section>
      )}

      {c && c.ok && (
        <section className="card">
          <h3>Retour sur investissement</h3>
          <table className="tbl">
            <thead><tr><th>Horizon</th><th>Économies électriques brutes</th><th>{f.kept ? 'Gain net (– coût du remplacement)' : 'Gain net (– surcoût)'}</th></tr></thead>
            <tbody>
              {c.horizons.map((h) => (
                <tr key={h.years}>
                  <td>{h.years} an{h.years > 1 ? 's' : ''}</td>
                  <td className={h.gross >= 0 ? 'good-text' : 'bad-text'}>{eur(h.gross)}</td>
                  <td className={h.net >= 0 ? 'good-text' : 'bad-text'}>{h.net >= 0 ? eur(h.net) : `surcoût net ${eur(-h.net)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted">
            {c.status === 'payback' && <>Amortissement simple D / S = {eur(c.D)} / {eur(c.S)} = <strong>{num(c.paybackYears, 2)} ans</strong>. </>}
            {c.status === 'no_payback' && <>Pas d'amortissement par l'électricité dans ce scénario. </>}
            {c.status === 'purchase_advantage_erodes' && <>Avantage d'achat érodé après ≈ {num(c.erodeYears, 1)} an(s) (ce n'est pas un amortissement). </>}
            Calcul à tarif constant, sans actualisation, sans supposer une durée de vie garantie.
          </p>
          <h4>Coût cumulé (achat + électricité)</h4>
          <CumulativeChart c={c} labels={[f.kept ? 'Pompe en place (A = 0 €)' : 'Vitesse fixe', 'Vitesse variable']} />
          {!c.intersection && <p className="small muted">Les courbes ne se croisent pas entre l'année 0 et l'année 10.</p>}
        </section>
      )}
      </div>

      <div className="notes-row">
      {v.result && (s.customActive || v.result.corrections.length > 0 || v.result.warnings.length > 0 || (f.result?.warnings.length ?? 0) > 0) && (
        <section className="card notes">
          <h3>Profil retenu et points de vigilance</h3>
          {s.customActive && <p className="alert warn small no-print">Programme de filtration personnalisé pour ce bassin : la pompe à vitesse fixe conserve son programme standard. Pour une comparaison sur la base standard commune, cliquer sur « Revenir au programme standard ».</p>}
          <p><strong>Profil effectivement retenu pour la variable :</strong> {v.result.profileName}{v.result.avgSetpoint !== null && <> · consigne moyenne annuelle {num(v.result.avgSetpoint, 2)} % {v.result.profileKind === 'pct_freq' ? 'de fréquence' : 'de vitesse'}</>}</p>
          <ul>
            {v.result.corrections.map((x) => <li key={x}>Correction de programme : {x}</li>)}
            {v.result.warnings.map((x) => <li key={x}>{x}</li>)}
            {f.result?.warnings.map((x) => <li key={'f' + x}>Pompe fixe : {x}</li>)}
            <li>Démarrages, cycles skimming, contre-lavages, antigel renforcé et extras non inclus par défaut (ajouts possibles dans Paramètres).</li>
          </ul>
        </section>
      )}

      <section className="card">
        <h3>Hydraulique et dimensionnement</h3>
        <ul className="small">{s.hydraulic.map((h) => <li key={h}>{h}</li>)}</ul>
        <div className="row wrap no-print">
          <label className="field">Volume du bassin (m³, facultatif)
            <input inputMode="decimal" value={sim.volume} onChange={(e) => setSim({ volume: e.target.value })} />
          </label>
          <label className="field">Renouvellement visé (h, facultatif)
            <input inputMode="decimal" value={sim.turnoverH} onChange={(e) => setSim({ turnoverH: e.target.value })} />
          </label>
          {tf !== null && <p className="field">Débit cible théorique : <strong>{num(tf, 1)} m³/h</strong><br /><span className="muted small">À comparer par le vendeur au débit réel à la hauteur du réseau, pas à un débit catalogue sans H.</span></p>}
        </div>
        <label className="check no-print">
          <input type="checkbox" checked={sim.validated} onChange={(e) => setSim({ validated: e.target.checked })} /> Dimensionnement et programme validés par le vendeur pour ce bassin
        </label>
        {sim.turnoverH && targetFlow(sim) !== null && <p className="small print-only">Débit cible théorique : {num(targetFlow(sim), 1)} m³/h (bassin {sim.volume} m³, renouvellement en {sim.turnoverH} h).</p>}
        {sim.validated ? <p className="small print-only">Dimensionnement et programme validés par le vendeur.</p> : <p className="small warn-text">Dimensionnement non encore validé : résultat indicatif.</p>}
      </section>
      </div>

      <section className="benefits">
        <div className="benefit"><strong>Moins de bruit</strong><span>à bas régime</span></div>
        <div className="benefit"><strong>Filtration souvent plus fine</strong><span>si l'installation est dimensionnée</span></div>
        <div className="benefit"><strong>Débit adaptable</strong><span>selon la saison et les besoins</span></div>
        <div className="benefit"><strong>Économies</strong><span>si le programme et le bassin sont adaptés</span></div>
      </section>

      <p className="disclaimer">{DISCLAIMER}</p>

      <Explainer s={s} settings={settings} />
    </div>
  );
}
