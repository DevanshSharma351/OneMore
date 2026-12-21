import { isAddressEqual, parseEventLogs } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import { NO_FUND, Phase, type Deployment, type RoundManifest } from '@onemore/shared/protocol';
import { sameDeployment, type Network } from '../deploy/network.ts';

/** Audit only public facts against a previously verified deployment. No local signer or input. */
export async function verifyRound(net: Network, deployment: Deployment, m: RoundManifest) {
  if (net.chainId !== deployment.chainId || !sameDeployment(m, deployment))
    throw new Error('Round belongs to another deployment.');
  const { roundId, sampleApplicationId, contractAddress: address } = m;
  const opening = await net.client.getTransactionReceipt({ hash: m.openingTx });
  const logs = opening.logs.filter((log) => isAddressEqual(log.address, address));
  const opened = parseEventLogs({ abi: oneMoreAbi, eventName: 'OffersOpened', logs });
  if (
    opening.status !== 'success' ||
    !opening.to ||
    !isAddressEqual(opening.to, address) ||
    opened.length !== 1 ||
    opened[0]?.args.roundId !== roundId
  )
    throw new Error('Opening transaction does not match this round.');
  const snapshots = parseEventLogs({ abi: oneMoreAbi, eventName: 'ReceiptUpdated', logs });
  const sample = snapshots.find((event) => event.args.applicationId === sampleApplicationId);
  const blockNumber = await net.client.getBlockNumber();
  if (blockNumber < opening.blockNumber) throw new Error('RPC is behind the opening.');
  const target = { abi: oneMoreAbi, address, blockNumber } as const;
  const [info, receipt] = await Promise.all([
    net.client.readContract({ ...target, functionName: 'getRound', args: [roundId] }),
    net.client.readContract({
      ...target,
      functionName: 'getReceipt',
      args: [roundId, sampleApplicationId],
    }),
  ]);
  if (
    info.registered !== 5 ||
    info.phase < Phase.Open ||
    info.withdrawalDeadline.toString() !== m.withdrawalDeadline ||
    snapshots.length !== 5 ||
    !sample ||
    sample.args.roundId !== roundId ||
    sample.args.phase !== Phase.Open ||
    !receipt.included ||
    receipt.rank !== 4 ||
    receipt.phase !== info.phase ||
    receipt.openingStatus !== sample.args.status ||
    receipt.openingFund !== sample.args.fund
  )
    throw new Error('Round or sample receipt does not match the public record.');

  const approvals = parseEventLogs({ abi: oneMoreAbi, eventName: 'DecisionApproved', logs });
  const approved = new Set<number>();
  const original = approvals.find((log) => log.args.exitRank === 0)?.args.decision;
  if (!original || original.funds[receipt.rank - 1] !== receipt.openingFund)
    throw new Error('Missing or inconsistent opening decision.');
  for (const { args } of approvals) {
    const { exitRank, decision } = args;
    if (args.roundId !== roundId || approved.has(exitRank))
      throw new Error('Invalid decision history.');
    const stored = await net.client.readContract({
      ...target,
      functionName: 'getDecision',
      args: [roundId, exitRank],
    });
    if (
      stored.funds.join() !== decision.funds.join() ||
      stored.shortages.join() !== decision.shortages.join() ||
      (exitRank === info.exitRank && stored.funds[receipt.rank - 1] !== receipt.currentFund)
    )
      throw new Error('Stored decision differs from the public record.');
    approved.add(exitRank);
  }
  if (
    !approved.has(info.exitRank) ||
    original.funds.some((fund, index) => approved.has(index + 1) !== (fund !== NO_FUND))
  )
    throw new Error('Decision history does not cover every permitted withdrawal.');
  return { blockNumber, receipt, info, alternatives: approved.size - 1 };
}
