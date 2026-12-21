import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  http,
  keccak256,
  zeroHash,
  type Hex,
} from 'viem';
import { oneMoreAbi } from './generated/oneMore.ts';
import {
  BASE_SEPOLIA_CHAIN_ID,
  LOCAL_CHAIN_ID,
  Phase,
  SCHEMA_VERSION,
  type Deployment,
  type ReadReceipt,
  type Receipt,
  type ReceiptRef,
} from './protocol.ts';

const LOG_LIMIT = 200n;

export function isUnknownRound(error: unknown): boolean {
  if (!(error instanceof BaseError)) return false;
  const cause = error.walk((e) => e instanceof ContractFunctionRevertedError);
  return cause instanceof ContractFunctionRevertedError && cause.data?.errorName === 'UnknownRound';
}

/** Inclusive 200-block windows, newest first. Pin the end before beginning a scan. */
export function* logRanges(first: bigint, through: bigint) {
  if (first < 0n || through < first) throw new Error('Invalid block range.');
  for (let toBlock = through; toBlock >= first;) {
    const fromBlock = toBlock - first >= LOG_LIMIT ? toBlock - LOG_LIMIT + 1n : first;
    yield { fromBlock, toBlock };
    toBlock = fromBlock - 1n;
  }
}

/** Narrow the first occurrence of a known, irreversible state change to one log query.
 * The caller must first confirm the change by the given end block.
 */
export async function eventWindow(
  first: bigint,
  through: bigint,
  occurred: (block: bigint) => Promise<boolean>,
) {
  if (first < 0n || through < first) throw new Error('Invalid block range.');
  let fromBlock = first;
  let toBlock = through;
  while (toBlock - fromBlock >= LOG_LIMIT) {
    const mid = (toBlock + fromBlock) / 2n;
    if (await occurred(mid)) toBlock = mid;
    else fromBlock = mid + 1n;
  }
  return { fromBlock, toBlock };
}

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

function pinnedReader(deployment: Deployment, rpc: string, options?: { local?: boolean }) {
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
  const first = BigInt(deployment.deploymentBlock);
  const codeHash = deployment.runtimeCodeHash;
  const snapshot = async (ref: ReceiptRef) => {
    const ids = { roundId: id(ref.roundId), applicationId: id(ref.applicationId) };
    if ((await client.getChainId()) !== expected) throw new Error('Unexpected network.');
    const blockNumber = await client.getBlockNumber();
    if (blockNumber < first) throw new Error('RPC is behind the deployment.');
    const code = await client.getCode({ address, blockNumber });
    if (!code || code === '0x' || keccak256(code) !== codeHash)
      throw new Error('Unexpected contract.');
    const readAt = (height: bigint) =>
      client.readContract({
        address,
        abi: oneMoreAbi,
        functionName: 'getReceipt',
        args: [ids.roundId, ids.applicationId],
        blockNumber: height,
      });
    return { ids, blockNumber, readAt, receipt: await readAt(blockNumber) };
  };
  return { snapshot, client, address, first };
}

/** Wallet-free current state, with no dependency on historical event queries. */
export function createReceiptReader(
  deployment: Deployment,
  rpc: string,
  options?: { local?: boolean },
): ReadReceipt {
  const { snapshot } = pinnedReader(deployment, rpc, options);
  return async (ref) => (await snapshot(ref)).receipt;
}

export type ReceiptChange = {
  blockNumber: bigint;
  transactionHash: Hex;
  phase: Receipt['phase'];
  status: Receipt['currentStatus'];
  fund: number;
  reason: Receipt['reason'];
};

/** Request on demand. The protocol emits at most three changes per application. */
export function createReceiptHistoryReader(
  deployment: Deployment,
  rpc: string,
  options?: { local?: boolean },
) {
  const { snapshot, client, address, first } = pinnedReader(deployment, rpc, options);
  return async (ref: ReceiptRef) => {
    const { receipt, ids, blockNumber, readAt } = await snapshot(ref);
    const changes: ReceiptChange[] = [];
    if (!receipt.included) return { blockNumber, receipt, changes };
    let through = blockNumber;
    for (const phase of [Phase.Final, Phase.Open, Phase.Registering]) {
      if (receipt.phase < phase) continue;
      const window = await eventWindow(first, through, async (height) => {
        try {
          const state = await readAt(height);
          return state.included && state.phase >= phase;
        } catch (error) {
          if (isUnknownRound(error)) return false;
          throw error;
        }
      });
      const events = await client.getContractEvents({
        address,
        abi: oneMoreAbi,
        eventName: 'ReceiptUpdated',
        args: ids,
        ...window,
        strict: true,
      });
      const matches = events.filter((log) => log.args.phase === phase && !log.removed);
      if (matches.length !== 1) throw new Error('Incomplete receipt history.');
      const event = matches[0]!;
      const { status, fund, reason } = event.args;
      changes.unshift({
        blockNumber: event.blockNumber,
        transactionHash: event.transactionHash,
        phase,
        status,
        fund,
        reason,
      });
      through = event.blockNumber;
    }
    const last = changes.at(-1)!;
    if (
      last.status !== receipt.currentStatus ||
      last.fund !== receipt.currentFund ||
      last.reason !== receipt.reason ||
      (receipt.phase >= Phase.Open &&
        (changes[1]?.status !== receipt.openingStatus || changes[1]?.fund !== receipt.openingFund))
    )
      throw new Error('History does not match the receipt.');
    return { blockNumber, receipt, changes };
  };
}
