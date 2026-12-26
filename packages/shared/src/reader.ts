import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  decodeFunctionData,
  hashTypedData,
  isAddressEqual,
  verifyTypedData,
  http,
  keccak256,
  zeroHash,
  type Hex,
} from 'viem';
import { oneMoreAbi } from './generated/oneMore.ts';
import {
  BASE_SEPOLIA_CHAIN_ID,
  answerCommitment,
  credentialMessage,
  domain,
  publicationMessage,
  LOCAL_CHAIN_ID,
  FUNDS,
  NO_FUND,
  type Decision,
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

/** The same issuer could sign two credentials with the same application ID and rank.
 * Check the exact digest accepted at registration, without sending a private answer. */
function registrationLookup(deployment: Deployment, rpc: string, options?: { local?: boolean }) {
  const { snapshot, client, address, first } = pinnedReader(deployment, rpc, options);
  return async (ref: ReceiptRef) => {
    const { receipt, ids, blockNumber, readAt } = await snapshot(ref);
    if (!receipt.included) return null;
    const window = await eventWindow(first, blockNumber, async (height) => {
      try {
        return (await readAt(height)).included;
      } catch (error) {
        if (isUnknownRound(error)) return false;
        throw error;
      }
    });
    const events = await client.getContractEvents({
      address,
      abi: oneMoreAbi,
      eventName: 'Registered',
      args: ids,
      ...window,
      strict: true,
    });
    const event = events[0];
    if (events.length !== 1 || !event || event.removed || event.args.rank !== receipt.rank)
      throw new Error('Incomplete registration history.');
    const { credentialDigest, yesMask, noMask } = event.args;
    return { client, ids, event, credentialDigest, yesMask, noMask, publicMask: yesMask | noMask };
  };
}

export function createRegistrationReader(...args: Parameters<typeof registrationLookup>) {
  const lookup = registrationLookup(...args);
  return async (ref: ReceiptRef) => {
    const record = await lookup(ref);
    return record && { credentialDigest: record.credentialDigest, publicMask: record.publicMask };
  };
}

/** Check original registration, independently of a fresh verifier challenge.
 * Only openings already published in transaction calldata are inspected. */
export function createPublicProofReader(...args: Parameters<typeof registrationLookup>) {
  const [deployment] = args;
  const lookup = registrationLookup(...args);
  return async (ref: ReceiptRef) => {
    const record = await lookup(ref);
    if (!record) throw new Error('Missing registration.');
    const { client, ids, event, credentialDigest, yesMask, noMask, publicMask } = record;
    const address = deployment.contractAddress;
    const [tx, round] = await Promise.all([
      client.getTransaction({ hash: event.transactionHash }),
      client.readContract({
        address,
        abi: oneMoreAbi,
        functionName: 'getRound',
        args: [ids.roundId],
        blockNumber: event.blockNumber,
      }),
    ]);
    if (
      !tx.to ||
      !isAddressEqual(tx.to, address) ||
      tx.hash !== event.transactionHash ||
      tx.blockHash !== event.blockHash ||
      tx.blockNumber !== event.blockNumber
    )
      throw new Error('Wrong registration transaction.');
    const call = decodeFunctionData({ abi: oneMoreAbi, data: tx.input });
    if (call.functionName !== 'register') throw new Error('Expected direct registration.');
    const [credential, signature, mask, consent, openings] = call.args;
    const d = domain(deployment.chainId, address);
    const typed = credentialMessage(d, credential);
    if (
      credential.roundId !== ids.roundId ||
      credential.applicationId !== ids.applicationId ||
      credential.rank !== event.args.rank ||
      credential.policyHash !== round.policyHash ||
      mask !== publicMask ||
      (yesMask & noMask) !== 0 ||
      hashTypedData(typed) !== credentialDigest ||
      !(await verifyTypedData({ ...typed, address: round.issuer, signature })) ||
      !(await verifyTypedData({
        ...publicationMessage(d, credentialDigest, mask),
        address: credential.holder,
        signature: consent,
      }))
    )
      throw new Error('Registration signatures or identifiers differ.');
    let seen = 0;
    for (const opening of openings) {
      const bit = 1 << opening.fund;
      if (
        opening.fund >= FUNDS.length ||
        seen & bit ||
        !((opening.eligible ? yesMask : noMask) & bit) ||
        answerCommitment(ids, opening) !== credential.commitments[opening.fund]
      )
        throw new Error('Invalid public disclosure.');
      seen |= bit;
    }
    if (seen !== mask) throw new Error('Incomplete public disclosure.');
    return {
      yesMask,
      noMask,
      credentialDigest,
      issuer: round.issuer,
      holder: credential.holder,
      transactionHash: tx.hash,
      blockNumber: event.blockNumber,
      expiresAt: credential.expiresAt,
    };
  };
}

/** Read the signed-off lists and public masks at one verified block. No caller-supplied outcomes. */
export function createDecisionReader(
  deployment: Deployment,
  rpc: string,
  options?: { local?: boolean },
) {
  const { snapshot, client, address } = pinnedReader(deployment, rpc, options);
  return async (ref: ReceiptRef) => {
    const {
      receipt,
      ids: { roundId },
      blockNumber,
    } = await snapshot(ref);
    if (!receipt.included || receipt.phase < Phase.Open) throw new Error('No decision yet.');
    const target = { address, abi: oneMoreAbi, blockNumber };
    const decision = (rank: number) =>
      client.readContract({
        ...target,
        functionName: 'getDecision',
        args: [roundId, rank],
      });
    const [round, opening] = await Promise.all([
      client.readContract({ ...target, functionName: 'getRound', args: [roundId] }),
      decision(0),
    ]);
    const exits = opening.funds.flatMap((fund, i) => (fund === NO_FUND ? [] : [i + 1]));
    const [evidence, replacements] = await Promise.all([
      Promise.all(
        opening.funds.map((_, i) =>
          client.readContract({
            ...target,
            functionName: 'getEvidence',
            args: [roundId, i + 1],
          }),
        ),
      ),
      Promise.all(exits.map(decision)),
    ]);
    const lists = [opening, ...replacements].map((list, i) => {
      const exitRank = i === 0 ? 0 : exits[i - 1]!;
      const shortages = verifyList(list, evidence, exitRank, opening);
      return { exitRank, funds: list.funds, shortages };
    });
    const current = lists.find((item) => item.exitRank === round.exitRank);
    const index = receipt.rank - 1;
    if (
      !current ||
      round.phase !== receipt.phase ||
      opening.funds[index] !== receipt.openingFund ||
      current.funds[index] !== receipt.currentFund
    )
      throw new Error('Decision does not match receipt.');
    return { receipt, blockNumber, lists, current, withdrawalDeadline: round.withdrawalDeadline };
  };
}

export type DecisionReport = Awaited<ReturnType<ReturnType<typeof createDecisionReader>>>;

/** Independently reconstruct a shortage. Only a public no rules out a source. */
export function verifyList(
  list: Decision,
  evidence: readonly (readonly [number, number])[],
  exitRank: number,
  opening: Decision,
) {
  let recipients = 0;
  let used = 0;
  return list.funds.map((fund, i) => {
    const self = 1 << i;
    const mask = list.shortages[i]!;
    if (i + 1 === exitRank) {
      if (fund !== NO_FUND || mask) throw new Error('Invalid departure.');
      return null;
    }
    if (fund !== NO_FUND) {
      const bit = 1 << fund;
      if (fund >= FUNDS.length || mask || used & bit || !(evidence[i]![0] & bit))
        throw new Error('Unsupported award.');
      recipients |= self;
      used |= bit;
      return null;
    }
    if (opening.funds[i] !== NO_FUND || !(mask & self) || mask & ~(self | recipients))
      throw new Error('Invalid shortage group.');
    const ranks: number[] = [];
    let possible = 0;
    evidence.forEach(([, no], j) => {
      if (!(mask & (1 << j))) return;
      ranks.push(j + 1);
      possible |= 15 & ~no;
    });
    const available = FUNDS.filter((_, j) => possible & (1 << j));
    const excluded = FUNDS.filter((_, j) => !(possible & (1 << j)));
    if (available.length >= ranks.length) throw new Error('Insufficient shortage evidence.');
    return { ranks, available, excluded };
  });
}
