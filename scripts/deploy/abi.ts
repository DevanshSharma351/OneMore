import { readFileSync, writeFileSync } from 'node:fs';
import type { Abi } from 'viem';

const source = new URL('../../contracts/out/OneMore.sol/OneMore.json', import.meta.url);
const output = new URL('../../packages/shared/src/generated/oneMore.ts', import.meta.url);
const { abi }: { abi: Abi } = JSON.parse(readFileSync(source, 'utf8'));
if (!abi.some((item) => 'name' in item && item.name === 'getReceipt')) {
  throw new Error('The OneMore artifact does not contain getReceipt.');
}
const generated = [
  '// Generated from contracts/src/OneMore.sol by npm run build. Do not edit.',
  'export const oneMoreAbi = [',
  ...abi.map((item) => '  ' + JSON.stringify(item) + ','),
  '] as const;',
  '',
].join('\n');
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== generated) {
    throw new Error('Contract ABI changed. Run npm run build and review the diff.');
  }
} else {
  writeFileSync(output, generated);
}
