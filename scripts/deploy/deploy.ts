import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { formatEther, isAddressEqual, type Hex } from 'viem';
import { deploymentSchema } from '../round/input.ts';
import { deploymentFile, publicRecord, run } from './commands.ts';
import { confirmDeployment, deploy, publicTestnet, verifyBuild } from './network.ts';
import { coordinator, privateDirectory, readPrivateFile } from './wallet.ts';

await run(async () => {
  const net = publicTestnet();
  const owner = coordinator();
  await net.checkChain();
  const balance = await net.client.getBalance({ address: owner.address });
  console.log('Base Sepolia ·', owner.address, '·', formatEther(balance), 'test ETH');
  const pending = new URL('base-sepolia-deployment.tx', privateDirectory);
  if (existsSync(deploymentFile)) {
    const deployment = deploymentSchema.parse(JSON.parse(readFileSync(deploymentFile, 'utf8')));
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
