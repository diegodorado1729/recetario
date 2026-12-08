import { defineConfig } from 'astro/config';
import editor from './integrations/editor.ts';

export default defineConfig({
  site: 'https://diegodorado1729.github.io',
  base: '/recetario',
  trailingSlash: 'always',
  integrations: [editor()],
});
