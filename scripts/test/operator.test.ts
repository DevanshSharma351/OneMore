import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import {
  deploymentFile,
  deploymentTarget,
  publicRecord,
  readPublicRecord,
  records,
} from '../deploy/commands.ts';

test('only a trailing pitch flag selects separate records, keys and recovery files', () => {
  const dev = deploymentTarget(['read', 'dev-isha']);
  const pitch = deploymentTarget(['read', 'dev-isha', '--pitch']);
  assert.equal(dev.records.href, records.href);
  assert.equal(dev.deploymentFile.href, deploymentFile.href);
  assert.equal(dev.privatePrefix, '');
  assert.deepEqual(pitch.positional, dev.positional);
  assert.equal(pitch.records.href, new URL('pitch/', records).href);
  assert.equal(pitch.deploymentFile.href, new URL('pitch/contract.json', records).href);
  assert.equal(pitch.privatePrefix, 'pitch.');
  assert.equal(deploymentTarget([]).pitch, false);
  assert.equal(deploymentTarget(['--pitch']).pitch, true);
  for (const args of [['--prod'], ['--pitch', '--pitch'], ['--pitch', 'read', 'example']])
    assert.throws(() => deploymentTarget(args), /Unknown option/);
});

test('a repeated publication must match exactly and cannot overwrite another manifest', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'onemore-records-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dev = pathToFileURL(join(dir, '84532', 'contract.json'));
  const pitch = pathToFileURL(join(dir, '84532', 'pitch', 'contract.json'));
  publicRecord(dev, { label: 'development' });
  assert.throws(() => readPublicRecord(pitch), /Missing pitch manifest contract.json/);
  publicRecord(pitch, { label: 'pitch' });
  publicRecord(pitch, { label: 'pitch' });
  assert.throws(() => publicRecord(pitch, { label: 'other' }), /differs/);
  assert.deepEqual(readPublicRecord(dev), { label: 'development' });
  assert.deepEqual(readPublicRecord(pitch), { label: 'pitch' });
});
