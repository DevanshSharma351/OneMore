import '@onemore/ui/base.css';
import '@onemore/ui/extra.css';
import {
  createReceiptHistoryReader,
  createReceiptReader,
  parseReceiptLink,
} from '@onemore/shared/reader';
import { Phase, type Receipt, type ReceiptRef } from '@onemore/shared/protocol';
import { PUBLIC_RPC } from '@onemore/ui/chain';
import { el, explanation, explorerLink, facts, PHASES, statusLabel } from '@onemore/ui/labels';
import { deployment } from './config.ts';

const result = document.querySelector<HTMLElement>('#result')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;
const details = document.querySelector<HTMLDetailsElement>('#details')!;
const refs = document.querySelector<HTMLDListElement>('#refs')!;
const readReceipt = createReceiptReader(deployment, PUBLIC_RPC);
const readHistory = createReceiptHistoryReader(deployment, PUBLIC_RPC);

function render(receipt: Receipt) {
  if (!receipt.included) {
    result.replaceChildren(
      el('p', 'Application receipt', 'eyebrow'),
      el('h1', 'No record found'),
      el(
        'p',
        'This application reference is not registered in this round. Check the original link.',
        'intro',
      ),
    );
    return;
  }
  const label = el('div', '', 'label');
  label.append(
    el('span', 'Application receipt', 'eyebrow'),
    el('span', PHASES[receipt.phase] ?? 'Unknown phase', 'phase'),
  );
  result.replaceChildren(
    label,
    el('h1', statusLabel(receipt.currentStatus, receipt.currentFund)),
    el('p', explanation(receipt), 'intro'),
    facts([
      ['Priority rank', receipt.rank + ' of 5'],
      ['At opening', statusLabel(receipt.openingStatus, receipt.openingFund)],
      ['Current result', statusLabel(receipt.currentStatus, receipt.currentFund)],
    ]),
    el('p', 'Read from Base Sepolia at ' + new Date().toLocaleTimeString(), 'checked'),
  );
}

// History costs several RPC calls, so load it only when someone opens the details.
function prepareHistory(ref: ReceiptRef) {
  const list = el('dd', '', 'changes');
  list.setAttribute('aria-live', 'polite');
  refs.append(el('dt', 'Confirmed history'), list);
  details.ontoggle = async () => {
    if (!details.open || details.hidden) return;
    details.ontoggle = null;
    list.textContent = 'Checking transactions…';
    try {
      const { receipt, changes } = await readHistory(ref);
      if (!list.isConnected) return;
      render(receipt);
      list.replaceChildren();
      for (const change of changes) {
        const name =
          change.phase === Phase.Registering
            ? 'Registration'
            : change.phase === Phase.Open
              ? 'Opening'
              : 'Final';
        list.append(
          explorerLink(
            'tx/' + change.transactionHash,
            name + ' · ' + statusLabel(change.status, change.fund),
          ),
        );
      }
      if (!changes.length) list.textContent = 'No transactions for this application.';
    } catch {
      list.textContent = 'History unavailable. Select Check again to retry.';
    }
  };
}

async function refresh() {
  retry.disabled = true;
  retry.textContent = 'Checking…';
  details.hidden = true;
  details.open = false;
  details.ontoggle = null;
  refs.replaceChildren();
  result.replaceChildren(el('p', 'Application receipt', 'eyebrow'), el('h1', 'Checking the chain…'));
  try {
    const ref = parseReceiptLink(new URL(location.href));
    render(await readReceipt(ref));
    prepareHistory(ref);
    for (const [k, v] of [
      ['Round', ref.roundId],
      ['Application', ref.applicationId],
      ['Contract', deployment.contractAddress],
    ] as const)
      refs.append(el('dt', k), el('dd', v));
    const explorer = el('dd');
    explorer.append(explorerLink('address/' + deployment.contractAddress, 'View contract on BaseScan'));
    refs.append(el('dt', 'Explorer'), explorer);
    details.hidden = false;
    retry.textContent = 'Check again';
  } catch {
    // Never substitute a sample: a failed or mismatched read is shown as a failure.
    result.replaceChildren(
      el('p', 'Application receipt', 'eyebrow'),
      el('h1', 'Unable to verify'),
      el(
        'p',
        'Check the receipt link and your internet connection, then try Base Sepolia again.',
        'intro',
      ),
    );
    retry.textContent = 'Retry';
  } finally {
    retry.disabled = false;
  }
}

if (location.search || location.hash) {
  document.querySelector<HTMLElement>('#receipt')!.hidden = false;
  retry.addEventListener('click', refresh);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !retry.disabled) void refresh();
  });
  void refresh();
} else {
  document.querySelector<HTMLElement>('#home')!.hidden = false;
  document.querySelector<HTMLFormElement>('#lookup')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = (e.target as HTMLFormElement).elements.namedItem('link') as HTMLInputElement;
    try {
      const ref = parseReceiptLink(new URL(input.value.trim()));
      // Only the two IDs carry over; the origin is always this verifier.
      const here = new URL(location.origin + location.pathname);
      here.searchParams.set('roundId', ref.roundId);
      here.searchParams.set('applicationId', ref.applicationId);
      location.assign(here);
    } catch {
      input.setCustomValidity('That is not a OneMore receipt link.');
      input.reportValidity();
      input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
    }
  });
}
