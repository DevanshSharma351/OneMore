import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { hostedApp } from '../../packages/ui/vite.ts';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Separate entries keep signing code off the public receipt path.
export default defineConfig({
  plugins: [hostedApp()],
  build: {
    sourcemap: false,
    rollupOptions: {
      input: {
        overview: page('./index.html'),
        wallet: page('./wallet/index.html'),
        receipt: page('./receipt/index.html'),
        present: page('./present/index.html'),
        check: page('./check/index.html'),
      },
    },
  },
});
