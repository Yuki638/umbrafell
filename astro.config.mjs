import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://yuki638.github.io',
  base: '/umbrafell/',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'auto' },
  devToolbar: { enabled: false },
});
