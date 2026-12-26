import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isAddressEqual } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import { credentialDigest } from '@onemore/credentials';
import {
  createDecisionReader,
  createRegistrationReader,
  createPublicProofReader,
  createReceiptHistoryReader,
} from '@onemore/shared/reader';
import {
  domain,
  NO_FUND,
  Phase,
  Reason,
  Status,
  type Deployment,
  type ReceiptRef,
} from '@onemore/shared/protocol';
import { startAnvil } from '../deploy/anvil.ts';
import { deploy, network, verifyBuild, verifyDeployment } from '../deploy/network.ts';
import { finalize, readReceipt, readRound, submitRound, withdraw } from '../round/engine.ts';
import { receiptSchema } from '../round/input.ts';
import { randomId, syntheticAccount, syntheticInput } from '../round/synthetic.ts';
import { verifyRound } from '../round/verify.ts';
import { expected, opening } from './expected.ts';

test(
  'real Anvil deployment, every exit, deadline, history, and recovery',
  { timeout: 60_000 },
  async (t) => {
    const anvil = await startAnvil();
    t.after(anvil.close);
    const { net } = anvil;
    const owner = syntheticAccount();
    await anvil.fund(owner.address);
    const { deployment, gasUsed } = await deploy(net, owner);
    const history = createReceiptHistoryReader(deployment, anvil.rpc, { local: true });
    const decisions = createDecisionReader(deployment, anvil.rpc, { local: true });
    const inspect = createPublicProofReader(deployment, anvil.rpc, { local: true });
    const registration = createRegistrationReader(deployment, anvil.rpc, { local: true });
    const target = { address: deployment.contractAddress, abi: oneMoreAbi };
    assert(gasUsed > 0n);
    t.diagnostic('Deployment gas ' + gasUsed);

    await t.test('chain, code, address and deployment transaction must all match', async () => {
      assert.equal((await verifyBuild(net, deployment)).transactionHash, deployment.deploymentTx);
      const wrong: Deployment[] = [
        { ...deployment, chainId: 84532 },
        { ...deployment, runtimeCodeHash: randomId() },
        { ...deployment, contractAddress: owner.address },
        { ...deployment, deploymentBlock: '2' },
      ];
      for (const item of wrong) {
        await assert.rejects(verifyDeployment(net, item));
        await assert.rejects(verifyBuild(net, item));
      }
      await assert.rejects(verifyDeployment(net, deployment, syntheticAccount().address));
      assert.throws(() => network(31337, 'https://sepolia.base.org'));
      assert.throws(() => network(84532, 'http://127.0.0.1:8545'));
      assert.throws(() => network(1 as 84532, 'https://example.org'));
    });

    for (const [exitRank, funds] of expected) {
      await t.test('opening, history and final receipts for exit rank ' + exitRank, async (t) => {
        const holders = Array.from({ length: 5 }, syntheticAccount);
        const now = (await net.client.getBlock()).timestamp;
        const input = await syntheticInput(deployment, now, holders);
        const publicResults: bigint[] = [];
        const manifest = await submitRound(net, deployment, owner, input, (_, receipt) =>
          publicResults.push(receipt.gasUsed),
        );
        assert.equal(publicResults.length, 8);
        const { roundId, sampleApplicationId } = manifest;
        const ref: ReceiptRef = { roundId, applicationId: sampleApplicationId };
        const before = await readReceipt(net, deployment, ref);
        const proof = await verifyRound(net, deployment, manifest);
        assert.deepEqual(proof.receipt, before);
        assert.equal(proof.alternatives, 4);
        const report = await decisions(ref);
        assert.deepEqual(report.current.funds, opening);
        assert.equal(report.lists.length, 5);
        for (const list of report.lists) assert.deepEqual(list.funds, expected.get(list.exitRank));
        assert.deepEqual(report.current.shortages[3], {
          ranks: [1, 2, 3, 4],
          available: ['General', 'Engineering', 'Hostel'],
          excluded: ['First-year'],
        });
        const record = await registration(ref);
        assert.equal(record?.publicMask, 9);
        const verified = await inspect(ref);
        assert.equal(verified.credentialDigest, record?.credentialDigest);
        assert.equal(verified.yesMask, 1);
        assert.equal(verified.noMask, 8);
        assert(isAddressEqual(verified.issuer, input.policy.issuer));
        assert(isAddressEqual(verified.holder, holders[3]!.address));
        await assert.rejects(
          inspect({ ...ref, applicationId: randomId() }),
          /Missing registration/,
        );
        assert.equal(
          record?.credentialDigest,
          credentialDigest(
            domain(31337, deployment.contractAddress),
            input.registrations[3].credential,
          ),
        );
        assert.equal(await registration({ ...ref, applicationId: randomId() }), null);
        await assert.rejects(decisions({ ...ref, applicationId: randomId() }));
        const openHistory = await history(ref);
        assert.deepEqual(openHistory.receipt, before);
        assert.deepEqual(
          openHistory.changes.map((c) => c.phase),
          [Phase.Registering, Phase.Open],
        );
        assert.equal(openHistory.changes[1]?.transactionHash, manifest.openingTx);
        assert.deepEqual(before, {
          included: true,
          rank: 4,
          openingStatus: Status.Waitlisted,
          openingFund: NO_FUND,
          currentStatus: Status.Waitlisted,
          currentFund: NO_FUND,
          reason: Reason.Shortage,
          phase: Phase.Open,
        });
        const unknown = await readReceipt(net, deployment, { ...ref, applicationId: randomId() });
        assert.deepEqual(receiptSchema.parse(unknown), unknown);
        assert(!unknown.included && unknown.rank === 0 && unknown.currentFund === NO_FUND);
        assert.deepEqual((await history({ ...ref, applicationId: randomId() })).changes, []);
        await assert.rejects(history({ ...ref, roundId: randomId() }), /UnknownRound/);
        await assert.rejects(readReceipt(net, deployment, { ...ref, roundId: randomId() }));
        const outsider = syntheticAccount();
        for (const account of [outsider, holders[3]!]) {
          await assert.rejects(
            net.client.simulateContract({
              ...target,
              account,
              functionName: 'withdraw',
              args: [roundId],
            }),
            /NotRecipient/,
          );
        }
        const signer = exitRank ? holders[exitRank - 1]! : outsider;
        assert(!isAddressEqual(signer.address, owner.address));
        await anvil.fund(signer.address);
        if (!exitRank) {
          await anvil.control.setNextBlockTimestamp({ timestamp: input.policy.withdrawalDeadline });
          await anvil.control.mine({ blocks: 1 });
        }
        const tx = exitRank
          ? await withdraw(net, manifest, signer)
          : await finalize(net, manifest, signer);
        assert.equal(tx.status, 'success');
        assert(isAddressEqual(tx.from, signer.address));
        t.diagnostic(
          'Setup gas ' +
            publicResults.reduce((a, b) => a + b, 0n) +
            ', final action gas ' +
            tx.gasUsed,
        );
        const info = await readRound(net, manifest, roundId);
        const audited = await verifyRound(net, deployment, manifest);
        assert.deepEqual(audited.info, info);
        assert.equal(audited.receipt.currentFund, funds[3]);
        const afterExit = await decisions(ref);
        assert.equal(afterExit.current.exitRank, exitRank);
        assert.deepEqual(afterExit.current.funds, funds);
        assert.deepEqual(afterExit.lists, report.lists);
        const finalHistory = await history(ref);
        assert.deepEqual(finalHistory.receipt, audited.receipt);
        assert.deepEqual(finalHistory.changes.slice(0, 2), openHistory.changes);
        assert.equal(finalHistory.changes[2]?.transactionHash, tx.transactionHash);
        assert.equal(info.exitRank, exitRank);
        assert.equal(info.phase, Phase.Final);
        for (const [i, r] of input.registrations.entries()) {
          const receipt = await readReceipt(net, manifest, r.credential);
          assert.deepEqual(receiptSchema.parse(receipt), receipt);
          assert.equal(receipt.openingFund, opening[i]);
          assert.equal(receipt.currentFund, funds[i]);
          const status =
            i + 1 === exitRank
              ? Status.Withdrawn
              : funds[i] === NO_FUND
                ? Status.Waitlisted
                : Status.Offered;
          assert.equal(receipt.currentStatus, status);
          assert.equal(receipt.phase, Phase.Final);
        }
        const logs = await net.client.getContractEvents({
          ...target,
          eventName: 'ReceiptUpdated',
          args: ref,
          fromBlock: BigInt(manifest.deploymentBlock),
          toBlock: 'latest',
          strict: true,
        });
        assert.deepEqual(
          logs.map((l) => l.args.phase),
          [Phase.Registering, Phase.Open, Phase.Final],
        );
        assert.equal(logs[1]?.transactionHash, manifest.openingTx);
        assert.equal(logs[2]?.transactionHash, tx.transactionHash);
        assert.equal(logs[2]?.args.fund, funds[3]);
        assert.equal(
          logs[2]?.args.reason,
          funds[3] === NO_FUND ? Reason.Shortage : Reason.Promoted,
        );
        await assert.rejects(
          net.client.simulateContract({
            ...target,
            account: holders[0]!,
            functionName: 'withdraw',
            args: [roundId],
          }),
          /WrongPhase/,
        );
      });
    }

    await t.test(
      'resume after registration 2, then rerun without sending a duplicate',
      async () => {
        const input = await syntheticInput(
          deployment,
          (await net.client.getBlock()).timestamp,
          Array.from({ length: 5 }, syntheticAccount),
        );
        const progress: string[] = [];
        await assert.rejects(
          submitRound(net, deployment, owner, input, (step) => {
            progress.push(step);
            if (step === 'register 2') throw new Error('stop after confirmation');
          }),
          /stop after confirmation/,
        );
        const partial = await readRound(net, deployment, input.policy.roundId);
        assert.equal(partial.registered, 2);
        const early = await history(input.registrations[1].credential);
        assert.deepEqual(receiptSchema.parse(early.receipt), early.receipt);
        assert.deepEqual(
          early.changes.map((c) => c.phase),
          [Phase.Registering],
        );
        // Exercise registration recovery beyond the public provider's 200-block log limit.
        await anvil.control.mine({ blocks: 401 });
        const first = await submitRound(net, deployment, owner, input, (step) =>
          progress.push(step),
        );
        assert.deepEqual(progress, [
          'createRound',
          'register 1',
          'register 2',
          'register 3',
          'register 4',
          'register 5',
          'freeze',
          'openOffers',
        ]);
        await anvil.control.mine({ blocks: 401 });
        const recoveredHistory = await history(input.registrations[1].credential);
        assert.equal(
          recoveredHistory.changes[0]?.transactionHash,
          early.changes[0]?.transactionHash,
        );
        assert.equal(recoveredHistory.changes[1]?.transactionHash, first.openingTx);
        const second = await submitRound(net, deployment, owner, input, () =>
          assert.fail('must not write'),
        );
        assert.deepEqual(first, second);
        for (const altered of [
          { ...first, contractAddress: owner.address },
          { ...first, openingTx: deployment.deploymentTx },
          { ...first, roundId: randomId() },
          { ...first, sampleApplicationId: input.registrations[2].credential.applicationId },
          { ...first, withdrawalDeadline: '5' },
        ])
          await assert.rejects(verifyRound(net, deployment, altered));
      },
    );

    await t.test('disconnected RPC is an error, with no synthetic fallback', async () => {
      await anvil.close();
      await assert.rejects(
        readReceipt(net, deployment, { roundId: randomId(), applicationId: randomId() }),
      );
    });
  },
);
