import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { encodeFunctionData, hashTypedData, verifyTypedData, type Hex } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import {
  answerCommitment,
  credentialMessage,
  domain,
  FUND_RULES_HASH,
  policyMessage,
  presentationMessage,
  priorityHash,
  publicationMessage,
  type Domain,
  type FactPresentation,
  type Policy,
  type Registration,
} from '@onemore/shared/protocol';

const bytes = readFileSync(
  new URL('../../packages/shared/examples/v1.json', import.meta.url),
  'utf8',
);
const example: {
  domain: Domain;
  idsByRank: Parameters<typeof priorityHash>[0];
  policy: Policy;
  approvalA: Hex;
  approvalB: Hex;
  registration: Registration;
  fact: FactPresentation;
  expected: Record<
    | 'policyHash'
    | 'issuer'
    | 'credentialDigest'
    | 'consentDigest'
    | 'presentationDigest'
    | 'answerCommitment',
    Hex
  >;
} = JSON.parse(bytes, (key, value) =>
  ['registrationDeadline', 'withdrawalDeadline', 'expiresAt'].includes(key) ? BigInt(value) : value,
);
const { domain: d, policy: p, registration: r, expected, fact } = example;

test('v1 sponsors approve the same domain, priority, rules and deadlines', async () => {
  assert.deepEqual(d, domain(31337, d.verifyingContract));
  assert.equal(priorityHash(example.idsByRank), p.priorityHash);
  assert.equal(p.fundRulesHash, FUND_RULES_HASH);
  const message = policyMessage(d, p);
  assert.equal(hashTypedData(message), expected.policyHash);
  assert.equal(r.credential.policyHash, expected.policyHash);
  assert.equal(p.issuer, expected.issuer);
  assert(await verifyTypedData({ ...message, signature: example.approvalA, address: p.sponsorA }));
  assert(await verifyTypedData({ ...message, signature: example.approvalB, address: p.sponsorB }));
});

test('v1 rank four credential and the exact public opening set encode against the ABI', async () => {
  assert.equal(r.credential.applicationId, example.idsByRank[3]);
  const message = credentialMessage(d, r.credential);
  const digest = hashTypedData(message);
  assert.equal(digest, expected.credentialDigest);
  assert(await verifyTypedData({ ...message, signature: r.issuerSignature, address: p.issuer }));
  const consent = publicationMessage(d, digest, r.publicMask);
  assert.equal(hashTypedData(consent), expected.consentDigest);
  assert(await verifyTypedData({ ...consent, signature: r.consent, address: r.credential.holder }));
  let mask = 0;
  for (const opening of r.openings) {
    assert.equal(answerCommitment(r.credential, opening), r.credential.commitments[opening.fund]);
    mask |= 1 << opening.fund;
  }
  assert.equal(mask, r.publicMask);
  assert.equal(mask, 9);
  encodeFunctionData({
    abi: oneMoreAbi,
    functionName: 'register',
    args: [r.credential, r.issuerSignature, r.publicMask, r.consent, r.openings],
  });
});

test('a one-fact presentation is distinct from publication consent', async () => {
  assert.deepEqual(fact.credential, r.credential);
  assert.equal(fact.issuerSignature, r.issuerSignature);
  assert.equal(answerCommitment(fact.credential, fact.opening), expected.answerCommitment);
  assert.equal(fact.credential.commitments[fact.opening.fund], expected.answerCommitment);
  const message = presentationMessage(
    d,
    expected.credentialDigest,
    fact.opening.fund,
    fact.request,
  );
  assert.equal(hashTypedData(message), expected.presentationDigest);
  const signed = { signature: fact.holderSignature, address: fact.credential.holder };
  assert(await verifyTypedData({ ...message, ...signed }));
  assert.equal(await verifyTypedData({ ...message, ...signed, signature: r.consent }), false);
  assert.equal(
    await verifyTypedData({
      ...message,
      ...signed,
      message: { ...message.message, audience: 'https://another.example' },
    }),
    false,
  );
  assert.notEqual(
    answerCommitment(fact.credential, { ...fact.opening, eligible: false }),
    expected.answerCommitment,
  );
  assert.notEqual(
    hashTypedData(credentialMessage(domain(84532, d.verifyingContract), r.credential)),
    expected.credentialDigest,
  );
});

test('extra JSON properties cannot replace the selected fund, digest or application', () => {
  const request = { ...fact.request, credentialDigest: p.roundId, fund: 3 };
  const presentation = presentationMessage(
    d,
    expected.credentialDigest,
    fact.opening.fund,
    request,
  );
  assert.equal(hashTypedData(presentation), expected.presentationDigest);
  const opening = { ...fact.opening, applicationId: example.idsByRank[0], roundId: p.priorityHash };
  assert.equal(answerCommitment(fact.credential, opening), expected.answerCommitment);
});
