import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { CSP } from '../../packages/ui/vite.ts';
import { deploymentTarget } from '../deploy/commands.ts';

test('one static release serves all routes and keeps wallet code off public pages', async () => {
  const root = resolve('apps/onemore');
  const result = await build({ root, logLevel: 'error', build: { write: false } });
  if (Array.isArray(result) || !('output' in result))
    throw new Error('Expected a single application build.');
  const files = new Map(result.output.map((file) => [file.fileName, file]));
  const asset = (name: string) => {
    const entry = files.get(name);
    assert(entry?.type === 'asset', name);
    return String(entry.source);
  };
  const target = deploymentTarget(process.env.ONEMORE_DEPLOYMENT === 'pitch' ? ['--pitch'] : []);
  const { contractAddress } = JSON.parse(readFileSync(target.deploymentFile, 'utf8'));
  assert(asset('_headers').includes(CSP));
  const notices = asset('THIRD-PARTY.txt');
  for (const name of ['HorizonX Drops License', 'OrbUI', 'beUI', 'Originkit'])
    assert(notices.includes(name));
  // The six entry pages share one router. Follow its static imports separately from
  // each lazy screen so a signing dependency cannot silently enter a public route.
  const routes = {
    '': 'landing',
    'overview/': 'overview',
    'receipt/': 'receipt',
    'check/': 'check',
    'wallet/': 'home',
    'present/': 'present',
  };
  let sharedEntry: string | undefined;
  for (const [route, module] of Object.entries(routes)) {
    const html = asset(route + 'index.html');
    assert(html.includes('name="onemore-contract" content="' + contractAddress + '"'));
    const entry = html.match(/<script[^>]+blocking="render"[^>]+src="\/([^"]+\.js)"/)?.[1];
    assert(entry);
    sharedEntry ??= entry;
    assert.equal(entry, sharedEntry);
    const router = files.get(entry);
    assert(router?.type === 'chunk');
    const screen = router.dynamicImports.find((name) => {
      const file = files.get(name);
      return file?.type === 'chunk' && file.facadeModuleId?.endsWith('/src/' + module + '.ts');
    });
    assert(screen, route + ' must be lazy loaded');
    const graph = new Set([entry, screen]);
    for (const key of graph) {
      const chunk = files.get(key);
      assert(chunk?.type === 'chunk', key);
      for (const name of chunk.imports) graph.add(name);
      if (key !== entry) for (const name of chunk.dynamicImports) graph.add(name);
    }
    const code = Array.from(graph, (key) => {
      const file = files.get(key);
      return file?.type === 'chunk' ? file.code : '';
    }).join('\n');
    assert(code.includes(contractAddress), route);
    assert.doesNotMatch(code, /privateEligibility|onemore-coordinator|\.holders\.json/);
    const signerPage = route === 'wallet/' || route === 'present/';
    assert.equal(code.includes('onemore.student.kits'), signerPage, route);
    assert.equal(code.includes('testHolderKey'), signerPage, route);
  }
});
