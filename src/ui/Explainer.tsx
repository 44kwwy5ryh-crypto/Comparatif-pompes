// « Comprendre le calcul de vos économies » : présentation pédagogique pour le client.
// Tout provient des résultats du moteur (aucun calcul ni valeur en dur ici).
import type { SeasonResult, SlotRow } from '../engine/engine';
import { SOURCES } from '../data/sources';
import { DATA_TYPE_LABEL, ESTIMATE_TYPES } from '../engine/types';
import { DEFAULT_TARIFF } from '../data/defaults';
import { eur, hour, kwh, num, ok, watts } from './format';
import type { Settings, Simulation } from './simulation';
import { STOP } from '../engine/types';
import { OptimBadge } from './Results';

const SEASON_COLOR: Record<string, string> = { high: '#e8833a', mid: '#2fa84f', winter: '#3b82c4' };
const SEASON_ICON: Record<string, string> = { high: '☀️', mid: '🌤️', winter: '❄️' };

/** Teinte de bleu selon la puissance de la plage (plus foncé = plus de watts). */
function shade(w: number, maxW: number) {
  const t = maxW > 0 && Number.isFinite(w) ? Math.min(1, w / maxW) : 0;
  const l = 88 - t * 55; // clarté 88 % → 33 %
  return `hsl(208, 75%, ${l}%)`;
}

function setpointLabel(sl: SlotRow) {
  if (sl.used === STOP) return 'arrêt';
  if (typeof sl.used === 'string') return `régime ${sl.used}`;
  return sl.display.replace(' vitesse', '').replace(/ \(≈.*\)$/, '');
}

function Timeline({ s, maxW }: { s: SeasonResult; maxW: number }) {
  const segs: { a: number; b: number; sl: SlotRow }[] = [];
  for (const sl of s.slots) {
    const st = sl.start % 24;
    if (st + sl.hours <= 24) segs.push({ a: st, b: st + sl.hours, sl });
    else {
      segs.push({ a: st, b: 24, sl });
      segs.push({ a: 0, b: st + sl.hours - 24, sl });
    }
  }
  return (
    <div className="timeline" role="img" aria-label={`Frise horaire ${s.season.label} : ${s.slots.map((sl) => `${hour(sl.start)} à ${hour(sl.end)} ${setpointLabel(sl)}`).join(', ')}`}>
      <div className="tl-bar">
        {segs.map((g, i) => {
          const dark = Number.isFinite(g.sl.watts) && g.sl.watts / maxW > 0.45;
          return (
            <div key={i} className="tl-seg" style={{ left: `${(g.a / 24) * 100}%`, width: `${((g.b - g.a) / 24) * 100}%`, background: shade(g.sl.watts, maxW), color: dark ? '#fff' : '#0b2e4f' }} title={`${hour(g.sl.start)} – ${hour(g.sl.end)} : ${setpointLabel(g.sl)}, ${watts(g.sl.watts)}`}>
              {g.b - g.a >= 2 && <span>{setpointLabel(g.sl)}</span>}
            </div>
          );
        })}
      </div>
      <div className="tl-ticks">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <span key={h} style={{ left: `${(h / 24) * 100}%` }}>{h} h</span>
        ))}
      </div>
    </div>
  );
}

const SEASON_TARGET_TXT = (s: Simulation) => `${num(s.targets.high, 1)} renouvellements par jour en haute saison, ${num(s.targets.mid, 1)} en mi-saison et ${num(s.targets.winter, 1)} en hivernage`;

