import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // Listen on the network so a phone can reach the dev server.
    host: true,
    // Allow the Cloudflare quick tunnel used for phone tests (gives HTTPS).
    allowedHosts: ['.trycloudflare.com'],
  },
});
