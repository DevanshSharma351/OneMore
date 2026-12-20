import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BaseError, ContractFunctionRevertedError } from 'viem';
import { ZodError } from 'zod';
import { serialize } from '../round/input.ts';

export const records = new URL('../../packages/shared/deployments/84532/', import.meta.url);
export const deploymentFile = new URL('contract.json', records);

export function publicRecord(path: URL, value: unknown) {
  const json = serialize(value);
  if (existsSync(path)) {
    if (readFileSync(path, 'utf8') === json) return;
    throw new Error('An existing manifest differs. Use a fresh round label.');
  }
  mkdirSync(records, { recursive: true });
  writeFileSync(path, json, { flag: 'wx' });
}

// Do not print provider URLs, signed payloads, private input files, or wallet internals.
export async function run(main: () => Promise<void>) {
  try {
    await main();
  } catch (error) {
    process.exitCode = 1;
    if (error instanceof BaseError) {
      const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
      if (revert instanceof ContractFunctionRevertedError) {
        console.error('Contract rejected the request:', revert.data?.errorName ?? 'reverted');
      } else
        console.error(
          'RPC or transaction failed. Check the pinned network, funding and confirmed history before retrying.',
        );
    } else if (error instanceof SyntaxError || error instanceof ZodError) {
      console.error('Malformed deployment or round file. Check the v1 format.');
    } else if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
      console.error('File missing. Check the deployment, label and local test wallet.');
    } else if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') {
      console.error('A file already exists. Choose a new label or resume the existing input.');
    } else {
      console.error(error instanceof Error ? error.message : 'Operation failed.');
    }
  }
}
