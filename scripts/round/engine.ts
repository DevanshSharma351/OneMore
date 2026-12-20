import {
  BaseError,
  ContractFunctionRevertedError,
  encodeFunctionData,
  hashTypedData,
  type Hex,
  type LocalAccount,
  type TransactionReceipt,
} from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import {
  credentialMessage,
  domain,
  Phase,
  policyMessage,
  publicationMessage,
  type Deployment,
  type ReceiptRef,
  type RoundInfo,
  type RoundInput,
  type RoundManifest,
} from '@onemore/shared/protocol';
import { verifyDeployment, type Network } from '../deploy/network.ts';
import { parseInput, preflight, serialize } from './input.ts';

function contract(deployment: Deployment) {
  return { address: deployment.contractAddress, abi: oneMoreAbi } as const;
}

export function readReceipt(net: Network, deployment: Deployment, ref: ReceiptRef) {
  return net.client.readContract({
    ...contract(deployment),
    functionName: 'getReceipt',
    args: [ref.roundId, ref.applicationId],
  });
}

export function readRound(net: Network, deployment: Deployment, roundId: Hex) {
  return net.client.readContract({
    ...contract(deployment),
    functionName: 'getRound',
    args: [roundId],
  });
}

async function existingRound(
  net: Network,
  deployment: Deployment,
  roundId: Hex,
): Promise<RoundInfo | undefined> {
  try {
    return await readRound(net, deployment, roundId);
  } catch (error) {
    // Catch only the explicit custom error. RPC failure must never trigger a write.
    if (error instanceof BaseError) {
      const cause = error.walk((e) => e instanceof ContractFunctionRevertedError);
      if (
        cause instanceof ContractFunctionRevertedError &&
        cause.data?.errorName === 'UnknownRound'
      )
        return;
    }
    throw error;
  }
}

async function creationLog(
  net: Network,
  deployment: Deployment,
  roundId: Hex,
  eventName: 'OffersOpened' | 'Registered',
  applicationId?: Hex,
) {
  const first = BigInt(deployment.deploymentBlock);
  let end = await net.client.getBlockNumber();
  while (end >= first) {
    const start = end - 1999n > first ? end - 1999n : first;
    const range = {
      ...contract(deployment),
      fromBlock: start,
      toBlock: end,
      strict: true,
    } as const;
    if (eventName === 'OffersOpened') {
      const logs = await net.client.getContractEvents({ ...range, eventName, args: { roundId } });
      if (logs[0]) return { hash: logs[0].transactionHash };
    } else if (applicationId) {
      const logs = await net.client.getContractEvents({
        ...range,
        eventName,
        args: { roundId, applicationId },
      });
      if (logs[0]) return { hash: logs[0].transactionHash, digest: logs[0].args.credentialDigest };
    }
    end = start - 1n;
  }
  throw new Error('Confirmed round history is unavailable.');
}

export type Confirmed = (step: string, receipt: TransactionReceipt) => void;

