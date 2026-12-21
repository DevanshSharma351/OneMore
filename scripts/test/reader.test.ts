import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { zeroHash } from 'viem';
import { createReceiptReader, receiptLink, parseReceiptLink } from '@onemore/shared/reader';
import { randomId, syntheticAccount } from '../round/synthetic.ts';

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
