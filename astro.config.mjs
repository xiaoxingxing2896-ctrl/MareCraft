import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false,
  devToolbar: { enabled: false },
  vite: {
    build: {
      // Keep small page scripts as external files so the strict script-src 'self' CSP holds.
      assetsInlineLimit: 0,
    },
  },
});
