/** Answer one verifier request with exactly one signed answer. */
import '@onemore/ui/base.css';
import '@onemore/ui/extra.css';
import { FUNDS, type PresentationRequest } from '@onemore/shared/protocol';
import { presentFact } from '@onemore/credentials';
import { decodeRequest, encodePresentation } from '@onemore/credentials/codec';
import { el, fundName, qr } from '@onemore/ui/labels';
import { VERIFIER_URL } from './config.ts';
import { holderFor, loadKits } from './wallet.ts';

const view = document.querySelector<HTMLElement>('#view')!;
const now = () => BigInt(Math.floor(Date.now() / 1000));

function fail(title: string, message: string) {
  view.replaceChildren(el('p', 'Share one fact', 'eyebrow'), el('h1', title), el('p', message, 'notice bad'));
}

function start() {
  const params = new URLSearchParams(location.search);
  let request: PresentationRequest;
  let fund: number;
  try {
    request = decodeRequest(params.get('request') ?? '');
    fund = Number(params.get('fund'));
    if (!Number.isInteger(fund) || fund < 0 || fund >= FUNDS.length) throw new Error();
    const audience = new URL(request.audience);
    if (audience.origin !== request.audience || !['https:', 'http:'].includes(audience.protocol))
      throw new Error();
  } catch {
    return fail('Not a valid request', 'Scan the QR code on the verifier’s screen again.');
  }
  if (now() > request.expiresAt) return fail('Request expired', 'Ask the verifier to start a new check.');
  const round = (params.get('round') ?? '').toLowerCase();
  const kit = loadKits().find((k) => k.bundle.credential.roundId === round);
  if (!kit)
    return fail('No credential for this round', 'This phone has no credential for the round the verifier asked about.');

  const known = request.audience === VERIFIER_URL.origin;
  const share = el('div', '', 'share');
  share.append(el('span', 'You will share', 'eyebrow'), el('strong', fundName(fund) + ': your yes or no answer'));
  const hidden = el('ul', '', 'hidden-list');
  for (const [i, name] of FUNDS.entries()) if (i !== fund) hidden.append(el('li', name + ' answer'));
  const yes = el('button', 'Share this one answer');
  const no = el('button', 'Decline', 'secondary');
  no.onclick = () => fail('Declined', 'Nothing was shared. You can close this page.');
  const status = el('p');
  yes.onclick = async () => {
    yes.disabled = true;
    try {
      const holder = await holderFor(kit);
      const p = await presentFact(kit.bundle, holder, fund, request);
      const back = new URL('/check/', request.audience);
      back.hash = 'p=' + encodePresentation(p);
      done(back.href);
    } catch (error) {
      status.className = 'notice bad';
      status.textContent = error instanceof Error ? error.message : 'Signing failed.';
      yes.disabled = false;
    }
  };
  view.replaceChildren(
    el('p', 'Share one fact · ' + kit.label, 'eyebrow'),
    el('h1', 'A verifier is asking about ' + fundName(fund)),
    el('p', 'Verifier: ' + request.audience, known ? 'notice ok' : 'notice bad'),
    ...(known ? [] : [el('p', 'This is not the verifier your college lists. Only continue if you trust it.', 'hint')]),
    share,
    el('p', 'They will also see your priority rank, wallet address, round and credential expiry. Not shared:', 'hint'),
    hidden,
    yes,
    no,
    status,
  );
}

function done(link: string) {
  const open = el('a', 'Open answer link', 'link-out');
  open.href = link;
  const copy = el('button', 'Copy answer link', 'secondary');
  copy.onclick = async () => {
    await navigator.clipboard.writeText(link);
    copy.textContent = 'Copied';
  };
  view.replaceChildren(
    el('p', 'Share one fact', 'eyebrow'),
    el('h1', 'Show this to the verifier'),
    el('p', 'They scan it with their camera. It works once and expires in a few minutes.', 'intro'),
    qr(link),
    copy,
    open,
  );
}

start();
