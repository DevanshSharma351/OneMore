import { z } from 'zod';
import {
  hashTypedData,
  isAddress,
  isAddressEqual,
  verifyTypedData,
  zeroAddress,
  zeroHash,
  type Hex,
} from 'viem';
import { five, planRound } from '@onemore/matcher';
import {
  answerCommitment,
  BENEFIT_INR,
  credentialMessage,
  domain,
  FUND_RULES_HASH,
  NO_FUND,
  Phase,
  policyMessage,
  priorityHash,
  publicationMessage,
  Reason,
  SCHEMA_VERSION,
  Status,
  type Deployment,
  type FactPresentation,
  type Receipt,
  type RoundInput,
} from '@onemore/shared/protocol';

const bytes32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .refine((v) => v !== zeroHash)
  .transform((v) => v.toLowerCase() as Hex);
const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .refine((v) => isAddress(v) && v !== zeroAddress)
  .transform((v) => v as Hex);
const signature = z
  .string()
  .regex(/^0x[0-9a-fA-F]{128}1[bBcC]$/)
  .transform((v) => v as Hex);
const uint64 = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,19})$/)
  .transform(BigInt)
  .pipe(
    z
      .bigint()
      .min(0n)
      .max(2n ** 64n - 1n),
  );
const mask = z.int().min(0).max(15);
const chainId = z.union([z.literal(31337), z.literal(84532)]);
const policy = z.strictObject({
  roundId: bytes32,
  issuer: address,
  sponsorA: address,
  sponsorB: address,
  priorityHash: bytes32,
  fundRulesHash: bytes32,
  benefitInr: z.literal(BENEFIT_INR),
  allowSourceChanges: z.literal(true),
  registrationDeadline: uint64,
  withdrawalDeadline: uint64,
});
const credential = z.strictObject({
  roundId: bytes32,
  policyHash: bytes32,
  applicationId: bytes32,
  holder: address,
  rank: z.int().min(1).max(5),
  expiresAt: uint64,
  commitments: z.tuple([bytes32, bytes32, bytes32, bytes32]),
});
const opening = z.strictObject({
  fund: z.int().min(0).max(3),
  eligible: z.boolean(),
  salt: bytes32,
});

// Private presentation transport. The verifier separately checks both signatures,
// the intended audience and fund, challenge freshness, expiry, and commitment.
export const factPresentationSchema = z.strictObject({
  credential,
  issuerSignature: signature,
  opening,
  request: z.strictObject({
    audience: z
      .string()
      .regex(/^https?:\/\/[^/?#\s@]+$/)
      .refine((value) => URL.canParse(value) && new URL(value).origin === value),
    challenge: bytes32,
    expiresAt: uint64,
  }),
  holderSignature: signature,
}) satisfies z.ZodType<FactPresentation>;
const registration = z.strictObject({
  credential,
  issuerSignature: signature,
  publicMask: mask,
  consent: signature,
  openings: z.array(opening).max(4),
});
export const roundInputSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  chainId,
  contractAddress: address,
  policy,
  approvalA: signature,
  approvalB: signature,
  registrations: z.tuple([registration, registration, registration, registration, registration]),
  privateEligibility: z.tuple([mask, mask, mask, mask, mask]),
});

export const deploymentSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  chainId,
  contractAddress: address,
  deploymentBlock: z.string().regex(/^[1-9][0-9]*$/),
  deploymentTx: bytes32,
  runtimeCodeHash: bytes32,
});
export const manifestSchema = deploymentSchema.extend({
  roundId: bytes32,
  sampleApplicationId: bytes32,
  openingTx: bytes32,
  withdrawalDeadline: z.string().regex(/^[1-9][0-9]*$/),
});

// Encode the public status/fund combinations explicitly. A missing record or
// waitlist entry cannot become an award just because General has the ID zero.
const none = z.literal(NO_FUND);
const fund = z.int().min(0).max(3);
const known = { included: z.literal(true), rank: z.int().min(1).max(5) };
const noReason = z.literal(Reason.None);
const waiting = { openingStatus: z.literal(Status.Waitlisted), openingFund: none };
const offered = { openingStatus: z.literal(Status.Offered), openingFund: fund };
const award = { currentStatus: z.literal(Status.Offered), currentFund: fund };
const finalPhase = z.literal(Phase.Final);
const decided = z.literal([Phase.Open, Phase.Final]);
export const receiptSchema = z.union([
  z.strictObject({
    included: z.literal(false),
    rank: z.literal(0),
    openingStatus: z.literal(Status.Unknown),
    openingFund: none,
    currentStatus: z.literal(Status.Unknown),
    currentFund: none,
    reason: noReason,
    phase: z.int().min(Phase.Registering).max(Phase.Final),
  }),
  z.strictObject({
    ...known,
    openingStatus: z.literal(Status.Included),
    openingFund: none,
    currentStatus: z.literal(Status.Included),
    currentFund: none,
    reason: noReason,
    phase: z.literal([Phase.Registering, Phase.Frozen]),
  }),
  z.strictObject({
    ...known,
    ...waiting,
    currentStatus: z.literal(Status.Waitlisted),
    currentFund: none,
    reason: z.literal(Reason.Shortage),
    phase: decided,
  }),
  z.strictObject({ ...known, ...offered, ...award, reason: noReason, phase: decided }),
  z.strictObject({
    ...known,
    ...waiting,
    ...award,
    reason: z.literal(Reason.Promoted),
    phase: finalPhase,
  }),
  z.strictObject({
    ...known,
    ...offered,
    ...award,
    reason: z.literal(Reason.Reassigned),
    phase: finalPhase,
  }),
  z.strictObject({
    ...known,
    ...offered,
    currentStatus: z.literal(Status.Withdrawn),
    currentFund: none,
    reason: z.literal(Reason.Withdrawn),
    phase: finalPhase,
  }),
]) satisfies z.ZodType<Receipt>;

