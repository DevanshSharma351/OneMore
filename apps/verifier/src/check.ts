/** One-fact check. The verifier asks, the student signs one answer, this device checks it.
 * The answer travels in the URL fragment, which browsers never send to the host.
 */
import '@onemore/ui/base.css';
import '@onemore/ui/extra.css';
import type { Hex } from 'viem';
import { FUNDS, type FactPresentation, type PresentationRequest } from '@onemore/shared/protocol';
import { createReceiptReader } from '@onemore/shared/reader';
import { createRequest, FAILURES, verifyFact } from '@onemore/credentials';
import { decodePresentation, encodeRequest } from '@onemore/credentials/codec';
import { pinnedClient, PUBLIC_RPC } from '@onemore/ui/chain';
import { el, explorerLink, facts, fundName, qr, short } from '@onemore/ui/labels';
import { deployment, STUDENT_URL } from './config.ts';

const view = document.querySelector<HTMLElement>('#view')!;
const chain = pinnedClient(deployment);
const readReceipt = createReceiptReader(deployment, PUBLIC_RPC);
const now = () => BigInt(Math.floor(Date.now() / 1000));

// --- Requests this device issued. Only public values; nothing private is stored. ---
type Pending = { roundId: Hex; fund: number; audience: string; challenge: Hex; expiresAt: string };
const PENDING = 'onemore.verifier.pending';
const USED = 'onemore.verifier.used';
const load = <T>(key: string): T[] => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]') as T[];
  } catch {
    return [];
  }
};
const save = (key: string, items: unknown[]) => localStorage.setItem(key, JSON.stringify(items));
const pending = () => load<Pending>(PENDING).filter((p) => BigInt(p.expiresAt) >= now());
const used = () => new Set(load<string>(USED).map((c) => c.toLowerCase()));
function markUsed(challenge: Hex) {
  save(USED, [...used(), challenge.toLowerCase()].slice(-200));
  save(PENDING, pending().filter((p) => p.challenge.toLowerCase() !== challenge.toLowerCase()));
}

function fail(title: string, message: string) {
  view.replaceChildren(
    el('p', 'One-fact check', 'eyebrow'),
    el('h1', title),
    el('p', message, 'notice bad'),
  );
}

// --- Step 1: the verifier chooses what to ask. ---
function askForm(prefill?: { roundId?: string | null }) {
  const form = el('form', '', 'stack');
  const round = el('input');
  round.name = 'round';
  round.required = true;
  round.pattern = '0x[0-9a-fA-F]{64}';
  round.placeholder = '0x…';
  round.value = prefill?.roundId ?? '';
  const fund = el('select');
  FUNDS.forEach((name, i) => fund.append(new Option(name, String(i))));
  const roundLabel = el('label', 'Round ID');
  roundLabel.append(round);
  const fundLabel = el('label', 'Ask whether the student qualifies for');
  fundLabel.append(fund);
  const go = el('button', 'Create request');
  go.type = 'submit';
  form.append(roundLabel, fundLabel, go);
  view.replaceChildren(
    el('p', 'One-fact check', 'eyebrow'),
    el('h1', 'Ask a student one question'),
    el(
      'p',
      'The student’s phone shares a single signed answer. You check it against the issuer recorded for this round on Base Sepolia.',
      'intro',
    ),
    form,
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    go.disabled = true;
    go.textContent = 'Checking the round…';
    const roundId = round.value.toLowerCase() as Hex;
    try {
      const anchor = await chain.trustAnchor(roundId);
      if (!anchor) {
        go.disabled = false;
        go.textContent = 'Create request';
        round.setCustomValidity('No such round on this contract.');
        round.reportValidity();
        round.oninput = () => round.setCustomValidity('');
        return;
      }
      const request = createRequest(location.origin, now(), 300n);
      save(PENDING, [
        ...pending(),
        {
          roundId,
          fund: Number(fund.value),
          audience: request.audience,
          challenge: request.challenge,
          expiresAt: request.expiresAt.toString(),
        },
      ]);
      showRequest(request, roundId, Number(fund.value));
    } catch {
      fail('Unable to verify', 'Could not read the round from Base Sepolia. Check the connection and try again.');
    }
  };
}

