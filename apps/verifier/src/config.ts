import contract from '@onemore/shared/base-sepolia.json';
import type { Deployment } from '@onemore/shared/protocol';

/** The only trusted chain input. Never read a chain, RPC or contract from a link. */
export const deployment = contract as Deployment;

/** Where students open a verifier's request. Set VITE_STUDENT_URL when hosting. */
export const STUDENT_URL = new URL(import.meta.env.VITE_STUDENT_URL ?? 'http://localhost:5174/');
