import type { Comparison } from '../engine/engine';
import { SEASONS } from '../engine/engine';
import { DATA_TYPE_LABEL, ESTIMATE_TYPES } from '../engine/types';
import { CostBars, CumulativeChart } from './Charts';
import { cvTxt, eur, kwh, num, ok, pct, watts } from './format';
import { Icon } from './Kit';
import { Fragment, useState } from 'react';
import type { Settings, SimInput, Simulation } from './simulation';
import type { OptimMode } from '../engine/optimize';
import { targetFlow } from './simulation';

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

const buyTxt = (price: number | null, install: number) => (price === null ? 'à saisir' : install > 0 ? `${eur(price)} + pose ${eur(install)}` : eur(price));
const isEstimate = (s: Simulation) => !!(s.variable.result?.isEstimate || s.fixed.result?.isEstimate);
const fixedName = (s: Simulation) => (s.fixed.kept ? 'Pompe actuelle' : 'Vitesse fixe');

function paybackTxt(c: Comparison) {
  switch (c.status) {
    case 'payback': return { value: `${num(c.paybackYears, 1)} an${(c.paybackYears ?? 0) >= 2 ? 's' : ''}`, label: 'remboursé en', tone: 'good' };
    case 'advantage_from_start': return { value: 'Dès l’achat', label: 'rentable', tone: 'good' };
    case 'equal': return { value: '—', label: 'retour sur investissement', tone: '' };
    case 'purchase_advantage_erodes': return { value: `≈ ${num(c.erodeYears, 1)} an(s)`, label: 'avantage d’achat épuisé en', tone: 'bad' };
    default: return { value: 'Non amorti', label: 'par l’électricité', tone: 'bad' };
  }
}

/** Points de vigilance essentiels, sans doublon (le détail est dans les sections dépliables). */
function essentials(s: Simulation, sim: SimInput): { tone: 'warn' | 'info'; text: string }[] {
  const out: { tone: 'warn' | 'info'; text: string }[] = [];
  const f = s.fixed, v = s.variable;
  if (isEstimate(s)) out.push({ tone: 'warn', text: 'Résultat en partie estimé : certaines puissances sont des estimations ou des interpolations, à confirmer (wattmètre ou données fabricant).' });
  if (v.generic) out.push({ tone: 'warn', text: 'Pompe variable générique hors catalogue : valeurs d’illustration, pas un modèle identifié.' });
  const types = [f.p1W !== null && f.p1Type === 'max' ? `P1 de ${f.kept ? 'la pompe actuelle' : 'la pompe fixe'} = valeur maximale constructeur` : null, f.p1W !== null && ESTIMATE_TYPES.includes(f.p1Type) && !f.kept ? `P1 de la pompe fixe : ${DATA_TYPE_LABEL[f.p1Type]}` : null].filter(Boolean);
  if (types.length) out.push({ tone: 'info', text: `${types.join(' · ')}.` });
  if (s.customActive) out.push({ tone: 'info', text: 'Programme de filtration personnalisé pour la pompe variable ; la pompe fixe garde son programme standard.' });
  if (v.result?.corrections.length) out.push({ tone: 'info', text: `Programme adapté au modèle : ${v.result.corrections[0]}` });
  if (!sim.validated) out.push({ tone: 'info', text: 'Dimensionnement à valider par le vendeur pour ce bassin (débit, filtre, équipements, gel).' });
  return out;
}

