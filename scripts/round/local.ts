import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import {
  FUNDS,
  NO_FUND,
  Phase,
  Status,
  type Receipt,
  type RoundManifest,
} from '@onemore/shared/protocol';
import { startPreview } from './preview/server.ts';
import { startAnvil } from '../deploy/anvil.ts';
import { deploy } from '../deploy/network.ts';
import { finalize, readReceipt, withdraw, submitRound } from './engine.ts';
import { serialize } from './input.ts';
import { syntheticAccount, syntheticInput } from './synthetic.ts';

const names = ['Meera', 'Arjun', 'Isha', 'Kabir', 'Zoya'];
const display = (r: Receipt) =>
  r.currentStatus === Status.Withdrawn
    ? 'Left'
    : r.currentFund === NO_FUND
      ? 'Waiting'
      : FUNDS[r.currentFund];

async function main() {
  const interactive = process.argv.includes('--interactive');
  const anvil = await startAnvil(interactive ? 8545 : 0);
  const { net } = anvil;
  const owner = syntheticAccount();
  const sessionFiles = new Map<URL, string>();
  let preview: Awaited<ReturnType<typeof startPreview>> | undefined;
  try {
    await anvil.fund(owner.address);
    const { deployment, gasUsed } = await deploy(net, owner);
    console.log('Anvil · 31337 · ' + anvil.rpc);
    console.log('OneMore ' + deployment.contractAddress + ' · deployment gas ' + gasUsed);
    const makeRound = async () => {
      const holders = Array.from({ length: 5 }, syntheticAccount);
      const input = await syntheticInput(
        deployment,
        (await net.client.getBlock()).timestamp,
        holders,
      );
      const manifest = await submitRound(net, deployment, owner, input);
      const list = () =>
        Promise.all(input.registrations.map((r) => readReceipt(net, manifest, r.credential)));
      async function leave(rank: number) {
        const holder = holders[rank - 1]!;
        await anvil.fund(holder.address);
        return withdraw(net, manifest, holder);
      }
      return { manifest, list, leave };
    };

    if (!interactive) {
      const rows = [];
      for (const rank of [1, 2, 3, 5, 0]) {
        const round = await makeRound();
        if (!rows.length) rows.push(row('Opening', await round.list()));
        if (!rank) {
          await anvil.control.setNextBlockTimestamp({
            timestamp: BigInt(round.manifest.withdrawalDeadline),
          });
          await anvil.control.mine({ blocks: 1 });
        }
        const tx = rank ? await round.leave(rank) : await finalize(net, round.manifest, owner);
        const receipts = await round.list();
        if (!receipts.every((r) => r.phase === Phase.Final))
          throw new Error('Expected a final round.');
        rows.push(row(rank ? names[rank - 1] + ' exits' : 'No exit', receipts, Number(tx.gasUsed)));
      }
      console.table(rows);
      console.log(
        'Each exit used a fresh signed round. All results were read back from the contract.',
      );
      return;
    }

    const dir = new URL('../../packages/shared/deployments/31337/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    const rounds = { isha: await makeRound(), zoya: await makeRound() };
    async function show(name: string, manifest: RoundManifest) {
      const r = await readReceipt(net, manifest, {
        roundId: manifest.roundId,
        applicationId: manifest.sampleApplicationId,
      });
      console.log(
        name +
          ' · rank ' +
          r.rank +
          ' · ' +
          display(r) +
          ' · ' +
          (r.phase === Phase.Final ? 'final' : 'open'),
      );
    }
    for (const [label, r] of Object.entries(rounds)) {
      const file = new URL(label + '.json', dir);
      const contents = serialize(r.manifest);
      writeFileSync(file, contents);
      sessionFiles.set(file, contents);
      await show(label, r.manifest);
    }
    preview = await startPreview(
      net,
      deployment,
      { isha: rounds.isha.manifest, zoya: rounds.zoya.manifest },
      process.argv.includes('--phone'),
    );
    console.log('Open the read-only receipt preview · ' + preview.origin.href);
    console.log('Read the two local manifests in packages/shared/deployments/31337/.');
    console.log('Type isha or zoya to withdraw once, read to refresh, or quit to stop.');
    const lines = createInterface({ input: stdin, output: stdout });
    const stop = () => lines.close();
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    try {
      for await (const line of lines) {
        const command = line.trim().toLowerCase();
        if (command === 'quit') break;
        if (command === 'read') {
          for (const [label, r] of Object.entries(rounds)) await show(label, r.manifest);
        } else if (command === 'isha' || command === 'zoya') {
          const r = rounds[command];
          const before = await r.list();
          if (before[3]?.phase === Phase.Final) {
            console.log('This round is already final. Restart for a fresh round.');
            continue;
          }
          const tx = await r.leave(command === 'isha' ? 3 : 5);
          console.log('Confirmed ' + tx.transactionHash);
          console.table([
            row('Opening', before),
            row(
              command === 'isha' ? 'Isha exits' : 'Zoya exits',
              await r.list(),
              Number(tx.gasUsed),
            ),
          ]);
          await show(command, r.manifest);
        } else console.log('Commands: isha, zoya, read, quit');
      }
    } finally {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
      lines.close();
    }
  } finally {
    try {
      await Promise.all([preview?.close(), anvil.close()]);
    } finally {
      // A local manifest is valid only during this session. Leave changed files alone.
      for (const [file, contents] of sessionFiles) {
        try {
          if (readFileSync(file, 'utf8') === contents) unlinkSync(file);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      }
    }
  }
}

function row(scenario: string, receipts: Receipt[], gas?: number) {
  return {
    Scenario: scenario,
    ...Object.fromEntries(receipts.map((r, i) => [names[i], display(r)])),
    Funded: receipts.filter((r) => r.currentStatus === Status.Offered).length,
    'Action gas': gas ?? '—',
  };
}

await main();
