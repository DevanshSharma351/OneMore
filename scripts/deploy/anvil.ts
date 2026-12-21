import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { createTestClient, http, parseEther, type Address } from 'viem';
import { baseSepolia, foundry } from 'viem/chains';
import { network } from './network.ts';

async function freePort(port: number) {
  const server = createServer();
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  server.close();
  await once(server, 'close');
  if (!address || typeof address === 'string') throw new Error('Unable to allocate local port');
  return address.port;
}

export async function startAnvil(port = 0, baseForkBlock?: bigint) {
  const chosen = await freePort(port);
  const rpc = 'http://127.0.0.1:' + chosen;
  const child = spawn(
    'anvil',
    [
      '--host',
      '127.0.0.1',
      '--port',
      String(chosen),
      '--chain-id',
      '31337',
      '--hardfork',
      'cancun',
      '--mnemonic-random',
      '12',
      '--accounts',
      '0',
      ...(baseForkBlock === undefined
        ? []
        : [
            '--fork-url',
            baseSepolia.rpcUrls.default.http[0],
            '--fork-block-number',
            baseForkBlock.toString(),
            '--no-storage-caching',
          ]),
      '--quiet',
    ],
    { stdio: 'ignore' },
  );
  let failure: Error | undefined;
  child.on('error', (error) => {
    failure = error;
  });
  const net = network(31337, rpc);
  const control = createTestClient({
    chain: foundry,
    mode: 'anvil',
    transport: http(rpc, { retryCount: 0 }),
  });
  const fund = (address: Address) => control.setBalance({ address, value: parseEther('1') });
  const onExit = () => {
    child.kill();
  };
  process.once('exit', onExit);
  async function close() {
    process.off('exit', onExit);
    if (child.exitCode === null && child.signalCode === null && !failure) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
  try {
    const attempts = baseForkBlock === undefined ? 100 : 400;
    for (let i = 0; i < attempts; i++) {
      await delay(50);
      if (failure || child.exitCode !== null)
        throw new Error('Anvil failed to start. Check Foundry and the port.');
      try {
        await net.checkChain();
        return { net, rpc, fund, control, close };
      } catch {
        /* wait for startup */
      }
    }
    throw new Error('Timed out starting a loopback Anvil node.');
  } catch (error) {
    await close();
    throw error;
  }
}