/** Panneau de résultat principal : grands chiffres, barres simples, essentiel. */
export function ResultPanel({ s, tariff, extra }: { s: Simulation | null; tariff: number; extra?: React.ReactNode }) {
  if (!s || (!s.fixed.result && !s.variable.result && s.missing.length === 0)) return null;
  const f = s.fixed, v = s.variable, c = s.comparison;
  const ready = !!(c && c.ok && f.result?.ok && v.result?.ok);
  const errors = [f.error, v.error, ...(f.result?.errors ?? []), ...(v.result?.errors ?? [])].filter(Boolean) as string[];

  if (!ready) {
    const steps = [
      { done: !!f.result, text: f.kept ? 'Saisir la puissance (P1) de la pompe actuelle' : 'Choisir la pompe à vitesse fixe' },
      { done: !!v.result || !!v.error, text: 'Choisir la pompe à vitesse variable' },
    ];
    return (
      <section className="result empty" aria-live="polite">
        <div className="empty-ill"><Icon name="drop" size={40} /></div>
        <h2>Votre comparaison s’affiche ici</h2>
        <ol className="steps">
          {steps.map((st) => <li key={st.text} className={st.done ? 'done' : ''}><span>{st.done ? <Icon name="check" size={16} /> : null}</span>{st.text}</li>)}
        </ol>
        {s.missing.length > 0 && (f.result || v.result) && (
          <div className="alert warn small"><strong>À compléter :</strong> {s.missing.join(' · ')}</div>
        )}
        {errors.map((e) => <p key={e} className="alert bad small">{e}</p>)}
      </section>
    );
  }

  const cc = c!;
  const h = headline(cc, isEstimate(s), f.kept);
  const fr = f.result!, vr = v.result!;
  const max = Math.max(fr.cost, vr.cost, 1);
  const pb = paybackTxt(cc);
  const net10 = cc.horizons.find((x) => x.years === 10) ?? cc.horizons[cc.horizons.length - 1];
  const good = cc.S > 0;
  return (
    <section className={`result ${h.tone}`} aria-live="polite">
      {s.optim.active && <div className="badge-row"><OptimBadge /></div>}
      <div className="hero-num">
        {good ? (
          <>
            <div className="hn-label">Économie d’électricité</div>
            <div className="hn-value">{(() => { const [i, d] = eur(cc.S).split(','); return <span>{i}{d && <span className="cents">,{d}</span>}</span>; })()}<small>/ an</small></div>
            <div className="hn-sub">
              {ok(cc.pct) && <span className="chip good">−{num(cc.pct, 0)} % de consommation</span>}
              <span className="muted">{num(cc.savedKWh, 0)} kWh économisés par an{isEstimate(s) ? ' · estimation' : ''}</span>
            </div>
          </>
        ) : (
          <>
            <div className="hn-label">Résultat</div>
            <div className="hn-title">{h.title}</div>
          </>
        )}
      </div>

      <div className="tiles">
        <div className="tile">
          <span>{cc.D >= 0 ? (f.kept ? 'Coût du remplacement' : 'Surcoût à l’achat') : 'Économie à l’achat'}</span>
          <strong>{eur(Math.abs(cc.D))}</strong>
        </div>
        <div className={`tile ${pb.tone}`}>
          <span>{pb.label}</span>
          <strong>{pb.value}</strong>
        </div>
        <div className={`tile ${net10.net >= 0 ? 'good' : 'bad'}`}>
          <span>{net10.net >= 0 ? 'Gain net sur 10 ans' : 'Surcoût net sur 10 ans'}</span>
          <strong>{eur(Math.abs(net10.net))}</strong>
        </div>
      </div>

      <div className="bars" role="img" aria-label={`Électricité par an : ${fixedName(s)} ${eur(fr.cost)}, vitesse variable ${eur(vr.cost)}`}>
        {[{ n: fixedName(s), sub: f.label, r: fr, cls: 'fixed' }, { n: 'Vitesse variable', sub: v.label, r: vr, cls: 'var' }].map((b) => (
          <div className="bar-row" key={b.cls}>
            <div className="bar-name"><strong>{b.n}</strong><span>{b.sub}</span></div>
            <div className="bar-track"><div className={`bar-fill ${b.cls}`} style={{ width: `${Math.max(3, (b.r.cost / max) * 100)}%` }} /></div>
            <div className="bar-val"><strong>{eur(b.r.cost)}</strong><span>{kwh(b.r.kWh)}</span></div>
          </div>
        ))}
        <div className="bar-cap">Coût d’électricité par an (barres) · {num(tariff, 4)} € TTC/kWh</div>
      </div>

      <div className="prices" aria-label="Prix d'achat des deux pompes">
        <span className="prices-lbl">Prix d’achat TTC</span>
        <span><em>{fixedName(s)}</em> <strong>{f.kept ? 'conservée · 0 €' : buyTxt(f.price, f.install)}</strong></span>
        <span><em>Vitesse variable</em> <strong>{buyTxt(v.price, v.install)}</strong></span>
      </div>

      <p className="verdict">{h.text}</p>
      {extra}
    </section>
  );
}

