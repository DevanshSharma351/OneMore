import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hashTypedData, verifyTypedData, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  answerCommitment,
  domain,
  publicationMessage,
  type Domain,
  type FactPresentation,
  type Registration,
} from '@onemore/shared/protocol';
import {
  createRequest,
  credentialDigest,
  issueCredential,
  presentFact,
  publicRegistration,
  randomBytes32,
  verifyFact,
  type TrustAnchor,
  type VerifyOptions,
} from '@onemore/credentials';
import {
  decodePresentation,
  decodeRequest,
  encodePresentation,
  encodeRequest,
  parseBundle,
  toJson,
} from '@onemore/credentials/codec';

// Offline vector from A. Test-only: never import it into an app.
const example: {
  asOf: bigint;
  domain: Domain;
  registration: Registration;
  fact: FactPresentation;
  policy: { roundId: Hex; issuer: Hex };
  expected: { policyHash: Hex; credentialDigest: Hex };
} = JSON.parse(
  readFileSync(new URL('../../shared/examples/v1.json', import.meta.url), 'utf8'),
  (key, value) =>
    ['asOf', 'registrationDeadline', 'withdrawalDeadline', 'expiresAt'].includes(key)
      ? BigInt(value)
      : value,
);
const { fact } = example;
const trust: TrustAnchor = {
  domain: example.domain,
  roundId: example.policy.roundId,
  issuer: example.policy.issuer,
  policyHash: example.expected.policyHash,
};
const options = (over: Partial<VerifyOptions> = {}): VerifyOptions => ({
  trust,
  request: fact.request,
  now: example.asOf,
  isUsed: () => false,
  ...over,
});

test('the shared Kabir presentation verifies and opens only General = yes', async () => {
  const result = await verifyFact(fact, options({ expectedFund: 0 }));
  assert(result.ok);
  assert.equal(result.fund, 0);
  assert.equal(result.eligible, true);
  assert.equal(result.rank, 4);
  assert.equal(result.credentialDigest, example.expected.credentialDigest);
});

test('every tampering or replay is rejected with a specific reason', async () => {
  const other = privateKeyToAccount(generatePrivateKey()).address;
  const cases: [string, FactPresentation, Partial<VerifyOptions>][] = [
    ['commitment-mismatch', { ...fact, opening: { ...fact.opening, eligible: false } }, {}],
    ['commitment-mismatch', { ...fact, opening: { ...fact.opening, salt: randomBytes32() } }, {}],
    ['bad-issuer-signature', fact, { trust: { ...trust, issuer: other } }],
    ['wrong-round', fact, { trust: { ...trust, roundId: randomBytes32() } }],
    ['wrong-policy', fact, { trust: { ...trust, policyHash: randomBytes32() } }],
    [
      'bad-issuer-signature',
      fact,
      { trust: { ...trust, domain: domain(84532, example.domain.verifyingContract) } },
    ],
    ['credential-expired', fact, { now: fact.credential.expiresAt }],
    ['request-expired', fact, { now: fact.request.expiresAt }],
    ['wrong-request', fact, { request: { ...fact.request, audience: 'https://another.example' } }],
    ['wrong-request', fact, { request: { ...fact.request, challenge: randomBytes32() } }],
    ['challenge-used', fact, { isUsed: () => true }],
    ['wrong-application', fact, { expectedApplicationId: randomBytes32() }],
    ['wrong-fund', fact, { expectedFund: 3 }],
    ['bad-holder-signature', { ...fact, holderSignature: example.registration.consent }, {}],
    ['bad-issuer-signature', { ...fact, credential: { ...fact.credential, holder: other } }, {}],
  ];
  for (const [reason, presentation, over] of cases) {
    assert.deepEqual(await verifyFact(presentation, options(over)), { ok: false, reason }, reason);
  }
});

test('opening a different fund with the right salt still needs a matching commitment', async () => {
  // Kabir's published First-year opening must not pass as a General answer.
  const fy = example.registration.openings.find((o) => o.fund === 3)!;
  const swapped = { ...fact, opening: { ...fy, fund: 0 } };
  assert.deepEqual(await verifyFact(swapped, options()), {
    ok: false,
    reason: 'commitment-mismatch',
  });
});

