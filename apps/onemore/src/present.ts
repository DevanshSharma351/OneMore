/** Answer one verifier request with exactly one signed answer. */
import { FUNDS, type PresentationRequest } from '@onemore/shared/protocol';
import { presentFact, MAX_REQUEST_TTL } from '@onemore/credentials';
import { decodeRequest, encodePresentation } from '@onemore/credentials/codec';
import { el, fundName, qr } from '@onemore/ui/labels';

import { kitImport } from './import-kit.ts';
import { holderFor, loadKits, type Kit } from './wallet.ts';

import type { PageContext } from './router.ts';

export function mount(root: HTMLElement, context: PageContext) {
  const view = el('section', '', 'paper');
  view.id = 'view';
  root.append(view);
  const now = () => BigInt(Math.floor(Date.now() / 1000));

  function fail(title: string, message: string) {
    view.replaceChildren(
      el('p', 'Share one fact', 'eyebrow'),
      el('h1', title),
      el('p', message, 'notice bad'),
    );
  }

  function start() {
    const params = new URLSearchParams(context.url.search);
    const application = params.get('application')?.toLowerCase();
    let request: PresentationRequest;
    let fund: number;
    try {
      if (
        params.size !== (application ? 4 : 3) ||
        (application && !/^0x[0-9a-f]{64}$/.test(application)) ||
        !/^[0-3]$/.test(params.get('fund') ?? '') ||
        !/^0x[0-9a-f]{64}$/i.test(params.get('round') ?? '')
      )
        throw new Error();
      request = decodeRequest(params.get('request') ?? '');
      fund = Number(params.get('fund'));
      if (request.audience !== location.origin || request.expiresAt > now() + MAX_REQUEST_TTL)
        throw new Error();
    } catch {
      return fail('Not a valid request', 'Scan a fresh QR from ' + location.origin + '.');
    }
    if (now() >= request.expiresAt)
      return fail('Request expired', 'Ask the verifier to start a new check.');
    const round = params.get('round')!.toLowerCase();
    const kits = loadKits().filter(
      (k) =>
        k.bundle.credential.roundId.toLowerCase() === round &&
        (!application || k.bundle.credential.applicationId.toLowerCase() === application),
    );
    if (!kits.length) {
      const demo = el('a', 'No kit? Try a proof →', 'link-out');
      demo.href = '/wallet/?demo=1';
      view.replaceChildren(
        el('p', 'Share one fact', 'eyebrow'),
        el('h1', 'Add a kit to continue'),
        el(
          'p',
          'This request asks about ' +
            fundName(fund) +
            '. Add your kit for this round, then review the answer before signing.',
          'intro',
        ),
        kitImport(start, round, application),
        demo,
      );
      return;
    }
    if (kits.length === 1) return preview(kits[0]!, request, fund);
    view.replaceChildren(
      el('h1', 'Choose your credential'),
      el('p', 'Check the name and priority rank before sharing.'),
    );
    for (const kit of kits) {
      const choose = el('button', kit.label + ' · rank ' + kit.bundle.credential.rank, 'secondary');
      choose.onclick = () => preview(kit, request, fund);
      view.append(choose);
    }
  }

  function preview(kit: Kit, request: PresentationRequest, fund: number) {
    const opening = kit.bundle.openings[fund]!;
    const share = el('div', '', 'share');
    share.append(
      el('span', 'You will share', 'eyebrow'),
      el('strong', fundName(fund) + (opening.eligible ? ' · Eligible' : ' · Not eligible')),
    );
    const hidden = el('ul', '', 'hidden-list');
    for (const [i, name] of FUNDS.entries())
      if (i !== fund) hidden.append(el('li', name + ' answer'));
    const yes = el('button', 'Share this one answer');
    const no = el('button', 'Decline', 'secondary');
    no.onclick = () => fail('Declined', 'Nothing was shared. You can close this page.');
    const status = el('p');
    yes.onclick = async () => {
      yes.disabled = no.disabled = true;
      try {
        const holder = await holderFor(kit);
        if (context.signal.aborted || !view.isConnected) return;
        if (now() >= request.expiresAt || now() >= kit.bundle.credential.expiresAt)
          throw new Error('This request or credential has expired.');
        const p = await presentFact(kit.bundle, holder, fund, request);
        const back = new URL('/check/', request.audience);
        back.hash = 'p=' + encodePresentation(p);
        done(back.href);
      } catch (error) {
        status.className = 'notice bad';
        status.textContent = error instanceof Error ? error.message : 'Signing failed.';
        yes.disabled = no.disabled = false;
      }
    };
    view.replaceChildren(
      el('p', 'Share one fact · ' + kit.label, 'eyebrow'),
      el('h1', 'A verifier is asking about ' + fundName(fund)),
      el('p', 'For ' + request.audience, 'notice ok'),
      share,
      el(
        'p',
        'Includes rank ' +
          kit.bundle.credential.rank +
          ', wallet address, round and application IDs, expiry, commitments, signatures and the salt for this answer.',
        'hint',
      ),
      el(
        'p',
        'This proof omits the following answers. Earlier public disclosures remain visible.',
        'hint',
      ),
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
      try {
        await navigator.clipboard.writeText(link);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Clipboard unavailable. Use the QR or open the link.';
      }
    };
    view.replaceChildren(
      el('p', 'Share one fact', 'eyebrow'),
      el('h1', 'Show this to the verifier'),
      el(
        'p',
        'They scan it with their camera. It works once and expires in a few minutes.',
        'intro',
      ),
      qr(link),
      copy,
      open,
    );
  }

  start();
}
