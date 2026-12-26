import assert from 'node:assert/strict';
import { test } from 'node:test';
import { network } from '../deploy/network.ts';
import { createPublicProofReader } from '@onemore/shared/reader';
import type { ChainId, Deployment } from '@onemore/shared/protocol';
import { PUBLIC_RPCS } from '../../packages/ui/src/rpc.ts';
import { readFileSync } from 'node:fs';

test('operator and consent reader reject production chains before making requests', () => {
  const deployment: Deployment = JSON.parse(
    readFileSync('packages/shared/deployments/84532/contract.json', 'utf8'),
  );
  assert.equal(deployment.chainId, 84532);
  for (const id of [1, 8453, 137, 42161]) {
    assert.throws(
      () => network(id as ChainId, 'https://example.invalid'),
      /only Anvil and Base Sepolia/,
    );
    assert.throws(
      () =>
        createPublicProofReader(
          { ...deployment, chainId: id as ChainId },
          'https://example.invalid',
        ),
      /Wrong deployment/,
    );
  }
  assert.throws(() => network(31337, 'https://example.invalid'), /loopback/);
  assert.throws(() => network(84532, 'http://example.invalid'), /HTTPS/);
  for (const rpc of PUBLIC_RPCS) {
    const url = new URL(rpc);
    assert.equal(url.protocol, 'https:');
    assert.match(url.hostname, /sepolia/);
  }
});
