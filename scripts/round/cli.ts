import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isAddressEqual, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { Phase, type RoundManifest } from '@onemore/shared/protocol';
import { deploymentFile, publicRecord, records, run } from '../deploy/commands.ts';
import { network, publicTestnet, verifyDeployment, type Network } from '../deploy/network.ts';
import {
  coordinator,
  ensurePrivateDirectory,
  privateDirectory,
  readPrivateFile,
} from '../deploy/wallet.ts';
import { finalize, readReceipt, readRound, submitRound, withdraw } from './engine.ts';
import { deploymentSchema, manifestSchema, parseInput, preflight, serialize } from './input.ts';
import { syntheticInput } from './synthetic.ts';

async function show(net: Network, manifest: RoundManifest) {
  await verifyDeployment(net, manifest);
  const receipt = await readReceipt(net, manifest, {
    roundId: manifest.roundId,
    applicationId: manifest.sampleApplicationId,
  });
  if (!receipt.included || receipt.rank !== 4)
    throw new Error('Unexpected sample application. Check the manifest.');
  console.log(serialize(receipt).trim());
}

function storedHolder(file: URL, rank: number) {
  const raw: unknown = JSON.parse(readPrivateFile(file));
  if (!Array.isArray(raw) || raw.length !== 5 || !/^0x[0-9a-f]{64}$/.test(raw[rank - 1]))
    throw new Error('Invalid test holder file.');
  try {
    return privateKeyToAccount(raw[rank - 1] as Hex);
  } catch {
    throw new Error('Invalid test holder key.');
  }
}

await run(async () => {
  const [command, label, arg, ...extra] = process.argv.slice(2);
  if (
    !command ||
    !label ||
    !/^[a-z][a-z0-9-]{0,39}$/.test(label) ||
    label === 'contract' ||
    extra.length ||
    !['prepare', 'check', 'publish', 'read', 'read-local', 'withdraw', 'finalize'].includes(
      command,
    ) ||
    (command !== 'withdraw' && arg !== undefined)
  ) {
    throw new Error(
      'Usage: npm run round -- prepare|check|publish|read|read-local|withdraw|finalize <label> [recipient rank for withdraw]',
    );
  }
  const local = command === 'read-local';
  const net = local ? network(31337, 'http://127.0.0.1:8545') : publicTestnet();
  const manifestFile = new URL(label + '.json', local ? new URL('../31337/', records) : records);
  const inputFile = new URL(label + '.round.json', privateDirectory);
  const holdersFile = new URL(label + '.holders.json', privateDirectory);

  if (command === 'read' || local) {
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(manifestFile, 'utf8')));
    await show(net, manifest);
    return;
  }

  const deployment = deploymentSchema.parse(JSON.parse(readFileSync(deploymentFile, 'utf8')));
  await verifyDeployment(net, deployment);
  const now = (await net.client.getBlock()).timestamp;
  ensurePrivateDirectory();
  if (command === 'prepare') {
    if (existsSync(inputFile) || existsSync(holdersFile) || existsSync(manifestFile))
      throw new Error('Choose a fresh label. Existing inputs are never overwritten.');
    const keys = Array.from({ length: 5 }, () => generatePrivateKey());
    const holders = keys.map((key) => privateKeyToAccount(key));
    const input = await syntheticInput(deployment, now, holders, now + 14n * 86400n);
    await preflight(input, deployment, now);
    writeFileSync(holdersFile, serialize(keys), { flag: 'wx', mode: 0o600 });
    writeFileSync(inputFile, serialize(input), { flag: 'wx', mode: 0o600 });
    console.log(
      'Prepared',
      label,
      '· registration closes',
      new Date(Number(input.policy.registrationDeadline) * 1000).toISOString(),
    );
    console.log('Synthetic test wallets and round input saved only in .local/.');
    return;
  }

  if (command === 'check' || command === 'publish') {
    const input = parseInput(readPrivateFile(inputFile));
    if (command === 'check') {
      const plan = await preflight(input, deployment, now);
      console.log(
        'Signatures, consent and evidence checked ·',
        plan.alternatives.length,
        'alternatives · no writes',
      );
      return;
    }
    if (existsSync(manifestFile)) {
      const saved = manifestSchema.parse(JSON.parse(readFileSync(manifestFile, 'utf8')));
      if (saved.roundId !== input.policy.roundId)
        throw new Error('Label already used by a different round.');
    }
    const manifest = await submitRound(net, deployment, coordinator(), input, (step, tx) => {
      console.log(
        step,
        '· gas',
        tx.gasUsed.toString(),
        '· https://sepolia.basescan.org/tx/' + tx.transactionHash,
      );
    });
    publicRecord(manifestFile, manifestSchema.parse(manifest));
    console.log('Published packages/shared/deployments/84532/' + label + '.json');
    await show(net, manifest);
    return;
  }

  const manifest = manifestSchema.parse(JSON.parse(readFileSync(manifestFile, 'utf8')));
  if (
    !isAddressEqual(manifest.contractAddress, deployment.contractAddress) ||
    manifest.runtimeCodeHash !== deployment.runtimeCodeHash
  )
    throw new Error('Manifest is for a different contract.');
  const round = await readRound(net, manifest, manifest.roundId);
  if (round.phase !== Phase.Open) throw new Error('Round is not open.');
  if (command === 'withdraw') {
    if (!arg || !/^[1-5]$/.test(arg)) throw new Error('Specify the original recipient rank.');
    const rank = Number(arg);
    const input = parseInput(readPrivateFile(inputFile));
    const holder = storedHolder(holdersFile, rank);
    const credential = input.registrations[rank - 1]!.credential;
    if (
      credential.roundId !== manifest.roundId ||
      !isAddressEqual(credential.holder, holder.address)
    ) {
      throw new Error('Holder file and round do not match.');
    }
    if (now >= round.withdrawalDeadline) throw new Error('Withdrawal window closed.');
    if (!(await net.client.getBalance({ address: holder.address }))) {
      throw new Error(
        'Supply Base Sepolia test gas to this synthetic recipient first: ' + holder.address,
      );
    }
    const tx = await withdraw(net, manifest, holder);
    console.log('Withdrawal confirmed https://sepolia.basescan.org/tx/' + tx.transactionHash);
  } else {
    if (now < round.withdrawalDeadline) throw new Error('Wait until the withdrawal deadline.');
    const tx = await finalize(net, manifest, coordinator());
    console.log('Finalized https://sepolia.basescan.org/tx/' + tx.transactionHash);
  }
  await show(net, manifest);
});
