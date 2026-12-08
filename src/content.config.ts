import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { slugTag } from './lib/normalizar';

export const CATEGORIAS = ['entrada', 'principal', 'postre', 'panaderia', 'bebida', 'salsa'] as const;
export const DIFICULTADES = ['facil', 'media', 'dificil'] as const;

const tag = z.string().transform(slugTag).pipe(z.string().min(1));

const ingrediente = z.object({
  cantidad: z.number().positive().optional(),
  unidad: z.string().optional(),
  item: z.string().min(1),
  grupo: z.string().optional(),
});

const recetas = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/recetas' }),
  schema: ({ image }) =>
    z
      .object({
        titulo: z.string(),
        descripcion: z.string(),
        categoria: z.enum(CATEGORIAS),
        tags: z
          .array(tag)
          .default([])
          .transform((ts) => [...new Set(ts)]),
        ingredientes: z.array(ingrediente).min(1),
        tiempo_min: z.number().int().positive(),
        porciones: z.number().int().positive(),
        dificultad: z.enum(DIFICULTADES),
        fecha_agregada: z.coerce.date(),
        imagen: image().optional(),
        imagen_alt: z.string().optional(),
      })
      .refine((r) => !r.imagen || !!r.imagen_alt, {
        message: 'imagen requiere imagen_alt',
        path: ['imagen_alt'],
      }),
});

export const collections = { recetas };
