import logoUrl from './assets/logo-irripiscine.png';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { GENERIC_CV } from './data/catalog';
import { DEFAULT_FIXED_SCHEDULE, DEFAULT_TARIFF, DEFAULT_VARIABLE_PROFILE, DISCLAIMER, STORE_NAME } from './data/defaults';
import { parseFr, toWatts } from './engine/engine';
import type { Pump } from './engine/types';
import { DATA_TYPE_LABEL, ESTIMATE_TYPES } from './engine/types';
import { localCatalogRepository, loadSettings, saveSettings } from './storage/repository';
import { CatalogManager } from './ui/CatalogManager';
import { Details } from './ui/Details';
import { Explainer } from './ui/Explainer';
import { FiltrationCustomizer } from './ui/FiltrationCustomizer';
import { DEFAULT_TURNOVER_TARGETS } from './engine/hydraulics';
import { cvTxt, eur, num, priceInput, today, watts } from './ui/format';
import { Accordion, GearMenu, Icon } from './ui/Kit';
import { Methodology } from './ui/Methodology';
import { PumpPhoto, PumpPicker } from './ui/PumpPicker';
import { Benefits, ComparisonTable, Essentials, TurnoverBlock, ResultPanel, RoiSection, Vigilance } from './ui/Results';
import { SettingsPanel } from './ui/SettingsPanel';
import { EMPTY_SIM, Mode, runSimulation, Settings, SimInput } from './ui/simulation';

const DEFAULT_SETTINGS: Settings = {
  tariff: DEFAULT_TARIFF,
  fixedSchedule: DEFAULT_FIXED_SCHEDULE,
  profile: DEFAULT_VARIABLE_PROFILE,
  allowBoost: false,
  levelBySeason: {},
  extrasFixed: [],
  extrasVariable: [],
  turnoverTargets: DEFAULT_TURNOVER_TARGETS,
};

type Panel = null | 'settings' | 'catalog' | 'method';
type SetSim = (p: Partial<SimInput>) => void;

