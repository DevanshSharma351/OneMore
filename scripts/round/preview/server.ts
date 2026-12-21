import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import qrCode from 'qrcode-generator';
import { decodeFunctionData, isAddressEqual, type Hex } from 'viem';
import { baseSepolia } from 'viem/chains';
import { oneMoreAbi } from '@onemore/shared/abi';
import { receiptLink } from '@onemore/shared/reader';
import { LOCAL_CHAIN_ID, type Deployment, type RoundManifest } from '@onemore/shared/protocol';
import { sameDeployment, type Network } from '../../deploy/network.ts';

function phoneAddress() {
  const addresses = Object.entries(networkInterfaces())
    .filter(([name]) => !name.startsWith('utun'))
    .flatMap(([, records]) => records ?? [])
    .filter(
      (r) =>
        r.family === 'IPv4' &&
        !r.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(r.address),
    );
  if (!addresses[0]) throw new Error('Connect to a private Wi-Fi network or omit --phone.');
  return addresses[0].address;
}

function qr(url: URL) {
  const code = qrCode(0, 'M');
  code.addData(url.href);
  code.make();
  // Keep the four-module quiet zone and avoid grey seams at fractional CSS sizes.
  return code
    .createSvgTag({ cellSize: 4, margin: 16, scalable: true })
    .replace('<svg ', '<svg shape-rendering="crispEdges" ');
}

/** Anvil stays on loopback. Reconstruct four permitted read requests, never forward the body. */
async function rpc(request: IncomingMessage, net: Network, deployment: Deployment) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new Error();
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) throw new Error();
  }
  const { id, method, params = [] } = JSON.parse(body);
  if (!Number.isSafeInteger(id) || !Array.isArray(params)) throw new Error();
  const answer = (result: unknown) => JSON.stringify({ jsonrpc: '2.0', id, result });
  if (method === 'eth_chainId' && params.length === 0)
    return answer(await net.client.request({ method: 'eth_chainId' }));
  if (method === 'eth_blockNumber' && params.length === 0)
    return answer(await net.client.request({ method: 'eth_blockNumber' }));
  const address = deployment.contractAddress;
  const block = params[1];
  if (typeof block !== 'string' || !/^0x[0-9a-f]{1,16}$/.test(block) || params.length !== 2)
    throw new Error();
  if (method === 'eth_getCode' && isAddressEqual(params[0], address)) {
    return answer(
      await net.client.request({ method: 'eth_getCode', params: [address, block as Hex] }),
    );
  }
  if (method === 'eth_call' && isAddressEqual(params[0]?.to, address)) {
    const data = params[0].data;
    if (typeof data !== 'string' || !/^0x[0-9a-fA-F]{136}$/.test(data)) throw new Error();
    const decoded = decodeFunctionData({ abi: oneMoreAbi, data: data as Hex });
    if (decoded.functionName !== 'getReceipt') throw new Error();
    return answer(
      await net.client.request({
        method: 'eth_call',
        params: [{ to: address, data: data as Hex }, block as Hex],
      }),
    );
  }
  throw new Error();
}

