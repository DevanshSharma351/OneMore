import { icon } from './shell.ts';
import { savedList, saveControl } from './saved.ts';
import './forms.css';
import { parseReceiptLink, receiptLink } from '@onemore/shared/reader';
import { Phase, type Receipt, type ReceiptRef } from '@onemore/shared/protocol';
import { rounds, sampleLink, roundLabel } from './rounds.ts';
import { decisionPanel } from './decisions.ts';
import { decisionReader, historyReader, receiptReader } from '@onemore/ui/chain';
import { el, explanation, explorerLink, facts, qr, PHASES, statusLabel } from '@onemore/ui/labels';
import { deployment, receiptBase } from './config.ts';

const save = document.querySelector<HTMLButtonElement>('#save')!;
const savedMessage = document.querySelector<HTMLElement>('#saved-message')!;
const dialog = document.querySelector<HTMLDialogElement>('#code')!;
const close = dialog.querySelector('button')!;
close.append(icon('close'));
close.onclick = () => dialog.close();
const showQR = document.querySelector<HTMLButtonElement>('#show-qr')!;
const send = document.querySelector<HTMLButtonElement>('#send')!;
const result = document.querySelector<HTMLElement>('#result')!;
const retry = document.querySelector<HTMLButtonElement>('#retry')!;
const share = document.querySelector<HTMLElement>('#share')!;
const copy = document.querySelector<HTMLButtonElement>('#copy')!;
const details = document.querySelector<HTMLDetailsElement>('#details')!;
const refs = document.querySelector<HTMLDListElement>('#refs')!;
const readReceipt = receiptReader(deployment);
const decision = document.querySelector<HTMLDetailsElement>('#decision')!;
const proof = document.querySelector<HTMLElement>('#proof')!;
const readDecision = decisionReader(deployment);
const readHistory = historyReader(deployment);

const watch = document.querySelector<HTMLInputElement>('#watch')!;
const watchRow = document.querySelector<HTMLElement>('#watch-row')!;
let timer: number | undefined;
let last: Receipt | undefined;

function schedule() {
  window.clearTimeout(timer);
  if (watch.checked && !document.hidden && !retry.disabled)
    timer = window.setTimeout(() => void refresh(true), 15_000);
}

function checkedAt() {
  return 'Read from Base Sepolia at ' + new Date().toLocaleTimeString();
}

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
    el('p', checkedAt(), 'checked'),
  );
}

