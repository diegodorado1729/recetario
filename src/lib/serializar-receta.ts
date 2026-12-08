export interface IngredientePlano {
  cantidad?: number;
  unidad?: string;
  item: string;
  grupo?: string;
}

export interface RecetaPlana {
  titulo: string;
  descripcion: string;
  categoria: string;
  tags: string[];
  tiempo_min: number;
  porciones: number;
  dificultad: string;
  fecha_agregada: Date;
  imagen?: string;
  imagen_alt?: string;
  ingredientes: IngredientePlano[];
  pasos: string[];
}

const str = (s: string) => JSON.stringify(s);

function fecha(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

function ingrediente(i: IngredientePlano): string {
  const campos: string[] = [];
  if (i.cantidad !== undefined) campos.push(`cantidad: ${i.cantidad}`);
  if (i.unidad) campos.push(`unidad: ${str(i.unidad)}`);
  campos.push(`item: ${str(i.item)}`);
  if (i.grupo) campos.push(`grupo: ${str(i.grupo)}`);
  return `  - { ${campos.join(', ')} }`;
}

export function serializarReceta(r: RecetaPlana): string {
  const l: string[] = ['---'];
  l.push(`titulo: ${str(r.titulo)}`);
  l.push(`descripcion: ${str(r.descripcion)}`);
  l.push(`categoria: ${r.categoria}`);
  l.push(`tags: [${r.tags.map(str).join(', ')}]`);
  l.push(`tiempo_min: ${r.tiempo_min}`);
  l.push(`porciones: ${r.porciones}`);
  l.push(`dificultad: ${r.dificultad}`);
  l.push(`fecha_agregada: ${fecha(r.fecha_agregada)}`);
  if (r.imagen) l.push(`imagen: ${str(r.imagen)}`);
  if (r.imagen && r.imagen_alt) l.push(`imagen_alt: ${str(r.imagen_alt)}`);
  l.push('ingredientes:');
  l.push(...r.ingredientes.map(ingrediente));
  l.push('pasos:');
  l.push(...r.pasos.map((p) => `  - ${str(p)}`));
  l.push('---', '');
  return l.join('\n');
}
