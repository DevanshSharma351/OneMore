/** Pinned Base Sepolia reads. The deployment is a build input; links only supply IDs. */
import { createPublicClient, fallback, http, keccak256, type Hex } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import {
  BASE_SEPOLIA_CHAIN_ID,
  domain,
  type Deployment,
  type ReceiptRef,
  type RoundInfo,
} from '@onemore/shared/protocol';
import {
  createDecisionReader,
  createRegistrationReader,
  createPublicProofReader,
  createReceiptHistoryReader,
  createReceiptReader,
  isUnknownRound,
} from '@onemore/shared/reader';
import type { TrustAnchor } from '@onemore/credentials';
import { PUBLIC_RPCS } from './rpc.ts';

/** For balances, simulation and sending. Reads that decide a result use firstAnswer instead. */
export const publicTransport = () =>
  fallback(
    PUBLIC_RPCS.map((rpc) => http(rpc, { retryCount: 0, timeout: 8_000 })),
    { rank: false, retryCount: 0 },
  );

/**
 * Run one complete check against each server in turn and return the first that finishes.
 * A check never mixes servers, and every server must pass the same chain and bytecode checks.
 * "Unknown round" is the contract's own answer, so it is final and never retried elsewhere.
 * If all fail, the caller shows "Unable to verify".
 */
export async function firstAnswer<T>(checks: readonly (() => Promise<T>)[]): Promise<T> {
  let first: unknown;
  for (const check of checks) {
    try {
      return await check();
    } catch (error) {
      if (isUnknownRound(error)) throw error;
      first ??= error;
    }
  }
  throw first ?? new Error('No server configured.');
}

function withBackup<T>(
  factory: (deployment: Deployment, rpc: string) => (ref: ReceiptRef) => Promise<T>,
) {
  return (deployment: Deployment) => {
    const readers = PUBLIC_RPCS.map((rpc) => factory(deployment, rpc));
    return (ref: ReceiptRef) => firstAnswer(readers.map((read) => () => read(ref)));
  };
}

export const receiptReader = withBackup(createReceiptReader);
export const historyReader = withBackup(createReceiptHistoryReader);
export const decisionReader = withBackup(createDecisionReader);
export const publicProofReader = withBackup(createPublicProofReader);
export const registrationReader = withBackup(createRegistrationReader);

function roundReader(deployment: Deployment, rpc: string) {
  if (deployment.chainId !== BASE_SEPOLIA_CHAIN_ID || new URL(rpc).protocol !== 'https:')
    throw new Error('Wrong deployment or RPC.');
  const client = createPublicClient({
    transport: http(rpc, { retryCount: 0, timeout: 8_000 }),
    cacheTime: 0,
  });
  const address = deployment.contractAddress;

  /** Same checks as A's reader: right chain, synced past deployment, expected bytecode. */
  async function head(): Promise<bigint> {
    if ((await client.getChainId()) !== BASE_SEPOLIA_CHAIN_ID)
      throw new Error('Unexpected network.');
    const blockNumber = await client.getBlockNumber();
    if (blockNumber < BigInt(deployment.deploymentBlock)) throw new Error('RPC is behind.');
    const code = await client.getCode({ address, blockNumber });
    if (!code || code === '0x' || keccak256(code) !== deployment.runtimeCodeHash)
      throw new Error('Unexpected contract.');
    return blockNumber;
  }

  /** null means the round does not exist on this contract. */
  return async function readRound(roundId: Hex): Promise<RoundInfo | null> {
    const blockNumber = await head();
    try {
      return await client.readContract({
        address,
        abi: oneMoreAbi,
        functionName: 'getRound',
        args: [roundId],
        blockNumber,
      });
    } catch (error) {
      if (isUnknownRound(error)) return null;
      throw error;
    }
  };
}

export function pinnedClient(deployment: Deployment) {
  const address = deployment.contractAddress;
  const client = createPublicClient({ transport: publicTransport(), cacheTime: 0 });
  const readers = PUBLIC_RPCS.map((rpc) => roundReader(deployment, rpc));
  const readRound = (roundId: Hex) => firstAnswer(readers.map((read) => () => read(roundId)));

  /** The verifier's own trust anchor for a presentation: issuer and policy from the chain. */
  async function trustAnchor(roundId: Hex): Promise<TrustAnchor | null> {
    const round = await readRound(roundId);
    if (!round) return null;
    return {
      domain: domain(BASE_SEPOLIA_CHAIN_ID, address),
      roundId,
      issuer: round.issuer,
      policyHash: round.policyHash,
    };
  }

  return { client, readRound, trustAnchor };
}
