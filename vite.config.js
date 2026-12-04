import { defineConfig } from 'vite';

// These two headers isolate the page. The study model needs that to use more than one processor thread.
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  server: {
    // Listen on the network so a phone can reach the dev server.
    host: true,
    // Allow the Cloudflare quick tunnel used for phone tests (gives HTTPS).
    allowedHosts: ['.trycloudflare.com'],
    headers,
  },
  preview: { headers },
  worker: { format: 'es' },
});
