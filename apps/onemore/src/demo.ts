import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  createRequest,
  issueCredential,
  presentFact,
  randomBytes32,
  verifyFact,
  FAILURES,
} from '@onemore/credentials';
import { encodePresentation, decodePresentation, toJson } from '@onemore/credentials/codec';
import { FUNDS, domain } from '@onemore/shared/protocol';
import { el, short } from '@onemore/ui/labels';
import { deployment } from './config.ts';
import { rounds, sampleLink } from './rounds.ts';
import './demo.css';

// A fresh mock college and holder. No kit storage, injected wallet or RPC.
// Only the serialized one-answer message crosses into the verification step.
export function proofDemo(root: HTMLElement, signal: AbortSignal) {
  const now = () => BigInt(Math.floor(Date.now() / 1000));
  const screen = el('section', '', 'paper stack demo');
  const back = el('a', '← Student wallet', 'back');
  back.href = '/wallet/';
  root.append(back, screen);
  const intro = el('span', 'Local demonstration · Fictional credential', 'eyebrow');
  const title = el('h1', 'Prove one answer');
  const note = el(
    'p',
    'A mock college signs four answers in this tab. Choose the one a verifier may see. No account, storage or transaction is needed.',
    'intro',
  );
  const choices = el('fieldset');
  choices.append(el('legend', 'Which waiver should the verifier ask about?'));
  const status = el('p', '', 'hint');
  status.setAttribute('role', 'status');
  const disclose = el('button', 'Sign and verify one answer');
  let selected = 0;
  const student = { rank: 2, eligibility: 0b0101 };
  FUNDS.forEach((name, i) => {
    const label = el('label');
    const option = el('input');
    option.type = 'radio';
    option.name = 'question';
    option.checked = i === selected;
    const answer = el('span', student.eligibility & (1 << i) ? 'Eligible' : 'Not eligible');
    const visibility = el('small');
    const refresh = () => {
      visibility.textContent = option.checked ? 'Share' : 'Omit';
    };
    refresh();
    choices.addEventListener('change', refresh);
    option.onchange = () => {
      selected = i;
    };
    label.append(option, el('strong', name), answer, visibility);
    choices.append(label);
  });
  const warning = el(
    'p',
    'The proof also includes rank, wallet address, IDs, expiry, commitments, signatures and one salt. Only this tab sees the proof.',
    'hint',
  );
  screen.append(intro, title, note, choices, warning, disclose, status);
  disclose.onclick = async () => {
    choices.disabled = disclose.disabled = true;
    status.textContent = 'Signing and checking both signatures…';
    try {
      const issuer = privateKeyToAccount(generatePrivateKey());
      const holder = privateKeyToAccount(generatePrivateKey());
      const trust = {
        issuer: issuer.address,
        domain: domain(deployment.chainId, deployment.contractAddress),
        policyHash: randomBytes32(),
        roundId: randomBytes32(),
      };
      const bundle = await issueCredential(issuer, {
        ...trust,
        ...student,
        holder: holder.address,
        applicationId: randomBytes32(),
        expiresAt: now() + 600n,
      });
      const request = createRequest(location.origin, now());
      const message = encodePresentation(await presentFact(bundle, holder, selected, request));
      const proof = decodePresentation(message);
      const accepted = new Set<string>();
      const check = {
        request,
        trust,
        expectedFund: selected,
        now: now(),
        isUsed: (id: string) => accepted.has(id),
      };
      const result = await verifyFact(proof, check);
      if (!result.ok) throw new Error();
      accepted.add(request.challenge);
      if (signal.aborted) return;
      const original = el('div', '', 'share');
      original.append(
        el('span', FUNDS[selected], 'eyebrow'),
        el('strong', result.eligible ? 'Eligible' : 'Not eligible'),
      );
      const omitted = FUNDS.filter((_, i) => i !== selected);
      const inspect = el('details');
      inspect.append(el('summary', 'Inspect the signed message'), el('pre', toJson(proof, 2)));
      const challenge = el('div', '', 'demo-checks');
      const feedback = el('p', '', 'notice');
      feedback.hidden = true;
      feedback.setAttribute('role', 'status');
      for (const [label, mode] of [
        ['Change the answer', 'change'],
        ['Reuse the proof', 'reuse'],
      ] as const) {
        const trial = el('button', label, 'secondary');
        trial.onclick = async () => {
          trial.disabled = true;
          try {
            const attempt =
              mode === 'change'
                ? { ...proof, opening: { ...proof.opening, eligible: !proof.opening.eligible } }
                : proof;
            // For the edit test, replay verification as it was before the original acceptance.
            const verdict = await verifyFact(attempt, {
              ...check,
              now: now(),
              isUsed: mode === 'reuse' ? check.isUsed : () => false,
            });
            feedback.hidden = false;
            feedback.textContent = verdict.ok
              ? 'Unexpected acceptance.'
              : 'Rejected. ' + FAILURES[verdict.reason];
          } catch {
            feedback.hidden = false;
            feedback.textContent = 'Check unavailable. Start a new example.';
          } finally {
            trial.disabled = false;
          }
        };
        challenge.append(trial);
      }
      const live = el('a', 'Inspect a Base Sepolia receipt →', 'link-out');
      live.href = rounds[0] ? sampleLink(rounds[0]).href : '/receipt/';
      const reset = el('button', 'Try another question', 'text-button');
      reset.onclick = () => {
        root.replaceChildren();
        proofDemo(root, signal);
        root.querySelector('input')?.focus();
      };
      screen.replaceChildren(
        intro,
        el('h1', 'One answer verified'),
        original,
        el(
          'p',
          'Issuer and holder signatures match. The verifier received no answers for ' +
            new Intl.ListFormat('en').format(omitted) +
            '.',
          'intro',
        ),
        el(
          'p',
          'One-time request ' + short(request.challenge) + ' · Valid for five minutes',
          'hint',
        ),
        inspect,
        challenge,
        feedback,
        el(
          'p',
          'This example stays off chain. Open a separate live receipt and choose “What did I publish?” to check a real registration.',
          'hint',
        ),
        live,
        reset,
      );
      screen.tabIndex = -1;
      screen.focus({ preventScroll: true });
      document.body.scrollTop = 0;
      window.scrollTo(0, 0);
    } catch {
      choices.disabled = disclose.disabled = false;
      status.textContent = 'Could not complete the proof. Use HTTPS or localhost and retry.';
    }
  };
}