export default function App() {
  const [catalog, setCatalogState] = useState<Pump[]>(() => localCatalogRepository.load());
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings(DEFAULT_SETTINGS));
  const [mode, setMode] = useState<Mode>('new');
  const [sim, setSimState] = useState<SimInput>(EMPTY_SIM);
  const [panel, setPanel] = useState<Panel>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [runId, setRunId] = useState(0); // remonte les sections dépliables à chaque nouvelle simulation

  const setCatalog = (p: Pump[]) => { setCatalogState(p); localCatalogRepository.save(p); };
  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  const setSim: SetSim = (p) => setSimState((s) => ({ ...s, ...p }));
  const notify = (m: string) => { setFlash(m); setTimeout(() => setFlash(null), 3500); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const active = catalog.filter((p) => p.active);
  const fixedPumps = active.filter((p) => p.type === 'fixed');
  const varPumps = active.filter((p) => p.type === 'variable');
  const s = useMemo(() => runSimulation(mode, sim, settings, catalog), [mode, sim, settings, catalog]);
  const ready = !!(s?.comparison?.ok && s.fixed.result?.ok && s.variable.result?.ok);
  const anyResult = !!(s && (s.fixed.result || s.variable.result));

  const newSim = () => { setSimState(EMPTY_SIM); setRunId((n) => n + 1); window.scrollTo?.(0, 0); };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => notify('Plein écran non disponible sur ce navigateur.'));
  };

  const pickVar = (sku: string | null) => {
    const p = catalog.find((x) => x.sku === sku);
    setSim({ varSku: sku, varPrice: priceInput(p?.priceTTC ?? null) });
  };
  const pickFixed = (sku: string | null) => {
    const p = catalog.find((x) => x.sku === sku);
    setSim({ fixedSku: sku, fixedPrice: priceInput(p?.priceTTC ?? null), fixedP1: '' });
  };
  const updatePump = (sku: string, patch: Partial<Pump>, what: string) => {
    if (!confirm(`Enregistrer ${what} dans le catalogue pour la référence ${sku} (sur cet appareil) ?`)) return;
    setCatalog(catalog.map((p) => (p.sku === sku ? { ...p, ...patch } : p)));
    notify(`Catalogue mis à jour : ${what} (${sku}).`);
  };
  const savePrice = (p: Pump) => (v: number) => updatePump(p.sku, { priceTTC: v, priceDate: new Date().toISOString().slice(0, 10) }, `le prix ${eur(v)}`);

  const fixedSel = catalog.find((p) => p.sku === sim.fixedSku) ?? null;
  const varSel = catalog.find((p) => p.sku === sim.varSku) ?? null;
  const fixedHours = (s?.fixedSchedule ?? settings.fixedSchedule).reduce((a, m) => a + m.days * m.hoursPerDay, 0);

  const variableStep = (n: number) => (
    <Step n={n} title="Pompe à vitesse variable" done={!!s?.variable.result}>
      {mode === 'existing' && (
        <div className="mini-seg" role="radiogroup" aria-label="Source de la pompe variable">
          <button role="radio" aria-checked={sim.varKind === 'catalog'} className={sim.varKind === 'catalog' ? 'on' : ''} onClick={() => setSim({ varKind: 'catalog', varPrice: priceInput(varSel?.priceTTC ?? null) })}>Catalogue</button>
          <button role="radio" aria-checked={sim.varKind === 'generic'} className={sim.varKind === 'generic' ? 'on' : ''} onClick={() => setSim({ varKind: 'generic', varPrice: '' })}>Puissance générique</button>
        </div>
      )}
      {mode === 'existing' && sim.varKind === 'generic' ? (
        <div className="generic">
          <div className="mini-seg" role="radiogroup" aria-label="Puissance générique">
            {GENERIC_CV.map((c) => <button key={c} role="radio" aria-checked={sim.genericCv === c} className={sim.genericCv === c ? 'on' : ''} onClick={() => setSim({ genericCv: c })}>{num(c)} CV</button>)}
          </div>
          <p className="small warn-text">Valeurs d’illustration hors catalogue, pas un modèle identifié.</p>
          <PriceFields sim={sim} setSim={setSim} which="var" catalogPrice={null} required />
        </div>
      ) : (
        <PumpPicker pumps={varPumps} value={sim.varSku} onChange={pickVar} label="Pompes à vitesse variable" placeholder="Choisir la pompe variable (référence, marque…)">
          {(change) => varSel && (
            <PumpCard pump={varSel} onChange={change} price={parseFr(sim.varPrice)} install={parseFr(sim.varInstall)} openAdjust={!varSel.priceTTC}>
              <PriceFields sim={sim} setSim={setSim} which="var" catalogPrice={varSel.priceTTC} onSavePrice={savePrice(varSel)} />
            </PumpCard>
          )}
        </PumpPicker>
      )}
    </Step>
  );

  return (
    <div className={`app${s?.optim.active ? ' has-plan' : ''}`}>
      <header className="topbar no-print">
        <button className="brand" onClick={newSim} aria-label="Nouvelle simulation (accueil)">
          <img src={logoUrl} alt="Irripiscine by Irrijardin" className="logo-img" />
          <span className="brand-text"><strong>Comparateur énergétique</strong><span>Pompes de piscine · L'Isle-Jourdain</span></span>
        </button>
        <nav className="tools" aria-label="Actions">
          <button className="btn" onClick={newSim}><Icon name="refresh" size={18} /><span className="lbl-txt">Nouvelle simulation</span></button>
          <button className="btn primary" onClick={() => window.print()} disabled={!s} title="Imprimer ou enregistrer en PDF (A4)"><Icon name="print" size={18} /><span className="lbl-txt">Imprimer / PDF</span></button>
          <button className="icon-btn" onClick={fullscreen} aria-label="Plein écran" title="Plein écran"><Icon name="expand" size={20} /></button>
          <GearMenu items={[
            { icon: 'sliders', label: 'Paramètres', hint: 'Tarif, horaires, programmes, ajouts', onClick: () => setPanel('settings') },
            { icon: 'list', label: 'Catalogue', hint: 'Pompes, prix, P1, import / export', onClick: () => setPanel('catalog') },
            { icon: 'book', label: 'Méthodologie et sources', hint: 'Formules, hypothèses, documents', onClick: () => setPanel('method') },
          ]} />
        </nav>
      </header>

      {s && <div className="print-only print-head">
        <div className="print-brand">
          <img src={logoUrl} alt="Irripiscine by Irrijardin" className="print-logo" />
          <h1>{STORE_NAME} – Comparaison énergétique de pompes de piscine</h1>
        </div>
        <p>Simulation du {today()} · {mode === 'existing' ? 'Piscine existante : conservation de la pompe en place vs remplacement par une pompe variable' : 'Piscine neuve / remplacement obligatoire : pompe fixe vs pompe variable'}</p>
        <p>Tarif : {num(settings.tariff.eurPerKWh, 4)} €/kWh TTC ({settings.tariff.label}, {settings.tariff.date}) · Pompe fixe : {num(fixedHours, 0)} h/an{s?.optim.fixedOptimized ? ' (adapté au volume du bassin)' : ''} · Pompe variable : {s?.variable.result?.profileName ?? '—'}{s?.customActive && !s.optim.fixedOptimized ? ' (la pompe fixe garde le programme standard)' : ''}{s?.flow.volume ? ` · Bassin : ${num(s.flow.volume)} m³` : ''}</p>
      </div>}

      {flash && <div className="flash no-print" role="status">{flash}</div>}

      <main>
        <div className="workspace">
          <section className="setup no-print" aria-label="Votre projet">
            <div className="mode" role="tablist" aria-label="Situation">
              <button role="tab" aria-selected={mode === 'new'} className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>
                <strong>Piscine neuve</strong><span>ou remplacement obligatoire</span>
              </button>
              <button role="tab" aria-selected={mode === 'existing'} className={mode === 'existing' ? 'on' : ''} onClick={() => setMode('existing')}>
                <strong>Piscine existante</strong><span>garder ou remplacer la pompe</span>
              </button>
            </div>

            {mode === 'new' && (
              <>
                <Step n={1} title="Pompe à vitesse fixe" done={!!s?.fixed.result}>
                  <PumpPicker pumps={fixedPumps} value={sim.fixedSku} onChange={pickFixed} label="Pompes à vitesse fixe" placeholder="Choisir la pompe fixe (référence, marque, CV…)">
                    {(change) => fixedSel && (
                      <PumpCard pump={fixedSel} onChange={change} price={parseFr(sim.fixedPrice)} install={parseFr(sim.fixedInstall)} p1Override={toWatts(parseFr(sim.fixedP1), sim.fixedP1Unit)} openAdjust={fixedSel.p1W === null}>
                        {fixedSel.p1W === null && <p className="alert warn small">P1 non renseignée pour cette référence ({fixedSel.status}). Saisir la valeur de plaque ou une mesure : elle n’est jamais remplacée par 0.</p>}
                        <div className="adj-row">
                          <label className="field">{fixedSel.p1W === null ? 'P1 à saisir' : 'P1 personnalisée (facultatif)'}
                            <span className="row">
                              <input inputMode="decimal" value={sim.fixedP1} onChange={(e) => setSim({ fixedP1: e.target.value })} placeholder={fixedSel.p1W !== null ? `catalogue : ${num(fixedSel.p1W)}` : 'ex. 1100'} aria-label="P1 personnalisée" />
                              <select value={sim.fixedP1Unit} onChange={(e) => setSim({ fixedP1Unit: e.target.value as 'W' | 'kW' })} aria-label="Unité P1"><option>W</option><option>kW</option></select>
                              <select value={sim.fixedP1Kind} onChange={(e) => setSim({ fixedP1Kind: e.target.value as 'plaque' | 'mesuree' })} aria-label="Origine P1"><option value="mesuree">mesure wattmètre</option><option value="plaque">plaque</option></select>
                            </span>
                          </label>
                        </div>
                        {(() => {
                          const w = toWatts(parseFr(sim.fixedP1), sim.fixedP1Unit);
                          return w !== null && w > 0 ? (
                            <button className="btn ghost small" onClick={() => updatePump(fixedSel.sku, { p1W: w, p1Type: sim.fixedP1Kind === 'mesuree' ? 'mesuree' : 'plaque' }, `la P1 ${num(w)} W (${sim.fixedP1Kind === 'mesuree' ? 'mesure' : 'plaque'})`)}>Enregistrer cette P1 dans le catalogue</button>
                          ) : null;
                        })()}
                        {fixedSel.notes && <p className="small muted">{fixedSel.notes}</p>}
                        <PriceFields sim={sim} setSim={setSim} which="fixed" catalogPrice={fixedSel.priceTTC} onSavePrice={savePrice(fixedSel)} />
                      </PumpCard>
                    )}
                  </PumpPicker>
                </Step>
                {variableStep(2)}
                {s && <TurnoverBlock s={s} sim={sim} setSim={setSim} />}
              </>
            )}

            {mode === 'existing' && (
              <>
                <Step n={1} title="Pompe actuelle" done={!!s?.fixed.result}>
                  <label className="field" htmlFor="exp1">Puissance électrique absorbée (P1)</label>
                  <div className="p1-input">
                    <input id="exp1" inputMode="decimal" className="big-input" value={sim.exP1} placeholder="ex. 1100" onChange={(e) => setSim({ exP1: e.target.value })} aria-describedby="exp1-help" />
                    <div className="mini-seg" role="radiogroup" aria-label="Unité">
                      {(['W', 'kW'] as const).map((u) => <button key={u} role="radio" aria-checked={sim.exUnit === u} className={sim.exUnit === u ? 'on' : ''} onClick={() => setSim({ exUnit: u })}>{u}</button>)}
                    </div>
                    <div className="mini-seg" role="radiogroup" aria-label="Origine de la valeur">
                      <button role="radio" aria-checked={sim.exP1Kind === 'plaque'} className={sim.exP1Kind === 'plaque' ? 'on' : ''} onClick={() => setSim({ exP1Kind: 'plaque' })}>Plaque</button>
                      <button role="radio" aria-checked={sim.exP1Kind === 'mesuree'} className={sim.exP1Kind === 'mesuree' ? 'on' : ''} onClick={() => setSim({ exP1Kind: 'mesuree' })}>Wattmètre</button>
                    </div>
                  </div>
                  <p id="exp1-help" className="help">Sur la plaque signalétique, ne pas confondre P1 et P2.</p>
                  {sim.exP1 !== '' && (parseFr(sim.exP1) === null || toWatts(parseFr(sim.exP1), sim.exUnit) === 0) && <p className="err">Saisir une puissance positive.</p>}
                  <p className="small muted">Aucun modèle demandé · conserver la pompe = 0 € d’achat.</p>
                </Step>
                {variableStep(2)}
                {s && <TurnoverBlock s={s} sim={sim} setSim={setSim} />}
                <p className="small muted switch-hint">Remplacement de toute façon obligatoire ? <button className="link" onClick={() => setMode('new')}>Comparer deux pompes neuves</button></p>
              </>
            )}

            <p className="tariff-line">
              <Icon name="leaf" size={16} /> Électricité : <strong>{num(settings.tariff.eurPerKWh, 4)} € TTC/kWh</strong> <span className="muted" title={settings.tariff.label}>· tarif de {settings.tariff.date}</span>
              <button className="link" onClick={() => setPanel('settings')}>modifier</button>
            </p>
          </section>

          <aside className="summary">
            {!s || !anyResult ? (
              <section className="result empty welcome">
                <div className="empty-ill"><Icon name="drop" size={44} /></div>
                <h2>Comparez en 30 secondes</h2>
                <ol className="steps">
                  <li><span>1</span>Choisissez la situation du client</li>
                  <li><span>2</span>{mode === 'existing' ? 'Saisissez la P1 de la pompe actuelle' : 'Sélectionnez la pompe à vitesse fixe'}</li>
                  <li><span>3</span>Sélectionnez la pompe à vitesse variable</li>
                </ol>
                <p className="muted small">Le résultat s’affiche instantanément, avec les économies, le retour sur investissement et le PDF à remettre au client.</p>
              </section>
            ) : (
              <ResultPanel s={s} tariff={settings.tariff.eurPerKWh} extra={<><div className="print-only"><TurnoverBlock s={s} sim={sim} setSim={setSim} /></div><Essentials s={s} sim={sim} /></>} />
            )}
            {s && anyResult && <p className="disclaimer">{DISCLAIMER}</p>}
            {s && ready && <div className="print-only print-benefits"><Benefits /></div>}
          </aside>
        </div>

        {s && ready && <div className="benefits-row no-print"><Benefits /></div>}
        {s && anyResult && (
          <div className="sections" key={runId}>
            <Accordion id="acc-roi" icon="chart" title="Retour sur investissement" subtitle="Économies et gain net sur 1, 5 et 10 ans · coût cumulé" print="always">
              <RoiSection s={s} />
            </Accordion>
            <Accordion id="acc-cmp" icon="scale" title="Comparatif détaillé des pompes" subtitle="Prix, puissances, débit, heures, kWh et coût par saison" print="always">
              <ComparisonTable s={s} />
            </Accordion>
            <Accordion id="acc-custom" icon="sliders" title="Personnaliser la filtration" subtitle="Facultatif : plages horaires, vitesses, débits, contraintes de l’installation"
              badge={<span className={`pill ${s.customActive || s.optim.active ? 'on' : ''}`}>{s.customActive ? 'Personnalisé' : s.optim.active ? 'Optimisé' : 'Standard'}</span>} print="never">
              <FiltrationCustomizer s={s} sim={sim} setSim={setSim} settings={settings} embedded />
            </Accordion>
            <Accordion id="acc-hydro" icon="drop" title="Hydraulique et points de vigilance" subtitle="Dimensionnement, débit cible, profil retenu" print="always">
              <Vigilance s={s} sim={sim} setSim={setSim} />
            </Accordion>
            <Accordion id="acc-explain" icon="bulb" title="Comprendre le calcul de vos économies" subtitle="Explication pas à pas pour le client : programmes, consommation, tarif" defaultOpen print="always">
              <Explainer s={s} settings={settings} />
            </Accordion>
            <Accordion id="acc-detail" icon="calc" title="Détail technique des calculs" subtitle="Tableaux mois par mois et plage par plage, formules" print={sim.printDetail ? 'always' : 'never'}>
              <label className="check no-print"><input type="checkbox" checked={sim.printDetail} onChange={(e) => setSim({ printDetail: e.target.checked })} /> Joindre ce détail technique au PDF (pages suivantes)</label>
              <div className="detail-print">
                <Details fixed={s.fixed.result} variable={s.variable.result} tariff={settings.tariff.eurPerKWh} fixedLabel={s.fixed.label} variableLabel={s.variable.label} flow={s.flow} />
              </div>
            </Accordion>
          </div>
        )}
      </main>

      <footer className="footer no-print small muted">
        {STORE_NAME} · Outil de simulation interne · Données locales à cet appareil (catalogue et paramètres non synchronisés)
      </footer>

      {panel === 'settings' && <SettingsPanel settings={settings} set={setSettings} onClose={() => setPanel(null)} />}
      {panel === 'catalog' && <CatalogManager catalog={catalog} setCatalog={setCatalog} onReset={() => setCatalogState(localCatalogRepository.reset())} onClose={() => setPanel(null)} />}
      {panel === 'method' && <Methodology onClose={() => setPanel(null)} />}
    </div>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <div className={`step ${done ? 'done' : ''}`}>
      <div className="step-head">
        <span className="step-n">{done ? <Icon name="check" size={16} /> : n}</span>
        <h2>{title}</h2>
      </div>
      {children}
    </div>
  );
}

