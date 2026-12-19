// Formatage français (affichage uniquement : les calculs utilisent les nombres non arrondis).
const nf = (min: number, max: number) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: min, maximumFractionDigits: max });
const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
export const eur = (n: number | null | undefined) => (ok(n) ? EUR.format(n) : '—');
export const num = (n: number | null | undefined, max = 2, min = 0) => (ok(n) ? nf(min, max).format(n) : '—');
export const kwh = (n: number | null | undefined) => (ok(n) ? `${nf(0, 1).format(n)} kWh` : '—');
export const watts = (n: number | null | undefined) => (ok(n) ? `${nf(0, 1).format(n)} W` : 'non renseignée');
export const pct = (n: number | null | undefined) => (ok(n) ? `${nf(0, 1).format(n)} %` : 'non calculable');
export const hour = (h: number) => {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm ? `${hh} h ${String(mm).padStart(2, '0')}` : `${hh} h`;
};
export const cvTxt = (cv: number | null) => (cv === null ? 'CV ?' : `${num(cv)} CV`);
export const today = () => new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
export const priceInput = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));
