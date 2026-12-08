const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');

export function url(ruta = ''): string {
  return BASE + ruta.replace(/^\//, '');
}
