import { normalizarTexto } from '../lib/normalizar';

interface Estado {
  q: string;
  cat: string;
  tags: string[];
}

function leerURL(): Estado {
  const p = new URLSearchParams(location.search);
  return { q: p.get('q') ?? '', cat: p.get('cat') ?? '', tags: p.getAll('tag') };
}

function escribirURL(e: Estado) {
  const p = new URLSearchParams();
  if (e.q) p.set('q', e.q);
  if (e.cat) p.set('cat', e.cat);
  for (const t of e.tags) p.append('tag', t);
  const qs = p.toString();
  history.replaceState(null, '', qs ? `${location.pathname}?${qs}` : location.pathname);
}

export function iniciarFiltros() {
  const form = document.querySelector<HTMLFormElement>('#filtros');
  const input = document.querySelector<HTMLInputElement>('#q');
  const filas = [...document.querySelectorAll<HTMLLIElement>('[data-receta]')];
  const contador = document.querySelector<HTMLElement>('#contador');
  const vacio = document.querySelector<HTMLElement>('#vacio');
  const limpiar = document.querySelector<HTMLButtonElement>('#limpiar');
  if (!form || !input || !contador || !vacio || !limpiar) return;

  const datos = filas.map((el) => ({
    el,
    cat: el.dataset.categoria ?? '',
    tags: new Set((el.dataset.tags ?? '').split('|').filter(Boolean)),
    texto: el.dataset.texto ?? '',
  }));

  const leerForm = (): Estado => ({
    q: input.value.trim(),
    cat: form.querySelector<HTMLInputElement>('input[name="cat"]:checked')?.value ?? '',
    tags: [...form.querySelectorAll<HTMLInputElement>('input[name="tag"]:checked')].map((i) => i.value),
  });

  const aplicar = (e: Estado) => {
    const terminos = normalizarTexto(e.q).split(' ').filter(Boolean);
    let visibles = 0;
    for (const d of datos) {
      const ok =
        (!e.cat || d.cat === e.cat) &&
        e.tags.every((t) => d.tags.has(t)) &&
        terminos.every((t) => d.texto.includes(t));
      d.el.hidden = !ok;
      if (ok) visibles++;
    }
    contador.textContent = `${visibles} ${visibles === 1 ? 'receta' : 'recetas'}`;
    vacio.hidden = visibles > 0;
    limpiar.hidden = !(e.q || e.cat || e.tags.length);
  };

  const actualizar = () => {
    const e = leerForm();
    aplicar(e);
    escribirURL(e);
  };

  const inicial = leerURL();
  input.value = inicial.q;
  const radio = form.querySelector<HTMLInputElement>(`input[name="cat"][value="${CSS.escape(inicial.cat)}"]`);
  if (radio && !radio.disabled) radio.checked = true;
  for (const cb of form.querySelectorAll<HTMLInputElement>('input[name="tag"]')) {
    cb.checked = inicial.tags.includes(cb.value);
  }
  aplicar(leerForm());

  let timer: number | undefined;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(actualizar, 120);
  });
  form.addEventListener('change', actualizar);
  form.addEventListener('submit', (ev) => ev.preventDefault());
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') ev.preventDefault();
  });
  limpiar.addEventListener('click', () => {
    form.reset();
    input.value = '';
    actualizar();
    input.focus();
  });
}
