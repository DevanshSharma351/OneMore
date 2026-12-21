import { createReceiptReader, parseReceiptLink } from '@onemore/shared/reader';
import {
  FUNDS,
  Phase,
  Reason,
  Status,
  type Deployment,
  type Receipt,
} from '@onemore/shared/protocol';

declare const __DEPLOYMENT__: Deployment;
declare const __PUBLIC_RPC__: string | null;
const deployment = __DEPLOYMENT__;
const local = __PUBLIC_RPC__ === null;
const network = local ? 'Anvil' : 'Base Sepolia';
const result = document.querySelector<HTMLElement>('#result')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;
const details = document.querySelector<HTMLDetailsElement>('#details')!;
const refs = document.querySelector<HTMLDListElement>('#refs')!;
const readReceipt = createReceiptReader(
  deployment,
  __PUBLIC_RPC__ ?? new URL('/rpc', location.origin).href,
  { local },
);

function text(tag: string, content: string, style = '') {
  const el = document.createElement(tag);
  el.className = style;
  el.textContent = content;
  return el;
}

function status(code: number, fund: number): string {
  switch (code) {
    case Status.Included:
      return 'Registered';
    case Status.Withdrawn:
      return 'Withdrawn';
    case Status.Waitlisted:
      return 'Waitlisted';
    case Status.Offered:
      return FUNDS[fund] + ' waiver';
    default:
      throw new Error('Unrecognized receipt status.');
  }
}

function explanation(r: Receipt): string {
  if (r.reason === Reason.Shortage && r.rank === 4) {
    return r.phase === Phase.Final
      ? 'The first four applicants can use only three waivers. None qualifies for First-year, so the final list keeps you on the waitlist.'
      : 'You and the three applicants ahead of you can use only three of the four waivers. If someone leaves, this receipt will show whether a place opens for you.';
  }
  if (r.reason === Reason.Promoted)
    return 'A recipient withdrew. You moved off the waitlist and now have a ₹25,000 tuition waiver.';
  if (r.reason === Reason.Reassigned)
    return 'Your funding source changed. Your ₹25,000 tuition waiver stays the same.';
  if (r.currentStatus === Status.Withdrawn) return 'Your withdrawal is confirmed.';
  if (r.currentStatus === Status.Included)
    return 'Your application is registered. Offers have not opened yet.';
  if (r.currentStatus === Status.Waitlisted)
    return 'No waiver is available to you under the current priority order.';
  return 'Your tuition waiver is worth ₹25,000.';
}

function render(receipt: Receipt) {
  if (!receipt.included) {
    result.replaceChildren(
      text('p', 'Application receipt', 'eyebrow'),
      text('h1', 'No record found'),
      text(
        'p',
        'This application reference is not registered in this round. Check the original link.',
        'intro',
      ),
    );
    return;
  }
  const label = text('div', '', 'label');
  label.append(
    text('span', 'Application receipt', 'eyebrow'),
    text('span', ['Registering', 'Frozen', 'Open', 'Final'][receipt.phase]!, 'phase'),
  );
  const title = text('h1', status(receipt.currentStatus, receipt.currentFund));
  const facts = text('dl', '', 'facts');
  for (const [name, value] of [
    ['Priority rank', receipt.rank + ' of 5'],
    ['At opening', status(receipt.openingStatus, receipt.openingFund)],
    ['Current result', status(receipt.currentStatus, receipt.currentFund)],
  ] as const)
    facts.append(text('dt', name), text('dd', value));
  result.replaceChildren(
    label,
    title,
    text('p', explanation(receipt), 'intro'),
    facts,
    text('p', 'Read from ' + network + ' at ' + new Date().toLocaleTimeString(), 'checked'),
  );
}

async function refresh() {
  retry.disabled = true;
  retry.textContent = 'Checking…';
  details.hidden = true;
  refs.replaceChildren();
  result.replaceChildren(
    text('p', 'Application receipt', 'eyebrow'),
    text('h1', 'Checking the chain…'),
  );
  try {
    const ref = parseReceiptLink(new URL(location.href));
    const receipt = await readReceipt(ref);
    render(receipt);
    for (const [label, value] of [
      ['Round', ref.roundId],
      ['Application', ref.applicationId],
      ['Contract', deployment.contractAddress],
    ] as const) {
      refs.append(text('dt', label), text('dd', value));
    }
    if (!local) {
      const link = document.createElement('a');
      link.href = 'https://sepolia.basescan.org/address/' + deployment.contractAddress;
      link.textContent = 'View contract on BaseScan ↗';
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      const explorer = document.createElement('dd');
      explorer.append(link);
      refs.append(text('dt', 'Explorer'), explorer);
    }
    details.hidden = false;
    retry.textContent = 'Check again';
  } catch {
    result.replaceChildren(
      text('p', 'Application receipt', 'eyebrow'),
      text('h1', 'Unable to verify'),
      text(
        'p',
        local
          ? 'Check the receipt link and make sure the local chain is running, then try again.'
          : 'Check the receipt link and your internet connection, then try Base Sepolia again.',
        'intro',
      ),
    );
    retry.textContent = 'Retry';
  } finally {
    retry.disabled = false;
  }
}

if (location.search || location.hash) {
  document.querySelector('.home')?.remove();
  document.querySelector<HTMLElement>('#receipt')!.hidden = false;
  retry.addEventListener('click', refresh);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && !retry.disabled) void refresh();
  });
  void refresh();
}
