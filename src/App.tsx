import logoUrl from './assets/logo-irripiscine.png';
import { useEffect, useMemo, useState } from 'react';
import { GENERIC_CV } from './data/catalog';
import { DEFAULT_FIXED_SCHEDULE, DEFAULT_TARIFF, DEFAULT_VARIABLE_PROFILE, STORE_NAME } from './data/defaults';
import { parseFr, toWatts } from './engine/engine';
import type { Pump } from './engine/types';
import { DATA_TYPE_LABEL } from './engine/types';
import { localCatalogRepository, loadSettings, saveSettings } from './storage/repository';
import { CatalogManager } from './ui/CatalogManager';
import { Details } from './ui/Details';
import { FiltrationCustomizer } from './ui/FiltrationCustomizer';
import { eur, num, priceInput, today, watts } from './ui/format';
import { Methodology } from './ui/Methodology';
import { PumpPicker } from './ui/PumpPicker';
import { Results } from './ui/Results';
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
};

type Panel = null | 'settings' | 'catalog' | 'method';

export default function App() {
  const [catalog, setCatalogState] = useState<Pump[]>(() => localCatalogRepository.load());
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings(DEFAULT_SETTINGS));
  const [mode, setMode] = useState<Mode>('home');
  const [sim, setSimState] = useState<SimInput>(EMPTY_SIM);
  const [panel, setPanel] = useState<Panel>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const setCatalog = (p: Pump[]) => { setCatalogState(p); localCatalogRepository.save(p); };
  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  const setSim = (p: Partial<SimInput>) => setSimState((s) => ({ ...s, ...p }));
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

  const newSim = (m: Mode = 'home') => { setSimState(EMPTY_SIM); setMode(m); setDetailOpen(false); window.scrollTo?.(0, 0); };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => notify('Plein écran non disponible sur ce navigateur.'));
  };
  const printNow = () => window.print();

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

  const fixedSel = catalog.find((p) => p.sku === sim.fixedSku) ?? null;
  const varSel = catalog.find((p) => p.sku === sim.varSku) ?? null;

  return (
    <div className="app">
      <header className="topbar no-print">
        <button className="brand" onClick={() => newSim('home')} aria-label="Accueil">
          <img src={logoUrl} alt="Irripiscine by Irrijardin" className="logo-img" />
          <span className="brand-text"><strong>L'Isle-Jourdain</strong><br /><span className="small muted">Comparateur énergétique de pompes</span></span>
        </button>
        <nav className="tools">
          <button className="btn" onClick={() => newSim(mode === 'home' ? 'home' : mode)}>Nouvelle simulation</button>
          <button className="btn" onClick={printNow} disabled={!s}>Imprimer / PDF</button>
          <button className="btn" onClick={fullscreen}>Plein écran</button>
          <button className="btn" onClick={() => setPanel('settings')}>Paramètres</button>
          <button className="btn" onClick={() => setPanel('catalog')}>Catalogue</button>
          <button className="btn" onClick={() => setPanel('method')}>Méthodologie</button>
        </nav>
      </header>

      {s && <div className="print-only print-head">
        <div className="print-brand">
          <img src={logoUrl} alt="Irripiscine by Irrijardin" className="print-logo" />
          <h1>{STORE_NAME} – Comparaison énergétique de pompes de piscine</h1>
        </div>
        <p>Simulation du {today()} · {mode === 'existing' ? 'Piscine existante : conservation de la pompe en place vs remplacement par une pompe variable' : 'Piscine neuve / remplacement obligatoire : pompe fixe vs pompe variable'}</p>
        <p>Tarif : {num(settings.tariff.eurPerKWh, 4)} €/kWh TTC ({settings.tariff.label}, {settings.tariff.date}) · Pompe fixe : {num(settings.fixedSchedule.reduce((a, m) => a + m.days * m.hoursPerDay, 0))} h/an · Pompe variable : {s?.variable.result?.profileName ?? '—'}{s?.customActive ? ' (la pompe fixe garde le programme standard)' : ''}{s?.flow.volume ? ` · Bassin : ${num(s.flow.volume)} m³` : ''}</p>
      </div>}

      {flash && <div className="flash no-print" role="status">{flash}</div>}

      <main>
        {mode === 'home' && (
          <section className="home">
            <h1>Quelle est votre situation ?</h1>
            <div className="choices">
              <button className="choice" onClick={() => newSim('existing')}>
                <span className="choice-title">Piscine existante</span>
                <span className="choice-sub">Optimiser ma filtration</span>
                <span className="small muted">Comparer la conservation de la pompe en place à son remplacement par une pompe à vitesse variable.</span>
              </button>
              <button className="choice" onClick={() => newSim('new')}>
                <span className="choice-title">Piscine neuve / remplacement obligatoire</span>
                <span className="choice-sub">Comparer deux pompes neuves</span>
                <span className="small muted">Comparer une pompe à vitesse fixe et une pompe à vitesse variable du catalogue.</span>
              </button>
            </div>
            <p className="small muted center">Tarif utilisé : {num(settings.tariff.eurPerKWh, 4)} €/kWh TTC ({settings.tariff.label}, {settings.tariff.date}). Modifiable dans Paramètres.</p>
          </section>
        )}

        {mode === 'existing' && (
          <section className="card form no-print">
            <h2>Piscine existante : optimiser ma filtration</h2>
            <div className="form-grid">
              <div>
                <h3>1. Pompe en place</h3>
                <label className="field" htmlFor="exp1">Puissance électrique absorbée (P1)</label>
                <div className="row">
                  <input id="exp1" inputMode="decimal" className="big-input" value={sim.exP1} placeholder="ex. 1100" onChange={(e) => setSim({ exP1: e.target.value })} aria-describedby="exp1-help" />
                  <select value={sim.exUnit} onChange={(e) => setSim({ exUnit: e.target.value as 'W' | 'kW' })} aria-label="Unité">
                    <option value="W">W</option><option value="kW">kW</option>
                  </select>
                </div>
                <p id="exp1-help" className="help">Sur la plaque signalétique, ne pas confondre P1 et P2.</p>
                {sim.exP1 !== '' && (parseFr(sim.exP1) === null || toWatts(parseFr(sim.exP1), sim.exUnit) === 0) && <p className="err">Saisir une puissance positive.</p>}
                <div className="seg" role="radiogroup" aria-label="Origine de la valeur">
                  <label><input type="radio" checked={sim.exP1Kind === 'plaque'} onChange={() => setSim({ exP1Kind: 'plaque' })} /> Plaque signalétique</label>
                  <label><input type="radio" checked={sim.exP1Kind === 'mesuree'} onChange={() => setSim({ exP1Kind: 'mesuree' })} /> Mesure au wattmètre</label>
                </div>
                <p className="small muted">Aucun modèle de pompe existante n'est demandé. Coût initial de la conservation : 0 €.</p>
              </div>
              <div>
                <h3>2. Pompe à vitesse variable proposée</h3>
                <div className="seg" role="radiogroup" aria-label="Source de la pompe variable">
                  <label><input type="radio" checked={sim.varKind === 'catalog'} onChange={() => setSim({ varKind: 'catalog', varPrice: priceInput(varSel?.priceTTC ?? null) })} /> Catalogue</label>
                  <label><input type="radio" checked={sim.varKind === 'generic'} onChange={() => setSim({ varKind: 'generic', varPrice: '' })} /> Puissance générique (hors catalogue)</label>
                </div>
                {sim.varKind === 'catalog' ? (
                  <PumpPicker pumps={varPumps} value={sim.varSku} onChange={pickVar} label="Pompes à vitesse variable" />
                ) : (
                  <>
                    <div className="seg">
                      {GENERIC_CV.map((c) => (
                        <label key={c}><input type="radio" checked={sim.genericCv === c} onChange={() => setSim({ genericCv: c })} /> {num(c)} CV</label>
                      ))}
                    </div>
                    <p className="small warn-text">Valeurs génériques d'illustration, pas un modèle identifié : saisir le prix TTC.</p>
                  </>
                )}
                <PriceFields sim={sim} setSim={setSim} which="var" catalogPrice={sim.varKind === 'catalog' ? varSel?.priceTTC ?? null : null} onSavePrice={varSel && sim.varKind === 'catalog' ? (v) => updatePump(varSel.sku, { priceTTC: v, priceDate: new Date().toISOString().slice(0, 10) }, `le prix ${eur(v)}`) : undefined} />
              </div>
            </div>
            <p className="small muted">Le coût initial intégral du remplacement (pompe + pose) est comparé à la conservation de la pompe en place. Si le remplacement est de toute façon obligatoire, <button className="link" onClick={() => setMode('new')}>utiliser le mode « remplacement obligatoire »</button>.</p>
          </section>
        )}

        {mode === 'new' && (
          <section className="card form no-print">
            <h2>Piscine neuve / remplacement obligatoire : comparer deux pompes neuves</h2>
            <div className="form-grid">
              <div>
                <h3>Pompe à vitesse fixe</h3>
                <PumpPicker pumps={fixedPumps} value={sim.fixedSku} onChange={pickFixed} label="Pompes à vitesse fixe" />
                {fixedSel && (
                  <>
                    {fixedSel.p1W === null && <p className="alert warn small">P1 manquante pour cette référence ({fixedSel.status}). Saisir la valeur de plaque ou une mesure ci-dessous : elle n'est jamais remplacée par 0.</p>}
                    {fixedSel.notes && <p className="small muted">{fixedSel.notes}</p>}
                    <label className="field">{fixedSel.p1W === null ? 'P1 à saisir' : `P1 personnalisée (facultatif, catalogue : ${watts(fixedSel.p1W)}, ${DATA_TYPE_LABEL[fixedSel.p1Type]})`}</label>
                    <div className="row">
                      <input inputMode="decimal" value={sim.fixedP1} onChange={(e) => setSim({ fixedP1: e.target.value })} aria-label="P1 personnalisée" />
                      <select value={sim.fixedP1Unit} onChange={(e) => setSim({ fixedP1Unit: e.target.value as 'W' | 'kW' })} aria-label="Unité P1"><option>W</option><option>kW</option></select>
                      <select value={sim.fixedP1Kind} onChange={(e) => setSim({ fixedP1Kind: e.target.value as 'plaque' | 'mesuree' })} aria-label="Origine P1"><option value="mesuree">mesure wattmètre</option><option value="plaque">plaque signalétique</option></select>
                    </div>
                    {(() => {
                      const w = toWatts(parseFr(sim.fixedP1), sim.fixedP1Unit);
                      return w !== null && w > 0 ? (
                        <button className="btn ghost small" onClick={() => updatePump(fixedSel.sku, { p1W: w, p1Type: sim.fixedP1Kind === 'mesuree' ? 'mesuree' : 'plaque' }, `la P1 ${num(w)} W (${sim.fixedP1Kind === 'mesuree' ? 'mesure' : 'plaque'})`)}>Enregistrer cette P1 dans le catalogue</button>
                      ) : null;
                    })()}
                    <PriceFields sim={sim} setSim={setSim} which="fixed" catalogPrice={fixedSel.priceTTC} onSavePrice={(v) => updatePump(fixedSel.sku, { priceTTC: v, priceDate: new Date().toISOString().slice(0, 10) }, `le prix ${eur(v)}`)} />
                  </>
                )}
              </div>
              <div>
                <h3>Pompe à vitesse variable</h3>
                <PumpPicker pumps={varPumps} value={sim.varSku} onChange={pickVar} label="Pompes à vitesse variable" />
                {varSel && (
                  <>
                    {varSel.notes && <p className="small muted">{varSel.notes}</p>}
                    <PriceFields sim={sim} setSim={setSim} which="var" catalogPrice={varSel.priceTTC} onSavePrice={(v) => updatePump(varSel.sku, { priceTTC: v, priceDate: new Date().toISOString().slice(0, 10) }, `le prix ${eur(v)}`)} />
                  </>
                )}
              </div>
            </div>
            <p className="small muted">Aucune équivalence hydraulique n'est déduite des seuls CV : vérifier débit et hauteur pour l'installation.</p>
          </section>
        )}

        {s && (s.fixed.result || s.variable.result || s.missing.length > 0) && (
          <>
            <FiltrationCustomizer s={s} sim={sim} setSim={setSim} settings={settings} />
            <Results s={s} sim={sim} setSim={setSim} settings={settings} />
            <section className="card no-print-border">
              <div className="row wrap no-print">
                <button className="btn primary" aria-expanded={detailOpen} aria-controls="detail" onClick={() => setDetailOpen(!detailOpen)}>
                  {detailOpen ? 'Masquer le détail des calculs' : 'Comprendre le détail des calculs'}
                </button>
                <label className="check"><input type="checkbox" checked={sim.printDetail} onChange={(e) => setSim({ printDetail: e.target.checked })} /> Joindre le détail technique à l'impression (à partir de la page 2)</label>
              </div>
              {(detailOpen || sim.printDetail) && (
                <div id="detail" className={`${detailOpen ? '' : 'screen-hidden'} ${sim.printDetail ? 'print-page' : 'no-print'}`}>
                  <Details fixed={s.fixed.result} variable={s.variable.result} tariff={settings.tariff.eurPerKWh} fixedLabel={s.fixed.label} variableLabel={s.variable.label} flow={s.flow} />
                </div>
              )}
            </section>
          </>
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

function PriceFields({ sim, setSim, which, catalogPrice, onSavePrice }: { sim: SimInput; setSim: (p: Partial<SimInput>) => void; which: 'fixed' | 'var'; catalogPrice: number | null; onSavePrice?: (v: number) => void }) {
  const priceKey = which === 'fixed' ? 'fixedPrice' : 'varPrice';
  const instKey = which === 'fixed' ? 'fixedInstall' : 'varInstall';
  const v = parseFr(sim[priceKey]);
  const changed = v !== null && v !== catalogPrice;
  return (
    <div className="row wrap">
      <label className="field">Prix TTC pour cette simulation (€)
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
