/** OneMore v1. Safe to import in the student app and the independent verifier. */
import {
  encodeAbiParameters,
  hashStruct,
  keccak256,
  stringToHex,
  type Address,
  type ContractFunctionArgs,
  type ContractFunctionReturnType,
  type Hex,
} from 'viem';
import type { oneMoreAbi } from './generated/oneMore.ts';

export const SCHEMA_VERSION = 1;
export const LOCAL_CHAIN_ID = 31337;
export const BASE_SEPOLIA_CHAIN_ID = 84532;
export const FUNDS = ['General', 'Engineering', 'Hostel', 'First-year'] as const;
export const NO_FUND = 255;
export const BENEFIT_INR = 25_000;
export const Status = { Unknown: 0, Included: 1, Waitlisted: 2, Offered: 3, Withdrawn: 4 } as const;
export const Phase = { Registering: 0, Frozen: 1, Open: 2, Final: 3 } as const;
export const Reason = { None: 0, Shortage: 1, Withdrawn: 2, Promoted: 3, Reassigned: 4 } as const;

export const FUND_RULES_HASH = keccak256(
  stringToHex(
    'OneMore/v1|0:General|1:Engineering|2:Hostel|3:First-year|capacity:1|priority:rank-ascending|benefit:equal|transfers:source-only',
  ),
);

type WriteArgs<F extends 'createRound' | 'register' | 'openOffers'> = ContractFunctionArgs<
  typeof oneMoreAbi,
  'nonpayable',
  F
>;
export type Policy = WriteArgs<'createRound'>[0];
export type Credential = WriteArgs<'register'>[0];
export type Opening = WriteArgs<'register'>[4][number];
export type Decision = WriteArgs<'openOffers'>[1];
export type Receipt = ContractFunctionReturnType<typeof oneMoreAbi, 'view', 'getReceipt'>;
export type RoundInfo = ContractFunctionReturnType<typeof oneMoreAbi, 'view', 'getRound'>;
export type ChainId = typeof LOCAL_CHAIN_ID | typeof BASE_SEPOLIA_CHAIN_ID;
export type ReceiptRef = { roundId: Hex; applicationId: Hex };
export type ReadReceipt = (ref: ReceiptRef) => Promise<Receipt>;

export interface Deployment {
  schemaVersion: typeof SCHEMA_VERSION;
  chainId: ChainId;
  contractAddress: Address;
  deploymentBlock: string;
  deploymentTx: Hex;
  runtimeCodeHash: Hex;
}
export interface RoundManifest extends Deployment {
  roundId: Hex;
  sampleApplicationId: Hex;
  openingTx: Hex;
  withdrawalDeadline: string;
}

export interface Registration {
  credential: Credential;
  issuerSignature: Hex;
  publicMask: number;
  consent: Hex;
  openings: readonly Opening[];
}

type Five<T> = readonly [T, T, T, T, T];
/** Operator input only. Never write a RoundInput into a public directory. */
export interface RoundInput {
  schemaVersion: typeof SCHEMA_VERSION;
  chainId: ChainId;
  contractAddress: Address;
  policy: Policy;
  approvalA: Hex;
  approvalB: Hex;
  registrations: Five<Registration>;
  privateEligibility: Five<number>;
}

export interface PresentationRequest {
  audience: string;
  challenge: Hex;
  expiresAt: bigint;
}
export interface FactPresentation {
  credential: Credential;
  issuerSignature: Hex;
  opening: Opening;
  request: PresentationRequest;
  holderSignature: Hex;
}

export function domain(chainId: ChainId, verifyingContract: Address) {
  return { name: 'OneMore', version: '1', chainId, verifyingContract } as const;
}
export type Domain = ReturnType<typeof domain>;

export function priorityHash(idsByRank: Five<Hex>): Hex {
  return keccak256(encodeAbiParameters([{ type: 'bytes32[5]' }], [idsByRank]));
}

export const answerTypes = {
  Answer: [
    { name: 'roundId', type: 'bytes32' },
    { name: 'applicationId', type: 'bytes32' },
    { name: 'fund', type: 'uint8' },
    { name: 'eligible', type: 'bool' },
    { name: 'salt', type: 'bytes32' },
  ],
} as const;

/** Struct hash only. The issuer then signs the containing credential in the chain domain. */
export function answerCommitment(ref: ReceiptRef, opening: Opening): Hex {
  return hashStruct({
    types: answerTypes,
    primaryType: 'Answer',
    data: {
      roundId: ref.roundId,
      applicationId: ref.applicationId,
      fund: opening.fund,
      eligible: opening.eligible,
      salt: opening.salt,
    },
  });
}

export const policyTypes = {
  Policy: [
    { name: 'roundId', type: 'bytes32' },
    { name: 'issuer', type: 'address' },
    { name: 'sponsorA', type: 'address' },
    { name: 'sponsorB', type: 'address' },
    { name: 'priorityHash', type: 'bytes32' },
    { name: 'fundRulesHash', type: 'bytes32' },
    { name: 'benefitInr', type: 'uint32' },
    { name: 'allowSourceChanges', type: 'bool' },
    { name: 'registrationDeadline', type: 'uint64' },
    { name: 'withdrawalDeadline', type: 'uint64' },
  ],
} as const;

export const credentialTypes = {
  Credential: [
    { name: 'roundId', type: 'bytes32' },
    { name: 'policyHash', type: 'bytes32' },
    { name: 'applicationId', type: 'bytes32' },
    { name: 'holder', type: 'address' },
    { name: 'rank', type: 'uint8' },
    { name: 'expiresAt', type: 'uint64' },
    { name: 'commitments', type: 'bytes32[4]' },
  ],
} as const;

export const publicationTypes = {
  PublicationConsent: [
    { name: 'credentialDigest', type: 'bytes32' },
    { name: 'publicMask', type: 'uint8' },
  ],
} as const;

export const presentationTypes = {
  Presentation: [
    { name: 'credentialDigest', type: 'bytes32' },
    { name: 'fund', type: 'uint8' },
    { name: 'audience', type: 'string' },
    { name: 'challenge', type: 'bytes32' },
    { name: 'expiresAt', type: 'uint64' },
  ],
} as const;

export function policyMessage(domain: Domain, message: Policy) {
  return { domain, types: policyTypes, primaryType: 'Policy', message } as const;
}
export function credentialMessage(domain: Domain, message: Credential) {
  return { domain, types: credentialTypes, primaryType: 'Credential', message } as const;
}
export function publicationMessage(domain: Domain, credentialDigest: Hex, publicMask: number) {
  return {
    domain,
    types: publicationTypes,
    primaryType: 'PublicationConsent',
    message: { credentialDigest, publicMask },
  } as const;
}
export function presentationMessage(
  domain: Domain,
  credentialDigest: Hex,
  fund: number,
  request: PresentationRequest,
) {
  return {
    domain,
    types: presentationTypes,
    primaryType: 'Presentation',
    message: {
      credentialDigest,
      fund,
      audience: request.audience,
      challenge: request.challenge,
      expiresAt: request.expiresAt,
    },
  } as const;
}