export function Explainer({ s, settings }: { s: Simulation; settings: Settings }) {
  const f = s.fixed.result;
  const v = s.variable.result;
  const tariff = settings.tariff;
  const ref = SOURCES.find((x) => x.id === 'edf-tarif-bleu');
  const schedule = f?.months ?? settings.fixedSchedule.map((m) => ({ ...m, hoursPerMonth: m.days * m.hoursPerDay }));
  const fixedHours = schedule.reduce((t, m) => t + m.hoursPerMonth, 0);
  const fixedBaseKWh = f ? f.kWh - f.extrasKWh : NaN;
  const maxW = v ? Math.max(1, ...v.seasons.flatMap((x) => x.slots.map((sl) => (Number.isFinite(sl.watts) ? sl.watts : 0)))) : 1;
  const minSlot = v ? v.seasons.flatMap((x) => x.slots).filter((sl) => Number.isFinite(sl.watts) && sl.used !== STOP).sort((a, b) => a.watts - b.watts)[0] : undefined;
  const variableKindTxt = v?.profileKind === 'level' ? 'régime' : v?.profileKind === 'pct_freq' ? 'fréquence (en % de 50 Hz)' : 'vitesse de rotation';
  const fixedName = s.fixed.kept ? 'votre pompe actuelle' : 'la pompe à vitesse fixe';
  const hasStops = !!v && v.seasons.some((ss) => ss.hoursPerDay < 24);
  const many = !!v && v.seasons.length > 3;

  return (
    <section className="explainer" aria-labelledby="explainer-title">
      <h2 id="explainer-title">Comprendre le calcul de vos économies</h2>
      <p className="ex-intro">Voici, étape par étape, les données et les programmes de filtration utilisés pour cette simulation. Tous les chiffres ci-dessous sont ceux qui ont servi au calcul.</p>

      {/* 1. Pompe fixe */}
      <div className="ex-block">
        <h3><span className="ex-num">1</span> Pompe à vitesse fixe : {s.fixed.kept ? 'pompe en place' : s.fixed.label}</h3>
        <p>Une pompe à vitesse fixe tourne toujours à pleine puissance. On règle donc sa <strong>durée</strong> de filtration, plus longue en été qu'en hiver.{s.optim.fixedOptimized && <> Ici, les durées sont <strong>adaptées au volume de votre bassin</strong> ({num(s.flow.volume)} m³), avec les mêmes objectifs de renouvellement que la pompe variable.</>}</p>
        <div className="ex-fixed">
          <table className="tbl ex-months">
            <thead><tr><th>Mois</th><th>Heures de filtration par jour</th><th>Heures / mois</th></tr></thead>
            <tbody>
              {schedule.map((m) => (
                <tr key={m.month}>
                  <td>{m.month}</td>
                  <td>
                    <div className="hbar"><div style={{ width: `${(m.hoursPerDay / 24) * 100}%` }} /><span>{num(m.hoursPerDay, 2)} h</span></div>
                  </td>
                  <td className="r">{num(m.hoursPerMonth)} h</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ex-keys">
            <div className="ex-key"><span>Fonctionnement sur l'année</span><strong>{num(fixedHours)} heures</strong></div>
            <div className="ex-key"><span>Puissance électrique absorbée (P1)</span><strong>{watts(s.fixed.p1W)}</strong>{s.fixed.p1W !== null && <em className="ex-dtype">{DATA_TYPE_LABEL[s.fixed.p1Type]}</em>}</div>
            <div className="ex-key"><span>Consommation annuelle</span><strong>{kwh(fixedBaseKWh)}</strong></div>
            {ok(fixedBaseKWh) && ok(s.fixed.p1W) && (
              <p className="ex-formula">{num(s.fixed.p1W)} W = {num(s.fixed.p1W / 1000, 3)} kW<br />{num(s.fixed.p1W / 1000, 3)} kW × {num(fixedHours)} h = <strong>{kwh(fixedBaseKWh)}</strong></p>
            )}
            {ESTIMATE_TYPES.includes(s.fixed.p1Type) && <p className="ex-note">Puissance {DATA_TYPE_LABEL[s.fixed.p1Type]} : la valeur exacte figure sur la plaque signalétique de la pompe.</p>}
            {f && f.extrasKWh > 0 && <p className="small">+ ajouts personnalisés : {kwh(f.extrasKWh)}</p>}
          </div>
        </div>
      </div>

      {/* 2. Pompe variable */}
      <div className="ex-block">
        <h3><span className="ex-num">2</span> Pompe à vitesse variable : {s.variable.label}</h3>
        {!v ? (
          <p className="alert warn">{s.variable.error ?? 'Sélectionner une pompe à vitesse variable pour afficher ses programmes.'}</p>
        ) : (
          <>
            {s.optim.active && <p><OptimBadge /></p>}
            <p>{hasStops ? <>Une pompe à vitesse variable peut fonctionner <strong>longtemps à basse {v.profileKind === 'pct_freq' ? 'fréquence' : 'vitesse'}</strong> : ici, elle tourne le nombre d’heures nécessaire, puis s’arrête le reste de la journée.</> : <>Une pompe à vitesse variable fonctionne <strong>en continu</strong>, mais adapte sa {variableKindTxt} selon le moment de la journée et la saison.</>} Programme utilisé : <em>{v.profileName}</em>.</p>
            {v.corrections.length > 0 && <p className="ex-note">Programme adapté à ce modèle : {v.corrections.join(' ; ')}</p>}
            <div className="tl-legend">
              <span>Puissance absorbée :</span>
              <span className="tl-grad" style={{ background: `linear-gradient(90deg, ${shade(0, 1)}, ${shade(1, 1)})` }} />
              <span>faible → forte (jusqu'à {watts(maxW)})</span>
            </div>
            {many ? (
              <div className="scroll"><table className="tbl ex-periods">
                <thead><tr><th>Période</th><th>Jours</th><th>Frise horaire (24 h)</th><th>Marche</th><th>Réglage</th><th>Puissance</th><th>kWh / jour</th><th>Eau filtrée / jour</th></tr></thead>
                <tbody>
                  {v.seasons.map((ss, si) => {
                    const run = ss.slots.filter((sl) => sl.used !== STOP);
                    const fv = s.flow.variable?.[si];
                    return (
                      <tr key={ss.key}>
                        <td><span className="dot" style={{ background: SEASON_COLOR[ss.season.id] }} />{ss.season.label}</td>
                        <td>{ss.days}</td>
                        <td className="tl-cell"><Timeline s={ss} maxW={maxW} /></td>
                        <td>{num(ss.hoursPerDay, 2)} h</td>
                        <td>{run.map(setpointLabel).join(' / ') || 'arrêt'}</td>
                        <td>{run.length ? run.map((sl) => watts(sl.watts)).join(' / ') : '0 W'}</td>
                        <td>{num(ss.kWhPerDay, 3)}</td>
                        <td>{fv && ok(fv.m3PerDay) ? `${num(fv.m3PerDay, 0)} m³${fv.turnovers != null ? ` · ${num(fv.turnovers, 1)} fois` : ''}` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            ) : (<>
            {v.seasons.map((ss, si) => (
              <div key={ss.key} className="ex-season" style={{ borderLeftColor: SEASON_COLOR[ss.season.id] }}>
                <div className="ex-season-head">
                  <h4><span aria-hidden="true">{SEASON_ICON[ss.season.id]}</span> {ss.season.label} <span className="muted">· {ss.season.months} · {ss.days} jours</span></h4>
                  <div className="ex-season-stats">
                    <span><strong>{num(ss.kWhPerDay, 2)} kWh</strong> / jour</span>
                    <span><strong>{kwh(ss.kWh)}</strong> sur la période</span>
                    {s.flow.variable?.[si] && ok(s.flow.variable[si].m3PerDay) && (
                      <span>≈ <strong>{num(s.flow.variable[si].m3PerDay, 0)} m³</strong> filtrés / jour{s.flow.variable[si].turnovers != null && <> · <strong>{num(s.flow.variable[si].turnovers!, 1)}</strong> renouvellement(s)</>}</span>
                    )}
                  </div>
                </div>
                <Timeline s={ss} maxW={maxW} />
                <div className="scroll"><table className="tbl ex-slots">
                  <thead><tr><th>Plage horaire</th><th>Durée</th><th>Réglage</th><th>Puissance absorbée</th><th>Consommation / jour</th></tr></thead>
                  <tbody>
                    {ss.slots.map((sl, i) => (
                      <tr key={i}>
                        <td><span className="dot" style={{ background: shade(sl.watts, maxW) }} />{hour(sl.start)} – {hour(sl.end)}</td>
                        <td>{num(sl.hours)} h</td>
                        <td>{setpointLabel(sl)}</td>
                        <td>{watts(sl.watts)}</td>
                        <td>{num(sl.kWhPerDay, 3)} kWh</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th>Total</th><th>{num(ss.hoursPerDay)} h</th><th></th><th>moy. {watts(ss.avgPowerW)}</th><th>{num(ss.kWhPerDay, 3)} kWh</th></tr></tfoot>
                </table></div>
              </div>
            ))}
            </>)}
            <div className="ex-keys row-keys">
              <div className="ex-key"><span>Fonctionnement sur l'année</span><strong>{num(v.hours)} heures</strong></div>
              <div className="ex-key"><span>Consommation journalière moyenne</span><strong>{num((v.kWh - v.extrasKWh) / 365, 2)} kWh</strong></div>
              <div className="ex-key"><span>Consommation annuelle</span><strong>{kwh(v.kWh - v.extrasKWh)}</strong></div>
            </div>
            <p className="ex-formula">{v.seasons.map((ss) => `${num(ss.kWhPerDay, 3)} kWh × ${ss.days} j`).join(' + ')} = <strong>{kwh(v.kWh - v.extrasKWh)}</strong>{v.extrasKWh > 0 && <> (+ ajouts personnalisés {kwh(v.extrasKWh)})</>}</p>
            {s.customActive && <p className="ex-note">Programme de filtration personnalisé pour votre bassin{s.flow.volume ? ` (${num(s.flow.volume)} m³)` : ''} : la pompe à vitesse fixe conserve son programme {s.optim.fixedOptimized ? 'adapté au volume' : 'standard'}.</p>}
            {s.optim.active && <p className="ex-note">{s.optim.mode === 'reference' ? 'Programme calculé pour filtrer chaque jour le même volume d’eau que la pompe à vitesse fixe, avec la consommation la plus faible possible.' : `Programme calculé pour atteindre ${SEASON_TARGET_TXT(s)} avec la consommation la plus faible possible.`} Vitesses et durées théoriques, à programmer et à valider sur votre installation.</p>}
            {s.flow.variable && <p className="small muted">Volumes filtrés : estimation théorique à partir du débit de la pompe ({num(s.flow.qFull)} m³/h à pleine vitesse{s.flow.qFromUser ? ', valeur saisie' : ''}) ; le débit réel dépend de votre installation.</p>}
            {v.isEstimate && <p className="ex-note">Certaines puissances sont des estimations ou des interpolations entre valeurs constructeur ; elles sont signalées dans le détail technique.</p>}
          </>
        )}
      </div>

      {/* 3. Tarif */}
      <div className="ex-block">
        <h3><span className="ex-num">3</span> Le prix de l'électricité</h3>
        <div className="ex-tariff">
          <div className="ex-key big-key"><span>Prix du kWh TTC retenu</span><strong>{num(tariff.eurPerKWh, 4)} €</strong></div>
          <div>
            <p><strong>Tarif utilisé :</strong> {tariff.label}, {tariff.date}.</p>
            <p className="small muted">Tarif de référence : {DEFAULT_TARIFF.label}, {num(DEFAULT_TARIFF.eurPerKWh, 4)} €/kWh, {DEFAULT_TARIFF.date}{ref?.url && <> (source : <a href={ref.url} target="_blank" rel="noopener noreferrer">{ref.url}</a>)</>}. Hors abonnement ; prix supposé constant dans le temps.</p>
          </div>
        </div>
        <p className="ex-rule"><strong>Facture d'électricité = consommation en kWh × prix du kWh</strong></p>
        <table className="tbl ex-bill">
          <tbody>
            <tr><td>{s.fixed.kept ? 'Pompe actuelle' : 'Pompe à vitesse fixe'}</td><td>{kwh(f?.kWh)} × {num(tariff.eurPerKWh, 4)} €</td><td className="r"><strong>{eur(f?.cost)}</strong> / an</td></tr>
            <tr><td>Pompe à vitesse variable</td><td>{kwh(v?.kWh)} × {num(tariff.eurPerKWh, 4)} €</td><td className="r"><strong>{eur(v?.cost)}</strong> / an</td></tr>
            {s.comparison?.ok && (
              <tr className={s.comparison.S >= 0 ? 'ex-save' : 'ex-loss'}>
                <td>{s.comparison.S >= 0 ? 'Économie estimée' : 'Surcoût estimé'}</td>
                <td>{eur(f?.cost)} − {eur(v?.cost)}</td>
                <td className="r"><strong>{eur(Math.abs(s.comparison.S))}</strong> / an</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 4. Pédagogie */}
      <div className="ex-block ex-why">
        <h3><span className="ex-num">4</span> {hasStops ? 'Pourquoi tourner plus longtemps peut coûter moins cher ?' : 'Pourquoi tourner 24 h/24 peut coûter moins cher ?'}</h3>
        <p>La consommation d'une pompe ne dépend pas seulement de sa durée de fonctionnement, mais surtout de sa <strong>puissance</strong>. Quand on réduit la vitesse d'une pompe, sa puissance électrique baisse beaucoup plus vite que sa vitesse : en tournant moins vite, elle consomme nettement moins, tout en continuant à faire circuler l'eau doucement à travers le filtre.</p>
        {minSlot && ok(s.fixed.p1W) && (
          <p>Dans cette simulation, à son réglage le plus bas ({setpointLabel(minSlot)}), la pompe variable absorbe <strong>{watts(minSlot.watts)}</strong>, contre <strong>{watts(s.fixed.p1W)}</strong> pour {fixedName}. C'est pourquoi elle peut fonctionner {num(v!.hours)} heures par an et consommer {ok(v?.kWh) && ok(f?.kWh) && v!.kWh < f!.kWh ? 'moins' : 'parfois autant ou plus'} que {fixedName} en {num(fixedHours)} heures.</p>
        )}
        <p className="ex-caution">Ces économies sont <strong>estimatives</strong>. Elles peuvent varier selon les caractéristiques de votre installation (bassin, canalisations, filtre, équipements raccordés), les réglages de filtration réellement programmés et l'évolution du prix de l'électricité.</p>
      </div>
    </section>
  );
}
