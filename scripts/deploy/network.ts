import { readFileSync } from 'node:fs';
import {
  createPublicClient,
  createWalletClient,
  encodeDeployData,
  getAddress,
  http,
  isAddressEqual,
  keccak256,
  parseEther,
  type Address,
  type Hex,
  type LocalAccount,
  type TransactionReceipt,
} from 'viem';
import { baseSepolia, foundry } from 'viem/chains';
import { oneMoreAbi } from '@onemore/shared/abi';
import {
  BASE_SEPOLIA_CHAIN_ID,
  FUND_RULES_HASH,
  LOCAL_CHAIN_ID,
  SCHEMA_VERSION,
  type ChainId,
  type Deployment,
} from '@onemore/shared/protocol';

export function network(chainId: ChainId, rpc: string) {
  const target = new URL(rpc);
  if (chainId === LOCAL_CHAIN_ID) {
    if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1') {
      throw new Error('Local mode requires a loopback Anvil RPC.');
    }
  } else if (chainId !== BASE_SEPOLIA_CHAIN_ID || target.protocol !== 'https:') {
    throw new Error('This prototype supports only Anvil and Base Sepolia over HTTPS.');
  }
  const chain = chainId === LOCAL_CHAIN_ID ? foundry : baseSepolia;
  const transport = http(rpc, { retryCount: chainId === LOCAL_CHAIN_ID ? 0 : 2, timeout: 12_000 });
  const client = createPublicClient({
    chain,
    transport,
    pollingInterval: chainId === LOCAL_CHAIN_ID ? 50 : 1_500,
    cacheTime: 0,
  });
  async function checkChain() {
    if ((await client.getChainId()) !== chainId)
      throw new Error('RPC chain mismatch. Refusing to continue.');
  }

  // Only contract creation or contract calls with zero ETH value. No arbitrary
  // token approvals or balance transfers are needed for the decision engine.
  async function send(
    sender: LocalAccount,
    data: Hex,
    to?: Address,
    submitted?: (hash: Hex) => void,
  ): Promise<TransactionReceipt> {
    await checkChain();
    const wallet = createWalletClient({ chain, transport, account: sender });
    const tx = { account: sender, data, ...(to ? { to } : {}) };
    const gas = ((await client.estimateGas(tx)) * 12n) / 10n;
    const fees = await client.estimateFeesPerGas({ type: 'eip1559' });
    if (chainId === BASE_SEPOLIA_CHAIN_ID && gas * fees.maxFeePerGas > parseEther('0.00025')) {
      throw new Error('Execution fee cap exceeded. Wait for lower Base Sepolia gas.');
    }
    const hash = await wallet.sendTransaction({ ...tx, ...fees, gas, chain });
    submitted?.(hash);
    try {
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 90_000 });
      if (receipt.status !== 'success') throw new Error('Transaction reverted');
      return receipt;
    } catch {
      throw new Error('Check transaction ' + hash + ' before retrying. Confirmation failed.');
    }
  }

  return { chainId, client, checkChain, send };
}
export type Network = ReturnType<typeof network>;

export function publicTestnet() {
  return network(
    BASE_SEPOLIA_CHAIN_ID,
    process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org',
  );
}

export function creationData(): Hex {
  const path = new URL('../../contracts/out/OneMore.sol/OneMore.json', import.meta.url);
  const { bytecode, abi } = JSON.parse(readFileSync(path, 'utf8'));
  if (!bytecode.object?.startsWith('0x') || JSON.stringify(abi) !== JSON.stringify(oneMoreAbi)) {
    throw new Error('Rebuild the OneMore artifact before deploying.');
  }
  return encodeDeployData({ abi: oneMoreAbi, bytecode: bytecode.object });
}

export function sameDeployment(a: Deployment, b: Deployment) {
  return (
    a.schemaVersion === b.schemaVersion &&
    a.chainId === b.chainId &&
    isAddressEqual(a.contractAddress, b.contractAddress) &&
    a.deploymentTx === b.deploymentTx &&
    a.deploymentBlock === b.deploymentBlock &&
    a.runtimeCodeHash === b.runtimeCodeHash
  );
}

/** Rebuild the manifest from the mined CREATE and this checkout's compiler output. */
export async function verifyBuild(net: Network, deployment: Deployment) {
  await net.checkChain();
  const receipt = await net.client.getTransactionReceipt({ hash: deployment.deploymentTx });
  const actual = await confirmDeployment(net, receipt.from, receipt);
  if (!sameDeployment(actual.deployment, deployment))
    throw new Error('Deployment manifest differs from the confirmed build.');
  return receipt;
}

export async function verifyDeployment(net: Network, deployment: Deployment, owner?: Address) {
  const { client } = net;
  if (deployment.schemaVersion !== SCHEMA_VERSION || deployment.chainId !== net.chainId) {
    throw new Error('Incompatible deployment manifest.');
  }
  await net.checkChain();
  const address = deployment.contractAddress;
  const code = await client.getCode({ address });
  if (!code || code === '0x' || keccak256(code) !== deployment.runtimeCodeHash) {
    throw new Error('Contract code does not match the deployment manifest.');
  }
  const target = { address, abi: oneMoreAbi };
  const [coordinator, rules, receipt] = await Promise.all([
    client.readContract({ ...target, functionName: 'coordinator' }),
    client.readContract({ ...target, functionName: 'FUND_RULES_HASH' }),
    client.getTransactionReceipt({ hash: deployment.deploymentTx }),
  ]);
  if (
    rules !== FUND_RULES_HASH ||
    !receipt.contractAddress ||
    !isAddressEqual(receipt.contractAddress, address) ||
    receipt.blockNumber.toString() !== deployment.deploymentBlock ||
    receipt.status !== 'success' ||
    !isAddressEqual(receipt.from, coordinator) ||
    (owner && !isAddressEqual(owner, coordinator))
  ) {
    throw new Error('Deployment identity or coordinator mismatch.');
  }
}

export async function deploy(net: Network, account: LocalAccount, submitted?: (hash: Hex) => void) {
  const receipt = await net.send(account, creationData(), undefined, submitted);
  return confirmDeployment(net, account.address, receipt);
}

export async function confirmDeployment(net: Network, owner: Address, receipt: TransactionReceipt) {
  if (!receipt.contractAddress) throw new Error('No contract address in the deployment receipt.');
  const transaction = await net.client.getTransaction({ hash: receipt.transactionHash });
  if (
    transaction.input !== creationData() ||
    transaction.to ||
    !isAddressEqual(owner, transaction.from)
  ) {
    throw new Error('Deployment transaction does not match the local build and coordinator.');
  }
  const address = getAddress(receipt.contractAddress);
  const code = await net.client.getCode({ address });
  if (!code || code === '0x') throw new Error('No contract code found at ' + address);
  const deployment: Deployment = {
    schemaVersion: SCHEMA_VERSION,
    chainId: net.chainId,
    contractAddress: address,
    deploymentBlock: receipt.blockNumber.toString(),
    deploymentTx: receipt.transactionHash,
    runtimeCodeHash: keccak256(code),
  };
  await verifyDeployment(net, deployment, owner);
  return { deployment, gasUsed: receipt.gasUsed };
}