// --- Step 2: show the request to the student. ---
function showRequest(request: PresentationRequest, roundId: Hex, fund: number) {
  const link = new URL('present/', STUDENT_URL);
  link.searchParams.set('request', encodeRequest(request));
  link.searchParams.set('round', roundId);
  link.searchParams.set('fund', String(fund));
  const open = el('a', 'Open on this device instead', 'link-out');
  open.href = link.href;
  const paste = el('textarea');
  paste.placeholder = 'Or paste the answer link the student sends back';
  const check = el('button', 'Check pasted answer', 'secondary');
  check.onclick = () => {
    try {
      const url = new URL(paste.value.trim());
      if (url.origin !== location.origin) throw new Error();
      location.hash = url.hash;
    } catch {
      paste.setCustomValidity('Paste the full answer link from the student app.');
      paste.reportValidity();
      paste.oninput = () => paste.setCustomValidity('');
    }
  };
  const expires = new Date(Number(request.expiresAt) * 1000).toLocaleTimeString();
  view.replaceChildren(
    el('p', 'One-fact check', 'eyebrow'),
    el('h1', 'Eligible for ' + fundName(fund) + '?'),
    el('p', 'Ask the student to scan this with their phone camera. Expires at ' + expires + '.', 'intro'),
    qr(link.href),
    open,
    el('p', 'When the student shows their answer QR, scan it with this device’s camera. It opens here.', 'hint'),
    paste,
    check,
  );
}

// --- Step 3: check the answer locally, anchored to the chain. ---
async function checkAnswer(encoded: string) {
  // Remove the private opening from the address bar and history right away.
  history.replaceState(null, '', location.pathname);
  view.replaceChildren(el('p', 'One-fact check', 'eyebrow'), el('h1', 'Checking…'));
  let p: FactPresentation;
  try {
    p = decodePresentation(encoded);
  } catch {
    return fail('Not a valid answer', 'The link is damaged or was not made by the OneMore student app.');
  }
  const mine = pending().find((x) => x.challenge.toLowerCase() === p.request.challenge.toLowerCase());
  if (used().has(p.request.challenge.toLowerCase()))
    return fail('Already used', FAILURES['challenge-used']);
  if (!mine)
    return fail(
      'Not requested here',
      'This device did not create that request, or it expired. Start a new check on the device that shows the question.',
    );
  let anchor;
  try {
    anchor = await chain.trustAnchor(mine.roundId);
  } catch {
    return fail('Unable to verify', 'Could not read the round from Base Sepolia. Check the connection, then scan the answer again.');
  }
  if (!anchor) return fail('Unable to verify', 'The round is not on this contract.');
  const result = await verifyFact(p, {
    trust: anchor,
    request: { audience: mine.audience, challenge: mine.challenge, expiresAt: BigInt(mine.expiresAt) },
    now: now(),
    expectedFund: mine.fund,
    isUsed: (c) => used().has(c.toLowerCase()),
  });
  if (!result.ok) return fail('Answer rejected', FAILURES[result.reason]);
  markUsed(p.request.challenge);

  // Independent of the presentation: is this application registered in the round?
  let registered = 'Unable to read';
  try {
    const receipt = await readReceipt({ roundId: result.roundId, applicationId: result.applicationId });
    registered = receipt.included && receipt.rank === result.rank ? 'Yes, rank ' + receipt.rank : 'No';
  } catch {
    /* Shown as unavailable; the signed answer itself has already been checked. */
  }
  const answer = el('div', '', 'share');
  answer.append(
    el('span', fundName(result.fund), 'eyebrow'),
    el('strong', result.eligible ? 'Eligible' : 'Not eligible'),
  );
  const contract = el('p', '', 'hint');
  contract.append(explorerLink('address/' + deployment.contractAddress, 'Issuer pinned by this round’s contract'));
  view.replaceChildren(
    el('p', 'One-fact check', 'eyebrow'),
    el('h1', 'Answer verified'),
    answer,
    facts([
      ['Priority rank', result.rank + ' of 5'],
      ['Registered on chain', registered],
      ['Holder wallet', short(result.holder)],
      ['Issuer', short(anchor.issuer)],
      ['Credential valid until', new Date(Number(result.credentialExpiresAt) * 1000).toLocaleDateString()],
    ]),
    el('p', 'Only this one answer was shared. The student’s other three answers stay private.', 'notice ok'),
    contract,
  );
}

const fragment = new URLSearchParams(location.hash.slice(1));
const answer = fragment.get('p');
if (answer) void checkAnswer(answer);
else askForm({ roundId: new URLSearchParams(location.search).get('round') });
window.addEventListener('hashchange', () => {
  const p = new URLSearchParams(location.hash.slice(1)).get('p');
  if (p) void checkAnswer(p);
});
