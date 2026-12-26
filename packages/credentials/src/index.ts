/** OneMore v1 credentials: issue, publish, present and verify one fact.
 * Browser-safe: viem and Web Crypto only. Never import fixtures or keys from here.
 */
import {
  bytesToHex,
  hashTypedData,
  isAddressEqual,
  recoverTypedDataAddress,
  zeroHash,
  type Address,
  type Hex,
} from 'viem';
import {
  answerCommitment,
  credentialMessage,
  presentationMessage,
  publicationMessage,
  SCHEMA_VERSION,
  type ChainId,
  type Credential,
  type Domain,
  type FactPresentation,
  type Opening,
  type PresentationRequest,
  type Registration,
} from '@onemore/shared/protocol';

export const FUND_COUNT = 4;
/** Longest a verifier request stays valid. Keep presentations short-lived. */
export const MAX_REQUEST_TTL = 600n;

/** Anything that can sign EIP-712 data as the holder: a viem LocalAccount or a wallet wrapper. */
export interface TypedSigner {
  address: Address;
  signTypedData: (typed: any) => Promise<Hex>;
}

/** The holder's private copy. Registration may publish a subset of the openings. */
export interface HolderBundle {
  kind: 'onemore/holder-bundle';
  schemaVersion: typeof SCHEMA_VERSION;
  chainId: ChainId;
  contractAddress: Address;
  credential: Credential;
  issuerSignature: Hex;
  openings: readonly [Opening, Opening, Opening, Opening];
}

/** 32 random bytes from a cryptographically secure source. Never zero. */
export function randomBytes32(): Hex {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const hex = bytesToHex(bytes);
    if (hex !== zeroHash) return hex;
  }
}

export interface IssueInput {
  domain: Domain;
  roundId: Hex;
  policyHash: Hex;
  applicationId: Hex;
  holder: Address;
  rank: number;
  expiresAt: bigint;
  /** Bit `1 << fund` set means eligible for that fund. All four answers are committed. */
  eligibility: number;
}

/** Issuer side. Fresh salt per answer; the bundle goes only to the holder. */
export async function issueCredential(
  issuer: TypedSigner,
  input: IssueInput,
): Promise<HolderBundle> {
  if (!Number.isInteger(input.rank) || input.rank < 1 || input.rank > 5)
    throw new Error('Rank must be 1-5.');
  if (!Number.isInteger(input.eligibility) || input.eligibility < 0 || input.eligibility > 15)
    throw new Error('Eligibility must be a 4-bit mask.');
  const ref = { roundId: input.roundId, applicationId: input.applicationId };
  const openings = [0, 1, 2, 3].map((fund) => ({
    fund,
    eligible: (input.eligibility & (1 << fund)) !== 0,
    salt: randomBytes32(),
  })) as unknown as HolderBundle['openings'];
  const credential: Credential = {
    ...ref,
    policyHash: input.policyHash,
    holder: input.holder,
    rank: input.rank,
    expiresAt: input.expiresAt,
    commitments: [
      answerCommitment(ref, openings[0]),
      answerCommitment(ref, openings[1]),
      answerCommitment(ref, openings[2]),
      answerCommitment(ref, openings[3]),
    ],
  };
  const issuerSignature = await issuer.signTypedData(credentialMessage(input.domain, credential));
  return {
    kind: 'onemore/holder-bundle',
    schemaVersion: SCHEMA_VERSION,
    chainId: input.domain.chainId,
    contractAddress: input.domain.verifyingContract,
    credential,
    issuerSignature,
    openings,
  };
}

export function bundleDomain(bundle: HolderBundle): Domain {
  return {
    name: 'OneMore',
    version: '1',
    chainId: bundle.chainId,
    verifyingContract: bundle.contractAddress,
  };
}

export function credentialDigest(domain: Domain, credential: Credential): Hex {
  return hashTypedData(credentialMessage(domain, credential));
}

/** Holder side: consent to publish exactly the answers in `publicMask` at registration. */
export async function publicRegistration(
  bundle: HolderBundle,
  holder: TypedSigner,
  publicMask: number,
): Promise<Registration> {
  if (!Number.isInteger(publicMask) || publicMask < 0 || publicMask > 15)
    throw new Error('Publication mask must be a 4-bit mask.');
  if (!isAddressEqual(holder.address, bundle.credential.holder))
    throw new Error('Only the credential holder can consent.');
  const d = bundleDomain(bundle);
  const digest = credentialDigest(d, bundle.credential);
  return {
    credential: bundle.credential,
    issuerSignature: bundle.issuerSignature,
    publicMask,
    consent: await holder.signTypedData(publicationMessage(d, digest, publicMask)),
    openings: bundle.openings.filter((o) => publicMask & (1 << o.fund)),
  };
}

/** Verifier side: a fresh challenge bound to this verifier's origin. */
export function createRequest(audience: string, now: bigint, ttl = 300n): PresentationRequest {
  if (ttl <= 0n || ttl > MAX_REQUEST_TTL) throw new Error('Request lifetime out of range.');
  return { audience: new URL(audience).origin, challenge: randomBytes32(), expiresAt: now + ttl };
}