/** The exact same, already signed input can resume safely after a network interruption. */
export async function submitRound(
  net: Network,
  deployment: Deployment,
  coordinator: LocalAccount,
  input: RoundInput,
  confirmed: Confirmed = () => {},
) {
  // Select a fresh object to guard against changes to the caller's data across awaits.
  const data = parseInput(serialize(input));
  const { policy, approvalA, approvalB, registrations } = data;
  const { roundId } = policy;
  await verifyDeployment(net, deployment, coordinator.address);
  const now = (await net.client.getBlock()).timestamp;
  const previous = await existingRound(net, deployment, roundId);
  const opened = previous !== undefined && previous.phase >= Phase.Open;
  const plan = await preflight(data, deployment, opened ? 0n : now);
  const d = domain(deployment.chainId, deployment.contractAddress);
  const target = contract(deployment);
  const policyHash = hashTypedData(policyMessage(d, policy));
  if (previous && previous.policyHash !== policyHash)
    throw new Error('Round ID already used by a different policy.');

  // Verify cross-language encoding before the first transaction.
  const chainDigest = await net.client.readContract({
    ...target,
    functionName: 'policyDigest',
    args: [policy],
  });
  if (chainDigest !== policyHash)
    throw new Error('Solidity and viem disagree on the policy digest.');
  for (const reg of registrations) {
    const { credential: c, publicMask } = reg;
    const digest = hashTypedData(credentialMessage(d, c));
    const consent = hashTypedData(publicationMessage(d, digest, publicMask));
    const [chainCredential, chainConsent] = await Promise.all([
      net.client.readContract({ ...target, functionName: 'credentialDigest', args: [c] }),
      net.client.readContract({
        ...target,
        functionName: 'consentDigest',
        args: [digest, publicMask],
      }),
    ]);
    if (chainCredential !== digest || chainConsent !== consent)
      throw new Error('Credential encoding mismatch.');
  }
  async function write(step: string, data: Hex) {
    const receipt = await net.send(coordinator, data, deployment.contractAddress);
    confirmed(step, receipt);
    return receipt.transactionHash;
  }
  if (!previous)
    await write(
      'createRound',
      encodeFunctionData({
        abi: oneMoreAbi,
        functionName: 'createRound',
        args: [policy, approvalA, approvalB],
      }),
    );
  for (const reg of registrations) {
    const { credential: c, issuerSignature, publicMask, consent, openings } = reg;
    if (previous?.registered) {
      const receipt = await readReceipt(net, deployment, c);
      if (receipt.included) {
        const registered = await creationLog(
          net,
          deployment,
          roundId,
          'Registered',
          c.applicationId,
        );
        const [yes, no] = await net.client.readContract({
          ...target,
          functionName: 'getEvidence',
          args: [roundId, c.rank],
        });
        if (
          registered.digest !== hashTypedData(credentialMessage(d, c)) ||
          (yes | no) !== publicMask ||
          receipt.rank !== c.rank
        )
          throw new Error('Already recorded registration differs from input.');
        continue;
      }
    }
    await write(
      'register ' + c.rank,
      encodeFunctionData({
        abi: oneMoreAbi,
        functionName: 'register',
        args: [c, issuerSignature, publicMask, consent, openings],
      }),
    );
  }
  if (!previous || previous.phase === Phase.Registering) {
    await write(
      'freeze',
      encodeFunctionData({ abi: oneMoreAbi, functionName: 'freeze', args: [roundId] }),
    );
  }
  const openingTx = opened
    ? (await creationLog(net, deployment, roundId, 'OffersOpened')).hash
    : await write(
        'openOffers',
        encodeFunctionData({
          abi: oneMoreAbi,
          functionName: 'openOffers',
          args: [roundId, plan.initial, plan.alternatives],
        }),
      );

  const info = await readRound(net, deployment, roundId);
  if (info.phase < Phase.Open || info.registered !== 5 || info.policyHash !== policyHash) {
    throw new Error('Round confirmation mismatch.');
  }
  for (const { exitRank, decision } of [
    { exitRank: 0, decision: plan.initial },
    ...plan.alternatives,
  ]) {
    const list = await net.client.readContract({
      ...target,
      functionName: 'getDecision',
      args: [roundId, exitRank],
    });
    if (
      list.funds.join() !== decision.funds.join() ||
      list.shortages.join() !== decision.shortages.join()
    ) {
      throw new Error('Confirmed decision differs from the calculated list.');
    }
  }
  const sampleApplicationId = registrations[3].credential.applicationId;
  const sample = await readReceipt(net, deployment, {
    roundId,
    applicationId: sampleApplicationId,
  });
  if (sample.rank !== 4 || !sample.included || sample.openingFund !== plan.initial.funds[3])
    throw new Error('Sample receipt mismatch.');
  const manifest: RoundManifest = {
    ...deployment,
    roundId,
    sampleApplicationId,
    openingTx,
    withdrawalDeadline: policy.withdrawalDeadline.toString(),
  };
  return manifest;
}

export async function withdraw(net: Network, manifest: RoundManifest, recipient: LocalAccount) {
  await verifyDeployment(net, manifest);
  return net.send(
    recipient,
    encodeFunctionData({ abi: oneMoreAbi, functionName: 'withdraw', args: [manifest.roundId] }),
    manifest.contractAddress,
  );
}

export async function finalize(net: Network, manifest: RoundManifest, sender: LocalAccount) {
  await verifyDeployment(net, manifest);
  return net.send(
    sender,
    encodeFunctionData({ abi: oneMoreAbi, functionName: 'finalize', args: [manifest.roundId] }),
    manifest.contractAddress,
  );
}
