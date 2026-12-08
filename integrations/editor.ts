import type { AstroIntegration, HookParameters } from 'astro';
import type { ViteDevServer } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearEsquemaEditor } from '../src/lib/esquema-receta';
import { slugArchivo } from '../src/lib/normalizar';
import { serializarReceta, type RecetaPlana } from '../src/lib/serializar-receta';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IPS_LOCALES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BODY = 12 * 1024 * 1024;
const MAX_IMAGEN = 8 * 1024 * 1024;
const EVENTO_RECARGA = 'recetario:full-reload';
const SCRIPT_RECARGA = `if (import.meta.hot) import.meta.hot.on('${EVENTO_RECARGA}', () => {
  const f = document.querySelector('#editor');
  if (f && (f.dataset.sucio === 'si' || f.dataset.guardando === 'si')) return;
  location.reload();
});`;

class ErrorHttp extends Error {
  constructor(
    readonly status: number,
    readonly cuerpo: unknown,
  ) {
    super(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
  }
}

function responder(res: ServerResponse, status: number, cuerpo: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(cuerpo));
}

function origenPermitido(req: IncomingMessage): boolean {
  if (!IPS_LOCALES.has(req.socket.remoteAddress ?? '')) return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return HOSTS_LOCALES.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

async function leerJson(req: IncomingMessage): Promise<unknown> {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
    throw new ErrorHttp(415, { error: 'Se espera application/json' });
  }
  const trozos: Buffer[] = [];
  let total = 0;
  for await (const trozo of req) {
    total += trozo.length;
    if (total > MAX_BODY) throw new ErrorHttp(413, { error: 'Cuerpo demasiado grande' });
    trozos.push(trozo);
  }
  try {
    return JSON.parse(Buffer.concat(trozos).toString('utf8'));
  } catch {
    throw new ErrorHttp(400, { error: 'JSON inválido' });
  }
}

