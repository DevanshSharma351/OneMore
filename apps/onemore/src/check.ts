/** One-fact check. The verifier asks, the student signs one answer, this device checks it.
 * The answer travels in the URL fragment, which browsers never send to the host.
 */
import type { Hex } from 'viem';
import { FUNDS, type FactPresentation, type PresentationRequest } from '@onemore/shared/protocol';
import { createRequest, FAILURES, verifyFact } from '@onemore/credentials';
import { decodePresentation, encodeRequest } from '@onemore/credentials/codec';
import { pinnedClient, registrationReader } from '@onemore/ui/chain';
import { dateText, el, explorerLink, facts, fundName, qr, short } from '@onemore/ui/labels';
import { parseReceiptLink, receiptLink } from '@onemore/shared/reader';
import { rounds, roundLabel } from './rounds.ts';
import { deployment, receiptBase } from './config.ts';
import { pastedReceipt } from './paste.ts';

import type { PageContext } from './router.ts';

// Resume only the public question issued in this tab, never an answer or kit.
let activeQuestion:
  | { request: PresentationRequest; roundId: Hex; applicationId: Hex | undefined; fund: number }
  | undefined;

export function mount(root: HTMLElement, context: PageContext) {
  const view = el('section', '', 'paper');
  view.id = 'view';
  const back = el('a', '← Start over', 'back');
  back.href = '/check/';
  back.onclick = () => {
    activeQuestion = undefined;
  };
  root.append(back, view);
  const chain = pinnedClient(deployment);
  const readRegistration = registrationReader(deployment);
  const now = () => BigInt(Math.floor(Date.now() / 1000));

  // --- Requests this device issued. Only public values; nothing private is stored. ---
  type Pending = {
    roundId: Hex;
    applicationId?: Hex;
    fund: number;
    audience: string;
    challenge: Hex;
    expiresAt: string;
  };
  const PENDING = 'onemore.verifier.pending';
  const USED = 'onemore.verifier.used';
  const load = <T>(key: string): T[] => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  };
  const save = (key: string, items: unknown[]) => localStorage.setItem(key, JSON.stringify(items));
  const pending = () => load<Pending>(PENDING).filter((p) => BigInt(p.expiresAt) > now());
  const used = () => new Set(load<string>(USED).map((c) => c.toLowerCase()));
  // Recheck under one origin-wide lock after async signature recovery. Two tabs
  // can both pass the earlier check, but only one may consume the pending request.
  async function consume(challenge: Hex) {
    return navigator.locks.request('onemore.verifier.requests', { signal: context.signal }, () => {
      // Navigation may have cancelled the check while waiting on another tab.
      if (context.signal.aborted) return false;
      const key = challenge.toLowerCase();
      if (used().has(key) || !pending().some((p) => p.challenge.toLowerCase() === key))
        return false;
      save(USED, [...used(), challenge.toLowerCase()].slice(-200));
      save(
        PENDING,
        pending().filter((p) => p.challenge.toLowerCase() !== challenge.toLowerCase()),
      );
      return true;
    });
  }

  function fail(title: string, message: string) {
    view.replaceChildren(
      el('p', 'One-fact check', 'eyebrow'),
      el('h1', title),
      el('p', message, 'notice bad'),
    );
  }

  function copyLink(label: string, link: string) {
    const copy = el('button', label, 'secondary');
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(link);
        copy.textContent = 'Link copied';
      } catch {
        const input = el('input');
        input.readOnly = true;
        input.value = link;
        input.setAttribute('aria-label', label + ' manually');
        copy.replaceWith(input);
        input.select();
      }
    };
    return copy;
  }

  // --- Step 1: the verifier chooses what to ask. ---
  function askForm(prefill?: { roundId?: string | null; fund?: number }) {
    if (!navigator.locks)
      return fail(
        'Secure browser required',
        'Open the HTTPS verifier in a browser with Web Locks to prevent a repeat check.',
      );
    const form = el('form', '', 'stack');
    const round = el('input');
    round.name = 'round';
    round.required = true;
    round.placeholder = 'Paste a receipt link or round ID';
    round.autocomplete = 'off';
    round.oninput = () => round.setCustomValidity('');
    const choices = el('div', '', 'round-options');
    rounds.forEach((sample, index) => {
      const choice = el('button', roundLabel(index), 'text-button');
      choice.type = 'button';
      choice.onclick = () => {
        round.value = sample.roundId;
        round.setCustomValidity('');
        round.focus();
      };
      choices.append(choice);
    });
    round.value = prefill?.roundId ?? '';
    const fund = el('select');
    FUNDS.forEach((name, i) => fund.append(new Option(name, String(i))));
    fund.value = String(prefill?.fund ?? 0);
    const field = el('label', 'Receipt or round ID');
    field.append(round);
    const fundLabel = el('label', 'Ask whether the student qualifies for');
    fundLabel.append(fund);
    const go = el('button', 'Create request');
    go.type = 'submit';
    form.append(field);
    if (rounds.length) form.append(choices);
    const demo = el('a', 'Try a proof without a kit →', 'link-out');
    demo.href = '/wallet/?demo=1';
    form.append(fundLabel, go, demo);
    view.replaceChildren(
      el('p', 'One-fact check', 'eyebrow'),
      el('h1', 'Verify eligibility'),
      el(
        'p',
        'A receipt requests an answer from that application. A round ID lets any student in that round answer.',
        'intro',
      ),
      form,
    );
    form.onsubmit = async (e) => {
      e.preventDefault();
      let roundId: Hex;
      let applicationId: Hex | undefined;
      const input = round.value.trim();
      try {
        if (/^0x[0-9a-f]{64}$/i.test(input)) roundId = input.toLowerCase() as Hex;
        else ({ roundId, applicationId } = pastedReceipt(input));
      } catch {
        round.setCustomValidity('Use a OneMore receipt link or a 32-byte round ID.');
        round.reportValidity();
        return;
      }
      go.disabled = true;
      go.textContent = 'Checking the round…';

      const selectedFund = Number(fund.value);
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
        if (context.signal.aborted) return;
        const request = createRequest(location.origin, now(), 300n);
        await navigator.locks.request('onemore.verifier.requests', { signal: context.signal }, () =>
          save(PENDING, [
            ...pending(),
            {
              roundId,
              applicationId,
              fund: selectedFund,
              audience: request.audience,
              challenge: request.challenge,
              expiresAt: request.expiresAt.toString(),
            },
          ]),
        );
        if (context.signal.aborted) return;
        activeQuestion = { request, roundId, applicationId, fund: selectedFund };
        showRequest(request, roundId, selectedFund, applicationId);
      } catch {
        fail(
          'Unable to verify',
          'Could not read the round from Base Sepolia. Check the connection and try again.',
        );
      }
    };
  }

  // --- Step 2: show the request to the student. ---
  function showRequest(
    request: PresentationRequest,
    roundId: Hex,
    fund: number,
    applicationId?: Hex,
  ) {
    const link = new URL('/present/', location.origin);
    link.searchParams.set('request', encodeRequest(request));
    link.searchParams.set('round', roundId);
    if (applicationId) link.searchParams.set('application', applicationId);
    link.searchParams.set('fund', String(fund));
    const open = el('a', 'Open on this device instead', 'link-out');
    open.href = link.href;
    const paste = el('textarea');
    paste.placeholder = 'Or paste the answer link the student sends back';
    paste.setAttribute('aria-label', 'Answer link');
    const check = el('button', 'Check pasted answer', 'secondary');
    check.onclick = () => {
      try {
        const url = new URL(paste.value.trim());
        if (
          url.origin !== location.origin ||
          url.pathname !== location.pathname ||
          !new URLSearchParams(url.hash.slice(1)).get('p')
        )
          throw new Error();
        context.go(url.href);
      } catch {
        paste.setCustomValidity('Paste the full answer link from the student app.');
        paste.reportValidity();
        paste.oninput = () => paste.setCustomValidity('');
      }
    };
    const timer = el('span', '', 'phase');
    timer.setAttribute('role', 'timer');
    const row = el('div', '', 'label');
    row.append(el('p', 'One-fact check', 'eyebrow'), timer);
    const copy = copyLink('Copy request link', link.href);
    let timerId: number | undefined;
    context.signal.addEventListener('abort', () => window.clearTimeout(timerId), { once: true });
    function tick() {
      if (!timer.isConnected) return;
      const seconds = Number(request.expiresAt - now());
      if (seconds <= 0) {
        const restart = el('button', 'Start a new check');
        restart.onclick = () =>
          askForm({
            roundId: applicationId
              ? receiptLink(receiptBase, { roundId, applicationId }).href
              : roundId,
            fund,
          });
        view.replaceChildren(
          el('p', 'One-fact check', 'eyebrow'),
          el('h1', 'Request expired'),
          el('p', 'Create a fresh request for ' + fundName(fund) + ' to keep going.', 'intro'),
          restart,
        );
        return;
      }
      timer.textContent =
        Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' left';
      timerId = window.setTimeout(tick, 1000);
    }

    view.replaceChildren(
      row,
      el('h1', 'Eligible for ' + fundName(fund) + '?'),
      el(
        'p',
        applicationId
          ? 'Only application ' +
              short(applicationId) +
              ' can answer. Send the link or show this code.'
          : 'Any student in this round can answer. Send the link or show this code.',
        'intro',
      ),
      qr(link.href),
      copy,
      open,
      el(
        'p',
        'When the student shows their answer QR, scan it with this device’s camera. If it opens in a different browser, copy that link and paste it below.',
        'hint',
      ),
      paste,
      check,
    );
    tick();
  }

  // --- Step 3: check the answer locally, anchored to the chain. ---
  async function checkAnswer(encoded: string) {
    view.replaceChildren(el('p', 'One-fact check', 'eyebrow'), el('h1', 'Checking…'));
    let p: FactPresentation;
    try {
      p = decodePresentation(encoded);
    } catch {
      return fail(
        'Not a valid answer',
        'The link is damaged or was not made by the OneMore student app.',
      );
    }
    const mine = pending().find(
      (x) => x.challenge.toLowerCase() === p.request.challenge.toLowerCase(),
    );
    if (used().has(p.request.challenge.toLowerCase()))
      return fail('Already used', FAILURES['challenge-used']);
    if (!mine) {
      fail(
        'Not requested here',
        'This browser did not create that request, or it expired. Copy the answer link and paste it into the browser that shows the question, or start a new check there.',
      );
      // The router already stripped the private fragment from the address bar.
      if (p.request.audience === location.origin && p.request.expiresAt > now()) {
        const answer = new URL('/check/', location.origin);
        answer.hash = new URLSearchParams({ p: encoded }).toString();
        view.append(copyLink('Copy answer link', answer.href));
      }
      return;
    }
    let anchor;
    try {
      anchor = await chain.trustAnchor(mine.roundId);
    } catch {
      return fail(
        'Unable to verify',
        'Could not read the round from Base Sepolia. Check the connection, then scan the answer again.',
      );
    }
    if (context.signal.aborted) return;
    if (!anchor) return fail('Unable to verify', 'The round is not on this contract.');
    const result = await verifyFact(p, {
      trust: anchor,
      request: {
        audience: mine.audience,
        challenge: mine.challenge,
        expiresAt: BigInt(mine.expiresAt),
      },
      now: now(),
      expectedFund: mine.fund,
      ...(mine.applicationId ? { expectedApplicationId: mine.applicationId } : {}),
      isUsed: (c) => used().has(c.toLowerCase()),
    });
    if (context.signal.aborted) return;
    if (!result.ok) return fail('Answer rejected', FAILURES[result.reason]);
    try {
      if (!(await consume(p.request.challenge)))
        return fail('Request closed', 'This request was already used or has expired.');
    } catch {
      return fail(
        'Unable to verify',
        'Use a browser with site storage enabled and start a new request.',
      );
    }

    // The fact can be valid before registration. Report the two checks separately.
    const registration = el('p', 'Checking the registered credential…', 'notice');
    registration.setAttribute('role', 'status');
    const answer = el('div', '', 'share');
    answer.append(
      el('span', fundName(result.fund), 'eyebrow'),
      el('strong', result.eligible ? 'Eligible' : 'Not eligible'),
    );
    const contract = el('p', '', 'hint');
    contract.append(
      explorerLink(
        'address/' + deployment.contractAddress,
        'Issuer pinned by this round’s contract',
      ),
    );
    view.replaceChildren(
      el('p', 'One-fact check', 'eyebrow'),
      el('h1', 'Answer verified'),
      answer,
      facts([
        ['Priority rank', String(result.rank)],

        ['Holder wallet', short(result.holder)],
        ['Issuer', short(anchor.issuer)],
        ['Credential valid until', dateText(result.credentialExpiresAt)],
      ]),
      registration,
      el(
        'p',
        'This proof opened one answer. Registration may have already made other answers public.',
        'hint',
      ),
      contract,
    );
    try {
      const record = await readRegistration({
        roundId: result.roundId,
        applicationId: result.applicationId,
      });
      if (record?.credentialDigest === result.credentialDigest) {
        registration.className = 'notice ok';
        registration.textContent = 'This exact credential was registered on Base Sepolia.';
      } else {
        registration.className = 'notice bad';
        registration.textContent = record
          ? 'A different credential is registered for this application.'
          : 'This application has no registration yet.';
      }
    } catch {
      registration.textContent = 'Signature verified. Registration history is unavailable.';
    }
  }

  const answer = new URLSearchParams(context.url.hash.slice(1)).get('p');
  const question = activeQuestion;
  let roundId = context.url.searchParams.get('round');
  if (context.url.searchParams.has('applicationId') || context.url.searchParams.has('roundId')) {
    try {
      roundId = receiptLink(receiptBase, parseReceiptLink(context.url)).href;
    } catch {
      return fail(
        'Invalid receipt',
        'Use the full receipt link for the application you want to check.',
      );
    }
  }
  if (answer) void checkAnswer(answer);
  else if (
    !roundId &&
    question &&
    question.request.expiresAt > now() &&
    pending().some((p) => p.challenge === question.request.challenge) &&
    !used().has(question.request.challenge.toLowerCase())
  ) {
    showRequest(question.request, question.roundId, question.fund, question.applicationId);
  } else askForm({ roundId });
}
