import { createPublicClient, http, keccak256, zeroHash, type Hex } from 'viem';
import { oneMoreAbi } from './generated/oneMore.ts';
import {
  BASE_SEPOLIA_CHAIN_ID,
  LOCAL_CHAIN_ID,
  SCHEMA_VERSION,
  type Deployment,
  type ReadReceipt,
  type ReceiptRef,
} from './protocol.ts';

function id(value: string | null): Hex {
  if (!value || !/^0x[0-9a-f]{64}$/i.test(value) || value.toLowerCase() === zeroHash) {
    throw new Error('Invalid receipt reference.');
  }
  return value.toLowerCase() as Hex;
}

/** Validate the QR before constructing any RPC calls. Never get the RPC or address from it. */
export function parseReceiptLink(url: URL): ReceiptRef {
  if (
    url.hash ||
    url.username ||
    url.password ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.searchParams.size !== 2
  )
    throw new Error('Unexpected receipt link fields.');
  return {
    roundId: id(url.searchParams.get('roundId')),
    applicationId: id(url.searchParams.get('applicationId')),
  };
}

export function receiptLink(base: URL, ref: ReceiptRef): URL {
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password)
    throw new Error('Expected a public verifier URL.');
  // Preserve the configured origin, even for deployments with a double-slash path.
  const url = new URL(base.href);
  url.hash = '';
  url.search = '';
  url.searchParams.set('roundId', id(ref.roundId));
  url.searchParams.set('applicationId', id(ref.applicationId));
  return url;
}

/** Public, wallet-free reads. Pass a trusted build-time deployment and RPC endpoint.
 * A caller must deliberately opt into the local chain for development.
 */
export function createReceiptReader(
  deployment: Deployment,
  rpc: string,
  options?: { local?: boolean },
) {
  const address = deployment.contractAddress;
  const expected = options?.local ? LOCAL_CHAIN_ID : BASE_SEPOLIA_CHAIN_ID;
  if (
    deployment.schemaVersion !== SCHEMA_VERSION ||
    deployment.chainId !== expected ||
    (!options?.local && new URL(rpc).protocol !== 'https:')
  )
    throw new Error('Wrong deployment or RPC for this reader.');
  const client = createPublicClient({
    transport: http(rpc, { retryCount: 0, timeout: 8_000 }),
    cacheTime: 0,
  });
  const readReceipt: ReadReceipt = async (ref) => {
    const roundId = id(ref.roundId),
      applicationId = id(ref.applicationId);
    if ((await client.getChainId()) !== expected) throw new Error('Unexpected network.');
    const blockNumber = await client.getBlockNumber();
    if (blockNumber < BigInt(deployment.deploymentBlock))
      throw new Error('RPC is behind the deployment.');
    const code = await client.getCode({ address, blockNumber });
    if (!code || code === '0x' || keccak256(code) !== deployment.runtimeCodeHash)
      throw new Error('Unexpected contract.');
    return client.readContract({
      address,
      abi: oneMoreAbi,
      functionName: 'getReceipt',
      args: [roundId, applicationId],
      blockNumber,
    });
  };
  return readReceipt;
}
