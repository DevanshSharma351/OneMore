/** Build-time guard rails for B's two static sites. Used only by vite.config.ts. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv, type Plugin } from 'vite';
import { deploymentSchema } from '../../scripts/round/input.ts';
import { PUBLIC_RPCS } from './src/rpc.ts';

const RECORDS = new URL('../shared/deployments/84532/', import.meta.url);
const CONTRACT_IMPORT = '@onemore/shared/base-sepolia.json';

/** ONEMORE_DEPLOYMENT=pitch pins A's separate pitch contract. Unset means development. */
function pinnedContract(): { file: string; address: string; name: string } {
  const name = process.env.ONEMORE_DEPLOYMENT || 'development';
  if (name !== 'development' && name !== 'pitch')
    throw new Error('ONEMORE_DEPLOYMENT must be "development" or "pitch".');
  const file = fileURLToPath(
    new URL(name === 'pitch' ? 'pitch/contract.json' : 'contract.json', RECORDS),
  );
  const record = deploymentSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  if (record.chainId !== 84532) throw new Error('Expected a Base Sepolia deployment.');
  return { file, address: record.contractAddress, name };
}

/** Strict CSP: our own scripts and styles only, and reads from the listed public RPCs. */
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  'connect-src ' + PUBLIC_RPCS.join(' '),
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** `_headers` is read by both Netlify and Cloudflare Pages. */
const HEADERS = `/*
  Content-Security-Policy: ${CSP}
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

function headerMap(): Record<string, string> {
  const block = HEADERS.split('\n\n')[0]!.split('\n').slice(1);
  return Object.fromEntries(
    block.map(
      (line) =>
        line
          .trim()
          .split(/: (.*)/s)
          .slice(0, 2) as [string, string],
    ),
  );
}

/**
 * @param peerVar the env var naming the other app's public URL (e.g. VITE_STUDENT_URL).
 * A production build fails unless it is an https origin, so no deployed page links to localhost.
 * `vite build --mode rehearsal` skips that check for a localhost rehearsal build.
 */
export function hostedApp(peerVar: 'VITE_STUDENT_URL' | 'VITE_VERIFIER_URL'): Plugin {
  const contract = pinnedContract();
  return {
    name: 'onemore-hosted-app',
    enforce: 'pre',
    resolveId(id) {
      return id === CONTRACT_IMPORT ? contract.file : null;
    },
    configResolved(config) {
      config.logger.info(`Contract: ${contract.address} (${contract.name})`);
    },
    config(_, { command, mode }) {
      // `vite preview` sends the same headers the static host will, so the CSP is tested locally.
      const preview = { preview: { headers: headerMap() } };
      if (command !== 'build' || mode === 'rehearsal') return preview;
      const env = loadEnv(mode, process.cwd(), 'VITE_');
      const value = env[peerVar];
      let url: URL;
      try {
        url = new URL(value ?? '');
      } catch {
        throw new Error(`${peerVar} must be set to the other app's https URL for a hosted build.`);
      }
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash ||
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      )
        throw new Error(`${peerVar} must be a bare https origin such as https://name.netlify.app/`);
      return preview;
    },
    generateBundle(_, bundle) {
      for (const [file, chunk] of Object.entries(bundle)) {
        if (!file.endsWith('.html') || chunk.type !== 'asset') continue;
        const html = String(chunk.source);
        if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html) || /\sstyle=/i.test(html))
          this.error(`${file} has an inline script or style, which the CSP would block.`);
      }
      this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS });
    },
  };
}
