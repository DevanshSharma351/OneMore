/** Holder storage and signing. Synthetic testnet kits only: never import a real wallet key. */
import {
  createWalletClient,
  custom,
  isAddressEqual,
  type Address,
  type EIP1193Provider,
  type Hex,
  type WalletClient,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import { z } from 'zod';
import type { HolderBundle, TypedSigner } from '@onemore/credentials';
import { parseBundle, toJson } from '@onemore/credentials/codec';
import { publicTransport } from '@onemore/ui/chain';
import { deployment } from './config.ts';

export interface Kit {
  label: string;
  bundle: HolderBundle;
  testHolderKey?: Hex;
}

const KITS = 'onemore.student.kits';
const kitFile = z.object({
  kind: z.literal('onemore/student-kit'),
  label: z.string().regex(/^[a-z][a-z0-9 -]{0,30}$/i),
  bundle: z.unknown(),
  testHolderKey: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/)
    .optional(),
});

/** Accepts the issuer's student kit or a bare holder bundle (for a browser wallet). */
export function parseKit(json: string): Kit {
  const raw = JSON.parse(json) as { kind?: unknown };
  let kit: Kit;
  if (raw.kind === 'onemore/student-kit') {
    const k = kitFile.parse(raw);
    // Issuer files use lowercase names. Show them as names.
    const label = k.label[0]!.toUpperCase() + k.label.slice(1);
    kit = { label, bundle: parseBundle(JSON.stringify(k.bundle)) };
    if (k.testHolderKey) kit.testHolderKey = k.testHolderKey as Hex;
  } else {
    kit = { label: 'Student', bundle: parseBundle(json) };
  }
  if (
    kit.bundle.chainId !== deployment.chainId ||
    !isAddressEqual(kit.bundle.contractAddress, deployment.contractAddress)
  )
    throw new Error('This credential is for a different contract.');
  if (
    kit.testHolderKey &&
    !isAddressEqual(privateKeyToAccount(kit.testHolderKey).address, kit.bundle.credential.holder)
  )
    throw new Error('The test key does not belong to this credential.');
  return kit;
}

export function loadKits(): Kit[] {
  try {
    const stored = JSON.parse(localStorage.getItem(KITS) ?? '[]') as string[];
    return stored.flatMap((s) => {
      try {
        return [parseKit(s)];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

export function saveKits(kits: Kit[]) {
  localStorage.setItem(
    KITS,
    JSON.stringify(kits.map((k) => toJson({ kind: 'onemore/student-kit', ...k }))),
  );
}

export function kitId(kit: Kit) {
  const { roundId, applicationId } = kit.bundle.credential;
  return (roundId + '.' + applicationId).toLowerCase();
}
export function addKit(kit: Kit) {
  const kits = loadKits().filter((k) => kitId(k) !== kitId(kit));
  saveKits([...kits, kit]);
}

export function removeKit(kit: Kit) {
  saveKits(loadKits().filter((k) => kitId(k) !== kitId(kit)));
}

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

export type Holder = TypedSigner & { wallet: WalletClient; kind: 'test-key' | 'browser-wallet' };

/** Prefer the kit's synthetic key; otherwise ask an injected wallet for the holder account. */
export async function holderFor(kit: Kit): Promise<Holder> {
  const expected = kit.bundle.credential.holder;
  if (kit.testHolderKey) {
    const account = privateKeyToAccount(kit.testHolderKey);
    const wallet = createWalletClient({
      account,
      chain: baseSepolia,
      transport: publicTransport(),
    });
    return {
      kind: 'test-key',
      address: account.address,
      wallet,
      signTypedData: (typed) => account.signTypedData(typed),
    };
  }
  if (!window.ethereum) throw new Error('Open this page in a wallet browser holding ' + expected);
  const wallet = createWalletClient({ chain: baseSepolia, transport: custom(window.ethereum) });
  if ((await wallet.getChainId()) !== deployment.chainId)
    throw new Error('Switch to Base Sepolia before connecting the holder account.');
  const addresses = await wallet.requestAddresses();
  const address = addresses.find((a: Address) => isAddressEqual(a, expected));
  if (!address) throw new Error('Switch your wallet to the holder account ' + expected);
  return {
    kind: 'browser-wallet',
    address,
    wallet,
    signTypedData: (typed) => wallet.signTypedData({ account: address, ...typed }),
  };
}