export function serialize(value: unknown) {
  return JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n';
}

export function parseInput(raw: string): RoundInput {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error('Round input is not valid JSON.');
  }
  const result = roundInputSchema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(
      'Invalid v1 input at ' + (issue?.path.join('.') || 'root') + '. Check docs/PROTOCOL.md.',
    );
  }
  return result.data;
}

/** No RPC calls. Fail before publishing anything, including a malformed first registration. */
export async function preflight(data: RoundInput, deployment: Deployment, now: bigint) {
  const { policy: p, registrations } = data;
  if (
    data.chainId !== deployment.chainId ||
    !isAddressEqual(data.contractAddress, deployment.contractAddress) ||
    data.schemaVersion !== SCHEMA_VERSION ||
    deployment.schemaVersion !== SCHEMA_VERSION
  ) {
    throw new Error('Round targets a different deployment.');
  }
  const d = domain(data.chainId, data.contractAddress);
  if (
    new Set([p.issuer, p.sponsorA, p.sponsorB].map((a) => a.toLowerCase())).size !== 3 ||
    p.benefitInr !== BENEFIT_INR ||
    !p.allowSourceChanges ||
    p.fundRulesHash !== FUND_RULES_HASH ||
    p.registrationDeadline <= now ||
    p.withdrawalDeadline <= p.registrationDeadline
  ) {
    throw new Error('Invalid sponsor policy or deadlines.');
  }
  const ids = five(registrations.map((r) => r.credential.applicationId));
  if (
    new Set(ids).size !== 5 ||
    new Set(registrations.map((r) => r.credential.holder.toLowerCase())).size !== 5 ||
    priorityHash(ids) !== p.priorityHash
  ) {
    throw new Error('Expected five unique applications and holders in the signed priority order.');
  }
  const policyTyped = policyMessage(d, p);
  if (
    !(await verifyTypedData({ ...policyTyped, address: p.sponsorA, signature: data.approvalA })) ||
    !(await verifyTypedData({ ...policyTyped, address: p.sponsorB, signature: data.approvalB }))
  ) {
    throw new Error('Invalid sponsor approval.');
  }
  const policyHash = hashTypedData(policyTyped);
  const yes: number[] = [],
    no: number[] = [];
  const publicSalts = new Set<Hex>();
  for (const [i, r] of registrations.entries()) {
    const c = r.credential;
    const rank = i + 1;
    if (
      c.rank !== rank ||
      c.roundId !== p.roundId ||
      c.policyHash !== policyHash ||
      c.expiresAt < p.withdrawalDeadline
    ) {
      throw new Error('Credential scope or expiry mismatch at rank ' + rank);
    }
    const typed = credentialMessage(d, c);
    const consent = publicationMessage(d, hashTypedData(typed), r.publicMask);
    if (
      !(await verifyTypedData({ ...typed, signature: r.issuerSignature, address: p.issuer })) ||
      !(await verifyTypedData({ ...consent, signature: r.consent, address: c.holder }))
    ) {
      throw new Error('Invalid issuer signature or publication consent at rank ' + rank);
    }
    let positive = 0,
      negative = 0;
    for (const o of r.openings) {
      const bit = 1 << o.fund;
      if (
        (positive | negative) & bit ||
        publicSalts.has(o.salt) ||
        answerCommitment(c, o) !== c.commitments[o.fund]
      ) {
        throw new Error('Invalid or repeated opening at rank ' + rank);
      }
      publicSalts.add(o.salt);
      if (o.eligible) positive |= bit;
      else negative |= bit;
    }
    if ((positive | negative) !== r.publicMask)
      throw new Error('Opening set differs from consent at rank ' + rank);
    yes.push(positive);
    no.push(negative);
  }
  return planRound(data.privateEligibility, { yes: five(yes), no: five(no) });
}
