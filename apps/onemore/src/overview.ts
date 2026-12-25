import { icon } from './shell.ts';
import { el } from '@onemore/ui/labels';
import { decisionReader } from '@onemore/ui/chain';
import { BENEFIT_INR, FUNDS, NO_FUND, Phase, type RoundManifest } from '@onemore/shared/protocol';
import { receiptLink, type DecisionReport } from '@onemore/shared/reader';
import { deployment, receiptBase } from './config.ts';

// The verifier previously issued QR codes at the root.
if (
  new URLSearchParams(location.search).has('roundId') ||
  new URLSearchParams(location.search).has('applicationId')
)
  location.replace('/receipt/' + location.search + location.hash);
else setup();

function setup() {
  const guide = document.querySelector('dialog')!;
  const help = document.querySelector<HTMLButtonElement>('#help')!;
  const close = document.querySelector<HTMLButtonElement>('#close')!;
  help.prepend(icon('help'));
  close.append(icon('close'));
  help.onclick = () => guide.showModal();
  close.onclick = () => guide.close();
  guide.onclick = (e) => {
    if (e.target !== guide) return;
    const rect = guide.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      guide.close();
  };
  document.querySelector('.hero .primary')!.append(icon('arrow'));
  document.querySelectorAll('.tile').forEach((tile) => {
    const badge = el('span', '', 'go');
    badge.append(icon('arrow'));
    tile.append(badge);
  });
  const manifests = import.meta.glob<RoundManifest>(
    '../../../packages/shared/deployments/84532/{dev-*,pitch/*}.json',
    { eager: true, import: 'default' },
  );
  const rounds = Object.values(manifests).filter(
    (m) =>
      m.roundId &&
      m.contractAddress === deployment.contractAddress &&
      m.runtimeCodeHash === deployment.runtimeCodeHash,
  );
  if (!rounds.length) return;
  const select = document.querySelector<HTMLSelectElement>('#round')!;
  const reload = document.querySelector<HTMLButtonElement>('#reload')!;
  const region = document.querySelector<HTMLElement>('#allocation')!;
  document.querySelector<HTMLElement>('.explorer')!.hidden = false;
  rounds.forEach((_, i) =>
    select.add(new Option('Demo round ' + String(i + 1).padStart(2, '0'), String(i))),
  );
  document.querySelector('.picker')!.append(icon('down'));
  reload.append(icon('refresh'));
  const read = decisionReader(deployment);
  let attempt = 0;
  async function refresh() {
    const id = ++attempt;
    const m = rounds[select.selectedIndex]!;
    const ref = { roundId: m.roundId, applicationId: m.sampleApplicationId };
    reload.disabled = true;
    region.setAttribute('aria-busy', 'true');
    region.replaceChildren(el('p', 'Checking the round on Base Sepolia…', 'loading'));
    try {
      const report = await read(ref);
      if (id !== attempt) return;
      render(region, report, receiptLink(receiptBase, ref));
    } catch {
      if (id !== attempt) return;
      const retry = el('button', 'Try again', 'secondary');
      retry.onclick = refresh;
      region.replaceChildren(
        el('p', 'Unable to verify this round. Check your connection.', 'hint'),
        retry,
      );
    } finally {
      if (id === attempt) {
        reload.disabled = false;
        region.removeAttribute('aria-busy');
      }
    }
  }
  reload.onclick = refresh;
  select.onchange = refresh;
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void refresh();
  });
  void refresh();
}

function render(region: HTMLElement, { current, receipt }: DecisionReport, href: URL) {
  const count = current.funds.filter((f) => f !== NO_FUND).length;
  const ring = el('div', '', 'ring');
  const funds = el('div', '', 'funds');
  const symbols = ['cap', 'code', 'building', 'sprout'] as const;
  const money = (amount: number) => '₹' + amount.toLocaleString('en-IN');
  FUNDS.forEach((name, f) => {
    const rank = current.funds.indexOf(f);
    const arc = el('span', '', 'arc fund-' + f);
    if (rank === -1) arc.classList.add('empty');
    ring.append(arc);
    const item = el('div', '', 'fund fund-' + f);
    const badge = el('span', '', 'fund-icon');
    badge.append(icon(symbols[f]!));
    const info = el('div');
    info.append(
      el('strong', name),
      el('span', rank === -1 ? 'Unallocated' : money(BENEFIT_INR) + ' · Rank ' + (rank + 1)),
    );
    item.append(badge, info);
    funds.append(item);
  });
  const number = el('strong', String(count));
  number.append(el('small', ' / 4'));
  ring.append(number, el('span', 'Funded'));
  const total = el('div', '', 'total');
  const waiting = current.funds.filter(
    (f, i) => f === NO_FUND && current.exitRank !== i + 1,
  ).length;
  total.append(
    el('span', 'Total allocated'),
    el('strong', money(count * BENEFIT_INR)),
    el('span', (current.exitRank ? 4 : 5) + ' applicants · ' + waiting + ' waitlisted'),
  );
  const stats = el('div', '', 'stats');
  stats.append(ring, total);
  const bottom = el('div', '', 'round-footer');
  const receiptLink = el('a', 'View rank ' + receipt.rank + ' receipt');
  receiptLink.append(icon('arrow'));
  receiptLink.href = href.href;
  const state = el(
    'span',
    receipt.phase === Phase.Final ? 'Round final' : 'Round open',
    'round-state',
  );
  bottom.append(state, receiptLink);
  region.replaceChildren(stats, funds, bottom);
}
