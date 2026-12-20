import { randomBytes } from 'node:crypto';
import { hashTypedData, toHex, type Hex, type LocalAccount } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { five } from '@onemore/matcher';
import {
  answerCommitment,
  BENEFIT_INR,
  credentialMessage,
  domain,
  FUND_RULES_HASH,
  policyMessage,
  priorityHash,
  publicationMessage,
  SCHEMA_VERSION,
  type Credential,
  type Deployment,
  type Opening,
  type Policy,
  type Registration,
  type RoundInput,
} from '@onemore/shared/protocol';
import { eligibility, publication } from './example.ts';

export const randomId = () => toHex(randomBytes(32));
export const syntheticAccount = () => privateKeyToAccount(generatePrivateKey());

/** A's test adapter for the B -> A handoff. Keep private wallets in the caller.
 * Undisclosed salts never leave this function. A production issuer is out of scope.
 */
export async function syntheticInput(
  deployment: Deployment,
  now: bigint,
  holders: readonly LocalAccount[],
  withdrawalDeadline = now + 86_400n,
): Promise<RoundInput> {
  const { chainId, contractAddress } = deployment;
  const d = domain(chainId, contractAddress);
  const issuer = syntheticAccount(),
    sponsorA = syntheticAccount(),
    sponsorB = syntheticAccount();
  const ids = five(Array.from({ length: 5 }, randomId));
  const p: Policy = {
    roundId: randomId(),
    issuer: issuer.address,
    sponsorA: sponsorA.address,
    sponsorB: sponsorB.address,
    priorityHash: priorityHash(ids),
    fundRulesHash: FUND_RULES_HASH,
    benefitInr: BENEFIT_INR,
    allowSourceChanges: true,
    registrationDeadline: now + 3_600n,
    withdrawalDeadline,
  };
  const policy = policyMessage(d, p);
  const policyHash = hashTypedData(policy);
  const registrations: Registration[] = [];
  for (const [i, holder] of five(holders).entries()) {
    const ref = { roundId: p.roundId, applicationId: ids[i]! };
    const openings: Opening[] = [];
    const publicMask = publication.yes[i]! | publication.no[i]!;
    const commit = (fund: number): Hex => {
      const opening = { fund, eligible: !!(eligibility[i]! & (1 << fund)), salt: randomId() };
      if (publicMask & (1 << fund)) openings.push(opening);
      return answerCommitment(ref, opening);
    };
    const credential: Credential = {
      ...ref,
      policyHash,
      holder: holder.address,
      rank: i + 1,
      expiresAt: withdrawalDeadline,
      commitments: [commit(0), commit(1), commit(2), commit(3)],
    };
    const typed = credentialMessage(d, credential);
    registrations.push({
      credential,
      issuerSignature: await issuer.signTypedData(typed),
      publicMask,
      consent: await holder.signTypedData(publicationMessage(d, hashTypedData(typed), publicMask)),
      openings,
    });
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    chainId,
    contractAddress,
    policy: p,
    approvalA: await sponsorA.signTypedData(policy),
    approvalB: await sponsorB.signTypedData(policy),
    registrations: five(registrations),
    privateEligibility: eligibility,
  };
}
