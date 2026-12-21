import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { encodeFunctionData } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import { BASE_SEPOLIA_CHAIN_ID, NO_FUND, Reason, Status } from '@onemore/shared/protocol';
import {
  createReceiptHistoryReader,
  createReceiptReader,
  parseReceiptLink,
} from '@onemore/shared/reader';
import { startAnvil } from '../deploy/anvil.ts';
import { deploy, network } from '../deploy/network.ts';
import { submitRound, withdraw } from '../round/engine.ts';
import { renderHome, startPreview } from '../round/preview/server.ts';
import { syntheticAccount, syntheticInput, randomId } from '../round/synthetic.ts';

test('Base preview is static, pins public reads and refuses mixed or duplicated rounds', async (t) => {
  const net = network(BASE_SEPOLIA_CHAIN_ID, 'https://private-operator.example/never-embed-this');
  const deployment = {
    schemaVersion: 1,
    chainId: BASE_SEPOLIA_CHAIN_ID,
    contractAddress: syntheticAccount().address,
    deploymentBlock: '10',
    deploymentTx: randomId(),
    runtimeCodeHash: randomId(),
  } as const;
  const makeRound = () => ({
    ...deployment,
    roundId: randomId(),
    openingTx: randomId(),
    sampleApplicationId: randomId(),
    withdrawalDeadline: '1900000000',
  });
  const isha = makeRound();
  const zoya = makeRound();
  await assert.rejects(startPreview(net, deployment, { isha, zoya: isha }));
  await assert.rejects(startPreview(net, deployment, { isha, zoya: { ...zoya, chainId: 31337 } }));
  await assert.rejects(
    startPreview(net, deployment, { isha, zoya: { ...zoya, runtimeCodeHash: randomId() } }),
  );
  const preview = await startPreview(net, deployment, { isha, zoya });
  t.after(preview.close);
  const page = await fetch(preview.origin);
  assert.match(
    page.headers.get('content-security-policy')!,
    /connect-src https:\/\/sepolia\.base\.org;/,
  );
  const home = await page.text();
  assert.match(home, /Base Sepolia · Chain 84532/);
  assert.match(home, /npm run preview:base -- --phone/);
  assert.doesNotMatch(home, /Local test|31337|private-operator/);
  const bundle = await (await fetch(new URL('/client.js', preview.origin))).text();
  assert(bundle.includes(deployment.contractAddress));
  assert(bundle.includes('https://sepolia.base.org'));
  assert(!bundle.includes('never-embed-this'));
  const post = await fetch(new URL('/rpc', preview.origin), {
    method: 'POST',
    body: JSON.stringify({ id: 1, method: 'eth_chainId' }),
    headers: { 'content-type': 'application/json' },
  });
  assert.equal(post.status, 404);
});

test(
  'local receipt preview exposes only public reads and no fixture fallback',
  { timeout: 30_000 },
  async (t) => {
    const a = await startAnvil();
    t.after(a.close);
    const owner = syntheticAccount();
    await a.fund(owner.address);
    const { deployment } = await deploy(a.net, owner);
    async function seed() {
      const holders = Array.from({ length: 5 }, syntheticAccount);
      const input = await syntheticInput(
        deployment,
        (await a.net.client.getBlock()).timestamp,
        holders,
      );
      const manifest = await submitRound(a.net, deployment, owner, input);
      return { manifest, holders, input };
    }
    const first = await seed();
    const second = await seed();
    const rounds = { isha: first.manifest, zoya: second.manifest };
    const qrPage = renderHome(new URL('http://192.168.1.2:8080'), rounds, true);
    assert.equal(qrPage.match(/<svg shape-rendering="crispEdges"/g)?.length, 2);
    const preview = await startPreview(a.net, deployment, rounds);
    t.after(preview.close);
    const rpc = new URL('/rpc', preview.origin).href;
    const reader = createReceiptReader(deployment, rpc, { local: true });
    const history = createReceiptHistoryReader(deployment, rpc, { local: true });
    const page = await fetch(preview.origin);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /Anvil · Chain 31337/);
    assert.match(html, /Local test/);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const refs = Array.from(html.matchAll(/class="round" href="([^"]+)"/g), (m) =>
      parseReceiptLink(new URL(m[1]!.replaceAll('&amp;', '&'))),
    );
    assert.equal(refs.length, 2);
    assert.deepEqual(
      refs.map((r) => r.roundId),
      [first.manifest.roundId, second.manifest.roundId],
    );
    const bundle = await (await fetch(new URL('/client.js', preview.origin))).text();
    assert(!bundle.includes('privateEligibility'));
    assert(!bundle.includes(first.input.registrations[0].issuerSignature));
    assert(!bundle.includes(first.input.registrations[0].openings[0]!.salt));
    assert(!bundle.includes(first.input.approvalA));
    const missing = await fetch(new URL('/.local/example.round.json', preview.origin));
    assert.equal(missing.status, 404);
    for (const [index, round] of [first, second].entries()) {
      const ref = refs[index]!;
      const before = await reader(ref);
      assert.equal(before.rank, 4);
      assert.equal(before.currentStatus, Status.Waitlisted);
      const holder = round.holders[index === 0 ? 2 : 4]!;
      await a.fund(holder.address);
      await withdraw(a.net, round.manifest, holder);
      const after = await reader(ref);
      assert.equal(after.openingFund, NO_FUND);
      assert.equal(after.currentFund, index === 0 ? 0 : NO_FUND);
      assert.equal(after.reason, index === 0 ? Reason.Promoted : Reason.Shortage);
    }
    assert.equal((await reader({ ...refs[0]!, applicationId: randomId() })).included, false);
    // This endpoint deliberately exposes current receipts but never eth_getLogs.
    await assert.rejects(history(refs[0]!));
    assert.equal((await reader(refs[0]!)).reason, Reason.Promoted);
    await assert.rejects(reader({ ...refs[0]!, roundId: randomId() }));
    await assert.rejects(
      createReceiptReader({ ...deployment, runtimeCodeHash: randomId() }, rpc, { local: true })(
        refs[0]!,
      ),
    );
    const blocked = async (method: string, params: unknown[], origin = preview.origin.origin) => {
      const result = await fetch(rpc, {
        method: 'POST',
        body: JSON.stringify({ id: 1, method, params }),
        headers: { 'content-type': 'application/json', origin },
      });
      assert.equal(result.status, 400);
    };
    await blocked('eth_sendTransaction', []);
    await blocked('eth_sendRawTransaction', []);
    await blocked('anvil_setBalance', []);
    await blocked('eth_chainId', [], 'https://untrusted.example');
    const withdrawal = encodeFunctionData({
      abi: oneMoreAbi,
      functionName: 'withdraw',
      args: [first.manifest.roundId],
    });
    await blocked('eth_call', [{ to: deployment.contractAddress, data: withdrawal }, '0x1']);
    const differentRead = encodeFunctionData({
      abi: oneMoreAbi,
      functionName: 'getDecision',
      args: [first.manifest.roundId, 0],
    });
    await blocked('eth_call', [{ to: deployment.contractAddress, data: differentRead }, '0x1']);
    await a.close();
    await assert.rejects(reader(refs[0]!));
  },
);
