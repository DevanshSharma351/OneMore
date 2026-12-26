import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { encodeErrorResult, encodeFunctionResult, keccak256, type Hex } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import type { Deployment } from '@onemore/shared/protocol';
import { pinnedClient, receiptReader } from '../src/chain.ts';
import { PUBLIC_RPCS } from '../src/rpc.ts';
import { CSP } from '../vite.ts';

const CODE: Hex = '0x6001';
const deployment = {
  schemaVersion: 1,
  chainId: 84532,
  contractAddress: '0x1111111111111111111111111111111111111111',
  deploymentBlock: '10',
  runtimeCodeHash: keccak256(CODE),
} as unknown as Deployment;
const ref = { roundId: `0x${'1'.repeat(64)}`, applicationId: `0x${'2'.repeat(64)}` } as const;

type Mode =
  'ok' | 'down' | 'limited' | 'wrong-chain' | 'wrong-code' | 'fails-late' | 'unknown-round';
const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});

/** One mode per server, in PUBLIC_RPCS order. Returns the hosts in the order first contacted. */
function servers(...modes: Mode[]) {
  const seen: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const index = PUBLIC_RPCS.findIndex((rpc) => new URL(rpc).host === new URL(request.url).host);
    if (!seen.includes(PUBLIC_RPCS[index]!)) seen.push(PUBLIC_RPCS[index]!);
    const mode = modes[index]!;
    if (mode === 'down') throw new TypeError('Failed to fetch');
    if (mode === 'limited') return new Response('Too many requests', { status: 429 });
    const { id, method } = (await request.json()) as { id: number; method: string };
    const reply = (body: object) => Response.json({ jsonrpc: '2.0', id, ...body });
    if (method === 'eth_chainId')
      return reply({ result: mode === 'wrong-chain' ? '0x1' : '0x14a34' });
    if (method === 'eth_blockNumber') return reply({ result: '0x14' });
    if (method === 'eth_getCode') return reply({ result: mode === 'wrong-code' ? '0x6002' : CODE });
    if (mode === 'fails-late') return new Response('Unavailable', { status: 503 });
    if (mode === 'unknown-round')
      return reply({
        error: {
          code: 3,
          message: 'execution reverted',
          data: encodeErrorResult({ abi: oneMoreAbi, errorName: 'UnknownRound' }),
        },
      });
    return reply({
      result: encodeFunctionResult({
        abi: oneMoreAbi,
        functionName: 'getReceipt',
        result: {
          rank: 4,
          included: true,
          phase: 2,
          openingStatus: 2,
          currentStatus: 2,
          openingFund: 255,
          currentFund: 255,
          reason: 1,
        },
      }),
    });
  }) as typeof fetch;
  return seen;
}

test('uses only the first server while it works', async () => {
  const seen = servers('ok', 'ok', 'ok');
  assert.equal((await receiptReader(deployment)(ref)).rank, 4);
  assert.deepEqual(seen, [PUBLIC_RPCS[0]]);
});

test('moves on when a server is down, limited, on the wrong chain or contract, or fails partway', async () => {
  for (const bad of ['down', 'limited', 'wrong-chain', 'wrong-code', 'fails-late'] as const) {
    const seen = servers(bad, 'ok', 'ok');
    assert.equal((await receiptReader(deployment)(ref)).rank, 4, bad);
    assert.equal(seen.length, 2, bad);
  }
  const seen = servers('down', 'wrong-code', 'ok');
  assert.equal((await receiptReader(deployment)(ref)).rank, 4);
  assert.equal(seen.length, 3);
});

test('never invents a result when every server fails', async () => {
  servers('down', 'down', 'down');
  await assert.rejects(receiptReader(deployment)(ref));
  servers('wrong-chain', 'wrong-code', 'fails-late');
  await assert.rejects(receiptReader(deployment)(ref));
});

test('an unknown round is a final answer, not a reason to shop around', async () => {
  const seen = servers('unknown-round', 'ok', 'ok');
  assert.equal(await pinnedClient(deployment).readRound(ref.roundId), null);
  await assert.rejects(receiptReader(deployment)(ref));
  assert.equal(seen.length, 1);
});

test('the security policy allows exactly the listed https servers', () => {
  const allowed = /connect-src ([^;]+)/.exec(CSP)![1]!.split(' ');
  assert.deepEqual(allowed, [...PUBLIC_RPCS]);
  for (const rpc of PUBLIC_RPCS) {
    assert.equal(new URL(rpc).origin, rpc);
    assert.equal(new URL(rpc).protocol, 'https:');
  }
});
