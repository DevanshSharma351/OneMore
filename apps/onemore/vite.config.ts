import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { hostedApp } from '../../packages/ui/vite.ts';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Direct links share one router. Only signing screens import the wallet.
export default defineConfig({
  plugins: [
    hostedApp(),
    {
      name: 'onemore-notices',
      generateBundle() {
        const source = ['README.md', 'LICENSE', 'OrbUI-LICENSE', 'beUI-LICENSE']
          .map((file) => readFileSync(page('./src/third-party/' + file), 'utf8'))
          .join('\n');
        this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY.txt', source });
      },
    },
  ],
  build: {
    sourcemap: false,
    rollupOptions: {
      input: {
        landing: page('./index.html'),
        overview: page('./overview/index.html'),
        wallet: page('./wallet/index.html'),
        receipt: page('./receipt/index.html'),
        present: page('./present/index.html'),
        check: page('./check/index.html'),
      },
    },
  },
});
