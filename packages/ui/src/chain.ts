/** Pinned Base Sepolia reads. The deployment is a build input; links only supply IDs. */
import { createPublicClient, http, keccak256, type Hex } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import {
  BASE_SEPOLIA_CHAIN_ID,
  domain,
  type Deployment,
  type RoundInfo,
} from '@onemore/shared/protocol';
import { isUnknownRound } from '@onemore/shared/reader';
import type { TrustAnchor } from '@onemore/credentials';

export const PUBLIC_RPC = 'https://sepolia.base.org';

export function pinnedClient(deployment: Deployment, rpc = PUBLIC_RPC) {
  if (deployment.chainId !== BASE_SEPOLIA_CHAIN_ID || new URL(rpc).protocol !== 'https:')
    throw new Error('Wrong deployment or RPC.');
  const client = createPublicClient({
    transport: http(rpc, { retryCount: 0, timeout: 8_000 }),
    cacheTime: 0,
  });
  const address = deployment.contractAddress;

  /** Same checks as A's reader: right chain, synced past deployment, expected bytecode. */
  async function head(): Promise<bigint> {
    if ((await client.getChainId()) !== BASE_SEPOLIA_CHAIN_ID) throw new Error('Unexpected network.');
    const blockNumber = await client.getBlockNumber();
    if (blockNumber < BigInt(deployment.deploymentBlock)) throw new Error('RPC is behind.');
    const code = await client.getCode({ address, blockNumber });
    if (!code || code === '0x' || keccak256(code) !== deployment.runtimeCodeHash)
      throw new Error('Unexpected contract.');
    return blockNumber;
  }

  /** null means the round does not exist on this contract. */
  async function readRound(roundId: Hex): Promise<RoundInfo | null> {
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
  }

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

  return { client, address, head, readRound, trustAnchor };
}
