import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://yukiworks.live',
  base: '/umbrafell/',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'auto' },
  devToolbar: { enabled: false },
});
