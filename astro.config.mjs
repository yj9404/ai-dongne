import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://ai-dongne.0jin.app',
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [sitemap()],
});
