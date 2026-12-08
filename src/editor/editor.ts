import { cantidadEditable, parsearCantidad } from '../lib/cantidad';
import { normalizarTexto, slugArchivo, slugTag } from '../lib/normalizar';

interface Ingrediente {
  cantidad?: number;
  unidad?: string;
  item: string;
  grupo?: string;
}

interface Receta {
  titulo: string;
  descripcion: string;
  categoria: string;
  tags: string[];
  tiempo_min: number;
  porciones: number;
  dificultad: string;
  imagen?: string;
  imagen_alt?: string;
  ingredientes: Ingrediente[];
  pasos: string[];
}

type EstadoImagen = { tipo: 'conservar' } | { tipo: 'nueva'; base64: string } | { tipo: 'quitar' };

const LADO_MAX = 1600;
const CALIDAD = 0.85;

const $ = <T extends Element>(raiz: ParentNode, sel: string) => raiz.querySelector<T>(sel)!;
const $$ = <T extends Element>(raiz: ParentNode, sel: string) => [...raiz.querySelectorAll<T>(sel)];

async function reducirImagen(archivo: File): Promise<string> {
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((ok, mal) =>
    canvas.toBlob((b) => (b ? ok(b) : mal(new Error('toBlob falló'))), 'image/jpeg', CALIDAD),
  );
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function iniciarEditor() {
  const form = document.querySelector<HTMLFormElement>('#editor');
  if (!form) return;

  const id = form.dataset.id || undefined;
  const api = form.dataset.api!;
  const base = form.dataset.base!;
  const tInge = $<HTMLTemplateElement>(document, '#t-ingrediente');
  const tPaso = $<HTMLTemplateElement>(document, '#t-paso');
  const cuerpoIngr = $<HTMLTableSectionElement>(form, '[data-ingredientes]');
  const listaPasos = $<HTMLOListElement>(form, '[data-pasos]');
  const listaTags = $<HTMLUListElement>(form, '[data-tags]');
  const inputTag = $<HTMLInputElement>(form, '#f-tag');
  const listaGrupos = $<HTMLUListElement>(form, '[data-grupos-lista]');
  const seccionIngr = listaGrupos.closest<HTMLElement>('.editor__seccion')!;
  const archivo = $<HTMLInputElement>(form, '[data-archivo]');
  const vista = $<HTMLElement>(form, '[data-vista]');
  const vistaImg = $<HTMLImageElement>(form, '[data-vista-img]');
  const quitarImagen = $<HTMLButtonElement>(form, '[data-quitar-imagen]');
  const aviso = $<HTMLElement>(form, '[data-aviso]');
  const cargando = $<HTMLElement>(form, '[data-cargando]');
  const cuerpo = $<HTMLElement>(form, '[data-cuerpo]');
  const botones = $$<HTMLButtonElement>(form, '[data-guardar]');
  const slug = form.querySelector<HTMLElement>('[data-slug]');

  let tags: string[] = [];
  let imagenActual: string | undefined;
  let estadoImagen: EstadoImagen = { tipo: 'conservar' };
  let guardando = false;
  let instantanea = '';
  let tituloOriginal = '';

  const campo = (nombre: string) => form.elements.namedItem(nombre) as HTMLInputElement;

  function filasIngr() {
    return $$<HTMLTableRowElement>(cuerpoIngr, 'tr');
  }

  function filasPasos() {
    return $$<HTMLLIElement>(listaPasos, 'li');
  }

  function valorCelda(fila: Element, c: string) {
    return $<HTMLInputElement>(fila, `[data-campo="${c}"] input`).value.trim();
  }

  function gruposCanonicos(excluir?: Element): Map<string, string> {
    const canon = new Map<string, string>();
    for (const f of filasIngr()) {
      if (f === excluir) continue;
      const g = valorCelda(f, 'grupo');
      const clave = normalizarTexto(g);
      if (clave && !canon.has(clave)) canon.set(clave, g.replace(/\s+/g, ' '));
    }
    return canon;
  }

  const combo = {
    activo: null as HTMLInputElement | null,
    opciones: [] as { valor: string; crear: boolean }[],
    indice: -1,
    porPuntero: false,
    filtrando: false,
  };

  function actualizarGrupos() {
    if (combo.activo && !listaGrupos.hidden) abrirCombo(combo.activo, combo.filtrando);
  }

  function abrirCombo(input: HTMLInputElement, filtrar: boolean) {
    if (combo.activo && combo.activo !== input) cerrarCombo();
    const texto = input.value.trim();
    const clave = normalizarTexto(texto);
    const grupos = [...gruposCanonicos(filtrar ? input.closest('tr')! : undefined).values()];
    const visibles = filtrar && clave ? grupos.filter((g) => normalizarTexto(g).includes(clave)) : grupos;
    combo.opciones = visibles.map((valor) => ({ valor, crear: false }));
    if (filtrar && texto && !visibles.length) combo.opciones.push({ valor: texto, crear: true });
    if (!combo.opciones.length) return cerrarCombo();
    combo.activo = input;
    combo.filtrando = filtrar;
    combo.indice = -1;
    listaGrupos.replaceChildren(
      ...combo.opciones.map((o, i) => {
        const li = document.createElement('li');
        li.id = `grupo-op-${i}`;
        li.setAttribute('role', 'option');
        li.className = o.crear ? 'combo__opcion combo__opcion--crear' : 'combo__opcion';
        li.setAttribute('aria-selected', String(!o.crear && normalizarTexto(o.valor) === clave));
        li.textContent = o.crear ? `Crear "${o.valor}"` : o.valor;
        li.dataset.indice = String(i);
        return li;
      }),
    );
    listaGrupos.hidden = false;
    posicionarCombo();
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
  }

  function posicionarCombo() {
    if (!combo.activo || listaGrupos.hidden) return;
    const celda = combo.activo.closest('.combo')!.getBoundingClientRect();
    const sec = seccionIngr.getBoundingClientRect();
    listaGrupos.style.top = `${celda.bottom - sec.top}px`;
    listaGrupos.style.left = `${celda.left - sec.left}px`;
    listaGrupos.style.minWidth = `${celda.width}px`;
  }

  function cerrarCombo() {
    listaGrupos.hidden = true;
    listaGrupos.replaceChildren();
    if (combo.activo) {
      combo.activo.setAttribute('aria-expanded', 'false');
      combo.activo.removeAttribute('aria-activedescendant');
    }
    combo.activo = null;
    combo.indice = -1;
  }

  function activarOpcion(i: number) {
    combo.indice = i;
    $$<HTMLLIElement>(listaGrupos, 'li').forEach((li, j) => li.classList.toggle('is-activa', j === i));
    const li = listaGrupos.children[i] as HTMLElement | undefined;
    if (li && combo.activo) {
      combo.activo.setAttribute('aria-activedescendant', li.id);
      li.scrollIntoView({ block: 'nearest' });
    }
  }

  function moverCombo(input: HTMLInputElement, delta: number) {
    if (combo.activo !== input || listaGrupos.hidden) {
      abrirCombo(input, false);
      if (combo.activo !== input) return;
      const actual = combo.opciones.findIndex((o) => normalizarTexto(o.valor) === normalizarTexto(input.value));
      return activarOpcion(actual >= 0 ? actual : delta > 0 ? 0 : combo.opciones.length - 1);
    }
    const n = combo.opciones.length;
    activarOpcion(combo.indice < 0 ? (delta > 0 ? 0 : n - 1) : (combo.indice + delta + n) % n);
  }

  function elegirCombo(i: number) {
    const input = combo.activo;
    const op = combo.opciones[i];
    if (!input || !op) return;
    input.value = op.valor;
    cerrarCombo();
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function renumerarPasos() {
    filasPasos().forEach((li, i) => $<HTMLTextAreaElement>(li, 'textarea').setAttribute('aria-label', `Paso ${i + 1}`));
  }

  function agregarIngrediente(ing?: Ingrediente, enfocar = false, despuesDe?: Element) {
    const fila = tInge.content.firstElementChild!.cloneNode(true) as HTMLTableRowElement;
    const anterior = despuesDe ?? cuerpoIngr.lastElementChild;
    if (!ing && anterior) {
      $<HTMLInputElement>(fila, '[data-campo="grupo"] input').value = valorCelda(anterior, 'grupo');
    }
    if (ing) {
      $<HTMLInputElement>(fila, '[data-campo="cantidad"] input').value = cantidadEditable(ing.cantidad);
      $<HTMLInputElement>(fila, '[data-campo="unidad"] input').value = ing.unidad ?? '';
      $<HTMLInputElement>(fila, '[data-campo="item"] input').value = ing.item;
      $<HTMLInputElement>(fila, '[data-campo="grupo"] input').value = ing.grupo ?? '';
    }
    if (despuesDe) despuesDe.after(fila);
    else cuerpoIngr.append(fila);
    if (enfocar) $<HTMLInputElement>(fila, '[data-campo="item"] input').focus();
    if (!ing) actualizarGrupos();
  }

  function agregarPaso(texto = '', enfocar = false, despuesDe?: Element) {
    const li = tPaso.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
    $<HTMLTextAreaElement>(li, 'textarea').value = texto;
    if (despuesDe) despuesDe.after(li);
    else listaPasos.append(li);
    renumerarPasos();
    if (enfocar) $<HTMLTextAreaElement>(li, 'textarea').focus();
  }

  function pintarTags() {
    listaTags.replaceChildren(
      ...tags.map((t) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip chip--quitable';
        b.dataset.tag = t;
        b.setAttribute('aria-label', `Quitar tag ${t}`);
        b.textContent = t;
        li.append(b);
        return li;
      }),
    );
  }

  function sumarTags(texto: string) {
    for (const crudo of texto.split(',')) {
      const t = slugTag(crudo);
      if (t && !tags.includes(t)) tags.push(t);
    }
    pintarTags();
    marcarCambio();
  }

  function mostrarVista(src: string | undefined) {
    vista.hidden = !src;
    quitarImagen.hidden = !src;
    if (src) vistaImg.src = src;
    else vistaImg.removeAttribute('src');
  }

  function recolectar() {
    const filas = filasIngr().filter((f) => ['item', 'cantidad', 'unidad'].some((c) => valorCelda(f, c)));
    const pasos = filasPasos().filter((li) => $<HTMLTextAreaElement>(li, 'textarea').value.trim());
    const canon = gruposCanonicos();
    const grupoDe = (f: Element) => canon.get(normalizarTexto(valorCelda(f, 'grupo'))) || undefined;
    const tiempo = campo('tiempo_min').value;
    const porciones = campo('porciones').value;
    const datos = {
      titulo: campo('titulo').value.trim(),
      descripcion: (form.elements.namedItem('descripcion') as HTMLTextAreaElement).value.trim(),
      categoria: (form.elements.namedItem('categoria') as HTMLSelectElement).value || undefined,
      tags: [...tags],
      tiempo_min: tiempo === '' ? undefined : Number(tiempo),
      porciones: porciones === '' ? undefined : Number(porciones),
      dificultad: form.querySelector<HTMLInputElement>('input[name="dificultad"]:checked')?.value || undefined,
      imagen_alt: campo('imagen_alt').value.trim() || undefined,
      ingredientes: filas.map((f) => ({
        cantidad: valorCelda(f, 'cantidad'),
        unidad: valorCelda(f, 'unidad') || undefined,
        item: valorCelda(f, 'item'),
        grupo: grupoDe(f),
      })),
      pasos: pasos.map((li) => $<HTMLTextAreaElement>(li, 'textarea').value.trim()),
    };
    return { datos, filas, pasos };
  }

  function huella() {
    const { datos } = recolectar();
    return JSON.stringify([datos, estadoImagen.tipo === 'nueva' ? estadoImagen.base64.length : estadoImagen.tipo]);
  }

  function sucio() {
    return huella() !== instantanea;
  }

  function marcarCambio() {
    form.dataset.sucio = sucio() ? 'si' : 'no';
  }

  function limpiarErrores() {
    aviso.hidden = true;
    aviso.textContent = '';
    for (const p of $$<HTMLElement>(form, '.control__error')) {
      p.hidden = true;
      p.textContent = '';
    }
    for (const el of $$<HTMLElement>(form, '[aria-invalid]')) {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    }
  }

  let contadorErrores = 0;

  function ponerError(contenedor: Element, mensaje: string, control?: HTMLElement | null) {
    const p = contenedor.querySelector<HTMLElement>(':scope > .control__error, :scope > [data-error-lista]');
    if (!p) return undefined;
    p.id ||= `error-${++contadorErrores}`;
    p.textContent = p.textContent ? `${p.textContent} ${mensaje}` : mensaje;
    p.hidden = false;
    if (control) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', p.id);
    }
    return control ?? (contenedor as HTMLElement);
  }

  function aplicarErrores(errores: Record<string, string>, filas: HTMLTableRowElement[], pasos: HTMLLIElement[]) {
    const enfocables: HTMLElement[] = [];
    const sinUbicar: string[] = [];
    for (const [clave, mensaje] of Object.entries(errores)) {
      const [raiz, indice, sub] = clave.split('.');
      let el: HTMLElement | undefined;
      if (raiz === 'ingredientes' && indice !== undefined && filas[+indice]) {
        const celda = filas[+indice].querySelector(`[data-campo="${sub ?? 'item'}"]`);
        if (celda) el = ponerError(celda, mensaje, celda.querySelector('input'));
      } else if (raiz === 'pasos' && indice !== undefined && pasos[+indice]) {
        const c = $(pasos[+indice], '[data-campo="texto"]');
        el = ponerError(c, mensaje, c.querySelector('textarea'));
      } else if (raiz === 'tags' && indice !== undefined) {
        el = ponerError(inputTag.closest('.control')!, `Tag ${+indice + 1}: ${mensaje}`, inputTag);
      } else {
        const destino = form.querySelector<HTMLElement>(`[data-clave="${raiz}"]`);
        const contenedor = destino?.closest('.control, .editor__seccion');
        if (contenedor && destino) {
          const control = destino.matches('input, select, textarea')
            ? destino
            : destino.querySelector<HTMLElement>('input, select, textarea');
          el = ponerError(contenedor, mensaje, control);
        }
      }
      if (el) enfocables.push(el);
      else sinUbicar.push(`${clave}: ${mensaje}`);
    }
    const n = Object.keys(errores).length;
    aviso.textContent = `${n === 1 ? 'Hay un error' : `Hay ${n} errores`} en el formulario.${sinUbicar.length ? ` ${sinUbicar.join('; ')}` : ''}`;
    aviso.hidden = false;
    const primero = enfocables.sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )[0];
    (primero && primero.matches('input, select, textarea') ? primero : aviso).focus?.();
    if (!primero || !primero.matches('input, select, textarea')) aviso.scrollIntoView({ block: 'center' });
  }

  function poner(guardandoAhora: boolean) {
    guardando = guardandoAhora;
    form.dataset.guardando = guardandoAhora ? 'si' : 'no';
    for (const b of botones) {
      b.disabled = guardandoAhora;
      b.textContent = guardandoAhora ? 'Guardando…' : 'Guardar';
    }
  }

  function cargar(r: Receta) {
    tituloOriginal = r.titulo;
    campo('titulo').value = r.titulo;
    (form.elements.namedItem('descripcion') as HTMLTextAreaElement).value = r.descripcion;
    (form.elements.namedItem('categoria') as HTMLSelectElement).value = r.categoria;
    campo('tiempo_min').value = String(r.tiempo_min);
    campo('porciones').value = String(r.porciones);
    const dif = form.querySelector<HTMLInputElement>(`input[name="dificultad"][value="${r.dificultad}"]`);
    if (dif) dif.checked = true;
    tags = [...r.tags];
    pintarTags();
    imagenActual = r.imagen;
    campo('imagen_alt').value = r.imagen_alt ?? '';
    mostrarVista(r.imagen ? `${base}src/content/recetas/${r.imagen.replace(/^\.\//, '')}` : undefined);
    cuerpoIngr.replaceChildren();
    r.ingredientes.forEach((i) => agregarIngrediente(i));
    listaPasos.replaceChildren();
    r.pasos.forEach((p) => agregarPaso(p));
    actualizarGrupos();
  }

  async function guardar() {
    if (guardando) return;
    limpiarErrores();
    const { datos, filas, pasos } = recolectar();

    const erroresCliente: Record<string, string> = {};
    const ingredientes = datos.ingredientes.map((ing, i) => {
      const cantidad = parsearCantidad(ing.cantidad);
      if (Number.isNaN(cantidad))
        erroresCliente[`ingredientes.${i}.cantidad`] = 'No entiendo esa cantidad. Probá 1/2, 1 1/2, ¾ o 0,5.';
      return { ...ing, cantidad };
    });
    if (!ingredientes.length) erroresCliente.ingredientes = 'Agregá al menos un ingrediente';
    if (!datos.pasos.length) erroresCliente.pasos = 'Agregá al menos un paso';
    if (Object.keys(erroresCliente).length) return aplicarErrores(erroresCliente, filas, pasos);

    const imagen =
      estadoImagen.tipo === 'nueva'
        ? { base64: estadoImagen.base64 }
        : estadoImagen.tipo === 'quitar'
          ? null
          : undefined;

    poner(true);
    try {
      const res = await fetch(id ? `${api}/${id}` : api, {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ datos: { ...datos, ingredientes }, imagen }),
      });
      const cuerpoRes = await res.json().catch(() => ({}));
      if (res.ok) {
        instantanea = huella();
        form.dataset.sucio = 'no';
        location.assign(cuerpoRes.url);
        return;
      }
      if (cuerpoRes.errores) aplicarErrores(cuerpoRes.errores, filas, pasos);
      else {
        aviso.textContent = `No se pudo guardar (${res.status}): ${cuerpoRes.error ?? 'error desconocido'}.`;
        aviso.hidden = false;
        aviso.focus();
      }
    } catch {
      aviso.textContent = 'No se pudo conectar con el servidor de desarrollo. ¿Sigue corriendo npm run dev?';
      aviso.hidden = false;
      aviso.focus();
    }
    poner(false);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void guardar();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!guardando && form.dataset.estado === 'listo') form.requestSubmit();
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (form.dataset.guardando === 'si') return;
    if (form.dataset.estado === 'listo' && sucio()) e.preventDefault();
  });

  form.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-campo="grupo"]')) actualizarGrupos();
    if (t === campo('titulo') && slug) slug.textContent = `${slugArchivo(campo('titulo').value) || '…'}.md`;
    marcarCambio();
  });
  form.addEventListener('change', (e) => {
    if ((e.target as HTMLElement).closest('[data-campo="grupo"]')) actualizarGrupos();
    marcarCambio();
  });

  const esCombo = (t: EventTarget | null): t is HTMLInputElement =>
    t instanceof HTMLInputElement && t.matches('[data-combo]');

  cuerpoIngr.addEventListener('pointerdown', (e) => {
    if (esCombo(e.target) && document.activeElement !== e.target) combo.porPuntero = true;
  });
  cuerpoIngr.addEventListener('focusin', (e) => {
    if (esCombo(e.target) && combo.porPuntero) abrirCombo(e.target, false);
    combo.porPuntero = false;
  });
  cuerpoIngr.addEventListener('focusout', (e) => {
    if (esCombo(e.target) && e.target === combo.activo && !listaGrupos.contains(e.relatedTarget as Node)) cerrarCombo();
  });
  cuerpoIngr.addEventListener('input', (e) => {
    if (esCombo(e.target)) abrirCombo(e.target, true);
  });
  cuerpoIngr.addEventListener('mousedown', (e) => {
    const flecha = (e.target as Element).closest('[data-combo-flecha]');
    if (!flecha) return;
    e.preventDefault();
    const input = $<HTMLInputElement>(flecha.parentElement!, '[data-combo]');
    if (combo.activo === input && !listaGrupos.hidden) return cerrarCombo();
    input.focus();
    abrirCombo(input, false);
  });
  cuerpoIngr.addEventListener('keydown', (e) => {
    const input = e.target;
    if (!esCombo(input)) return;
    const abierta = combo.activo === input && !listaGrupos.hidden;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      moverCombo(input, e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      if (abierta && combo.indice >= 0) {
        e.preventDefault();
        e.stopPropagation();
        elegirCombo(combo.indice);
      } else if (abierta) cerrarCombo();
    } else if (e.key === 'Escape' && abierta) {
      e.preventDefault();
      cerrarCombo();
    } else if (e.key === 'Tab' && abierta) {
      if (combo.indice >= 0) elegirCombo(combo.indice);
      else cerrarCombo();
    }
  });

  listaGrupos.addEventListener('mousedown', (e) => e.preventDefault());
  listaGrupos.addEventListener('pointermove', (e) => {
    const li = (e.target as Element).closest<HTMLLIElement>('[role="option"]');
    if (li && +li.dataset.indice! !== combo.indice) activarOpcion(+li.dataset.indice!);
  });
  listaGrupos.addEventListener('click', (e) => {
    const li = (e.target as Element).closest<HTMLLIElement>('[role="option"]');
    if (li) elegirCombo(+li.dataset.indice!);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!combo.activo) return;
    const t = e.target as Node;
    if (!listaGrupos.contains(t) && !combo.activo.closest('.combo')!.contains(t)) cerrarCombo();
  });
  window.addEventListener('resize', posicionarCombo);

  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t instanceof HTMLTextAreaElement) {
      const li = t.closest<HTMLLIElement>('[data-pasos] > li');
      if (e.shiftKey && li) {
        e.preventDefault();
        agregarPaso('', true, li);
        marcarCambio();
      }
      return;
    }
    if (!(t instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (t === inputTag) return;
    const fila = t.closest<HTMLTableRowElement>('[data-ingredientes] > tr');
    if (!fila) return;
    const siguiente = fila.nextElementSibling;
    if (siguiente) $<HTMLInputElement>(siguiente, '[data-campo="item"] input').focus();
    else {
      agregarIngrediente(undefined, true, fila);
      marcarCambio();
    }
  });

  inputTag.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (inputTag.value.trim()) sumarTags(inputTag.value);
      inputTag.value = '';
    } else if (e.key === 'Backspace' && !inputTag.value && tags.length) {
      tags.pop();
      pintarTags();
      marcarCambio();
    }
  });
  inputTag.addEventListener('input', () => {
    if (inputTag.value.includes(',')) {
      const partes = inputTag.value.split(',');
      inputTag.value = partes.pop() ?? '';
      sumarTags(partes.join(','));
    }
  });
  inputTag.addEventListener('blur', () => {
    if (inputTag.value.trim()) sumarTags(inputTag.value);
    inputTag.value = '';
  });
  listaTags.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tag]');
    if (!b) return;
    tags = tags.filter((t) => t !== b.dataset.tag);
    pintarTags();
    marcarCambio();
    inputTag.focus();
  });

  function reordenar(e: Event) {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-accion]');
    if (!b) return;
    const fila = b.closest('tr, li')!;
    const accion = b.dataset.accion;
    if (accion === 'subir' && fila.previousElementSibling) fila.previousElementSibling.before(fila);
    else if (accion === 'bajar' && fila.nextElementSibling) fila.nextElementSibling.after(fila);
    else if (accion === 'quitar') {
      const vecino = (fila.nextElementSibling ?? fila.previousElementSibling) as HTMLElement | null;
      fila.remove();
      const destino = vecino?.querySelector<HTMLElement>(`[data-accion="quitar"]`);
      (
        destino ??
        form.querySelector<HTMLElement>(fila.matches('tr') ? '[data-agregar-ingrediente]' : '[data-agregar-paso]')
      )?.focus();
    }
    if (accion !== 'quitar') b.focus();
    cerrarCombo();
    renumerarPasos();
    actualizarGrupos();
    marcarCambio();
  }
  cuerpoIngr.addEventListener('click', reordenar);
  listaPasos.addEventListener('click', reordenar);

  $(form, '[data-agregar-ingrediente]').addEventListener('click', () => {
    agregarIngrediente(undefined, true);
    marcarCambio();
  });
  $(form, '[data-agregar-paso]').addEventListener('click', () => {
    agregarPaso('', true);
    marcarCambio();
  });

  archivo.addEventListener('change', async () => {
    const f = archivo.files?.[0];
    if (!f) return;
    const control = archivo.closest('.control')!;
    const error = $<HTMLElement>(control, '.control__error');
    error.hidden = true;
    try {
      const base64 = await reducirImagen(f);
      estadoImagen = { tipo: 'nueva', base64 };
      mostrarVista(`data:image/jpeg;base64,${base64}`);
    } catch {
      error.textContent = 'No se pudo leer esa imagen.';
      error.hidden = false;
    }
    archivo.value = '';
    marcarCambio();
  });

  quitarImagen.addEventListener('click', () => {
    estadoImagen = imagenActual ? { tipo: 'quitar' } : { tipo: 'conservar' };
    mostrarVista(undefined);
    marcarCambio();
    archivo.focus();
  });

  vistaImg.addEventListener('error', () => {
    if (estadoImagen.tipo === 'conservar') vista.hidden = true;
  });

  const zonaBorrar = form.querySelector<HTMLElement>('[data-borrar]');
  if (zonaBorrar && id) {
    const iniciar = $<HTMLButtonElement>(zonaBorrar, '[data-borrar-iniciar]');
    const confirmar = $<HTMLButtonElement>(zonaBorrar, '[data-borrar-confirmar]');
    const cancelar = $<HTMLButtonElement>(zonaBorrar, '[data-borrar-cancelar]');
    const estado = $<HTMLElement>(zonaBorrar, '[data-borrar-estado]');
    const ESPERA_MS = 5000;
    let temporizador: number | undefined;

    const armar = (armado: boolean, enfocar = true) => {
      window.clearTimeout(temporizador);
      iniciar.hidden = armado;
      confirmar.hidden = !armado;
      cancelar.hidden = !armado;
      if (armado) {
        confirmar.textContent = `Confirmar borrado de ${tituloOriginal}`;
        estado.textContent = `Confirmá en 5 segundos para borrar ${tituloOriginal}.`;
        confirmar.focus();
        temporizador = window.setTimeout(() => armar(false, zonaBorrar.contains(document.activeElement)), ESPERA_MS);
      } else {
        estado.textContent = '';
        if (enfocar) iniciar.focus();
      }
    };

    iniciar.addEventListener('click', () => armar(true));
    cancelar.addEventListener('click', () => armar(false));
    zonaBorrar.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !confirmar.hidden) armar(false);
    });

    confirmar.addEventListener('click', async () => {
      window.clearTimeout(temporizador);
      guardando = true;
      form.dataset.guardando = 'si';
      for (const b of [...botones, confirmar, cancelar]) b.disabled = true;
      confirmar.textContent = 'Borrando…';
      estado.textContent = 'Borrando la receta.';
      try {
        const res = await fetch(`${api}/${id}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        const cuerpoRes = await res.json().catch(() => ({}));
        if (res.ok) {
          location.assign(cuerpoRes.url ?? base);
          return;
        }
        aviso.textContent = `No se pudo borrar (${res.status}): ${cuerpoRes.error ?? 'error desconocido'}.`;
      } catch {
        aviso.textContent = 'No se pudo conectar con el servidor de desarrollo. ¿Sigue corriendo npm run dev?';
      }
      aviso.hidden = false;
      guardando = false;
      form.dataset.guardando = 'no';
      for (const b of [...botones, confirmar, cancelar]) b.disabled = false;
      armar(false, false);
      aviso.focus();
    });
  }

  async function arrancar() {
    if (id) {
      cargando.hidden = false;
      cuerpo.hidden = true;
      try {
        const res = await fetch(`${api}/${id}`, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(String(res.status));
        cargar((await res.json()).datos as Receta);
      } catch (e) {
        cargando.hidden = true;
        aviso.textContent = `No se pudo cargar la receta (${(e as Error).message}). Recargá la página.`;
        aviso.hidden = false;
        form.dataset.estado = 'error';
        return;
      }
      cargando.hidden = true;
      cuerpo.hidden = false;
    } else {
      agregarIngrediente();
      agregarPaso();
    }
    instantanea = huella();
    form.dataset.estado = 'listo';
  }

  void arrancar();
}
