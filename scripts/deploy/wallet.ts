import {
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
  lstatSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import type { Hex } from 'viem';

export const privateDirectory = new URL('../../.local/', import.meta.url);
const coordinatorFile = new URL('base-sepolia-coordinator.key', privateDirectory);

export function ensurePrivateDirectory() {
  mkdirSync(privateDirectory, { recursive: true, mode: 0o700 });
  const dir = lstatSync(privateDirectory);
  if (!dir.isDirectory() || (dir.mode & 0o077) !== 0) {
    throw new Error('Use a private .local directory with mode 0700.');
  }
}

export function readPrivateFile(file: URL): string {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.nlink !== 1) {
      throw new Error('Private input must be a regular file with mode 0600.');
    }
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

/** Disposable Base Sepolia coordinator only. Never import a personal wallet. */
export function coordinator() {
  ensurePrivateDirectory();
  const raw = readPrivateFile(coordinatorFile).trim();
  if (!/^0x[0-9a-f]{64}$/.test(raw)) throw new Error('Invalid test coordinator file.');
  try {
    return privateKeyToAccount(raw as Hex);
  } catch {
    throw new Error('Invalid test coordinator key.');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  ensurePrivateDirectory();
  try {
    writeFileSync(coordinatorFile, generatePrivateKey(), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  console.log('Base Sepolia test coordinator (84532):', coordinator().address);
  console.log('Test ETH only. Private key kept in .local/ with owner-only permissions.');
}
