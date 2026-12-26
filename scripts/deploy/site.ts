/** Compare a built release to an explicitly selected public deployment. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { CSP } from '../../packages/ui/vite.ts';
import { deploymentSchema } from '../round/input.ts';
import { deploymentTarget, readPublicRecord } from './commands.ts';

const site = new URL(process.argv[2] ?? '');
if (
  site.protocol !== 'https:' ||
  site.username ||
  site.password ||
  site.pathname !== '/' ||
  site.search ||
  site.hash
)
  throw new Error('Pass the hosted HTTPS origin.');
const name = process.env.ONEMORE_DEPLOYMENT || 'development';
if (!['development', 'pitch'].includes(name)) throw new Error('Unknown deployment.');
const target = deploymentTarget(name === 'pitch' ? ['--pitch'] : []);
const deployment = deploymentSchema.parse(readPublicRecord(target.deploymentFile));

const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const dist = resolve('apps/onemore/dist');
const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter(
  (file) => file === 'THIRD-PARTY.txt' || /\.(html|js|css|svg|jpg)$/.test(file),
);
for (const page of [
  'index.html',
  'overview/index.html',
  'check/index.html',
  'wallet/index.html',
  'receipt/index.html',
  'present/index.html',
]) {
  const html = readFileSync(resolve(dist, page), 'utf8');
  if (!html.includes('name="onemore-contract" content="' + deployment.contractAddress + '"'))
    throw new Error('Wrong deployment in ' + page + '. Rebuild with npm run build:app.');
}
const code = files
  .filter((f) => f.endsWith('.js'))
  .map((file) => readFileSync(resolve(dist, file), 'utf8'))
  .join('\n');
for (const required of [deployment.contractAddress, deployment.runtimeCodeHash]) {
  if (!code.includes(required)) throw new Error('Unexpected deployment. Run npm run build:app.');
}
for (const file of files) {
  const url = new URL('/' + file.replaceAll('\\', '/').replace(/index\.html$/, ''), site);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (
    !response.ok ||
    hash(new Uint8Array(await response.arrayBuffer())) !== hash(readFileSync(resolve(dist, file)))
  )
    throw new Error('Different or missing file at ' + url.href);
  if (
    file.endsWith('.html') &&
    (response.headers.get('content-security-policy') !== CSP ||
      response.headers.get('referrer-policy') !== 'no-referrer')
  )
    throw new Error('Check the security headers at ' + url.href);
}
console.log('Verified pages, security headers and assets', site.origin, deployment.contractAddress);