export function Essentials({ s, sim }: { s: Simulation; sim: SimInput }) {
  const items = essentials(s, sim);
  if (!items.length) return null;
  return (
    <ul className="essentials">
      {items.map((i) => <li key={i.text} className={i.tone}><Icon name={i.tone === 'warn' ? 'bulb' : 'check'} size={16} />{i.text}</li>)}
    </ul>
  );
}

export function Benefits() {
  return (
    <ul className="benefits">
      <li><Icon name="volume" size={18} /><span><strong>Plus silencieuse</strong> à bas régime</span></li>
      <li><Icon name="drop" size={18} /><span><strong>Filtration plus fine</strong> si bien dimensionnée</span></li>
      <li><Icon name="sliders" size={18} /><span><strong>Débit adaptable</strong> selon la saison</span></li>
      <li><Icon name="leaf" size={18} /><span><strong>Économies</strong> si programme et bassin adaptés</span></li>
    </ul>
  );
}

/** Tableau unique côte à côte (remplace les deux fiches détaillées). */
export function ComparisonTable({ s }: { s: Simulation }) {
  const f = s.fixed, v = s.variable;
  const fr = f.result, vr = v.result;
  const priceCell = (side: typeof f | typeof v, kept = false) =>
    kept ? 'conservée (0 €)' : side.price === null ? <span className="warn-text">à saisir</span> : <>{eur(side.price)}{side.priceIsOverride && <span className="badge">prix simulation</span>}</>;
  const flowCell = (p: typeof f.pump) =>
    !p || (p.flowM3h === null && !p.flowNote) ? '—' : <>{p.flowM3h !== null ? `${num(p.flowM3h)} m³/h` : ''} {p.headMCE !== null ? `à ${num(p.headMCE)} mCE` : <span className="muted small">{p.flowNote ?? ''} (H non précisée)</span>}</>;
  const p1Cell = (w: number | null, t: typeof f.p1Type) => <>{watts(w)}{w !== null && <span className={`dtype ${ESTIMATE_TYPES.includes(t) ? 'est' : ''}`}>{DATA_TYPE_LABEL[t]}</span>}</>;
  const rows: [string, React.ReactNode, React.ReactNode][] = [
    ['Modèle', <>{f.label}{f.pump && <span className="muted small"> · réf. {f.pump.sku}</span>}</>, <>{v.label}{v.pump && !v.generic && <span className="muted small"> · réf. {v.pump.sku}</span>}{v.generic && <span className="badge">générique</span>}</>],
    ['Prix d’achat TTC', priceCell(f, f.kept), priceCell(v)],
    ...((f.install > 0 || v.install > 0) ? [['Pose', f.kept ? '—' : eur(f.install), eur(v.install)] as [string, React.ReactNode, React.ReactNode]] : []),
    ['Puissance nominale', f.pump ? `${cvTxt(f.pump.cv)}${f.pump.phase ? ` · ${f.pump.phase}` : ''}` : '—', v.pump ? `${cvTxt(v.pump.cv)}${v.pump.phase ? ` · ${v.pump.phase}` : ''}` : '—'],
    [f.kept ? 'Puissance absorbée (P1)' : 'P1 retenue', p1Cell(f.p1W, f.p1Type), <>{p1Cell(v.p1W, v.p1Type)} <span className="muted small">pleine vitesse</span></>],
    ['Puissance moyenne absorbée', fr ? <span className="muted small">= P1 (marche / arrêt)</span> : '—', vr ? watts(vr.avgPowerW) : '—'],
    ['Débit documenté', flowCell(f.pump), flowCell(v.pump)],
    ['Heures de filtration / an', fr ? `${num(fr.hours, 0)} h` : '—', vr ? `${num(vr.hours, 0)} h` : '—'],
    ['Avril – octobre', fr ? `${kwh(fr.seasonKWh)} · ${eur(fr.seasonCost)}` : '—', vr ? `${kwh(vr.seasonKWh)} · ${eur(vr.seasonCost)}` : '—'],
    ['Hivernage (nov. – mars)', fr ? `${kwh(fr.winterKWh)} · ${eur(fr.winterCost)}` : '—', vr ? `${kwh(vr.winterKWh)} · ${eur(vr.winterCost)}` : '—'],
    ...((fr?.extrasKWh || vr?.extrasKWh) ? [['Ajouts personnalisés', kwh(fr?.extrasKWh ?? 0), kwh(vr?.extrasKWh ?? 0)] as [string, React.ReactNode, React.ReactNode]] : []),
  ];
  return (
    <div className="cmp">
      <div className="scroll">
        <table className="tbl cmp-tbl">
          <thead><tr><th /><th className="h-fixed">{fixedName(s)}</th><th className="h-var">Vitesse variable</th></tr></thead>
          <tbody>{rows.map(([k, a, b]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
          <tfoot>
            <tr><th scope="row">Consommation / an</th><td>{fr?.ok ? kwh(fr.kWh) : '—'}</td><td>{vr?.ok ? kwh(vr.kWh) : '—'}</td></tr>
            <tr><th scope="row">Électricité / an</th><td>{fr?.ok ? eur(fr.cost) : '—'}</td><td>{vr?.ok ? eur(vr.cost) : '—'}</td></tr>
          </tfoot>
        </table>
      </div>
      {fr?.ok && vr?.ok && (
        <div className="cmp-chart">
          <CostBars
            fixed={{ label: fixedName(s), season: fr.seasonCost, winter: fr.winterCost }}
            variable={{ label: 'Vitesse variable', season: vr.seasonCost, winter: vr.winterCost }}
          />
          {(fr.extrasKWh > 0 || vr.extrasKWh > 0) && <p className="muted small">Les ajouts personnalisés ne figurent pas dans l’histogramme saisonnier ; ils sont inclus dans les totaux annuels.</p>}
        </div>
      )}
      {s.comparison?.ok && <p className="small muted">Économie d’énergie : {ok(s.comparison.savedKWh) ? `${num(s.comparison.savedKWh, 0)} kWh/an` : '—'} ({pct(s.comparison.pct)}) · coût initial A = {eur(s.comparison.A)}, B = {eur(s.comparison.B)}, {s.comparison.D >= 0 ? 'surcoût D = B − A' : 'avantage à l’achat'} = {eur(Math.abs(s.comparison.D))}.</p>}
    </div>
  );
}

export function RoiSection({ s }: { s: Simulation }) {
  const c = s.comparison;
  if (!c || !c.ok) return <p className="muted">Retour sur investissement non calculable tant que les deux pompes et leurs prix ne sont pas renseignés.</p>;
  const kept = s.fixed.kept;
  return (
    <div className="roi">
      <div>
        <table className="tbl roi-tbl">
          <thead><tr><th>Horizon</th><th>Économies d’électricité</th><th>{kept ? 'Gain net (– coût du remplacement)' : 'Gain net (– surcoût)'}</th></tr></thead>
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
      </div>
      <div>
        <h4>Coût cumulé (achat + électricité)</h4>
        <p className="small roi-start">Année 0 = prix d’achat{s.fixed.install > 0 || s.variable.install > 0 ? ' (pose comprise)' : ''} : <strong>{kept ? 'pompe actuelle 0 €' : `vitesse fixe ${eur(c.A)}`}</strong> · <strong>vitesse variable {eur(c.B)}</strong>. Chaque année, on ajoute le coût d’électricité : {eur(s.fixed.result?.cost)} et {eur(s.variable.result?.cost)}.</p>
        <CumulativeChart c={c} labels={[kept ? 'Pompe actuelle (A = 0 €)' : 'Vitesse fixe', 'Vitesse variable']} />
        {!c.intersection && <p className="small muted">Les courbes ne se croisent pas entre l'année 0 et l'année 10.</p>}
      </div>
    </div>
  );
}

/** Hydraulique, dimensionnement et points de vigilance du profil retenu. */
export function Vigilance({ s, sim, setSim }: { s: Simulation; sim: SimInput; setSim: (p: Partial<SimInput>) => void; settings?: Settings }) {
  const v = s.variable, f = s.fixed;
  const tf = targetFlow(sim);
  return (
    <div className="vigil">
      <div>
        <h4>Profil retenu pour la pompe variable</h4>
        {v.result ? (
          <p>{v.result.profileName}{v.result.avgSetpoint !== null && <> · consigne moyenne annuelle {num(v.result.avgSetpoint, 2)} % {v.result.profileKind === 'pct_freq' ? 'de fréquence' : 'de vitesse'}</>}</p>
        ) : <p className="muted">—</p>}
        <ul className="small">
          {v.result?.corrections.map((x) => <li key={x} className="dup-print">Correction de programme : {x}</li>)}
          {v.result?.warnings.map((x) => <li key={x} className="dup-print">{x}</li>)}
          {f.result?.warnings.map((x) => <li key={'f' + x} className="dup-print">Pompe fixe : {x}</li>)}
          <li>Démarrages, cycles skimming, contre-lavages, antigel renforcé et extras non inclus par défaut (ajouts possibles dans Paramètres).</li>
        </ul>
      </div>
      <div>
        <h4>Hydraulique et dimensionnement</h4>
        <ul className="small">{s.hydraulic.map((h) => <li key={h}>{h}</li>)}</ul>
        <div className="row wrap no-print">
          <label className="field">Volume du bassin (m³, facultatif)
            <input inputMode="decimal" value={sim.volume} onChange={(e) => setSim({ volume: e.target.value })} />
          </label>
          <label className="field">Renouvellement visé (h, facultatif)
            <input inputMode="decimal" value={sim.turnoverH} onChange={(e) => setSim({ turnoverH: e.target.value })} />
          </label>
        </div>
        {tf !== null && <p className="small">Débit cible théorique : <strong>{num(tf, 1)} m³/h</strong> (bassin {sim.volume} m³, renouvellement en {sim.turnoverH} h). <span className="muted">À comparer au débit réel à la hauteur du réseau, pas à un débit catalogue sans H.</span></p>}
        <label className="check no-print">
          <input type="checkbox" checked={sim.validated} onChange={(e) => setSim({ validated: e.target.checked })} /> Dimensionnement et programme validés par le vendeur pour ce bassin
        </label>
        {sim.validated && <p className="small print-only">Dimensionnement et programme validés par le vendeur.</p>}
      </div>
    </div>
  );
}

/** Nombre de fois où l'eau du bassin est filtrée par jour, pour chaque pompe et chaque période (estimation théorique),
 * et choix du mode de programme : standard, adapté à la pompe de référence, adapté au volume du bassin. */
export function TurnoverBlock({ s, sim, setSim }: { s: Simulation; sim: SimInput; setSim: (p: Partial<SimInput>) => void }) {
  const fl = s.flow;
  const has = fl.volume !== null;
  const T = s.targets;
  const cell = (rows: typeof fl.fixed, id: string) => {
    const r = rows?.find((x) => x.season === id);
    if (!r || !ok(r.m3PerDay) || r.turnovers == null) return <td className="muted">—</td>;
    const target = T[id as keyof typeof T];
    const good = r.turnovers >= target * 0.995;
    return <td className={good ? 'q-ok' : 'q-low'} title={`objectif indicatif : ${num(target, 1)} fois / jour`}><strong>{num(r.turnovers, 1)} fois</strong> <span>{num(r.m3PerDay, 0)} m³</span></td>;
  };
  const fixedMissing = has && !fl.fixed;
  const varMissing = has && !fl.variableBySeason;
  const o = s.optim;
  const canOptim = !!s.variable.pump?.variableModel && s.variable.pump.variableModel.kind !== 'levels';
  const setMode = (m: OptimMode) => setSim({ optimMode: m, custom: null });
  const needExFlow = s.fixed.kept && fl.qFixed === null && o.mode !== 'standard';
  return (
    <div className={`turn ${has || o.active ? '' : 'no-print'}`}>
      <div className="turn-head">
        <span className="turn-title"><Icon name="drop" size={16} /> Qualité de filtration</span>
        <label className="turn-vol no-print">Volume du bassin (cubage)
          <input inputMode="decimal" value={sim.volume} onChange={(e) => setSim({ volume: e.target.value })} placeholder="ex. 50" aria-label="Volume du bassin en m³" /> m³
        </label>
        {has && <span className="print-only small">Bassin de {num(fl.volume)} m³</span>}
      </div>

      {canOptim && (
        <div className="optim-modes no-print">
          <div className="seg3" role="radiogroup" aria-label="Programme de filtration">
            {([['standard', 'Programme standard', 'programmes saisonniers'], ['reference', 'Adapter à la pompe de référence', 'même eau filtrée'], ['volume', 'Adapter au volume du bassin', '3 / 2 / 1 renouv. par jour']] as [OptimMode, string, string][]).map(([m, l, sub]) => (
              <button key={m} role="radio" aria-checked={o.mode === m} className={o.mode === m ? 'on' : ''} onClick={() => setMode(m)}>{l}<small>{m === 'volume' ? `${SEASONS.map((x) => num(T[x.id], 1)).join(' / ')} renouv. par jour` : sub}</small></button>
            ))}
          </div>
          {o.mode !== 'standard' && (
            <label className={`check small ${o.suggestStops ? 'hint' : ''}`}>
              <input type="checkbox" checked={sim.allowStops} onChange={(e) => setSim({ allowStops: e.target.checked, custom: null })} /> Autoriser les périodes d’arrêt
            </label>
          )}
          {needExFlow && <label className="small">Débit de la pompe actuelle <input inputMode="decimal" value={sim.exFlow} onChange={(e) => setSim({ exFlow: e.target.value })} placeholder="m³/h" aria-label="Débit de la pompe actuelle en m³/h" /> m³/h</label>}
        </div>
      )}
      {o.blocked && o.mode !== 'standard' && <p className="small warn-text no-print">{o.blocked} Programme standard conservé.</p>}
      {s.customActive && o.mode !== 'standard' && <p className="small muted no-print">Programme modifié à la main dans « Personnaliser la filtration » : il remplace le programme optimisé.</p>}
      {o.alerts.some((a) => a.tone === 'warn') && <ul className="optim-alerts">{o.alerts.filter((a) => a.tone === 'warn').map((a) => <li key={a.text} className={a.tone}>{a.text}</li>)}</ul>}

      {!has ? (
        <p className="small muted">{s.fixed.result || s.variable.result ? 'Indiquez le volume (cubage) du bassin pour voir combien de fois l’eau est filtrée chaque jour avec chaque pompe : un indicateur de la qualité de filtration.' : 'Facultatif : le cubage permet de voir combien de fois l’eau est filtrée chaque jour (qualité de filtration).'}</p>
      ) : (
        <>
          <table className="turn-tbl">
            <thead><tr><th>par jour</th>{SEASONS.map((x) => <th key={x.id} title={x.months}>{x.id === 'winter' ? 'Hivernage' : x.label}<span>{x.months}</span></th>)}</tr></thead>
            <tbody>
              <tr><th scope="row">{fixedName(s)}</th>{fixedMissing ? <td colSpan={3} className="muted small">débit {s.fixed.kept ? 'de la pompe actuelle' : 'non documenté'}{s.fixed.kept && !needExFlow && <> : <input className="no-print" inputMode="decimal" value={sim.exFlow} onChange={(e) => setSim({ exFlow: e.target.value })} placeholder="m³/h" aria-label="Débit de la pompe actuelle en m³/h" /> m³/h (facultatif)</>}</td> : SEASONS.map((x) => <Fragment key={x.id}>{cell(fl.fixed, x.id)}</Fragment>)}</tr>
              <tr><th scope="row">Vitesse variable</th>{varMissing ? <td colSpan={3} className="muted small">{fl.reason ?? 'débit non documenté'}</td> : SEASONS.map((x) => <Fragment key={x.id}>{cell(fl.variableBySeason, x.id)}</Fragment>)}</tr>
            </tbody>
          </table>
          <p className="turn-legend"><span className="q-dot ok" /> objectif atteint <span className="q-dot low" /> en dessous de l’objectif indicatif ({SEASONS.map((x) => num(T[x.id], 1)).join(' / ')} fois par jour selon la saison, à valider par le vendeur)</p>
          <p className="turn-note print-only">Estimation théorique : débit {s.fixed.kept && fl.qFixed !== null ? 'saisi' : 'catalogue'} × heures de filtration{fl.variable ? ' (débit proportionnel à la vitesse pour la variable)' : ''}. Le débit réel dépend des pertes de charge de l’installation.{!fl.headKnown ? ' Débit donné sans hauteur manométrique : estimation incertaine.' : ''}</p>
        </>
      )}
      {o.active && <OptimPlanTable s={s} />}
      {!o.active && o.alerts.some((a) => a.tone === 'info') && <ul className="optim-alerts">{o.alerts.filter((a) => a.tone === 'info').map((a) => <li key={a.text} className="info">{a.text}</li>)}</ul>}
    </div>
  );
}

/** Programmes effectivement retenus par l'optimisation (écran et PDF). */
export function OptimPlanTable({ s }: { s: Simulation }) {
  const o = s.optim;
  const [open, setOpen] = useState(false);
  if (!o.active || !o.plans) return null;
  const fixedHoursOf = (season: string, refHours?: number) => {
    if (refHours !== undefined) return refHours;
    return o.fixedPlans?.find((p) => p.season === season)?.hours;
  };
  const freq = s.variable.pump?.variableModel?.kind === 'cubic_freq';
  return (
    <div className="optim-plan">
      <button className="plan-toggle no-print" aria-expanded={open} onClick={() => setOpen(!open)}><OptimBadge /> <span>{open ? 'Masquer' : 'Voir'} le programme retenu ({o.plans.length} périodes)</span> <Icon name="chevron" size={14} /></button>
      <div className={`plan-body ${open ? 'open' : ''}`}>
      <p className="optim-plan-title"><span className="print-only"><OptimBadge /></span> {o.mode === 'reference' ? 'Même volume d’eau filtré chaque jour que la pompe de référence' : `Objectifs : ${SEASONS.map((x) => `${num(s.targets[x.id], 1)} renouvellement(s)/j ${x.id === 'high' ? 'en haute saison' : x.id === 'mid' ? 'en mi-saison' : 'en hivernage'}`).join(', ')}`}</p>
      <table className="plan-tbl">
        <thead><tr><th>Période</th><th>{fixedName(s)} (marche / jour)</th><th>Vitesse variable (marche / jour)</th><th>{freq ? 'Fréquence' : 'Vitesse'}</th><th>Puissance</th><th>Eau filtrée / jour</th></tr></thead>
        <tbody>
          {o.plans.map((p) => {
            const fh = fixedHoursOf(p.season, p.refHours);
            return (
              <tr key={p.key}>
                <td>{p.label}</td>
                <td>{fh === undefined ? 'programme standard' : hm(fh)}</td>
                <td>{hm(p.hours)}{p.hours < 24 ? ' + arrêt' : ''}</td>
                <td>{num(p.speed, 2)} %</td>
                <td>{num(p.watts, 0)} W</td>
                <td>{num(p.achieved, 0)} m³{p.status === 'excess' ? ' (au-delà du besoin)' : p.status === 'insufficient' ? ' (besoin non atteint)' : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="turn-note">Programme théorique calculé par le simulateur : le moins énergivore qui atteint le volume visé, dans les limites de la pompe{o.fixedOptimized ? ' ; la pompe fixe est elle aussi réglée sur le même objectif' : ''}. Vitesses et durées à programmer et à valider sur l’installation (amorçage, traitement, PAC, hors gel).</p>
      {o.alerts.filter((a) => a.tone === 'info').map((a) => <p key={a.text} className="turn-note">{a.text}</p>)}
      </div>
    </div>
  );
}

export function OptimBadge() {
  return <span className="optim-badge"><Icon name="check" size={13} /> Programme optimisé pour votre bassin</span>;
}

function hm(h: number) {
  const t = Math.round(h * 60);
  return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, '0')}`;
}
