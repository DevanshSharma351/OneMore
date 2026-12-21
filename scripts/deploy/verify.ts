import { readdirSync } from 'node:fs';
import { deploymentSchema, manifestSchema } from '../round/input.ts';
import { verifyRound } from '../round/verify.ts';
import { deploymentTarget, readPublicRecord, run } from './commands.ts';
import { publicTestnet, verifyBuild } from './network.ts';

await run(async () => {
  const { positional, deploymentFile, records } = deploymentTarget(process.argv.slice(2));
  if (positional.length) throw new Error('Usage: npm run verify:base [-- --pitch]');
  const deployment = deploymentSchema.parse(readPublicRecord(deploymentFile));
  const net = publicTestnet();
  const tx = await verifyBuild(net, deployment);
  console.log(
    'Creation bytecode, runtime and coordinator verified · block',
    tx.blockNumber.toString(),
  );
  for (const name of readdirSync(records).sort()) {
    if (!name.endsWith('.json') || name === 'contract.json') continue;
    const manifest = manifestSchema.parse(readPublicRecord(new URL(name, records)));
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