// History costs several RPC calls, so load it only when someone opens the details.
function prepareHistory(ref: ReceiptRef, phase: Receipt['phase']) {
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
      if (receipt.phase !== phase) {
        list.textContent = 'The chain state differs. Select Check again to refresh.';
        return;
      }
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

function prepareDecision(ref: ReceiptRef, receipt: Receipt) {
  if (!receipt.included || receipt.phase < Phase.Open) return;
  decision.hidden = false;
  decision.ontoggle = async () => {
    if (!decision.open || decision.hidden) return;
    decision.ontoggle = null;
    const loading = el('p', 'Checking approved lists and public evidence…');
    proof.replaceChildren(loading);
    try {
      const report = await readDecision(ref);
      if (!loading.isConnected) return;
      if (report.receipt.phase !== receipt.phase) {
        loading.textContent =
          'The chain state differs. Select Check again to refresh your receipt.';
        return;
      }
      proof.replaceChildren(decisionPanel(report));
    } catch {
      loading.textContent = 'Evidence unavailable. Select Check again to retry.';
    }
  };
}

function clearReceipt() {
  last = undefined;
  watchRow.hidden = true;
  decision.hidden = true;
  decision.open = false;
  decision.ontoggle = null;
  proof.replaceChildren();
  share.hidden = save.hidden = true;
  savedMessage.textContent = '';
  dialog.close();
  details.hidden = true;
  details.open = false;
  details.ontoggle = null;
  refs.replaceChildren();
}

async function refresh(automatic = false) {
  if (retry.disabled) return;
  window.clearTimeout(timer);
  retry.disabled = true;
  retry.textContent = 'Checking…';
  if (!automatic) {
    clearReceipt();
    result.replaceChildren(
      el('p', 'Application receipt', 'eyebrow'),
      el('h1', 'Checking the chain…'),
    );
  }
  try {
    const ref = parseReceiptLink(new URL(location.href));
    const receipt = await readReceipt(ref);
    // Leave the comparison, open history and keyboard focus alone on unchanged reads.
    if (
      last &&
      (Object.keys(receipt) as (keyof Receipt)[]).every((key) => last![key] === receipt[key])
    ) {
      result.querySelector('.checked')!.textContent = checkedAt();
      retry.textContent = 'Check again';
      return;
    }
    if (automatic) clearReceipt();
    watchRow.hidden = !receipt.included || receipt.phase === Phase.Final;
    if (watchRow.hidden) watch.checked = false;
    if (receipt.included) last = receipt;
    render(receipt);
    prepareDecision(ref, receipt);
    prepareHistory(ref, receipt.phase);
    if (receipt.included) {
      share.hidden = save.hidden = false;
      if (!save.onclick) saveControl(save, savedMessage, ref);
      const url = receiptLink(receiptBase, ref).href;
      showQR.onclick = () => {
        document.querySelector('#qr-image')!.replaceChildren(qr(url));
        send.hidden = typeof navigator.share !== 'function';
        send.textContent = 'Share link';
        send.onclick = async () => {
          try {
            await navigator.share({ title: 'OneMore receipt', url });
          } catch (e) {
            if (!(e instanceof DOMException && e.name === 'AbortError'))
              send.textContent = 'Sharing unavailable. Use Copy link.';
          }
        };
        dialog.showModal();
      };
      copy.textContent = 'Copy link';
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(url);
          copy.textContent = 'Link copied';
        } catch {
          copy.textContent = 'Copy the URL from your address bar';
        }
      };
      share.querySelector('a')!.href = '/check/?round=' + ref.roundId;
    }
    for (const [k, v] of [
      ['Round', ref.roundId],
      ['Application', ref.applicationId],
      ['Contract', deployment.contractAddress],
    ] as const)
      refs.append(el('dt', k), el('dd', v));
    const explorer = el('dd');
    explorer.append(
      explorerLink('address/' + deployment.contractAddress, 'View contract on BaseScan'),
    );
    refs.append(el('dt', 'Explorer'), explorer);
    details.hidden = false;
    retry.textContent = 'Check again';
  } catch {
    clearReceipt();
    watch.checked = false;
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
    schedule();
  }
}

if (location.search || location.hash) {
  document.querySelector<HTMLElement>('#receipt')!.hidden = false;
  retry.disabled = false;
  watch.checked = false;
  watch.onchange = schedule;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && watch.checked) void refresh(true);
    else schedule();
  });
  retry.addEventListener('click', () => void refresh());
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !retry.disabled) void refresh();
  });
  void refresh();
} else {
  savedList(document.querySelector('main')!);
  if (rounds.length) {
    const box = document.querySelector<HTMLElement>('#sample')!;
    box.append(el('span', 'Try a live sample receipt'));
    rounds.forEach((round, index) => {
      const a = el('a', roundLabel(index) + ' →');
      a.href = sampleLink(round).href;
      box.append(a);
    });
    box.hidden = false;
  }
  document.querySelector<HTMLElement>('#home')!.hidden = false;
  document.querySelector<HTMLFormElement>('#lookup')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = (e.target as HTMLFormElement).elements.namedItem('link') as HTMLInputElement;
    try {
      const ref = parseReceiptLink(new URL(input.value.trim()));
      // Use only the two IDs from pasted links.
      location.assign(receiptLink(receiptBase, ref));
    } catch {
      input.setCustomValidity('That is not a OneMore receipt link.');
      input.reportValidity();
      input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
    }
  });
}
