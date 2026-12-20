// Espace facultatif « Personnaliser la filtration » : édition du programme de la pompe variable,
// optimisation selon le volume. Ne modifie jamais les programmes standards (paramètres) : le
// programme personnalisé ne vaut que pour la simulation en cours et la pompe sélectionnée.
import { useState } from 'react';
import { SEASONS, slotDuration } from '../engine/engine';
import type { SeasonResult } from '../engine/engine';
import { clampProfile, getPeriodSlots, moveBoundary, removeSlot, setPeriodSlots, setpointLimits, shiftSeason, splitLongestSlot } from '../engine/hydraulics';
import { STOP } from '../engine/types';
import type { SeasonId, Slot, SpeedProfile } from '../engine/types';
import { eur, hour, kwh, num, ok, pct, watts } from './format';
import { NumField } from './NumField';
import type { Settings, SimInput, Simulation } from './simulation';
import { effectiveProfile } from './simulation';

const SEASON_COLOR: Record<SeasonId, string> = { high: '#e8833a', mid: '#2fa84f', winter: '#3b82c4' };

export function FiltrationCustomizer({ s, sim, setSim, settings, embedded }: { s: Simulation; sim: SimInput; setSim: (p: Partial<SimInput>) => void; settings: Settings; embedded?: boolean }) {
  const [openState, setOpen] = useState(false);
  const open = embedded || openState;
  const pump = s.variable.pump;
  const vRes = s.variable.result;
  const model = pump?.variableModel;
  if (!pump || !model || !vRes) return embedded ? <p className="muted">Choisir une pompe à vitesse variable du catalogue (ou générique) pour personnaliser son programme.</p> : null;

  const limits = setpointLimits(model, settings.allowBoost);
  const isLevels = model.kind === 'levels';
  const freq = model.kind === 'cubic_freq';
  const unitTxt = freq ? '% fréquence' : '% vitesse';
  const active = s.customActive && sim.custom;
  // point de départ : le programme réellement utilisé par le moteur (après adaptation au modèle)
  const start: SpeedProfile = clampProfile(effectiveProfile(vRes), limits);
  const current: SpeedProfile = active ? sim.custom!.profile : start;
  const multiOk = active ? sim.custom!.multiLevelConfirmed : false;

  const commit = (profile: SpeedProfile, extra: Partial<NonNullable<SimInput['custom']>> = {}) =>
    setSim({
      custom: {
        key: pump.sku,
        profile: { ...profile, id: 'custom', name: 'Programme personnalisé' },
        multiLevelConfirmed: active ? sim.custom!.multiLevelConfirmed : false,
        optimized: active ? sim.custom!.optimized : false,
        notes: active ? sim.custom!.notes : [],
        ...extra,
      },
    });
  // une modification manuelle remplace le résultat de l'optimisation (les notes ne seraient plus exactes)
  const manual = { optimized: false, notes: [] as string[] };
  const editSeason = (key: string, slots: Slot[]) => commit(setPeriodSlots(current, key, slots), manual);
  const o = s.optim;

  const c = s.comparison;
  const fl = s.flow;
  const maxW = Math.max(1, ...vRes.seasons.flatMap((x) => x.slots.map((sl) => (Number.isFinite(sl.watts) ? sl.watts : 0))));

  return (
    <section className={embedded ? 'custom embedded no-print' : 'card custom no-print'}>
      {!embedded && <button className="custom-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="custom-title">⚙️ Personnaliser la filtration <span className="muted small">(facultatif)</span></span>
        <span className={`pill ${active ? 'on' : ''}`}>{active ? 'Programme personnalisé' : 'Programme standard'}</span>
        <span aria-hidden="true" className="chev">{open ? '▲' : '▼'}</span>
      </button>}
      {!open && active && <p className="small warn-text">Un programme personnalisé est appliqué à {s.variable.label}. Les résultats ci-dessous en tiennent compte.</p>}

      {open && (
        <div className="custom-body">
          <p className="small muted">Le programme standard reste la base de comparaison commune. Les modifications ci-dessous ne valent que pour cette simulation et la pompe {s.variable.label} ; la pompe à vitesse fixe garde son programme {o.fixedOptimized ? 'adapté au volume du bassin' : 'standard'}. Point de départ : {o.active ? 'le programme optimisé' : active ? 'votre programme personnalisé' : 'le programme standard'}.</p>

          {/* Données du bassin */}
          <div className="row wrap top">
            <label className="field">Volume du bassin (m³)
              <input inputMode="decimal" value={sim.volume} onChange={(e) => setSim({ volume: e.target.value })} placeholder="facultatif" />
            </label>
            {s.mode === 'new' && <label className="field">Débit de la pompe fixe (m³/h)
              <input inputMode="decimal" value={sim.fixedFlow} onChange={(e) => setSim({ fixedFlow: e.target.value })} placeholder={s.fixed.pump?.flowM3h != null ? `catalogue : ${num(s.fixed.pump.flowM3h)}` : 'non documenté : à saisir'} />
              <span className="small muted">{s.fixed.pump?.flowM3h != null ? `Catalogue : ${num(s.fixed.pump.flowM3h)} m³/h${s.fixed.pump.headMCE !== null ? ` à ${num(s.fixed.pump.headMCE)} mCE` : ''}` : 'Débit non documenté.'}{s.flow.qFixedFromUser && ' · valeur saisie utilisée'}</span>
            </label>}
            {s.mode === 'existing' && <label className="field">Débit de la pompe actuelle (m³/h)
              <input inputMode="decimal" value={sim.exFlow} onChange={(e) => setSim({ exFlow: e.target.value })} placeholder="facultatif" />
            </label>}
            <label className="field">Débit de la pompe variable à pleine vitesse (m³/h)
              <input inputMode="decimal" value={sim.flowFull} onChange={(e) => setSim({ flowFull: e.target.value })} placeholder={pump.flowM3h !== null ? `catalogue : ${num(pump.flowM3h)}` : 'non documenté : à saisir'} />
              <span className="small muted">
                {pump.flowM3h !== null ? `Catalogue : ${num(pump.flowM3h)} m³/h ${pump.headMCE !== null ? `à ${num(pump.headMCE)} mCE` : `(${pump.flowNote ?? 'hauteur non précisée'})`}` : 'Débit non documenté.'}
                {s.flow.qFromUser && ' · valeur saisie utilisée'}
              </span>
            </label>
          </div>

          {/* Synthèse instantanée */}
          <div className="custom-kpis">
            <Kpi label="Vitesse moyenne journalière" value={vRes.avgSetpoint !== null ? `${num(vRes.avgSetpoint, 1)} ${unitTxt}` : 'régimes'} />
            <Kpi label="Puissance absorbée moyenne" value={watts(vRes.avgPowerW)} />
            <Kpi label="Consommation annuelle" value={kwh(vRes.kWh)} />
            <Kpi label="Coût annuel" value={eur(vRes.cost)} />
            <Kpi label="Économie d'énergie" value={c?.ok ? pct(c.pct) : '—'} tone={c?.ok && (c.pct ?? 0) > 0 ? 'good' : undefined} />
            <Kpi label="Économies sur 5 ans" value={c?.ok ? eur(c.horizons[1].gross) : '—'} />
            <Kpi label="Économies sur 10 ans" value={c?.ok ? eur(c.horizons[2].gross) : '—'} />
            <Kpi label="Retour sur investissement" value={c?.ok ? (c.status === 'payback' ? `${num(c.paybackYears, 1)} an(s)` : c.status === 'advantage_from_start' ? 'dès l’achat' : c.status === 'equal' ? '—' : 'non amorti') : '—'} />
          </div>

          <div className="scroll">
            <table className="tbl num compact-tbl">
              <thead>
                <tr><th>Période</th><th>Vitesse moy.</th><th>Puissance moy.</th><th>kWh/jour</th><th>Volume filtré / jour</th><th>Renouvellements / jour</th>{fl.fixed && <th>Pompe fixe : volume / renouv.</th>}</tr>
              </thead>
              <tbody>
                {vRes.seasons.map((ss, i) => {
                  const vf = fl.variable?.[i];
                  const ff = fl.fixed?.find((x) => x.season === ss.season.id);
                  return (
                    <tr key={ss.key}>
                      <td><span className="dot" style={{ background: SEASON_COLOR[ss.season.id] }} />{ss.season.label}</td>
                      <td>{ss.avgSetpoint !== null ? `${num(ss.avgSetpoint, 1)} %${ss.hoursPerDay < 24 ? ` · ${num(ss.hoursPerDay, 1)} h/j` : ''}` : ss.hoursPerDay === 0 ? 'arrêt' : '—'}</td>
                      <td>{watts(ss.avgPowerW)}</td>
                      <td>{num(ss.kWhPerDay, 2)}</td>
                      <td>{vf && ok(vf.m3PerDay) ? `≈ ${num(vf.m3PerDay, 0)} m³` : '—'}</td>
                      <td>{vf?.turnovers != null ? `≈ ${num(vf.turnovers, 1)}` : '—'}</td>
                      {fl.fixed && <td>{ff && ok(ff.m3PerDay) ? `≈ ${num(ff.m3PerDay, 0)} m³${ff.turnovers != null ? ` · ${num(ff.turnovers, 1)}` : ''}` : '—'}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="small muted">
            {fl.reason ?? (fl.volume === null ? 'Renseigner le volume du bassin pour afficher les renouvellements. ' : '')}
            {!fl.reason && 'Volume filtré : estimation théorique (débit proportionnel à la vitesse, loi d’affinité), à partir du débit à pleine vitesse ; le débit réel dépend des pertes de charge de l’installation. '}
            {!fl.reason && !fl.headKnown && 'Débit catalogue donné sans hauteur manométrique : estimation d’autant plus incertaine.'}
          </p>

          {/* Contraintes de l'installation, utilisées par l'optimisation (« Adapter à la pompe de référence » / « au volume ») */}
          <div className="optim">
            <div>
              <strong>Contraintes de l’installation pour l’optimisation</strong>
              <p className="small muted">Utilisées par « Adapter à la pompe de référence » et « Adapter au volume du bassin » (choix sous le volume du bassin). Mode actuel : <strong>{o.mode === 'standard' ? 'programme standard' : o.mode === 'reference' ? 'adapté à la pompe de référence' : 'adapté au volume du bassin'}</strong>. Objectifs de renouvellement : {SEASONS.map((x) => num(s.targets[x.id], 1)).join(' / ')} par jour (Paramètres).</p>
              <div className="row wrap">
                <label className="field">Débit minimal en marche (m³/h)
                  <input inputMode="decimal" value={sim.minFlow} onChange={(e) => setSim({ minFlow: e.target.value, custom: null })} placeholder="skimmers, électrolyseur, PAC…" />
                </label>
                <label className="field">Durée minimale de marche (h/jour)
                  <input inputMode="decimal" value={sim.minHours} onChange={(e) => setSim({ minHours: e.target.value, custom: null })} placeholder="ex. 4 pour le traitement" />
                </label>
                <label className="check small"><input type="checkbox" checked={sim.allowStops} onChange={(e) => setSim({ allowStops: e.target.checked, custom: null })} /> Autoriser les périodes d’arrêt</label>
                <label className="check small"><input type="checkbox" checked={sim.winterNoStop} onChange={(e) => setSim({ winterNoStop: e.target.checked, custom: null })} /> Hivernage sans arrêt (hors gel)</label>
              </div>
              <p className="small muted">Le débit minimal relève la vitesse minimale utilisée ; la durée minimale garantit un temps de marche quotidien (traitement, amorçage). La protection hors gel reste à assurer par la pompe ou un thermostat.</p>
            </div>
          </div>

          {/* Éditeurs par période */}
          {isLevels && (
            <label className="check small">
              <input type="checkbox" checked={multiOk} onChange={(e) => commit(current, { multiLevelConfirmed: e.target.checked })} />
              Plusieurs régimes par jour : capacité du contrôleur confirmée ou intervention manuelle prévue (sinon, un régime constant par période)
            </label>
          )}
          <div className="season-editors">
            {vRes.seasons.map((ss) => (
              <SeasonEditor
                key={ss.key}
                ss={ss}
                slots={getPeriodSlots(current, ss.key)}
                maxW={maxW}
                limits={limits}
                freq={freq}
                levels={model.kind === 'levels' ? model.levels.map((l) => ({ id: l.id, label: l.label })) : null}
                canAdd={!isLevels || multiOk}
                onChange={(slots) => editSeason(ss.key, slots)}
                onShift={(d) => limits && commit(shiftSeason(current, ss.key, d, limits), manual)}
              />
            ))}
          </div>

          <div className="row wrap">
            <button className="btn" disabled={!active && o.mode === 'standard'} onClick={() => setSim({ custom: null, optimMode: 'standard' })}>↺ Revenir au programme standard</button>
            {limits && <span className="small muted">Limites de cette pompe : {limits.min}–{limits.max} %{freq ? ` de fréquence (${limits.min / 2}–${limits.max / 2} Hz)` : ' de vitesse'}{pump.speedRange?.unit === 'rpm' ? ` (${num(pump.speedRange.min)}–${num(pump.speedRange.max)} tr/min)` : ''}.</span>}
          </div>
        </div>
      )}
    </section>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: 'good' }) {
  return (
    <div className={`kpi ${tone ?? ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function SeasonEditor(props: {
  ss: SeasonResult;
  slots: Slot[];
  maxW: number;
  limits: ReturnType<typeof setpointLimits>;
  freq: boolean;
  levels: { id: string; label: string }[] | null;
  canAdd: boolean;
  onChange: (s: Slot[]) => void;
  onShift: (d: number) => void;
}) {
  const { ss, slots, maxW, limits, freq, levels, canAdd, onChange, onShift } = props;
  const err = ss.slots.find((x) => x.error)?.error;
  return (
    <div className="season-editor" style={{ borderTopColor: SEASON_COLOR[ss.season.id] }}>
      <div className="se-head">
        <h4>{ss.season.label} <span className="muted small">· {ss.season.months}{ss.hoursPerDay < 24 ? ` · marche ${num(ss.hoursPerDay, 1)} h/j` : ''}</span></h4>
        {limits && (
          <div className="shift" role="group" aria-label={`Ajuster toutes les consignes – ${ss.season.label}`}>
            {[-10, -5, 5, 10].map((d) => (
              <button key={d} className="btn small" onClick={() => onShift(d)}>{d > 0 ? `+${d}` : d}</button>
            ))}
          </div>
        )}
      </div>
      <SpeedPowerChart ss={ss} maxW={maxW} freq={freq} />
      <div className="se-slots">
        {slots.map((sl, i) => (
          <div key={i} className="se-slot">
            <div className="se-hours">
              <NumField value={sl.start} max={24} allowEmpty={false} label={`début plage ${i + 1}`} onChange={(v) => v !== null && onChange(moveBoundary(slots, i, 'start', v))} />
              <span>→</span>
              <NumField value={sl.end} max={24} allowEmpty={false} label={`fin plage ${i + 1}`} onChange={(v) => v !== null && onChange(moveBoundary(slots, i, 'end', v))} />
              <span className="muted small">{num(slotDuration(sl))} h</span>
            </div>
            {levels ? (
              <select value={String(sl.setpoint)} onChange={(e) => onChange(slots.map((x, j) => (j === i ? { ...x, setpoint: e.target.value } : x)))} aria-label="Régime">
                {levels.map((l) => <option key={l.id} value={l.id}>régime {l.label}</option>)}
              </select>
            ) : sl.setpoint === STOP ? (
              <div className="se-speed"><span className="stop-tag">arrêt</span><button className="btn small ghost" onClick={() => onChange(slots.map((x, j) => (j === i ? { ...x, setpoint: limits?.min ?? 50 } : x)))}>remettre en marche</button></div>
            ) : (
              <div className="se-speed">
                <input type="range" min={limits?.min ?? 0} max={limits?.max ?? 100} step={1} value={typeof sl.setpoint === 'number' ? sl.setpoint : 0} aria-label={`Consigne plage ${i + 1}`} onChange={(e) => onChange(slots.map((x, j) => (j === i ? { ...x, setpoint: Number(e.target.value) } : x)))} />
                <NumField value={typeof sl.setpoint === 'number' ? sl.setpoint : null} min={limits?.min} max={limits?.max} allowEmpty={false} suffix={freq ? `% · ${num(Number(sl.setpoint) / 2, 1)} Hz` : '%'} label={`consigne ${i + 1}`} onChange={(v) => v !== null && onChange(slots.map((x, j) => (j === i ? { ...x, setpoint: v } : x)))} />
              </div>
            )}
            {!levels && sl.setpoint !== STOP && <button className="btn icon" title="Mettre cette plage à l’arrêt" aria-label={`Arrêt de la plage ${i + 1}`} onClick={() => onChange(slots.map((x, j) => (j === i ? { ...x, setpoint: STOP } : x)))}>⏸</button>}
            <span className="se-w small">{watts(ss.slots[i]?.watts)}</span>
            <button className="btn icon" aria-label={`Supprimer la plage ${hour(sl.start)}–${hour(sl.end)}`} disabled={slots.length <= 1} onClick={() => onChange(removeSlot(slots, i))}>✕</button>
          </div>
        ))}
      </div>
      <button className="btn ghost small" disabled={!canAdd} onClick={() => onChange(splitLongestSlot(slots))}>+ Ajouter une plage</button>
      {err && <p className="alert bad small">{err}</p>}
      {ss.slots.length > 0 && <p className="small muted">{num(ss.kWhPerDay, 2)} kWh/jour · {kwh(ss.kWh)} sur {ss.days} jours</p>}
    </div>
  );
}

/** Courbes 24 h : consigne (vitesse ou fréquence) et puissance absorbée, actualisées en temps réel. */
function SpeedPowerChart({ ss, maxW, freq }: { ss: SeasonResult; maxW: number; freq: boolean }) {
  const W = 420, H = 140, L = 34, R = 40, T = 20, B = 18;
  const x = (h: number) => L + (h / 24) * (W - L - R);
  const yS = (p: number) => T + (1 - p / 100) * (H - T - B);
  const yW = (w: number) => T + (1 - w / maxW) * (H - T - B);
  const segs: { a: number; b: number; sp: number | null; w: number }[] = [];
  for (const sl of ss.slots) {
    const st = sl.start % 24;
    const sp = typeof sl.used === 'number' ? sl.used : null;
    const w = Number.isFinite(sl.watts) ? sl.watts : 0;
    if (st + sl.hours <= 24) segs.push({ a: st, b: st + sl.hours, sp, w });
    else { segs.push({ a: st, b: 24, sp, w }); segs.push({ a: 0, b: st + sl.hours - 24, sp, w }); }
  }
  segs.sort((p, q) => p.a - q.a);
  const speedPath = segs.filter((g) => g.sp !== null).map((g) => `M${x(g.a)},${yS(g.sp!)} L${x(g.b)},${yS(g.sp!)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="spchart" role="img" aria-label={`Courbes 24 h ${ss.season.label} : ${freq ? 'fréquence' : 'vitesse'} et puissance`}>
      {[0, 50, 100].map((p) => <g key={p}><line x1={L} x2={W - R} y1={yS(p)} y2={yS(p)} stroke="#e3e9f0" /><text x={L - 4} y={yS(p) + 3} fontSize="9" textAnchor="end" fill="#0a5ea8">{p} %</text></g>)}
      <text x={W - R + 4} y={yW(maxW) + 3} fontSize="9" fill="#c2611f">{num(maxW, 0)} W</text>
      <text x={W - R + 4} y={yW(0) + 3} fontSize="9" fill="#c2611f">0 W</text>
      {segs.map((g, i) => <rect key={i} x={x(g.a)} y={yW(g.w)} width={Math.max(0, x(g.b) - x(g.a))} height={yW(0) - yW(g.w)} fill="#f2a65e" opacity="0.45" />)}
      <path d={speedPath} stroke="#0a5ea8" strokeWidth="3" fill="none" />
      {[0, 6, 12, 18, 24].map((h) => <text key={h} x={x(h)} y={H - 4} fontSize="9" textAnchor="middle" fill="#5b6b7f">{h} h</text>)}
      <g fontSize="9">
        <rect x={L} y={4} width={12} height={3} fill="#0a5ea8" /><text x={L + 16} y={9} fill="#0a5ea8">{freq ? 'fréquence (%)' : 'vitesse (%)'}</text>
        <rect x={L + 95} y={2} width={10} height={8} fill="#f2a65e" opacity="0.6" /><text x={L + 109} y={9} fill="#c2611f">puissance absorbée (W)</text>
      </g>
    </svg>
  );
}
