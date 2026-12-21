import { readFileSync, readdirSync } from 'node:fs';
import { deploymentSchema, manifestSchema } from '../round/input.ts';
import { verifyRound } from '../round/verify.ts';
import { deploymentFile, records, run } from './commands.ts';
import { publicTestnet, verifyBuild } from './network.ts';

await run(async () => {
  const deployment = deploymentSchema.parse(JSON.parse(readFileSync(deploymentFile, 'utf8')));
  const net = publicTestnet();
  const tx = await verifyBuild(net, deployment);
  console.log(
    'Creation bytecode, runtime and coordinator verified · block',
    tx.blockNumber.toString(),
  );
  for (const name of readdirSync(records).sort()) {
    if (!name.endsWith('.json') || name === 'contract.json') continue;
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(new URL(name, records), 'utf8')));
    const { blockNumber, receipt, info, alternatives } = await verifyRound(
      net,
      deployment,
      manifest,
    );
    console.log(
      name,
      '· checked at block',
      blockNumber.toString(),
      '· alternatives',
      alternatives,
      '· exit',
      info.exitRank,
      '· rank',
      receipt.rank,
      '· status',
      receipt.currentStatus,
      '· fund',
      receipt.currentFund,
    );
  }
});
