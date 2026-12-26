import { disclosurePanel } from './public-proof.ts';
import { icon } from './shell.ts';
import { savedList, saveControl } from './saved.ts';
import { parseReceiptLink, receiptLink, type DecisionReport } from '@onemore/shared/reader';
import { Phase, Reason, type Receipt, type ReceiptRef } from '@onemore/shared/protocol';
import { pastedReceipt } from './paste.ts';
import { rounds, sampleLink, roundLabel } from './rounds.ts';
import { decisionPanel } from './decisions.ts';
import { decisionReader, historyReader, receiptReader } from '@onemore/ui/chain';
import {
  el,
  explainShortage,
  explanation,
  explorerLink,
  facts,
  qr,
  PHASES,
  statusLabel,
} from '@onemore/ui/labels';
import { deployment, receiptBase } from './config.ts';

import markup from './receipt.html?raw';
import type { PageContext } from './router.ts';

export function mount(root: HTMLElement, context: PageContext) {
  root.innerHTML = markup;
  const { url, signal, go } = context;
  signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
  const save = root.querySelector<HTMLButtonElement>('#save')!;
  const savedMessage = root.querySelector<HTMLElement>('#saved-message')!;
  const dialog = root.querySelector<HTMLDialogElement>('#code')!;
  const close = dialog.querySelector('button')!;
  close.append(icon('close'));
  close.onclick = () => dialog.close();
  const showQR = root.querySelector<HTMLButtonElement>('#show-qr')!;
  const send = root.querySelector<HTMLButtonElement>('#send')!;
  const result = root.querySelector<HTMLElement>('#result')!;
  const retry = root.querySelector<HTMLButtonElement>('#retry')!;
  const share = root.querySelector<HTMLElement>('#share')!;
  const copy = root.querySelector<HTMLButtonElement>('#copy')!;
  const details = root.querySelector<HTMLDetailsElement>('#details')!;
  const refs = root.querySelector<HTMLDListElement>('#refs')!;
  const readReceipt = receiptReader(deployment);
  const decision = root.querySelector<HTMLDetailsElement>('#decision')!;
  const proof = root.querySelector<HTMLElement>('#proof')!;
  const readDecision = decisionReader(deployment);
  const readHistory = historyReader(deployment);

  const watch = root.querySelector<HTMLInputElement>('#watch')!;
  const watchRow = root.querySelector<HTMLElement>('#watch-row')!;
  let timer: number | undefined;
  let last: Receipt | undefined;

  function schedule() {
    window.clearTimeout(timer);
    if (!signal.aborted && watch.checked && !document.hidden && !retry.disabled)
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
        ['Priority rank', String(receipt.rank)],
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

  /** Put the reason for waiting on the receipt itself. The panel below reuses this read. */
  function showReason(receipt: Receipt, report: Promise<DecisionReport>) {
    const reason = el('p', 'Checking the reason…', 'hint');
    result.querySelector('.intro')!.after(reason);
    report
      .then(({ receipt: read, current }) => {
        const shortage = current.shortages[receipt.rank - 1];
        if (!shortage || read.phase !== receipt.phase) return reason.remove();
        reason.textContent = 'You are rank ' + receipt.rank + '. ' + explainShortage(shortage);
      })
      .catch(() => reason.remove());
  }

  function prepareDecision(ref: ReceiptRef, receipt: Receipt) {
    if (!receipt.included || receipt.phase < Phase.Open) return;
    let early: Promise<DecisionReport> | undefined;
    if (receipt.reason === Reason.Shortage) {
      early = readDecision(ref);
      showReason(receipt, early);
    }
    decision.hidden = false;
    decision.ontoggle = async () => {
      if (!decision.open || decision.hidden) return;
      decision.ontoggle = null;
      const loading = el('p', 'Checking approved lists and public evidence…');
      proof.replaceChildren(loading);
      try {
        const report = await (early?.catch(() => readDecision(ref)) ?? readDecision(ref));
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
    root.querySelector('.publication')?.remove();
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
      const ref = parseReceiptLink(url);
      const receipt = await readReceipt(ref);
      if (signal.aborted) return;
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
        decision.after(disclosurePanel(ref));
        share.hidden = save.hidden = false;
        if (!save.onclick) saveControl(save, savedMessage, ref, signal);
        const explore = root.querySelector<HTMLButtonElement>('#explore')!;
        explore.hidden = receipt.phase < Phase.Open;
        explore.onclick = () => go('/overview/' + receiptLink(receiptBase, ref).search);
        const url = receiptLink(receiptBase, ref).href;
        showQR.onclick = () => {
          root.querySelector('#qr-image')!.replaceChildren(qr(url));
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
        share.querySelector('a')!.href = '/check/' + receiptLink(receiptBase, ref).search;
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
          'Could not read Base Sepolia. Check your internet connection, then retry.',
          'intro',
        ),
      );
      retry.textContent = 'Retry';
    } finally {
      retry.disabled = false;
      schedule();
    }
  }

  function complete() {
    try {
      parseReceiptLink(url);
      return true;
    } catch {
      return false;
    }
  }

  if ((url.search || url.hash) && !complete()) {
    // Nothing to retry: the link itself is wrong, whatever the connection.
    root.querySelector<HTMLElement>('#receipt')!.hidden = false;
    const another = el('a', 'Check another receipt →', 'link-out');
    another.href = '/receipt/';
    result.replaceChildren(
      el('p', 'Application receipt', 'eyebrow'),
      el('h1', 'This link is incomplete'),
      el(
        'p',
        'Part of the receipt link is missing or changed. Copy the whole link again.',
        'intro',
      ),
      another,
    );
    retry.hidden = true;
  } else if (url.search || url.hash) {
    root.querySelector<HTMLElement>('#receipt')!.hidden = false;
    retry.disabled = false;
    watch.checked = false;
    watch.onchange = schedule;
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!document.hidden && watch.checked) void refresh(true);
        else schedule();
      },
      { signal },
    );
    retry.addEventListener('click', () => void refresh());
    window.addEventListener(
      'pageshow',
      (e) => {
        if (e.persisted && !retry.disabled) void refresh();
      },
      { signal },
    );
    void refresh();
  } else {
    savedList(root, signal);
    if (rounds.length) {
      const box = root.querySelector<HTMLElement>('#sample')!;
      box.append(el('span', 'Try a live sample receipt'));
      rounds.forEach((round, index) => {
        const a = el('a', roundLabel(index) + ' →');
        a.href = sampleLink(round).href;
        box.append(a);
      });
      box.hidden = false;
    }
    root.querySelector<HTMLElement>('#home')!.hidden = false;
    root.querySelector<HTMLFormElement>('#lookup')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = (e.target as HTMLFormElement).elements.namedItem('link') as HTMLInputElement;
      try {
        // Use only the two IDs from pasted links.
        go(receiptLink(receiptBase, pastedReceipt(input.value)).href);
      } catch (error) {
        input.setCustomValidity(error instanceof Error ? error.message : 'Check the link.');
        input.reportValidity();
        input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
      }
    });
  }
}
