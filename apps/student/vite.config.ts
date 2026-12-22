import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { hostedApp } from '../../packages/ui/vite.ts';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Two static pages: `/` for the credential and receipt, `/present/` to answer a verifier.
export default defineConfig({
  plugins: [hostedApp('VITE_VERIFIER_URL')],
  build: {
    sourcemap: false,
    rollupOptions: { input: { main: page('./index.html'), present: page('./present/index.html') } },
  },
});
