import { existsSync, readFileSync } from 'node:fs';
import { baseSepolia } from 'viem/chains';
import { BASE_SEPOLIA_CHAIN_ID } from '@onemore/shared/protocol';
import { deploymentFile, records, run } from '../../deploy/commands.ts';
import { network, verifyDeployment } from '../../deploy/network.ts';
import { deploymentSchema, manifestSchema } from '../input.ts';
import { startPreview } from './server.ts';

await run(async () => {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--phone'))
    throw new Error('Usage: npm run preview:base [-- --phone]');

  function load(file: URL) {
    if (!existsSync(file))
      throw new Error(
        'Missing public manifest. Fetch the confirmed Base Sepolia development rounds or run npm run local.',
      );
    return JSON.parse(readFileSync(file, 'utf8'));
  }
  const deployment = deploymentSchema.parse(load(deploymentFile));
  const rounds = {
    isha: manifestSchema.parse(load(new URL('dev-isha.json', records))),
    zoya: manifestSchema.parse(load(new URL('dev-zoya.json', records))),
  };
  const net = network(BASE_SEPOLIA_CHAIN_ID, baseSepolia.rpcUrls.default.http[0]);
  await verifyDeployment(net, deployment);
  const preview = await startPreview(net, deployment, rounds, args.includes('--phone'));
  console.log('Base Sepolia · Read-only preview ·', preview.origin.href);
  console.log(
    'The browser reads the public chain directly. Press Ctrl+C to stop sharing the page.',
  );
  const stop = () => void preview.close();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
});