export async function startPreview(
  net: Network,
  deployment: Deployment,
  rounds: Record<'isha' | 'zoya', RoundManifest>,
  phone = false,
) {
  const local = net.chainId === LOCAL_CHAIN_ID;
  if (
    (!local && net.chainId !== baseSepolia.id) ||
    net.chainId !== deployment.chainId ||
    rounds.isha.roundId === rounds.zoya.roundId ||
    Object.values(rounds).some((round) => !sameDeployment(round, deployment))
  )
    throw new Error('Use two distinct rounds from the same verified deployment.');
  // The public bundle talks directly to the chain. Never inject an operator RPC URL.
  const publicRpc = local ? null : baseSepolia.rpcUrls.default.http[0];
  const host = phone ? phoneAddress() : '127.0.0.1';
  const shell = readFileSync(new URL('index.html', import.meta.url), 'utf8')
    .replace('<!--ENVIRONMENT-->', local ? 'Local test' : 'Base Sepolia')
    .replace('<!--NETWORK-->', (local ? 'Anvil' : 'Base Sepolia') + ' · Chain ' + net.chainId);
  const css = readFileSync(new URL('style.css', import.meta.url), 'utf8');
  const built = await build({
    entryPoints: [fileURLToPath(new URL('client.ts', import.meta.url))],
    platform: 'browser',
    target: 'es2022',
    write: false,
    bundle: true,
    minify: true,
    metafile: true,
    define: {
      __DEPLOYMENT__: JSON.stringify(deployment),
      __PUBLIC_RPC__: JSON.stringify(publicRpc),
    },
  });
  if (
    Object.keys(built.metafile.inputs).some((file) =>
      /scripts\/(?:deploy|issuer)|\/round\/(?:example|synthetic|input|engine)\.ts|\/examples\/|\.local\//.test(
        file,
      ),
    )
  ) {
    throw new Error('Operator-only input reached the receipt preview.');
  }
  const js = built.outputFiles[0]!.contents;
  let origin: URL;
  let home: string;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src " +
        (publicRpc ?? "'self'") +
        "; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (
        req.headers.host !== origin.host ||
        (req.headers.origin && req.headers.origin !== origin.origin)
      )
        throw new Error();
      const url = new URL(req.url ?? '/', origin);
      if (local && req.method === 'POST' && url.pathname === '/rpc') {
        const data = await rpc(req, net, deployment);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(data);
      } else if (req.method === 'GET' && url.pathname === '/') {
        res
          .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          .end(shell.replace('<!--ROUNDS-->', url.search ? '' : home));
      } else if (req.method === 'GET' && url.pathname === '/style.css') {
        res.writeHead(200, { 'Content-Type': 'text/css' }).end(css);
      } else if (req.method === 'GET' && url.pathname === '/client.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(js);
      } else res.writeHead(404).end();
    } catch {
      res.writeHead(400).end();
    }
  });
  server.listen(0, host);
  await once(server, 'listening');
  const bound = server.address();
  if (!bound || typeof bound === 'string') throw new Error('Preview port unavailable.');
  origin = new URL('http://' + host + ':' + bound.port + '/');
  home = renderHome(origin, rounds, phone);
  return {
    origin,
    close: async () => {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

export function renderHome(
  origin: URL,
  rounds: Record<'isha' | 'zoya', RoundManifest>,
  phone: boolean,
) {
  const cards = Object.entries(rounds).map(([label, m]) => {
    const link = receiptLink(origin, { roundId: m.roundId, applicationId: m.sampleApplicationId });
    const name = label === 'isha' ? 'Isha' : 'Zoya';
    return (
      '<a class="round" href="' +
      link.href.replaceAll('&', '&amp;') +
      '">' +
      (phone ? '<div class="qr" aria-hidden="true">' + qr(link) + '</div>' : '') +
      '<span class="round-name">' +
      name +
      '’s round</span><span class="open">Open receipt <span aria-hidden="true">↗</span></span></a>'
    );
  });
  return (
    '<section class="home"><p class="eyebrow">Two test rounds</p><h1>Check Kabir’s receipt</h1>' +
    '<p class="intro">' +
    (phone
      ? 'Scan a code on this Wi-Fi network or open a receipt here.'
      : 'Open either receipt on this computer.') +
    ' After the withdrawal, check the same receipt again.</p><div class="rounds">' +
    cards.join('') +
    '</div>' +
    (phone
      ? ''
      : '<p class="hint">For phone QR codes, restart with <code>npm run ' +
        (rounds.isha.chainId === LOCAL_CHAIN_ID ? 'local' : 'preview:base') +
        ' -- --phone</code></p>') +
    '</section>'
  );
}
