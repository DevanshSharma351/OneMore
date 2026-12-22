import '@onemore/ui/base.css';
import '@onemore/ui/extra.css';
import { BaseError, ContractFunctionRevertedError, type Hex } from 'viem';
import { oneMoreAbi } from '@onemore/shared/abi';
import { Phase, Status, type Receipt } from '@onemore/shared/protocol';
import { createReceiptReader, isUnknownRound, receiptLink } from '@onemore/shared/reader';
import { pinnedClient, PUBLIC_RPC } from '@onemore/ui/chain';
import {
  el,
  explanation,
  explorerLink,
  facts,
  fundName,
  PHASES,
  qr,
  short,
  statusLabel,
} from '@onemore/ui/labels';
import { deployment, VERIFIER_URL } from './config.ts';
import { addKit, holderFor, loadKits, parseKit, removeKit, type Kit } from './wallet.ts';

const view = document.querySelector<HTMLElement>('#view')!;
const chain = pinnedClient(deployment);
const readReceipt = createReceiptReader(deployment, PUBLIC_RPC);
const PENDING_TX = 'onemore.student.pendingTx';

const REVERTS: Record<string, string> = {
  NotRecipient: 'Only a current waiver recipient can withdraw.',
  WindowClosed: 'The withdrawal window has closed.',
  WrongPhase: 'Withdrawals are not open in this round, or an exit already happened.',
  UnknownRound: 'This round is not on the contract.',
};
function revertMessage(error: unknown): string {
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? '';
      return REVERTS[name] ?? 'The contract refused: ' + (name || 'reverted');
    }
    if (/rejected|denied/i.test(error.shortMessage)) return 'You cancelled in your wallet.';
  }
  return 'Could not reach Base Sepolia. Check your connection and try again.';
}

// ---------- Import ----------
function importScreen(message?: string) {
  const file = el('input');
  file.type = 'file';
  file.accept = 'application/json,.json';
  const paste = el('textarea');
  paste.placeholder = 'Or paste the kit JSON';
  const go = el('button', 'Add credential');
  const fileLabel = el('label', 'Student kit file');
  fileLabel.append(file);
  const status = el('p', message ?? '', message ? 'notice bad' : '');
  go.onclick = async () => {
    try {
      const text = file.files?.[0] ? await file.files[0].text() : paste.value;
      const kit = parseKit(text);
      addKit(kit);
      render();
    } catch (error) {
      status.className = 'notice bad';
      status.textContent =
        error instanceof Error && error.message.startsWith('This')
          ? error.message
          : 'That file is not a OneMore student kit for this contract.';
    }
  };
  view.replaceChildren(
    el('p', 'Student wallet', 'eyebrow'),
    el('h1', 'Add your credential'),
    el(
      'p',
      'Import the kit your college issued. It stays in this browser. Your answers are only shared when you choose one.',
      'intro',
    ),
    el(
      'p',
      'Demo only: kits contain a fictional applicant and a testnet-only key. Never use a real wallet key here.',
      'notice',
    ),
    fileLabel,
    paste,
    go,
    status,
  );
}

// ---------- Credential and receipt ----------
async function kitScreen(kit: Kit, all: Kit[]) {
  const c = kit.bundle.credential;
  const ref = { roundId: c.roundId, applicationId: c.applicationId };
  const receiptUrl = receiptLink(VERIFIER_URL, ref);
  const status = el('div', '', '');
  status.setAttribute('aria-live', 'polite');
  const actions = el('div', '', 'stack');

  const answers = el('details');
  answers.append(el('summary', 'My private answers (only on this phone)'));
  answers.append(
    facts(kit.bundle.openings.map((o) => [fundName(o.fund), o.eligible ? 'Eligible' : 'Not eligible'] as const)),
  );

  const switcher = el('p', '', 'hint');
  if (all.length > 1) {
    const select = el('select');
    all.forEach((k, i) => select.append(new Option(k.label + ' · rank ' + k.bundle.credential.rank, String(i))));
    select.value = String(all.indexOf(kit));
    select.onchange = () => {
      localStorage.setItem('onemore.student.active', all[Number(select.value)]!.bundle.credential.applicationId);
      render();
    };
    switcher.append(select);
  }
  const add = el('button', 'Add another credential', 'secondary');
  add.onclick = () => importScreen();
  const remove = el('button', 'Remove from this phone', 'secondary');
  remove.onclick = () => {
    if (confirm('Remove ' + kit.label + '’s credential from this browser? You can import the kit again later.')) {
      removeKit(c.applicationId);
      render();
    }
  };

  const qrBox = el('details');
  qrBox.append(el('summary', 'Show receipt QR for anyone to check'), qr(receiptUrl.href));
  const open = el('a', 'Open in the independent verifier', 'link-out');
  open.href = receiptUrl.href;
  qrBox.append(open);

  view.replaceChildren(
    el('p', 'Student wallet · ' + kit.label, 'eyebrow'),
    status,
    actions,
    qrBox,
    answers,
    facts([
      ['Priority rank', c.rank + ' of 5'],
      ['Holder wallet', short(c.holder)],
      ['Round', short(c.roundId)],
      ['Application', short(c.applicationId)],
    ]),
    switcher,
    add,
    remove,
  );

  const refresh = async () => {
    status.replaceChildren(el('h1', 'Checking the chain…'));
    actions.replaceChildren();
    try {
      const receipt = await readReceipt(ref);
      if (!receipt.included) {
        status.replaceChildren(
          el('h1', 'Not registered yet'),
          el('p', 'Your credential is not in this round on chain yet. Check again after the college publishes the round.', 'intro'),
        );
      } else {
        showReceipt(receipt);
        if (receipt.currentStatus === Status.Offered && receipt.phase === Phase.Open)
          actions.append(withdrawPanel(kit, receipt, refresh));
      }
    } catch (error) {
      status.replaceChildren(
        ...(isUnknownRound(error)
          ? [
              el('h1', 'Round not published yet'),
              el('p', 'Your college has not put this round on Base Sepolia yet. Check again later.', 'intro'),
            ]
          : [
              el('h1', 'Unable to verify'),
              el('p', 'Could not read Base Sepolia. Check your connection.', 'intro'),
            ]),
      );
    }
    const again = el('button', 'Check again', 'secondary');
    again.onclick = refresh;
    actions.append(again);
  };
  const showReceipt = (r: Receipt) => {
    const label = el('div', '', 'label');
    label.append(el('span', 'Live receipt', 'eyebrow'), el('span', PHASES[r.phase] ?? '', 'phase'));
    status.replaceChildren(
      label,
      el('h1', statusLabel(r.currentStatus, r.currentFund)),
      el('p', explanation(r), 'intro'),
      el('p', 'Read from Base Sepolia at ' + new Date().toLocaleTimeString(), 'checked'),
    );
  };
  await resumePending(kit, status);
  await refresh();
}

