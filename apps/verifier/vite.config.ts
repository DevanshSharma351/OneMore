import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { hostedApp } from '../../packages/ui/vite.ts';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Two static pages: `/` for receipts and `/check/` for one-fact presentations.
export default defineConfig({
  plugins: [hostedApp('VITE_STUDENT_URL')],
  build: {
    sourcemap: false,
    rollupOptions: { input: { main: page('./index.html'), check: page('./check/index.html') } },
  },
});