/** Holder side: reveal exactly one answer to one verifier request. */
export async function presentFact(
  bundle: HolderBundle,
  holder: TypedSigner,
  fund: number,
  request: PresentationRequest,
): Promise<FactPresentation> {
  const opening = bundle.openings[fund];
  if (!opening || opening.fund !== fund) throw new Error('Unknown fund.');
  if (!isAddressEqual(holder.address, bundle.credential.holder))
    throw new Error('Only the credential holder can present.');
  const d = bundleDomain(bundle);
  const digest = credentialDigest(d, bundle.credential);
  return {
    credential: bundle.credential,
    issuerSignature: bundle.issuerSignature,
    opening,
    request,
    holderSignature: await holder.signTypedData(presentationMessage(d, digest, fund, request)),
  };
}

/** What the verifier trusts independently of the presentation: normally read from the chain. */
export interface TrustAnchor {
  domain: Domain;
  roundId: Hex;
  issuer: Address;
  policyHash: Hex;
}

export interface VerifyOptions {
  trust: TrustAnchor;
  /** The request this verifier issued and is still waiting on. */
  request: PresentationRequest;
  now: bigint;
  /** Optional: the fund the verifier asked about. */
  expectedFund?: number;
  /** Pin a receipt-specific request to its application as well as the round. */
  expectedApplicationId?: Hex;
  /** Return true if this challenge was already accepted once. */
  isUsed: (challenge: Hex) => boolean;
}

export const FAILURES = {
  'wrong-application': 'This credential belongs to a different application.',
  'wrong-round': 'This credential belongs to a different round.',
  'wrong-policy': 'The credential was not issued under this round’s policy.',
  'bad-issuer-signature': 'The issuer signature does not match the round’s issuer.',
  'credential-expired': 'The credential has expired.',
  'wrong-request': 'The answer was signed for a different request or verifier.',
  'request-expired': 'This request has expired. Start a new check.',
  'challenge-used': 'This presentation was already used once.',
  'wrong-fund': 'The student shared a different fund from the one requested.',
  'invalid-opening': 'The shared answer is malformed.',
  'commitment-mismatch': 'The shared answer does not match what the issuer signed.',
  'bad-holder-signature': 'The holder’s signature is missing or from a different wallet.',
} as const;
export type FactFailure = keyof typeof FAILURES;

export type FactCheck =
  | {
      ok: true;
      fund: number;
      eligible: boolean;
      holder: Address;
      rank: number;
      roundId: Hex;
      applicationId: Hex;
      credentialExpiresAt: bigint;
      credentialDigest: Hex;
    }
  | { ok: false; reason: FactFailure };

async function signedBy(expected: Address, typed: any, signature: Hex): Promise<boolean> {
  try {
    return isAddressEqual(await recoverTypedDataAddress({ ...typed, signature }), expected);
  } catch {
    return false;
  }
}

/** Check one presentation locally. No RPC call ever sees the opening.
 * On `ok`, the caller must mark `request.challenge` as used.
 */
export async function verifyFact(p: FactPresentation, o: VerifyOptions): Promise<FactCheck> {
  const fail = (reason: FactFailure): FactCheck => ({ ok: false, reason });
  const { credential: c, opening, request } = p;
  const d = o.trust.domain;
  if (c.roundId.toLowerCase() !== o.trust.roundId.toLowerCase()) return fail('wrong-round');
  if (
    o.expectedApplicationId &&
    c.applicationId.toLowerCase() !== o.expectedApplicationId.toLowerCase()
  )
    return fail('wrong-application');
  if (c.policyHash.toLowerCase() !== o.trust.policyHash.toLowerCase()) return fail('wrong-policy');
  const credentialTyped = credentialMessage(d, c);
  if (!(await signedBy(o.trust.issuer, credentialTyped, p.issuerSignature)))
    return fail('bad-issuer-signature');
  if (o.now >= c.expiresAt) return fail('credential-expired');
  if (
    request.audience !== o.request.audience ||
    request.challenge.toLowerCase() !== o.request.challenge.toLowerCase() ||
    request.expiresAt !== o.request.expiresAt
  )
    return fail('wrong-request');
  if (o.now >= request.expiresAt) return fail('request-expired');
  if (o.isUsed(request.challenge)) return fail('challenge-used');
  if (o.expectedFund !== undefined && opening.fund !== o.expectedFund) return fail('wrong-fund');
  if (
    !Number.isInteger(opening.fund) ||
    opening.fund < 0 ||
    opening.fund >= FUND_COUNT ||
    opening.salt.toLowerCase() === zeroHash
  )
    return fail('invalid-opening');
  if (answerCommitment(c, opening) !== c.commitments[opening.fund])
    return fail('commitment-mismatch');
  const digest = hashTypedData(credentialTyped);
  const presentation = presentationMessage(d, digest, opening.fund, request);
  if (!(await signedBy(c.holder, presentation, p.holderSignature)))
    return fail('bad-holder-signature');
  return {
    ok: true,
    fund: opening.fund,
    eligible: opening.eligible,
    holder: c.holder,
    rank: c.rank,
    roundId: c.roundId,
    applicationId: c.applicationId,
    credentialExpiresAt: c.expiresAt,
    credentialDigest: digest,
  };
}
