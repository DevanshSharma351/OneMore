import contract from '@onemore/shared/base-sepolia.json';
import type { Deployment } from '@onemore/shared/protocol';

/** The only trusted chain input. Kits for any other contract are refused. */
export const deployment = contract as Deployment;

/** The independent verifier this team hosts. Set VITE_VERIFIER_URL when hosting. */
export const VERIFIER_URL = new URL(import.meta.env.VITE_VERIFIER_URL ?? 'http://localhost:5173/');
