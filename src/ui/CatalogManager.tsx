import { useRef, useState } from 'react';
import type { DataType, Pump, VariableModel } from '../engine/types';
import { DATA_TYPE_LABEL } from '../engine/types';
import { exportCSV, exportJSON, importCSV, importJSON, validatePump } from '../storage/repository';
import { cvTxt, eur, num } from './format';
import { NumField } from './NumField';

const DT = Object.keys(DATA_TYPE_LABEL) as DataType[];

function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const blank = (type: 'fixed' | 'variable'): Pump => ({
  sku: '',
  brand: '',
  range: '',
  manufacturerRef: null,
  type,
  cv: null,
  phase: 'mono',
  priceTTC: null,
  priceDate: new Date().toISOString().slice(0, 10),
  p1W: null,
  p1Type: 'manquante',
  flowM3h: null,
  headMCE: null,
  speedRange: null,
  variableModel: type === 'variable' ? { kind: 'points', unit: 'pct_rpm', belowMin: 'error', points: [] } : undefined,
  status: 'nouvelle fiche',
  notes: '',
  photoUrl: null,
  sourceIds: [],
  active: true,
});

export function CatalogManager({ catalog, setCatalog, onReset, onClose }: { catalog: Pump[]; setCatalog: (p: Pump[]) => void; onReset: () => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [edit, setEdit] = useState<{ pump: Pump; originalSku: string | null } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string[] } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const list = catalog.filter((p) => (showArchived || p.active) && `${p.sku} ${p.brand} ${p.range}`.toLowerCase().includes(q.toLowerCase()));

  const saveEdit = (p: Pump) => {
    const errs = validatePump(p);
    if (catalog.some((x) => x.sku === p.sku && x.sku !== edit?.originalSku)) errs.push(`La référence ${p.sku} existe déjà.`);
    if (errs.length) return setMsg({ tone: 'bad', text: errs });
    setCatalog(edit?.originalSku ? catalog.map((x) => (x.sku === edit.originalSku ? p : x)) : [...catalog, p]);
    setEdit(null);
    setMsg({ tone: 'good', text: [`Fiche ${p.sku} enregistrée sur cet appareil.`] });
  };

  const onImport = async (f: File) => {
    const text = await f.text();
    const r = f.name.toLowerCase().endsWith('.csv') ? importCSV(text) : importJSON(text);
    if (!r.pumps) return setMsg({ tone: 'bad', text: ['Import refusé, catalogue inchangé :', ...r.errors.slice(0, 20)] });
    if (!confirm(`Remplacer le catalogue actuel (${catalog.length} fiches) par le fichier importé (${r.pumps.length} fiches) ?`)) return;
    setCatalog(r.pumps);
    setMsg({ tone: 'good', text: [`${r.pumps.length} fiches importées.`] });
  };

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Gérer le catalogue">
      <div className="modal-box wide">
        <header className="modal-head">
          <h2>Gérer le catalogue</h2>
          <button className="btn" onClick={onClose}>Fermer</button>
        </header>
        <p className="alert warn small">Les modifications sont enregistrées <strong>uniquement sur cet appareil</strong> (stockage local du navigateur) et ne se synchronisent pas entre tablettes et PC. Exporter le catalogue pour le sauvegarder ou le transférer.</p>
        <div className="row wrap">
          <button className="btn primary" onClick={() => setEdit({ pump: blank('fixed'), originalSku: null })}>+ Pompe fixe</button>
          <button className="btn primary" onClick={() => setEdit({ pump: blank('variable'), originalSku: null })}>+ Pompe variable</button>
          <button className="btn" onClick={() => download('catalogue-pompes.json', exportJSON(catalog), 'application/json')}>Exporter JSON</button>
          <button className="btn" onClick={() => download('catalogue-pompes.csv', '\uFEFF' + exportCSV(catalog), 'text/csv')}>Exporter CSV</button>
          <button className="btn" onClick={() => file.current?.click()}>Importer JSON / CSV</button>
          <input ref={file} type="file" accept=".json,.csv,application/json,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
          <button className="btn danger" onClick={() => { if (confirm('Restaurer le catalogue initial ? Toutes les modifications locales du catalogue seront perdues.')) { onReset(); setMsg({ tone: 'good', text: ['Catalogue initial restauré.'] }); } }}>Restaurer les valeurs initiales</button>
        </div>
        {msg && <div className={`alert ${msg.tone}`}>{msg.text.map((t) => <div key={t}>{t}</div>)}</div>}

        {edit ? (
          <PumpEditor key={edit.originalSku ?? 'new'} initial={edit.pump} onCancel={() => setEdit(null)} onSave={saveEdit} />
        ) : (
          <>
            <div className="row wrap">
              <input type="search" placeholder="Filtrer…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer le catalogue" />
              <label className="check"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Afficher les fiches archivées</label>
            </div>
            <div className="scroll">
              <table className="tbl catalog">
                <thead><tr><th>Réf.</th><th>Type</th><th>Marque / modèle</th><th>CV</th><th>Phase</th><th>Prix TTC</th><th>P1</th><th>Statut</th><th></th></tr></thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.sku} className={p.active ? '' : 'archived'}>
                      <td>{p.sku}</td>
                      <td>{p.type === 'fixed' ? 'fixe' : 'variable'}</td>
                      <td>{p.brand} {p.range}</td>
                      <td>{cvTxt(p.cv)}</td>
                      <td>{p.phase ?? '?'}</td>
                      <td>{eur(p.priceTTC)}</td>
                      <td className={p.p1W === null ? 'warn-text' : ''}>{p.p1W === null ? 'manquante' : `${num(p.p1W)} W`}<div className="muted small">{DATA_TYPE_LABEL[p.p1Type]}</div></td>
                      <td className="small">{p.status}</td>
                      <td className="actions">
                        <button className="btn small" onClick={() => setEdit({ pump: structuredClone(p), originalSku: p.sku })}>Modifier</button>
                        <button className="btn small" onClick={() => setEdit({ pump: { ...structuredClone(p), sku: `${p.sku}-copie` }, originalSku: null })}>Dupliquer</button>
                        <button className="btn small" onClick={() => setCatalog(catalog.map((x) => (x.sku === p.sku ? { ...x, active: !x.active } : x)))}>{p.active ? 'Archiver' : 'Restaurer'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PumpEditor({ initial, onSave, onCancel }: { initial: Pump; onSave: (p: Pump) => void; onCancel: () => void }) {
  const [p, setP] = useState<Pump>(initial);
  const up = (x: Partial<Pump>) => setP({ ...p, ...x });
  const errs = validatePump(p);
  return (
    <div className="editor">
      <h3>{initial.sku ? `Fiche ${initial.sku}` : 'Nouvelle fiche'} ({p.type === 'fixed' ? 'vitesse fixe' : 'vitesse variable'})</h3>
      <div className="grid-form">
        <label className="field">Référence magasin (unique)<input value={p.sku} onChange={(e) => up({ sku: e.target.value.trim() })} /></label>
        <label className="field">Marque<input value={p.brand} onChange={(e) => up({ brand: e.target.value })} /></label>
        <label className="field">Gamme / modèle<input value={p.range} onChange={(e) => up({ range: e.target.value })} /></label>
        <label className="field">Référence constructeur<input value={p.manufacturerRef ?? ''} onChange={(e) => up({ manufacturerRef: e.target.value || null })} /></label>
        <label className="field">CV (P2)<NumField value={p.cv} onChange={(v) => up({ cv: v })} /></label>
        <label className="field">Phase
          <select value={p.phase ?? ''} onChange={(e) => up({ phase: (e.target.value || null) as Pump['phase'] })}>
            <option value="">à confirmer</option><option value="mono">mono</option><option value="tri">tri</option>
          </select>
        </label>
        <label className="field">Prix TTC (€)<NumField value={p.priceTTC} onChange={(v) => up({ priceTTC: v })} /></label>
        <label className="field">Date du tarif<input type="date" value={p.priceDate} onChange={(e) => up({ priceDate: e.target.value })} /></label>
        <label className="field">{p.type === 'fixed' ? 'P1 (W)' : 'P1 pleine vitesse (W)'}<NumField value={p.p1W} onChange={(v) => up({ p1W: v, p1Type: v === null ? 'manquante' : p.p1Type === 'manquante' ? 'plaque' : p.p1Type })} /></label>
        <label className="field">Type de donnée P1
          <select value={p.p1Type} onChange={(e) => up({ p1Type: e.target.value as DataType })}>
            {DT.map((d) => <option key={d} value={d}>{DATA_TYPE_LABEL[d]}</option>)}
          </select>
        </label>
        <label className="field">Débit Q (m³/h)<NumField value={p.flowM3h} onChange={(v) => up({ flowM3h: v })} /></label>
        <label className="field">à H (mCE)<NumField value={p.headMCE} onChange={(v) => up({ headMCE: v })} /></label>
        <label className="field">Note débit<input value={p.flowNote ?? ''} onChange={(e) => up({ flowNote: e.target.value || undefined })} /></label>
        <label className="field">Statut<input value={p.status} onChange={(e) => up({ status: e.target.value })} /></label>
        <label className="field">Photo autorisée (URL ou chemin)<input value={p.photoUrl ?? ''} onChange={(e) => up({ photoUrl: e.target.value || null })} /></label>
        <label className="field">Garantie (si vérifiée)<input value={p.warranty ?? ''} onChange={(e) => up({ warranty: e.target.value || null })} /></label>
        <label className="field">Raccords (si vérifiés)<input value={p.fittings ?? ''} onChange={(e) => up({ fittings: e.target.value || null })} /></label>
        <label className="field">Sources (identifiants, séparés par des virgules)<input value={p.sourceIds.join(', ')} onChange={(e) => up({ sourceIds: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></label>
        <label className="field span2">Notes<textarea rows={2} value={p.notes ?? ''} onChange={(e) => up({ notes: e.target.value })} /></label>
      </div>
      {p.type === 'variable' && <ModelEditor model={p.variableModel} onChange={(m) => up({ variableModel: m })} />}
      {errs.length > 0 && <div className="alert bad small">{errs.map((e) => <div key={e}>{e}</div>)}</div>}
      <div className="row">
        <button className="btn primary" onClick={() => onSave(p)} disabled={errs.length > 0}>Enregistrer la fiche</button>
        <button className="btn" onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}

function ModelEditor({ model, onChange }: { model?: VariableModel; onChange: (m: VariableModel) => void }) {
  const kind = model?.kind ?? 'points';
  const switchKind = (k: VariableModel['kind']) => {
    if (k === 'points') onChange({ kind: 'points', unit: 'pct_rpm', belowMin: 'error', points: [] });
    if (k === 'cubic_freq') onChange({ kind: 'cubic_freq', unit: 'pct_freq', nominalHz: 50, sMin: 0.4, pMinW: 0, pMaxW: 0, dataType: 'nominale' });
    if (k === 'levels') onChange({ kind: 'levels', unit: 'level', levels: [{ id: 'bas', label: 'bas', watts: 0, dataType: 'nominale' }, { id: 'moyen', label: 'moyen', watts: 0, dataType: 'nominale' }, { id: 'haut', label: 'haut', watts: 0, dataType: 'nominale' }], defaultBySeason: { high: 'moyen', mid: 'bas', winter: 'bas' } });
  };
  return (
    <div className="model-editor">
      <h4>Points de consommation</h4>
      <label className="field">Type de pilotage
        <select value={kind} onChange={(e) => switchKind(e.target.value as VariableModel['kind'])}>
          <option value="points">Points % de vitesse (interpolation linéaire)</option>
          <option value="cubic_freq">Bornes de fréquence (interpolation cubique estimative)</option>
          <option value="levels">Régimes discrets (bas / moyen / haut…)</option>
        </select>
      </label>
      {model?.kind === 'points' && (
        <>
          <table className="tbl compact">
            <thead><tr><th>% vitesse</th><th>W</th><th>Type</th><th>Source</th><th>Conditions</th><th>Boost</th><th></th></tr></thead>
            <tbody>
              {model.points.map((pt, i) => {
                const upd = (x: Partial<typeof pt>) => onChange({ ...model, points: model.points.map((y, j) => (j === i ? { ...y, ...x } : y)) });
                return (
                  <tr key={i}>
                    <td><NumField value={typeof pt.setpoint === 'number' ? pt.setpoint : null} allowEmpty={false} onChange={(v) => v !== null && upd({ setpoint: v })} /></td>
                    <td><NumField value={pt.watts} allowEmpty={false} onChange={(v) => v !== null && upd({ watts: v })} /></td>
                    <td><select value={pt.dataType} onChange={(e) => upd({ dataType: e.target.value as DataType })}>{DT.filter((d) => d !== 'manquante').map((d) => <option key={d} value={d}>{DATA_TYPE_LABEL[d]}</option>)}</select></td>
                    <td><input value={pt.source ?? ''} onChange={(e) => upd({ source: e.target.value })} /></td>
                    <td><input value={pt.conditions ?? ''} onChange={(e) => upd({ conditions: e.target.value })} /></td>
                    <td><input type="checkbox" checked={!!pt.boostOnly} onChange={(e) => upd({ boostOnly: e.target.checked })} aria-label="point boost" /></td>
                    <td><button className="btn icon" aria-label="Supprimer le point" onClick={() => onChange({ ...model, points: model.points.filter((_, j) => j !== i) })}>✕</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button className="btn ghost small" onClick={() => onChange({ ...model, points: [...model.points, { setpoint: 100, unit: 'pct_rpm', watts: 1, dataType: 'mesuree', date: new Date().toISOString().slice(0, 10) }] })}>+ point</button>
          <label className="field">Sous le plus bas point
            <select value={model.belowMin} onChange={(e) => onChange({ ...model, belowMin: e.target.value as 'raise' | 'error' })}>
              <option value="error">refuser (pas d'extrapolation)</option>
              <option value="raise">remonter au minimum documenté (correction affichée)</option>
            </select>
          </label>
          <label className="field">Avertissement exploratoire (facultatif)<input value={model.exploratory ?? ''} onChange={(e) => onChange({ ...model, exploratory: e.target.value || undefined })} /></label>
        </>
      )}
      {model?.kind === 'cubic_freq' && (
        <div className="row wrap">
          <label className="field">P min (W)<NumField value={model.pMinW} allowEmpty={false} onChange={(v) => v !== null && onChange({ ...model, pMinW: v })} /></label>
          <label className="field">P max (W)<NumField value={model.pMaxW} allowEmpty={false} onChange={(v) => v !== null && onChange({ ...model, pMaxW: v })} /></label>
          <label className="field">Fréquence nominale (Hz)<NumField value={model.nominalHz} allowEmpty={false} onChange={(v) => v !== null && onChange({ ...model, nominalHz: v })} /></label>
          <label className="field">s min (fréq. min / nominale)<NumField value={model.sMin} allowEmpty={false} max={0.99} onChange={(v) => v !== null && onChange({ ...model, sMin: v })} /></label>
        </div>
      )}
      {model?.kind === 'levels' && (
        <>
          <table className="tbl compact">
            <thead><tr><th>Identifiant</th><th>Libellé</th><th>W</th><th>Type</th><th>Note</th></tr></thead>
            <tbody>
              {model.levels.map((l, i) => {
                const upd = (x: Partial<typeof l>) => onChange({ ...model, levels: model.levels.map((y, j) => (j === i ? { ...y, ...x } : y)) });
                return (
                  <tr key={i}>
                    <td><input value={l.id} onChange={(e) => upd({ id: e.target.value })} /></td>
                    <td><input value={l.label} onChange={(e) => upd({ label: e.target.value })} /></td>
                    <td><NumField value={l.watts} allowEmpty={false} onChange={(v) => v !== null && upd({ watts: v })} /></td>
                    <td><select value={l.dataType} onChange={(e) => upd({ dataType: e.target.value as DataType })}>{DT.filter((d) => d !== 'manquante').map((d) => <option key={d} value={d}>{DATA_TYPE_LABEL[d]}</option>)}</select></td>
                    <td><input value={l.note ?? ''} onChange={(e) => upd({ note: e.target.value || undefined })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="row wrap">
            {(['high', 'mid', 'winter'] as const).map((s) => (
              <label key={s} className="field">Régime par défaut – {s === 'high' ? 'haute saison' : s === 'mid' ? 'mi-saison' : 'hivernage'}
                <select value={model.defaultBySeason[s]} onChange={(e) => onChange({ ...model, defaultBySeason: { ...model.defaultBySeason, [s]: e.target.value } })}>
                  {model.levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
