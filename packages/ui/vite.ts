/** Build-time guard rails for OneMore. Used only by vite.config.ts. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Plugin } from 'vite';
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

/** Link previews need a full image address. Set ONEMORE_ORIGIN to the hosted https origin. */
function shareTags(title: string) {
  const property = (name: string, content: string) => ({
    tag: 'meta',
    attrs: { property: name, content },
    injectTo: 'head' as const,
  });
  const tags = [
    property('og:type', 'website'),
    property('og:site_name', 'OneMore'),
    property('og:title', title),
    property(
      'og:description',
      'Prove one eligibility answer and check a tuition waiver decision. Testnet demo.',
    ),
  ];
  const origin = process.env.ONEMORE_ORIGIN;
  if (!origin) return tags;
  const url = new URL(origin);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('ONEMORE_ORIGIN must be a bare https origin.');
  return [
    ...tags,
    property('og:image', new URL('/share.jpg', url).href),
    property('og:image:width', '1200'),
    property('og:image:height', '630'),
  ];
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

export function headerMap(): Record<string, string> {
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

export function hostedApp(): Plugin {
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
    config() {
      return {
        preview: { headers: headerMap() },
        server: {
          fs: {
            deny: [
              '.env',
              '.env.*',
              '*.{crt,pem,key,keystore}',
              '**/.git/**',
              '**/.local/**',
              '**/*.holders.json',
              '**/*.round.json',
              '**/*.kits/**',
            ],
          },
        },
      };
    },
    transformIndexHtml(html) {
      // Vite rewrites module tags on build. Wait for shell.ts to mount the shared
      // bar before the browser captures the incoming document's first frame.
      return {
        html: html.replace(
          /<script type="module"(?=[^>]+src="\/(?:assets|src)\/)/g,
          '<script type="module" blocking="render"',
        ),
        tags: [
          {
            tag: 'meta',
            attrs: { name: 'onemore-contract', content: contract.address },
            injectTo: 'head',
          },
          ...shareTags(/<title>([^<]*)/.exec(html)?.[1] ?? 'OneMore'),
        ],
      };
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
