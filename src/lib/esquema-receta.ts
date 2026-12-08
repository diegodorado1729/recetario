import { z } from 'astro/zod';
import { slugTag } from './normalizar';

export const CATEGORIAS = ['entrada', 'principal', 'postre', 'panaderia', 'bebida', 'salsa'] as const;
export const DIFICULTADES = ['facil', 'media', 'dificil'] as const;

const tag = z.string().transform(slugTag).pipe(z.string().min(1, 'Tag vacío'));

const OBLIGATORIO = { error: 'Completá este campo' };
const ENTERO = 'Tiene que ser un número entero';
const POSITIVO = 'Tiene que ser mayor que 0';

const ingrediente = z.object({
  cantidad: z.number().positive('Tiene que ser mayor que 0').optional(),
  unidad: z.string().optional(),
  item: z.string().min(1, 'Falta el ingrediente'),
  grupo: z.string().optional(),
});

export function crearEsquemaReceta<I extends z.ZodType>(imagen: I) {
  return z
    .object({
      titulo: z.string(OBLIGATORIO).min(1, 'Poné un título'),
      descripcion: z.string(OBLIGATORIO).min(1, 'Escribí una descripción'),
      categoria: z.enum(CATEGORIAS, { error: 'Elegí una categoría' }),
      tags: z
        .array(tag)
        .default([])
        .transform((ts) => [...new Set(ts)]),
      ingredientes: z.array(ingrediente).min(1, 'Agregá al menos un ingrediente'),
      pasos: z.array(z.string().min(1, 'El paso está vacío')).min(1, 'Agregá al menos un paso'),
      tiempo_min: z.number(OBLIGATORIO).int(ENTERO).positive(POSITIVO),
      porciones: z.number(OBLIGATORIO).int(ENTERO).positive(POSITIVO),
      dificultad: z.enum(DIFICULTADES, { error: 'Elegí la dificultad' }),
      fecha_agregada: z.coerce.date(),
      imagen,
      imagen_alt: z.string().optional(),
    })
    .refine((r) => !r.imagen || !!r.imagen_alt, {
      message: 'Describí la foto: es obligatorio si hay imagen',
      path: ['imagen_alt'],
    });
}

export function crearEsquemaEditor() {
  z.config(z.locales.es());
  return crearEsquemaReceta(
    z
      .string()
      .regex(/^\.\/[a-z0-9-]+\.jpg$/)
      .optional(),
  );
}
