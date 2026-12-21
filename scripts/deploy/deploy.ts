import { existsSync, writeFileSync } from 'node:fs';
import { formatEther, isAddressEqual, type Hex } from 'viem';
import { deploymentSchema } from '../round/input.ts';
import { deploymentTarget, publicRecord, readPublicRecord, run } from './commands.ts';
import { confirmDeployment, deploy, publicTestnet, verifyBuild } from './network.ts';
import { coordinator, privateDirectory, readPrivateFile } from './wallet.ts';

await run(async () => {
  const { positional, deploymentFile, privatePrefix, pitch } = deploymentTarget(
    process.argv.slice(2),
  );
  if (positional.length) throw new Error('Usage: npm run deploy:base [-- --pitch]');
  const net = publicTestnet();
  const owner = coordinator();
  await net.checkChain();
  const balance = await net.client.getBalance({ address: owner.address });
  console.log(
    'Base Sepolia ·',
    pitch ? 'pitch' : 'development',
    '·',
    owner.address,
    '·',
    formatEther(balance),
    'test ETH',
  );
  const pending = new URL(privatePrefix + 'base-sepolia-deployment.tx', privateDirectory);
  if (existsSync(deploymentFile)) {
    const deployment = deploymentSchema.parse(readPublicRecord(deploymentFile));
    const tx = await verifyBuild(net, deployment);
    if (!isAddressEqual(tx.from, owner.address)) throw new Error('Unexpected deployment owner.');
    console.log('Verified existing OneMore contract', deployment.contractAddress);
    return;
  }
  if (!existsSync(pending) && balance === 0n)
    throw new Error('Fund the coordinator with Base Sepolia test ETH first.');
  async function recover() {
    const hash = readPrivateFile(pending).trim();
    if (!/^0x[0-9a-f]{64}$/.test(hash)) throw new Error('Invalid saved deployment transaction.');
    const receipt = await net.client.getTransactionReceipt({ hash: hash as Hex });
    return confirmDeployment(net, owner.address, receipt);
  }
  const { deployment, gasUsed } = existsSync(pending)
    ? await recover()
    : await deploy(net, owner, (hash) => {
        writeFileSync(pending, hash, { flag: 'wx', mode: 0o600 });
        console.log('Submitted https://sepolia.basescan.org/tx/' + hash);
      });
  publicRecord(deploymentFile, deploymentSchema.parse(deployment));
  console.log('Deployed and checked', deployment.contractAddress, '· gas', gasUsed.toString());
});
