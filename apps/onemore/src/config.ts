import contract from '@onemore/shared/base-sepolia.json';
import type { Deployment } from '@onemore/shared/protocol';

/** The only trusted chain input. Kits for any other contract are refused. */
export const deployment = contract as Deployment;

export const receiptBase = new URL('/receipt/', location.origin);
