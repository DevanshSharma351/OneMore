import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { zeroHash } from 'viem';
import {
  createReceiptReader,
  verifyList,
  eventWindow,
  logRanges,
  receiptLink,
  parseReceiptLink,
} from '@onemore/shared/reader';
import { sameDeployment } from '../deploy/network.ts';
import { deploymentSchema, manifestSchema } from '../round/input.ts';
import { randomId, syntheticAccount } from '../round/synthetic.ts';

test('history scans cover the requested blocks once, within the public RPC limit', () => {
  assert.deepEqual(
    [...logRanges(20n, 420n)],
    [
      { fromBlock: 221n, toBlock: 420n },
      { fromBlock: 21n, toBlock: 220n },
      { fromBlock: 20n, toBlock: 20n },
    ],
  );
  assert.deepEqual([...logRanges(0n, 199n)], [{ fromBlock: 0n, toBlock: 199n }]);
  assert.throws(() => [...logRanges(10n, 9n)]);
  assert.throws(() => [...logRanges(-1n, 0n)]);
});

test('a known state transition can be found across millions of blocks without a linear scan', async () => {
  const first = 74_541_560n,
    last = first + 8_000_000n;
  for (const trigger of [
    first,
    first + 1n,
    first + 199n,
    first + 200n,
    last / 2n + first / 2n,
    last,
  ]) {
    let reads = 0;
    const range = await eventWindow(first, last, async (height) => {
      ++reads;
      return height >= trigger;
    });
    assert(range.fromBlock <= trigger && trigger <= range.toBlock);
    assert(range.toBlock - range.fromBlock < 200n);
    assert(reads <= 16);
  }
  await assert.rejects(
    eventWindow(first, last, async () => {
      throw new Error('RPC down');
    }),
    /RPC down/,
  );
});

test('the shared public deployment and both distinct development samples agree', () => {
  for (const schema of [
    'deployment',
    'fact-presentation',
    'receipt',
    'round-input',
    'round-manifest',
  ]) {
    const path = new URL(import.meta.resolve('@onemore/shared/schema/' + schema + '.schema.json'));
    assert.equal(
      JSON.parse(readFileSync(path, 'utf8')).$schema,
      'https://json-schema.org/draft/2020-12/schema',
    );
  }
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

test('decision explanations require supported awards and a real shortage even for unknown answers', () => {
  const list = { funds: [0, 1, 2, 255, 3], shortages: [0, 0, 0, 15, 0] } as const;
  const masks = [
    [3, 8],
    [6, 8],
    [4, 8],
    [1, 8],
    [8, 0],
  ] as const;
  assert.deepEqual(verifyList(list, masks, 0, list)[3]?.excluded, ['First-year']);
  assert.throws(
    () =>
      verifyList(
        list,
        masks.map(([yes]) => [yes, 0]),
        0,
        list,
      ),
    /Insufficient/,
  );
  assert.throws(() => verifyList({ ...list, funds: [0, 0, 2, 255, 3] }, masks, 0, list), /award/);
  assert.throws(
    () => verifyList({ ...list, shortages: [0, 0, 0, 31, 0] }, masks, 0, list),
    /group/,
  );
  assert.throws(() => verifyList(list, masks, 3, list), /departure/);
});
