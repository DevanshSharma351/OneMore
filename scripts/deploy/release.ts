/** Static assets only. No wallet, chain transaction or Cloudflare token is needed in GitHub. */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'https://onemore.sharmadevansh7860.workers.dev';
const address = '0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B';
const dist = 'apps/onemore/dist';
const mode = process.argv[2];
const env = { ...process.env, ONEMORE_ORIGIN: origin, ONEMORE_DEPLOYMENT: 'development' };
function run(command: string, ...args: string[]) {
  execFileSync(command, args, { env, stdio: 'inherit' });
}

if (mode === 'build') run('npm', 'run', 'build:app');
else if (mode !== 'verify' && mode !== 'publish')
  throw new Error('Expected build, verify or publish.');

// Fail before Wrangler sees any unreviewed file types or paths.
const expected = new Set([
  '_headers',
  'THIRD-PARTY.txt',
  'share.jpg',
  'mark.svg',
  'receipt.svg',
  'wallet.svg',
  'shield.svg',
  ...['', 'overview/', 'wallet/', 'check/', 'present/', 'receipt/'].map(
    (path) => path + 'index.html',
  ),
]);
for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  const path = file.parentPath + '/' + file.name;
  const name = path.slice(dist.length + 1);
  if (file.isDirectory()) continue;
  if (!file.isFile() || !(expected.delete(name) || /^assets\/[\w.-]+\.(js|css)$/.test(name)))
    throw new Error('Unexpected release file ' + name);
  if (name.endsWith('.html')) {
    const html = readFileSync(path, 'utf8');
    if (
      !html.includes('name="onemore-contract" content="' + address + '"') ||
      !html.includes('property="og:image" content="' + origin + '/share.jpg"')
    )
      throw new Error('Wrong contract or public origin in ' + name);
  }
}
if (expected.size) throw new Error('Missing release files ' + [...expected].join(', '));

if (mode === 'publish') {
  if (process.env.WORKERS_CI !== '1' || process.env.WORKERS_CI_BRANCH !== 'main')
    throw new Error('Production publishing requires the Cloudflare main branch build.');
  run('wrangler', 'deploy');
}
if (mode !== 'build') {
  // GitHub can finish tests before Workers Builds switches traffic. Never redeploy on a retry.
  for (let attempt = 1; ; attempt++) {
    try {
      run(process.execPath, 'scripts/deploy/site.ts', origin);
      break;
    } catch (error) {
      if (attempt >= (mode === 'publish' ? 5 : 12)) throw error;
      await delay(15000);
    }
  }
}
