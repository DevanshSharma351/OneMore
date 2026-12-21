import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Deployment } from '@onemore/shared/protocol';
import {
  factPresentationSchema,
  parseInput,
  preflight,
  receiptSchema,
  serialize,
} from '../round/input.ts';
import { randomId, syntheticAccount, syntheticInput } from '../round/synthetic.ts';

const deployment: Deployment = {
  schemaVersion: 1,
  chainId: 31337,
  contractAddress: syntheticAccount().address,
  deploymentBlock: '1',
  deploymentTx: randomId(),
  runtimeCodeHash: randomId(),
};
const now = 1_800_000_000n;
const data = await syntheticInput(deployment, now, Array.from({ length: 5 }, syntheticAccount));
const raw = serialize(data);

test('the signed presentation fits the private v1 shape and carries exactly one opening', () => {
  const { fact } = JSON.parse(
    readFileSync(new URL('../../packages/shared/examples/v1.json', import.meta.url), 'utf8'),
  );
  const parsed = factPresentationSchema.parse(fact);
  assert.equal(parsed.request.expiresAt, BigInt(fact.request.expiresAt));
  assert.deepEqual(JSON.parse(serialize(parsed)), fact);
  for (const invalid of [
    { ...fact, openings: [fact.opening] },
    { ...fact, opening: [fact.opening, fact.opening] },
    { ...fact, privateEligibility: [1] },
    { ...fact, request: { ...fact.request, audience: 'https://verifier.example/check' } },
    { ...fact, request: { ...fact.request, challenge: '0x01' } },
    { ...fact, request: { ...fact.request, expiresAt: 123 } },
    { ...fact, opening: { ...fact.opening, salt: '0x00' } },
  ])
    assert(!factPresentationSchema.safeParse(invalid).success);
});

test('public receipts distinguish missing records, waitlists and fund zero', () => {
  const { expected } = JSON.parse(
    readFileSync(new URL('../../packages/shared/examples/v1.json', import.meta.url), 'utf8'),
  );
  const sample = expected.waitlisted;
  assert.deepEqual(receiptSchema.parse(sample), sample);
  for (const change of [
    { included: false },
    { rank: 0 },
    { phase: 1 },
    { currentFund: 0 },
    { openingFund: 0 },
    { currentStatus: 3 },
    { reason: 3 },
    { holderSignature: '0x' },
  ])
    assert(!receiptSchema.safeParse({ ...sample, ...change }).success);
  assert(
    receiptSchema.safeParse({ ...sample, currentStatus: 3, currentFund: 0, reason: 3, phase: 3 })
      .success,
  );
});

test('the B-to-A input survives JSON transport and proves each list', async () => {
  const parsed = parseInput(raw);
  assert.deepEqual(parsed, data);
  const plan = await preflight(parsed, deployment, now);
  assert.equal(plan.alternatives.length, 4);
  assert.deepEqual(plan.initial.funds, [0, 1, 2, 255, 3]);
  assert.deepEqual(
    data.registrations.map((r) => r.publicMask),
    [11, 14, 12, 9, 8],
  );
  assert.equal(data.registrations.flatMap((r) => r.openings).length, 11);
  assert(!raw.includes('privateKey'));
  assert(!raw.includes('mnemonic'));
});

test('fail closed on extra fields, invalid signature shape, wrong number types and invalid IDs', () => {
  for (const bad of [
    '{',
    serialize({ ...data, seedPhrase: 'example' }),
    serialize({ ...data, approvalA: '0xab' }),
    serialize({ ...data, policy: { ...data.policy, registrationDeadline: 1800003600 } }),
    serialize({ ...data, privateEligibility: [1, 2, 3, 4, 16] }),
    serialize({ ...data, policy: { ...data.policy, roundId: '0x1234' } }),
  ])
    assert.throws(() => parseInput(bad), /input/i);
});

test('preflight refuses wrong target, wrong sponsor, altered claims and incomplete consent', async () => {
  await assert.rejects(preflight(data, { ...deployment, chainId: 84532 }, now), /deployment/);
  await assert.rejects(preflight(data, deployment, data.policy.registrationDeadline), /deadlines/);
  await assert.rejects(
    preflight({ ...data, approvalB: data.approvalA }, deployment, now),
    /sponsor/,
  );
  const changed = structuredClone(data);
  changed.registrations[0].consent = data.registrations[1].consent;
  await assert.rejects(preflight(changed, deployment, now), /consent/);
  const missing = structuredClone(data);
  missing.registrations[0].openings = [];
  await assert.rejects(preflight(missing, deployment, now), /consent/);
  const altered = structuredClone(data);
  const o = altered.registrations[1].openings[0]!;
  altered.registrations[1].openings = [{ ...o, eligible: !o.eligible }];
  await assert.rejects(preflight(altered, deployment, now), /opening/);
});