function hoy(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function leerCampo(texto: string, clave: string): string | undefined {
  const m = new RegExp(`^${clave}:\\s*(.+?)\\s*$`, 'm').exec(texto.split(/^---\s*$/m)[1] ?? '');
  if (!m) return undefined;
  const v = m[1];
  if (v.startsWith('"')) return JSON.parse(v);
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

function decodificarImagen(base64: unknown): Buffer {
  if (typeof base64 !== 'string') throw new ErrorHttp(422, { errores: { imagen: 'Imagen inválida' } });
  const datos = Buffer.from(base64.replace(/^data:image\/jpeg;base64,/, ''), 'base64');
  if (datos.length > MAX_IMAGEN) throw new ErrorHttp(422, { errores: { imagen: 'La imagen supera 8 MB' } });
  if (datos.length < 4 || datos[0] !== 0xff || datos[1] !== 0xd8 || datos[2] !== 0xff) {
    throw new ErrorHttp(422, { errores: { imagen: 'La imagen no es un JPEG' } });
  }
  return datos;
}

async function escribirAtomico(destino: string, datos: string | Buffer) {
  const tmp = `${destino}.${process.pid}.tmp`;
  await writeFile(tmp, datos);
  await rename(tmp, destino);
}

export default function editor(): AstroIntegration {
  let dirRecetas = '';
  // Astro 7.4 no reescribe .astro/content-assets.mjs cuando una entrada deja de referenciar una imagen
  // (#assetsDirty solo se marca al agregar). Si se borra el .jpg, ese import viejo rompe todo el dev server.
  // Borrar el archivo fuerza a que el próximo sync lo regenere desde el store.
  let archivoAssets = '';
  let base = '/';
  let refrescar: HookParameters<'astro:server:setup'>['refreshContent'];
  let log: HookParameters<'astro:server:setup'>['logger'] | undefined;

  return {
    name: 'recetario-editor',
    hooks: {
      'astro:config:setup': ({ command, injectRoute, injectScript, updateConfig, config }) => {
        dirRecetas = fileURLToPath(new URL('./src/content/recetas/', config.root));
        archivoAssets = fileURLToPath(new URL('./.astro/content-assets.mjs', config.root));
        base = config.base.replace(/\/?$/, '/');
        if (command !== 'dev') return;
        const entrada = (f: string) => fileURLToPath(new URL(`./src/editor/${f}`, config.root));
        injectScript('page', SCRIPT_RECARGA);
        injectRoute({ pattern: '/editor', entrypoint: entrada('Nueva.astro'), prerender: true });
        injectRoute({ pattern: '/editor/[id]', entrypoint: entrada('Editar.astro'), prerender: true });
        updateConfig({
          vite: {
            plugins: [
              {
                name: 'recetario-editor-api',
                configureServer(server: ViteDevServer) {
                  const hot = server.environments.client.hot;
                  const enviar = hot.send.bind(hot) as (...args: unknown[]) => void;
                  hot.send = ((...args: unknown[]) => {
                    const p = args[0] as { type?: string } | undefined;
                    if (args.length === 1 && p?.type === 'full-reload') {
                      return enviar({ type: 'custom', event: EVENTO_RECARGA, data: p });
                    }
                    return enviar(...args);
                  }) as typeof hot.send;
                  return () => {
                    server.middlewares.stack.unshift({ route: '', handle: crearApi(server) as never });
                  };
                },
              },
            ],
          },
        });
      },

      'astro:server:setup': ({ refreshContent, logger }) => {
        refrescar = refreshContent;
        log = logger;
      },
    },
  };

  function crearApi(server: ViteDevServer) {
    const esquema = crearEsquemaEditor();
    const prefijo = `${base}api/recetas`;
    const rutaMd = (id: string) => path.join(dirRecetas, `${id}.md`);
    const rutaJpg = (id: string) => path.join(dirRecetas, `${id}.jpg`);

    async function regenerarAssets(forzar: boolean) {
      if (forzar) await unlink(archivoAssets).catch(() => {});
      await refrescar?.({ loaders: ['glob-loader'] }).catch(() => {});
    }

    async function borrar(id: string) {
      const texto = await readFile(rutaMd(id), 'utf8');
      const ref = leerCampo(texto, 'imagen');
      const candidata = ref ? path.resolve(dirRecetas, ref) : rutaJpg(id);
      const jpg =
        candidata.startsWith(dirRecetas) && candidata.endsWith('.jpg') && existsSync(candidata) ? candidata : undefined;
      await unlink(rutaMd(id));
      await regenerarAssets(!!jpg);
      if (jpg) await unlink(jpg);
    }

    async function guardar(
      id: string,
      cuerpo: unknown,
      fechaPrevia: string | undefined,
      imagenPrevia: string | undefined,
    ) {
      if (!cuerpo || typeof cuerpo !== 'object') throw new ErrorHttp(400, { error: 'Cuerpo inválido' });
      const { datos, imagen } = cuerpo as { datos?: Record<string, unknown>; imagen?: { base64?: unknown } | null };
      if (!datos || typeof datos !== 'object') throw new ErrorHttp(400, { error: 'Faltan datos' });

      const jpg = imagen && typeof imagen === 'object' ? decodificarImagen(imagen.base64) : undefined;
      const rutaImagen = jpg ? `./${id}.jpg` : imagen === null ? undefined : imagenPrevia;

      const r = esquema.safeParse({
        ...datos,
        fecha_agregada: fechaPrevia ?? hoy(),
        imagen: rutaImagen,
        imagen_alt: rutaImagen ? datos.imagen_alt || undefined : undefined,
      });
      if (!r.success) {
        const errores: Record<string, string> = {};
        for (const issue of r.error.issues) {
          const clave = issue.path.join('.') || '_';
          errores[clave] ??= issue.message;
        }
        throw new ErrorHttp(422, { errores });
      }

      if (jpg) await escribirAtomico(rutaJpg(id), jpg);
      await escribirAtomico(rutaMd(id), serializarReceta(r.data as RecetaPlana));
      const borrarJpg = imagen === null && imagenPrevia === `./${id}.jpg` && existsSync(rutaJpg(id));
      await regenerarAssets(borrarJpg);
      if (borrarJpg) await unlink(rutaJpg(id));
      return { id, url: `${base}recetas/${id}/` };
    }

    async function leerReceta(id: string) {
      const texto = await readFile(rutaMd(id), 'utf8');
      // Mismo runner que Astro invalida al sincronizar contenido; ssrLoadModule usa otro con caché propia
      // y devolvía el store viejo (recetas creadas después del primer GET daban 404).
      const runner = (server.environments.ssr as { runner?: { import(id: string): Promise<unknown> } }).runner;
      const mod = (
        runner ? await runner.import('astro:content') : await server.ssrLoadModule('astro:content')
      ) as typeof import('astro:content');
      const entrada = await mod.getEntry('recetas', id);
      if (!entrada) throw new ErrorHttp(404, { error: 'No existe' });
      return { id, datos: { ...entrada.data, imagen: leerCampo(texto, 'imagen') } };
    }

    const api = async (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname !== prefijo && !url.pathname.startsWith(`${prefijo}/`)) return next();

      try {
        if (!origenPermitido(req)) throw new ErrorHttp(403, { error: 'Solo desde localhost' });
        const resto = url.pathname.slice(prefijo.length).replace(/^\/|\/$/g, '');
        if (resto && !ID.test(resto)) throw new ErrorHttp(400, { error: 'id inválido' });

        if (req.method === 'GET' && !resto) {
          const archivos = (await readdir(dirRecetas)).filter((f) => f.endsWith('.md'));
          const lista = await Promise.all(
            archivos.map(async (f) => ({
              id: f.slice(0, -3),
              titulo: leerCampo(await readFile(path.join(dirRecetas, f), 'utf8'), 'titulo') ?? '',
            })),
          );
          return responder(res, 200, lista);
        }

        if (req.method === 'GET') {
          if (!existsSync(rutaMd(resto))) throw new ErrorHttp(404, { error: 'No existe' });
          return responder(res, 200, await leerReceta(resto));
        }

        if (req.method === 'POST' && !resto) {
          const cuerpo = await leerJson(req);
          const titulo = (cuerpo as { datos?: { titulo?: unknown } })?.datos?.titulo;
          const id = slugArchivo(typeof titulo === 'string' ? titulo : '');
          if (!id) throw new ErrorHttp(422, { errores: { titulo: 'El título no genera un nombre de archivo válido' } });
          if (existsSync(rutaMd(id)))
            throw new ErrorHttp(409, { errores: { titulo: `Ya existe una receta con ese título (${id}.md)` } });
          const r = await guardar(id, cuerpo, undefined, undefined);
          log?.info(`creada ${id}.md`);
          return responder(res, 201, r);
        }

        if (req.method === 'PUT' && resto) {
          if (!existsSync(rutaMd(resto))) throw new ErrorHttp(404, { error: 'No existe' });
          const texto = await readFile(rutaMd(resto), 'utf8');
          const cuerpo = await leerJson(req);
          const r = await guardar(resto, cuerpo, leerCampo(texto, 'fecha_agregada'), leerCampo(texto, 'imagen'));
          log?.info(`editada ${resto}.md`);
          return responder(res, 200, r);
        }

        if (req.method === 'DELETE' && resto) {
          await leerJson(req);
          if (!existsSync(rutaMd(resto))) throw new ErrorHttp(404, { error: 'No existe' });
          await borrar(resto);
          log?.info(`borrada ${resto}.md`);
          return responder(res, 200, { id: resto, url: base });
        }

        throw new ErrorHttp(405, { error: 'Método no permitido' });
      } catch (e) {
        if (e instanceof ErrorHttp) return responder(res, e.status, e.cuerpo);
        log?.error(String(e));
        return responder(res, 500, { error: 'Error interno' });
      }
    };
    return api;
  }
}
