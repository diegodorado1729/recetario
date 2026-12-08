import { FRACCIONES, formatoCantidad } from './etiquetas';

const GLIFOS: Record<string, number> = Object.fromEntries(FRACCIONES.map(([v, g]) => [g, v]));
const NUMERO = /^\d+(?:[.,]\d+)?$/;
const FRACCION = /^(\d+)\/(\d+)$/;

function redondear(x: number): number {
  return Math.round(x * 1e4) / 1e4;
}

function parsearParte(s: string): number {
  if (NUMERO.test(s)) return Number(s.replace(',', '.'));
  const f = FRACCION.exec(s);
  if (f) {
    const den = Number(f[2]);
    return den === 0 ? NaN : Number(f[1]) / den;
  }
  if (s in GLIFOS) return GLIFOS[s];
  return NaN;
}

export function parsearCantidad(entrada: string): number | undefined {
  const s = entrada.trim().replace(/\s+/g, ' ');
  if (!s) return undefined;
  const glifo = /^(\d+) ?([¼⅓½⅔¾])$/.exec(s);
  const partes = glifo ? [glifo[1], glifo[2]] : s.split(' ');
  if (partes.length > 2) return NaN;
  if (partes.length === 2 && !(/^\d+$/.test(partes[0]) && (FRACCION.test(partes[1]) || partes[1] in GLIFOS))) return NaN;
  const total = partes.reduce((acc, p) => acc + parsearParte(p), 0);
  return Number.isFinite(total) ? redondear(total) : NaN;
}

export function cantidadEditable(x: number | undefined): string {
  if (x === undefined) return '';
  const f = formatoCantidad(x);
  return /[¼⅓½⅔¾]/.test(f) ? f : String(x);
}
