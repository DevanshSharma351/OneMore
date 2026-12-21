import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createWalletClient, decodeFunctionData, http, isAddressEqual, keccak256 } from 'viem';
import { baseSepolia, foundry } from 'viem/chains';
import { oneMoreAbi } from '@onemore/shared/abi';
import { FUNDS, Phase, Status } from '@onemore/shared/protocol';
import { startAnvil } from '../deploy/anvil.ts';
import { deploymentFile, records, run } from '../deploy/commands.ts';
import { network, sameDeployment, verifyDeployment } from '../deploy/network.ts';
import { readReceipt, readRound, registrationLogs } from '../round/engine.ts';
import { deploymentSchema, manifestSchema } from '../round/input.ts';
import { expected, opening } from './expected.ts';

const base = network(baseSepolia.id, baseSepolia.rpcUrls.default.http[0]);

// Use confirmed public registrations only. This test never opens a wallet file.
async function registrationHistory(label: string) {
  const file = new URL(label + '.json', records);
  const m = manifestSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  const tx = await base.client.getTransactionReceipt({ hash: m.openingTx });
  assert(tx.status === 'success' && tx.to && isAddressEqual(tx.to, m.contractAddress));
  const ranked = await registrationLogs(base, m, m.roundId, 5, tx.blockNumber);
  assert.equal(ranked[3]!.args.applicationId, m.sampleApplicationId);
  const applications = ranked.map(({ args }) => args);
  async function holder(rank: number) {
    const event = ranked[rank - 1]!;
    const registration = await base.client.getTransaction({ hash: event.transactionHash });
    const call = decodeFunctionData({ abi: oneMoreAbi, data: registration.input });
    assert(call.functionName === 'register');
    const credential = call.args[0];
    assert.equal(credential.rank, rank);
    assert.equal(credential.roundId, m.roundId);
    assert.equal(credential.applicationId, event.args.applicationId);
    return credential.holder;
  }
  return { m, applications, holder, block: tx.blockNumber };
}

await run(async () => {
  const deployment = deploymentSchema.parse(JSON.parse(readFileSync(deploymentFile, 'utf8')));
  await verifyDeployment(base, deployment);
  const isha = await registrationHistory('dev-isha');
  const zoya = await registrationHistory('dev-zoya');
  for (const round of [isha, zoya]) assert(sameDeployment(round.m, deployment));
  const block = isha.block > zoya.block ? isha.block : zoya.block;
  const anvil = await startAnvil(0, block);
  const { net, control } = anvil;
  try {
    // All writes target this fresh loopback process. No credentials, signatures or public gas.
    assert.equal(new URL(anvil.rpc).hostname, '127.0.0.1');
    assert.equal(await net.client.getChainId(), foundry.id);
    const fork = await net.client.getBlock();
    assert.equal(fork.number, block);
    const address = deployment.contractAddress;
    const code = await net.client.getCode({ address });
    assert(code && keccak256(code) === deployment.runtimeCodeHash);
    const local = createWalletClient({ chain: foundry, transport: http(anvil.rpc) });
    console.log('Local Anvil replay of Base Sepolia block', block.toString());
    const rows = [];
    for (const [exit, funds] of expected) {
      const { m, holder, applications } = exit === 5 ? zoya : isha;
      const read = () => Promise.all(applications.map((ref) => readReceipt(net, deployment, ref)));
      const state = await readRound(net, deployment, m.roundId);
      assert.equal(state.phase, Phase.Open);
      const before = await read();
      assert.deepEqual(
        before.map((r) => r.currentFund),
        opening,
      );
      const account = await holder(exit || 4);
      const snapshot = await control.snapshot();
      await anvil.fund(account);
      await control.impersonateAccount({ address: account });
      await control.setNextBlockTimestamp({
        timestamp: exit ? fork.timestamp + 1n : state.withdrawalDeadline,
      });
      const hash = await local.writeContract({
        address,
        account,
        abi: oneMoreAbi,
        functionName: exit ? 'withdraw' : 'finalize',
        args: [m.roundId],
        gas: 150_000n,
      });
      const tx = await net.client.waitForTransactionReceipt({ hash, timeout: 20_000 });
      assert.equal(tx.status, 'success');
      const after = await read();
      assert.deepEqual(
        after.map((r) => r.openingFund),
        opening,
      );
      assert.deepEqual(
        after.map((r) => r.currentFund),
        funds,
      );
      assert(after.every((r) => r.phase === Phase.Final));
      assert.equal((await readRound(net, deployment, m.roundId)).exitRank, exit);
      rows.push({
        Scenario: ['Deadline', 'Meera exits', 'Arjun exits', 'Isha exits', '', 'Zoya exits'][exit],
        Kabir: FUNDS[after[3]!.currentFund] ?? 'Waitlisted',
        Funded: after.filter((r) => r.currentStatus === Status.Offered).length,
        Gas: tx.gasUsed.toString(),
      });
      await control.stopImpersonatingAccount({ address: account });
      await control.revert({ id: snapshot });
      assert.equal(await net.client.getBlockNumber(), block);
      assert.equal((await readRound(net, deployment, m.roundId)).phase, Phase.Open);
    }
    console.table(rows);
    console.log('All five receipts matched after every scenario. No public transaction sent.');
  } finally {
    await anvil.close();
  }
});
