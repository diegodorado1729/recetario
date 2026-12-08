import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { crearEsquemaReceta } from './lib/esquema-receta';

export { CATEGORIAS, DIFICULTADES } from './lib/esquema-receta';

const recetas = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/recetas' }),
  schema: ({ image }) => crearEsquemaReceta(image().optional()),
});

export const collections = { recetas };
