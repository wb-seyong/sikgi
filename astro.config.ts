import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://dddiwbsy.com',
  base: '/sikgi/',
  trailingSlash: 'always',
  vite: { build: { assetsInlineLimit: 0 } },
});