// ---------- Withdrawal ----------
function withdrawPanel(kit: Kit, receipt: Receipt, done: () => Promise<void>): HTMLElement {
  const box = el('div', '', 'stack');
  const button = el('button', 'Give up my ' + fundName(receipt.currentFund) + ' waiver', 'danger');
  const steps = el('ol', '', 'steps');
  const message = el('p');
  const setSteps = (names: string[], current: number) => {
    steps.replaceChildren(
      ...names.map((n, i) => el('li', n, i < current ? 'done' : i === current ? 'now' : '')),
    );
  };
  const names = ['Check wallet', 'Confirm', 'Sent to Base Sepolia', 'Confirmed on chain', 'Receipt updated'];
  // Confirm on the page: wallet in-app browsers can suppress confirm() dialogs.
  const ask = el('div', '', 'notice bad stack');
  ask.hidden = true;
  const yes = el('button', 'Yes, give it up for good', 'danger');
  const no = el('button', 'Keep my waiver', 'secondary');
  ask.append(
    el(
      'p',
      'Withdraw from your ₹25,000 ' +
        fundName(receipt.currentFund) +
        ' waiver? This is final and cannot be undone. It may go to another eligible student, or stay empty if nobody qualifies.',
    ),
    yes,
    no,
  );
  button.onclick = () => {
    button.hidden = true;
    ask.hidden = false;
    no.focus();
  };
  no.onclick = () => {
    ask.hidden = true;
    button.hidden = false;
  };
  yes.onclick = async () => {
    ask.hidden = true;
    button.hidden = false;
    button.disabled = true;
    message.className = '';
    message.textContent = '';
    try {
      setSteps(names, 0);
      const holder = await holderFor(kit);
      const balance = await chain.client.getBalance({ address: holder.address });
      if (balance === 0n)
        throw new Error('The holder wallet ' + holder.address + ' has no Base Sepolia test ETH for gas.');
      const { request } = await chain.client.simulateContract({
        account: holder.address,
        address: deployment.contractAddress,
        abi: oneMoreAbi,
        functionName: 'withdraw',
        args: [kit.bundle.credential.roundId],
      });
      setSteps(names, 1);
      const hash = await holder.wallet.writeContract({ ...request, account: holder.wallet.account ?? holder.address, chain: holder.wallet.chain });
      localStorage.setItem(PENDING_TX, JSON.stringify({ hash, applicationId: kit.bundle.credential.applicationId }));
      setSteps(names, 2);
      message.replaceChildren(explorerLink('tx/' + hash, 'View transaction'));
      const tx = await chain.client.waitForTransactionReceipt({ hash, timeout: 120_000 });
      localStorage.removeItem(PENDING_TX);
      if (tx.status !== 'success') throw new Error('The transaction failed on chain.');
      setSteps(names, 4);
      await done();
    } catch (error) {
      message.className = 'notice bad';
      message.textContent =
        error instanceof Error && !(error instanceof BaseError) ? error.message : revertMessage(error);
      button.disabled = false;
    }
  };
  box.append(
    el('p', 'If you no longer need this waiver, you can release it for another eligible student.', 'hint'),
    button,
    ask,
    steps,
    message,
  );
  return box;
}

/** A reload during a withdrawal keeps watching the same transaction. */
async function resumePending(kit: Kit, status: HTMLElement) {
  const raw = localStorage.getItem(PENDING_TX);
  if (!raw) return;
  const { hash, applicationId } = JSON.parse(raw) as { hash: Hex; applicationId: Hex };
  if (applicationId !== kit.bundle.credential.applicationId) return;
  status.replaceChildren(el('h1', 'Waiting for your withdrawal…'), explorerLink('tx/' + hash, 'View transaction'));
  try {
    await chain.client.waitForTransactionReceipt({ hash, timeout: 120_000 });
    localStorage.removeItem(PENDING_TX);
  } catch {
    /* Leave it stored; the receipt read below shows the real state. */
  }
}

function render() {
  const kits = loadKits();
  if (!kits.length) return importScreen();
  const active = localStorage.getItem('onemore.student.active');
  const kit = kits.find((k) => k.bundle.credential.applicationId === active) ?? kits.at(-1)!;
  void kitScreen(kit, kits);
}

render();
