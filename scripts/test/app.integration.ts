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
  for (const route of ['', 'receipt/', 'check/', 'wallet/', 'present/']) {
    const html = asset(route + 'index.html');
    assert(html.includes('name="onemore-contract" content="' + contractAddress + '"'));
    const entry = html.match(/<script[^>]+blocking="render"[^>]+src="\/([^"]+\.js)"/)?.[1];
    assert(entry);
    const graph = new Set([entry]);
    for (const key of graph) {
      const chunk = files.get(key);
      assert(chunk?.type === 'chunk', key);
      for (const name of [...chunk.imports, ...chunk.dynamicImports]) graph.add(name);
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
