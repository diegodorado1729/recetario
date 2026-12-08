export const NOMBRE_CATEGORIA: Record<string, string> = {
  entrada: 'Entradas',
  principal: 'Principales',
  postre: 'Postres',
  panaderia: 'Panadería',
  bebida: 'Bebidas',
  salsa: 'Salsas',
};

export const NOMBRE_DIFICULTAD: Record<string, string> = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

export function formatoTiempo(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const FRACCIONES: [number, string][] = [
  [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'],
];

export function formatoCantidad(x: number): string {
  const entero = Math.floor(x);
  const resto = x - entero;
  if (resto < 1e-6) return String(entero);
  const frac = FRACCIONES.find(([v]) => Math.abs(v - resto) < 0.01);
  if (!frac) return x.toLocaleString('es-AR', { maximumFractionDigits: 2 });
  return entero ? `${entero} ${frac[1]}` : frac[1];
}
