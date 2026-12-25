/** Build the two static sites together or compare a built release with its public hosts.
 * No upload or Cloudflare credentials needed. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { CSP } from '../../packages/ui/vite.ts';
import { deploymentSchema } from '../round/input.ts';
import { deploymentTarget, readPublicRecord } from './commands.ts';

const action = process.argv[2];
if (!['build', 'verify'].includes(action ?? '')) throw new Error('Use build or verify.');
const name = process.env.ONEMORE_DEPLOYMENT || 'development';
if (!['development', 'pitch'].includes(name)) throw new Error('Unknown deployment.');
const target = deploymentTarget(name === 'pitch' ? ['--pitch'] : []);
const deployment = deploymentSchema.parse(readPublicRecord(target.deploymentFile));
const sites = {
  verifier: process.env.VITE_VERIFIER_URL ?? 'https://onemore-verify-aryan.aruu13579.workers.dev',
  student: process.env.VITE_STUDENT_URL ?? 'https://onemore-student-aryan.aruu13579.workers.dev',
};
for (const site of Object.values(sites)) {
  const url = new URL(site);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('Use bare HTTPS site origins.');
}
if (new URL(sites.verifier).origin === new URL(sites.student).origin)
  throw new Error('Use two different origins.');
process.env.VITE_VERIFIER_URL = sites.verifier;
process.env.VITE_STUDENT_URL = sites.student;
const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
let failed = false;
for (const [app, origin] of Object.entries(sites)) {
  const root = resolve('apps', app);
  if (action === 'build') await build({ root });
  const dist = resolve(root, 'dist');
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.js'),
  );
  const code = files.map((file) => readFileSync(resolve(dist, file), 'utf8')).join('\n');
  const peer = app === 'student' ? sites.verifier : sites.student;
  for (const required of [deployment.contractAddress, deployment.runtimeCodeHash, peer]) {
    if (!code.includes(required))
      throw new Error(app + ' has the wrong build. Run npm run build:sites.');
  }
  if (code.includes('privateEligibility') || (app === 'verifier' && code.includes('testHolderKey')))
    throw new Error('Unexpected private input code in ' + app);
  console.log(app, origin, name, deployment.contractAddress);
  if (action !== 'verify') continue;
  try {
    const paths = [
      'index.html',
      app === 'student' ? 'present/index.html' : 'check/index.html',
      ...readdirSync(resolve(dist, 'assets')).map((file) => 'assets/' + file),
    ];
    for (const file of paths) {
      const url = new URL('/' + file.replace(/index\.html$/, ''), origin);
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
      if (
        !response.ok ||
        hash(new Uint8Array(await response.arrayBuffer())) !==
          hash(readFileSync(resolve(dist, file)))
      )
        throw new Error('Different or missing file at ' + url.href);
      if (
        file.endsWith('.html') &&
        (response.headers.get('content-security-policy') !== CSP ||
          response.headers.get('referrer-policy') !== 'no-referrer')
      )
        throw new Error('Check the security headers at ' + url.href);
    }
    console.log('Both pages, security headers and assets match this build.');
  } catch (error) {
    failed = true;
    console.error(app, error instanceof Error ? error.message : 'Unable to verify host.');
  }
}
if (failed) process.exitCode = 1;
