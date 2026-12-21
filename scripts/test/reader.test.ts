import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { zeroHash } from 'viem';
import { createReceiptReader, receiptLink, parseReceiptLink } from '@onemore/shared/reader';
import { sameDeployment } from '../deploy/network.ts';
import { deploymentSchema, manifestSchema } from '../round/input.ts';
import { randomId, syntheticAccount } from '../round/synthetic.ts';

test('the shared public deployment and both distinct development samples agree', () => {
  const contract = new URL(import.meta.resolve('@onemore/shared/base-sepolia.json'));
  const pinned = deploymentSchema.parse(JSON.parse(readFileSync(contract, 'utf8')));
  assert.equal(pinned.chainId, 84532);
  const samples = ['dev-isha', 'dev-zoya'].map((name) =>
    manifestSchema.parse(JSON.parse(readFileSync(new URL(name + '.json', contract), 'utf8'))),
  );
  assert(samples.every((sample) => sameDeployment(pinned, sample)));
  for (const key of ['roundId', 'sampleApplicationId', 'openingTx'] as const)
    assert.equal(new Set(samples.map((sample) => sample[key])).size, 2);
});

const ref = { roundId: randomId(), applicationId: randomId() };
test('receipt links contain only opaque IDs and the verifier path', () => {
  const url = receiptLink(new URL('https://verify.example/check?name=example#private'), ref);
  assert.deepEqual(parseReceiptLink(url), ref);
  assert.equal(
    url.href,
    'https://verify.example/check?roundId=' + ref.roundId + '&applicationId=' + ref.applicationId,
  );
  for (const suffix of [
    '&rpc=https://example.org',
    '&roundId=' + randomId(),
    '#secret',
    '&wallet=secret',
  ]) {
    assert.throws(() => parseReceiptLink(new URL(url.href + suffix)));
  }
  assert.throws(() =>
    parseReceiptLink(new URL('https://verify.example/check?roundId=1&applicationId=2')),
  );
  assert.throws(() => receiptLink(url, { ...ref, roundId: zeroHash }));
  assert.throws(() => receiptLink(new URL('https://user@verify.example/'), ref));
  assert.throws(() => receiptLink(new URL('file:///local'), ref));
  const path = new URL('https://verify.example//check/receipt?name=user#private');
  assert.equal(receiptLink(path, ref).origin, path.origin);
  assert.equal(receiptLink(path, ref).pathname, path.pathname);
});

test('the production reader rejects local manifests and insecure public RPCs', () => {
  const d = {
    schemaVersion: 1,
    chainId: 31337,
    contractAddress: syntheticAccount().address,
    deploymentBlock: '1',
    deploymentTx: randomId(),
    runtimeCodeHash: randomId(),
  } as const;
  assert.throws(() => createReceiptReader(d, 'http://127.0.0.1:8545'));
  assert.throws(() => createReceiptReader({ ...d, chainId: 84532 }, 'http://example.org'));
  assert.throws(() =>
    createReceiptReader({ ...d, chainId: 84532 }, 'https://example.org', { local: true }),
  );
});
