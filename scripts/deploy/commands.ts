import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BaseError, ContractFunctionRevertedError } from 'viem';
import { ZodError } from 'zod';
import { serialize } from '../round/input.ts';

export const records = new URL('../../packages/shared/deployments/84532/', import.meta.url);
export const deploymentFile = new URL('contract.json', records);

/** An explicit flag keeps a pitch deployment separate from the published dev records. */
export function deploymentTarget(args: readonly string[]) {
  const pitch = args.at(-1) === '--pitch';
  const positional = pitch ? args.slice(0, -1) : args;
  if (positional.some((arg) => arg.startsWith('-')))
    throw new Error('Unknown option. Use --pitch once at the end for a separate deployment.');
  const directory = pitch ? new URL('pitch/', records) : records;
  return {
    positional,
    pitch,
    records: directory,
    deploymentFile: new URL('contract.json', directory),
    privatePrefix: pitch ? 'pitch.' : '',
  };
}

export function readPublicRecord(path: URL): unknown {
  if (!existsSync(path)) {
    const scope = path.pathname.includes('/84532/pitch/')
      ? 'pitch'
      : path.pathname.includes('/31337/')
        ? 'local Anvil'
        : 'development';
    throw new Error(
      'Missing ' +
        scope +
        ' manifest ' +
        path.pathname.split('/').at(-1) +
        '. Check the deployment and round label.',
    );
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function publicRecord(path: URL, value: unknown) {
  const json = serialize(value);
  if (existsSync(path)) {
    if (readFileSync(path, 'utf8') === json) return;
    throw new Error('An existing manifest differs. Use a fresh round label.');
  }
  mkdirSync(new URL('.', path), { recursive: true });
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
