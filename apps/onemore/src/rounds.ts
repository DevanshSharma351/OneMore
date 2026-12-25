import type { RoundManifest } from '@onemore/shared/protocol';
import { receiptLink } from '@onemore/shared/reader';
import { deployment, receiptBase } from './config.ts';

// Only references from public manifests for this deployment. Results always come from RPC.
const manifests = import.meta.glob<RoundManifest>(
  '../../../packages/shared/deployments/84532/{dev-*,pitch/*}.json',
  { eager: true, import: 'default' },
);
export const rounds = Object.values(manifests).filter(
  (m) =>
    m.roundId &&
    m.contractAddress === deployment.contractAddress &&
    m.runtimeCodeHash === deployment.runtimeCodeHash,
);

// The names in docs/PROTOCOL.md are story labels for these two examples only.
export function demoNames(round: RoundManifest) {
  const known = Object.entries(manifests).some(
    ([path, m]) => /\/dev-(isha|zoya)\.json$/.test(path) && m.roundId === round.roundId,
  );
  return known ? ['Meera', 'Arjun', 'Isha', 'Kabir', 'Zoya'] : undefined;
}

export function roundLabel(index: number) {
  return 'Demo round ' + String(index + 1).padStart(2, '0');
}
export function sampleLink(round: RoundManifest) {
  return receiptLink(receiptBase, {
    roundId: round.roundId,
    applicationId: round.sampleApplicationId,
  });
}
