import './shell.ts';
import './forms.css';
import { BaseError, ContractFunctionRevertedError, type Hex } from 'viem';
import { bundleDomain, credentialDigest } from '@onemore/credentials';
import { oneMoreAbi } from '@onemore/shared/abi';
import { Phase, Status, type Receipt } from '@onemore/shared/protocol';
import { isUnknownRound, receiptLink } from '@onemore/shared/reader';
import { pinnedClient, receiptReader, registrationReader } from '@onemore/ui/chain';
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
import { deployment, receiptBase } from './config.ts';
import { addKit, holderFor, loadKits, parseKit, removeKit, type Kit } from './wallet.ts';

const view = document.querySelector<HTMLElement>('#view')!;
const chain = pinnedClient(deployment);
const readReceipt = receiptReader(deployment);
const readRegistration = registrationReader(deployment);
function pendingKey(kit: Kit) {
  return [
    'onemore.student.pendingTx',
    deployment.contractAddress,
    kit.bundle.credential.roundId,
    kit.bundle.credential.applicationId,
  ].join('.');
}
function pendingHash(kit: Kit): Hex | null {
  const stored = localStorage.getItem(pendingKey(kit));
  return stored && /^0x[0-9a-f]{64}$/i.test(stored) ? (stored as Hex) : null;
}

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
function importScreen() {
  const file = el('input');
  file.type = 'file';
  file.accept = 'application/json,.json';
  const paste = el('textarea');
  paste.placeholder = 'Or paste the kit JSON';
  paste.setAttribute('aria-label', 'Student kit JSON');
  paste.autocomplete = 'off';
  paste.spellcheck = false;
  paste.oninput = () => {
    if (paste.value) file.value = '';
  };
  file.onchange = () => {
    if (file.files?.length) paste.value = '';
  };
  const go = el('button', 'Add credential');
  const fileLabel = el('label', 'Student kit file');
  fileLabel.append(file);
  const status = el('p');
  const cancel = el('a', '', 'link-out');
  if (loadKits().length) {
    cancel.href = '/wallet/';
    cancel.textContent = 'Return to wallet';
  } else {
    cancel.href = '/receipt/';
    cancel.textContent = 'No kit? Check a sample receipt →';
  }
  go.onclick = async () => {
    try {
      const text = file.files?.[0] ? await file.files[0].text() : paste.value;
      if (text.length > 100000) throw new Error('This file is too large for a student kit.');
      const kit = parseKit(text);
      addKit(kit);
      localStorage.setItem('onemore.student.active', kit.bundle.credential.applicationId);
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
      'Import your college kit. This browser stores a copy. Registration may already have published some answers on Base Sepolia.',
      'intro',
    ),
    el(
      'p',
      'Use a fictional student kit with a test key. Never enter a real wallet key.',
      'notice',
    ),
    fileLabel,
    paste,
    go,
    status,
    cancel,
  );
}