test('issue, publish, present and verify end to end on a fresh Base Sepolia domain', async () => {
  const issuer = privateKeyToAccount(generatePrivateKey());
  const holder = privateKeyToAccount(generatePrivateKey());
  const d = domain(84532, '0xCd83794f9d4B8a9Df746ad8dD68e240D7F6B6E7B');
  const roundId = randomBytes32(),
    policyHash = randomBytes32(),
    applicationId = randomBytes32();
  const now = 1_900_000_000n;
  const bundle = await issueCredential(issuer, {
    domain: d,
    roundId,
    policyHash,
    applicationId,
    holder: holder.address,
    rank: 4,
    expiresAt: now + 86_400n,
    eligibility: 0b0001,
  });
  const salts = new Set(bundle.openings.map((o) => o.salt));
  assert.equal(salts.size, 4);
  bundle.openings.forEach((o, i) => {
    assert.equal(o.fund, i);
    assert.equal(o.eligible, i === 0);
    assert.equal(answerCommitment(bundle.credential, o), bundle.credential.commitments[i]);
  });

  // Publish General yes and First-year no, as in the shared roster.
  const registration = await publicRegistration(bundle, holder, 0b1001);
  assert.deepEqual(
    registration.openings.map((o) => o.fund),
    [0, 3],
  );
  const digest = credentialDigest(d, bundle.credential);
  assert(
    await verifyTypedData({
      ...publicationMessage(d, digest, 0b1001),
      signature: registration.consent,
      address: holder.address,
    }),
  );

  // A verifier asks about Engineering; the holder can answer only for that challenge.
  const request = createRequest('https://verifier.example/check?x=1', now);
  assert.equal(request.audience, 'https://verifier.example');
  const presentation = await presentFact(bundle, holder, 1, request);
  const anchor = { domain: d, roundId, issuer: issuer.address, policyHash };
  const used = new Set<Hex>();
  const verify = () =>
    verifyFact(decodePresentation(encodePresentation(presentation)), {
      trust: anchor,
      request,
      now: now + 10n,
      expectedFund: 1,
      isUsed: (c) => used.has(c),
    });
  const result = await verify();
  assert(result.ok);
  assert.equal(result.eligible, false);
  used.add(request.challenge);
  assert.deepEqual(await verify(), { ok: false, reason: 'challenge-used' });

  // Someone else cannot present or consent for this holder.
  const stranger = privateKeyToAccount(generatePrivateKey());
  await assert.rejects(presentFact(bundle, stranger, 1, request));
  await assert.rejects(publicRegistration(bundle, stranger, 1));
  assert.equal(hashTypedData({ ...publicationMessage(d, digest, 1) }) !== digest, true);

  // The holder bundle survives a file round trip with strict parsing.
  const restored = parseBundle(toJson(bundle));
  assert.deepEqual(restored, bundle);
  const changed = bundle.openings.map((o) => ({ ...o, eligible: !o.eligible }));
  assert.throws(() => parseBundle(toJson({ ...bundle, openings: changed })), /commitment/);
});

test('codecs stay compact and reject truncated, altered or oversized input', () => {
  const encoded = encodePresentation(fact);
  assert.deepEqual(decodePresentation(encoded), {
    ...fact,
    credential: { ...fact.credential, holder: fact.credential.holder },
  });
  assert.deepEqual(decodeRequest(encodeRequest(fact.request)), fact.request);
  assert(encoded.length < 750, 'answer link must stay small enough to scan');
  const raw = Buffer.from(encoded, 'base64url');
  const altered = (offset: number, value: number) => {
    const copy = Buffer.from(raw);
    copy[offset] = value;
    return copy.toString('base64url');
  };
  assert.throws(() => decodePresentation(altered(0, 2))); // version
  assert.throws(() => decodePresentation(altered(117, 6))); // rank
  assert.throws(() => decodePresentation(altered(319, 4))); // fund
  assert.throws(() => decodePresentation(altered(320, 2))); // yes/no
  assert.throws(() => decodePresentation(raw.subarray(0, 400).toString('base64url')));
  assert.throws(() => decodePresentation(Buffer.from(toJson(fact)).toString('base64url')));
  const extraRequest = Buffer.from(toJson({ ...fact.request, extra: 1 })).toString('base64url');
  assert.throws(() => decodeRequest(extraRequest));
  assert.throws(() => decodePresentation('!!'));
  assert.throws(() => decodePresentation('a'.repeat(9_000)));
  assert.throws(() => createRequest('https://verifier.example', 0n, 3_600n));
});