/** Carte de la pompe choisie : l'essentiel en un coup d'œil, réglages (prix, pose, P1) repliés. */
function PumpCard({ pump, onChange, price, install, p1Override, openAdjust, children }: {
  pump: Pump; onChange: () => void; price: number | null; install: number | null; p1Override?: number | null; openAdjust?: boolean; children: ReactNode;
}) {
  const [adj, setAdj] = useState(!!openAdjust);
  const shownPrice = price ?? pump.priceTTC;
  const override = price !== null && price !== pump.priceTTC;
  const p1 = p1Override && p1Override > 0 ? p1Override : pump.p1W;
  const est = !(p1Override && p1Override > 0) && ESTIMATE_TYPES.includes(pump.p1Type);
  return (
    <div className="pcard">
      <div className="pcard-main">
        <PumpPhoto pump={pump} size={52} />
        <div className="pcard-body">
          <div className="pcard-title">{pump.brand} {pump.range}</div>
          <div className="pcard-meta">
            <span>{cvTxt(pump.cv)}{pump.phase ? ` · ${pump.phase}` : ''}</span>
            <span className={p1 === null ? 'warn-text' : est ? 'est-chip' : ''}>{p1 === null ? 'P1 à saisir' : `P1 ${watts(p1)}${p1Override && p1Override > 0 ? ' (saisie)' : est ? ` · ${DATA_TYPE_LABEL[pump.p1Type]}` : ''}`}</span>
            <span className="muted">réf. {pump.sku}</span>
          </div>
        </div>
        <div className="pcard-price">
          <strong>{eur(shownPrice)}</strong>
          <span>{override ? <s>{eur(pump.priceTTC)}</s> : 'TTC'}{install ? ` + pose ${eur(install)}` : ''}</span>
        </div>
      </div>
      <div className="pcard-actions">
        <button className="link" onClick={onChange}>Changer de pompe</button>
        <button className="link" aria-expanded={adj} onClick={() => setAdj(!adj)}><Icon name="pencil" size={14} /> Prix, pose{pump.type === 'fixed' ? ', P1' : ''}</button>
      </div>
      {adj && <div className="pcard-adjust">{children}</div>}
    </div>
  );
}