// ---------- Credential and receipt ----------
async function kitScreen(kit: Kit, all: Kit[]) {
  const c = kit.bundle.credential;
  const ref = { roundId: c.roundId, applicationId: c.applicationId };
  const receiptUrl = receiptLink(receiptBase, ref);
  const status = el('div', '', 'stack');
  status.setAttribute('aria-live', 'polite');
  const actions = el('div', '', 'stack');

  const answers = el('details');
  answers.append(el('summary', 'My answers and public disclosures'));
  answers.append(
    facts(
      kit.bundle.openings.map(
        (o) => [fundName(o.fund), o.eligible ? 'Eligible' : 'Not eligible'] as const,
      ),
    ),
  );

  const disclosure = el('p', 'Checking which answers were published…', 'hint');
  answers.append(disclosure);
  answers.ontoggle = async () => {
    if (!answers.open) return;
    try {
      const registration = await readRegistration(ref);
      if (!registration) {
        disclosure.textContent = 'No registration found for this reference.';
        return;
      }
      if (registration.credentialDigest !== credentialDigest(bundleDomain(kit.bundle), c)) {
        disclosure.textContent = 'The registered credential differs from this kit.';
        return;
      }
      const names = kit.bundle.openings
        .filter((o) => registration.publicMask & (1 << o.fund))
        .map((o) => fundName(o.fund));
      disclosure.textContent = names.length
        ? 'Permanently public on Base Sepolia · ' + names.join(', ')
        : 'No answers published at registration.';
    } catch {
      disclosure.textContent = 'Could not verify public disclosures. Reopen to retry.';
    }
  };

  const switcher = el('p', '', 'hint');
  if (all.length > 1) {
    const select = el('select');
    select.setAttribute('aria-label', 'Active credential');
    all.forEach((k, i) =>
      select.append(new Option(k.label + ' · rank ' + k.bundle.credential.rank, String(i))),
    );
    select.value = String(all.indexOf(kit));
    select.onchange = () => {
      localStorage.setItem(
        'onemore.student.active',
        all[Number(select.value)]!.bundle.credential.applicationId,
      );
      render();
    };
    switcher.append(select);
  }
  const add = el('button', 'Add another credential', 'secondary');
  add.onclick = () => importScreen();
  const remove = el('button', 'Remove from this browser', 'secondary');
  remove.onclick = () => {
    if (
      confirm(
        'Remove ' +
          kit.label +
          '’s credential from this browser? You can import the kit again later.',
      )
    ) {
      removeKit(c.applicationId);
      render();
    }
  };

  const qrBox = el('details');
  qrBox.append(el('summary', 'Show receipt QR for anyone to check'), qr(receiptUrl.href));
  const open = el('a', 'Open receipt', 'link-out');
  open.href = receiptUrl.href;
  const ask = el('a', 'Verify eligibility', 'link-out');
  ask.href = '/check/?round=' + ref.roundId;
  const links = el('div', '', 'actions');
  links.append(open, ask);

  view.replaceChildren(
    el('p', 'Student wallet · ' + kit.label, 'eyebrow'),
    status,
    links,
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
    actions.replaceChildren();
    status.replaceChildren(el('h1', 'Checking the chain…'));
    await resumePending(kit, status);
    try {
      const receipt = await readReceipt(ref);
      if (!receipt.included) {
        status.replaceChildren(
          el('h1', 'Not registered yet'),
          el(
            'p',
            'Your credential is not in this round on chain yet. Check again after the college publishes the round.',
            'intro',
          ),
        );
      } else {
        if (receipt.rank !== c.rank) throw new Error('Unexpected rank.');
        showReceipt(receipt);
        if (receipt.currentStatus === Status.Offered && receipt.phase === Phase.Open) {
          const round = await chain.readRound(ref.roundId);
          if (!round || round.phase !== Phase.Open) throw new Error('Refresh required.');
          const deadline = new Date(Number(round.withdrawalDeadline) * 1000);
          if (deadline.getTime() <= Date.now()) {
            actions.append(
              el('p', 'The withdrawal window has closed. The round awaits finalization.', 'notice'),
            );
          } else if (!pendingHash(kit)) {
            actions.append(
              el('p', 'Withdraw before ' + deadline.toLocaleString(), 'hint'),
              withdrawPanel(kit, receipt, refresh),
            );
          }
        }
      }
    } catch (error) {
      status.replaceChildren(
        ...(isUnknownRound(error)
          ? [
              el('h1', 'Round not published yet'),
              el(
                'p',
                'Your college has not put this round on Base Sepolia yet. Check again later.',
                'intro',
              ),
            ]
          : [
              el('h1', 'Unable to verify'),
              el('p', 'Could not read Base Sepolia. Check your connection.', 'intro'),
            ]),
      );
    }
    const hash = pendingHash(kit);
    if (hash) {
      actions.replaceChildren(
        el('p', 'A withdrawal has been submitted. Check its status before trying again.', 'notice'),
        explorerLink('tx/' + hash, 'View submitted transaction'),
      );
    }
    const again = el('button', hash ? 'Check transaction' : 'Check again', 'secondary');
    again.onclick = async () => {
      again.disabled = true;
      await refresh();
    };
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
  await refresh();
}

// ---------- Withdrawal ----------
function withdrawPanel(kit: Kit, receipt: Receipt, done: () => Promise<void>): HTMLElement {
  const box = el('div', '', 'stack');
  const button = el('button', 'Give up my ' + fundName(receipt.currentFund) + ' waiver', 'danger');
  const steps = el('ol', '', 'steps');
  const message = el('p');
  message.setAttribute('role', 'status');
  const setSteps = (names: string[], current: number) => {
    steps.replaceChildren(
      ...names.map((n, i) => el('li', n, i < current ? 'done' : i === current ? 'now' : '')),
    );
  };
  const names = [
    'Check wallet',
    'Confirm',
    'Sent to Base Sepolia',
    'Confirmed on chain',
    'Receipt updated',
  ];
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
  let submitted: Hex | undefined;
  const send = async () => {
    ask.hidden = true;
    button.hidden = false;
    button.disabled = true;
    message.className = '';
    message.textContent = '';
    try {
      setSteps(names, 0);
      const ref = kit.bundle.credential;
      if (pendingHash(kit)) return await done();
      const registration = await readRegistration(ref);
      if (registration?.credentialDigest !== credentialDigest(bundleDomain(kit.bundle), ref))
        throw new Error(
          'This kit does not match the registered credential. No withdrawal was sent.',
        );
      const holder = await holderFor(kit);
      if ((await holder.wallet.getChainId()) !== deployment.chainId)
        throw new Error('Switch your wallet to Base Sepolia before withdrawing.');
      const balance = await chain.client.getBalance({ address: holder.address });
      if (balance === 0n)
        throw new Error(
          'The holder wallet ' + holder.address + ' has no Base Sepolia test ETH for gas.',
        );
      const { request } = await chain.client.simulateContract({
        account: holder.address,
        address: deployment.contractAddress,
        abi: oneMoreAbi,
        functionName: 'withdraw',
        args: [kit.bundle.credential.roundId],
      });
      if (!box.isConnected || pendingHash(kit)) return;
      setSteps(names, 1);
      const hash = await holder.wallet.writeContract({
        ...request,
        account: holder.wallet.account ?? holder.address,
        chain: holder.wallet.chain,
      });
      submitted = hash;
      localStorage.setItem(pendingKey(kit), hash);
      setSteps(names, 2);
      message.replaceChildren(explorerLink('tx/' + hash, 'View transaction'));
      const tx = await chain.client.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (pendingHash(kit) === hash) localStorage.removeItem(pendingKey(kit));
      submitted = undefined;
      if (tx.status !== 'success') throw new Error('The transaction failed on chain.');
      setSteps(names, 4);
      await done();
    } catch (error) {
      if (submitted) {
        message.replaceChildren(
          'Submitted. Check the transaction before trying again. ',
          explorerLink('tx/' + submitted, 'View transaction'),
        );
        return;
      }
      message.className = 'notice bad';
      message.textContent =
        error instanceof Error && !(error instanceof BaseError)
          ? error.message
          : revertMessage(error);
      button.disabled = false;
    }
  };
  yes.onclick = async () => {
    if (!navigator.locks) {
      message.textContent = 'Use a secure browser with Web Locks to prevent duplicate submissions.';
      return;
    }
    await navigator.locks.request(pendingKey(kit), { ifAvailable: true }, async (lock) => {
      if (!lock) {
        message.textContent = 'Another tab is already checking this withdrawal.';
        return;
      }
      await send();
    });
  };
  box.append(
    el(
      'p',
      'If you no longer need this waiver, you can release it for another eligible student.',
      'hint',
    ),
    button,
    ask,
    steps,
    message,
  );
  return box;
}

/** A reload during a withdrawal keeps watching the same transaction. */
async function resumePending(kit: Kit, status: HTMLElement) {
  const hash = pendingHash(kit);
  if (!hash) return;
  status.replaceChildren(
    el('h1', 'Waiting for your withdrawal…'),
    explorerLink('tx/' + hash, 'View transaction'),
  );
  try {
    await chain.client.getTransactionReceipt({ hash });
    if (pendingHash(kit) === hash) localStorage.removeItem(pendingKey(kit));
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
