const DIACRITICOS = /[̀-ͯ]/g;

export function normalizarTexto(s: string): string {
  return s.normalize('NFD').replace(DIACRITICOS, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function slugTag(s: string): string {
  return normalizarTexto(s).replace(/\s+/g, '-');
}