function PriceFields({ sim, setSim, which, catalogPrice, onSavePrice, required }: { sim: SimInput; setSim: SetSim; which: 'fixed' | 'var'; catalogPrice: number | null; onSavePrice?: (v: number) => void; required?: boolean }) {
  const priceKey = which === 'fixed' ? 'fixedPrice' : 'varPrice';
  const instKey = which === 'fixed' ? 'fixedInstall' : 'varInstall';
  const v = parseFr(sim[priceKey]);
  const changed = v !== null && v !== catalogPrice;
  return (
    <div className="adj-row">
      <label className="field">Prix TTC {required ? '' : 'pour cette simulation'} (€)
        <input inputMode="decimal" value={sim[priceKey]} onChange={(e) => setSim({ [priceKey]: e.target.value })} placeholder={catalogPrice === null ? 'à saisir' : undefined} />
        {catalogPrice !== null && <span className="small muted">catalogue : {eur(catalogPrice)}{changed ? ' · prix de simulation (remise, promotion…)' : ''}</span>}
        {changed && onSavePrice && <button className="btn ghost small" onClick={() => onSavePrice(v!)}>Enregistrer ce prix dans le catalogue</button>}
      </label>
      <label className="field">Pose (€, facultatif)
        <input inputMode="decimal" value={sim[instKey]} onChange={(e) => setSim({ [instKey]: e.target.value })} placeholder="0" />
      </label>
    </div>
  );
}
