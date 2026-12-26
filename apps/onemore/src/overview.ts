import { icon } from './shell.ts';
import './explorer.css';
import { savedList } from './saved.ts';
import { el, fundName } from '@onemore/ui/labels';
import { decisionReader } from '@onemore/ui/chain';
import { BENEFIT_INR, FUNDS, NO_FUND, Phase } from '@onemore/shared/protocol';
import { receiptLink, type DecisionReport } from '@onemore/shared/reader';
import { demoNames, roundLabel, rounds } from './rounds.ts';
import { deployment, receiptBase } from './config.ts';

// The verifier previously issued QR codes at the root.
if (
  new URLSearchParams(location.search).has('roundId') ||
  new URLSearchParams(location.search).has('applicationId')
)
  location.replace('/receipt/' + location.search + location.hash);
else setup();

function setup() {
  savedList(document.querySelector('main')!);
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
  document.querySelectorAll('.tile').forEach((tile) => {
    const badge = el('span', '', 'go');
    badge.append(icon('arrow'));
    tile.append(badge);
  });
  const select = document.querySelector<HTMLSelectElement>('#round')!;
  const reload = document.querySelector<HTMLButtonElement>('#reload')!;
  const region = document.querySelector<HTMLElement>('#allocation')!;
  if (!rounds.length) {
    region.replaceChildren(el('p', 'Open your receipt to explore your round.'));
    return;
  }
  document.querySelector<HTMLElement>('.picker')!.hidden = false;
  reload.hidden = false;
  rounds.forEach((_, i) => select.add(new Option(roundLabel(i), String(i))));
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
    const panel = preparePanel(region);
    try {
      const report = await read(ref);
      if (id !== attempt) return;
      render(panel, report, receiptLink(receiptBase, ref), demoNames(m));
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

const money = (amount: number) => '₹' + amount.toLocaleString('en-IN');
type Outcome = DecisionReport['current'];

// Use the same two cards while the chain responds. Populate only verified results.
function preparePanel(region: HTMLElement) {
  const story = el('div', '', 'story');
  const art = el('img');
  art.src = '/wallet.svg';
  art.alt = '';
  const context = el('span', 'Base Sepolia', 'context');
  const heading = el('h2', 'Checking waivers');
  const why = el('p', 'Reading the approved lists for this round…');
  const options = el('div', '', 'scenarios');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', 'Compare approved lists');
  const bottom = el('div', '', 'round-footer');
  story.append(
    art,
    context,
    heading,
    why,
    el('strong', 'What if someone leaves?'),
    options,
    bottom,
  );

  const board = el('div', '', 'paper board');
  const stats = el('div', '', 'stats');
  const ring = el('div', '', 'ring');
  const number = el('strong');
  const total = el('div', '', 'total');
  const amount = el('strong');
  const state = el('span', '', 'round-state');
  total.append(el('span', 'Total allocated'), amount);
  stats.append(ring, total, state);
  const funds = el('div', '', 'funds');
  const symbols = ['cap', 'code', 'building', 'sprout'] as const;
  const rows = FUNDS.map((name, f) => {
    const arc = el('span', '', 'arc empty fund-' + f);
    ring.append(arc);
    const row = el('div', '', 'fund fund-' + f);
    const badge = el('span', '', 'fund-icon');
    badge.append(icon(symbols[f]!));
    const owner = el('span', '', 'owner');
    row.append(badge, el('strong', name), owner);
    funds.append(row);
    return { arc, owner };
  });
  ring.append(number, el('span', 'Funded'));
  board.append(stats, funds);
  region.replaceChildren(story, board);
  return { story, context, heading, why, options, bottom, number, amount, state, board, rows };
}

function render(
  panel: ReturnType<typeof preparePanel>,
  report: DecisionReport,
  href: URL,
  names?: string[],
) {
  const { receipt, lists, current } = report;
  const opening = lists[0]!;
  const person = (rank: number) => names?.[rank - 1] ?? 'Rank ' + rank;
  const student = person(receipt.rank);
  const { story, context, heading, why, options, bottom, number, amount, state, board, rows } =
    panel;
  const link = el('a', 'View rank ' + receipt.rank + ' receipt');
  link.append(icon('arrow'));
  link.href = href.href;
  bottom.append(link, el('span', 'Read-only demo'));
  const buttons = lists.map((list) => {
    const name = list.exitRank ? person(list.exitRank) : 'Opening';
    const button = el('button', name);
    button.setAttribute('aria-label', list.exitRank ? name + ' leaves' : name);
    button.onclick = () => show(list);
    options.append(button);
    return button;
  });

  function show(list: Outcome) {
    const preview = list !== current;
    const count = list.funds.filter((f) => f !== NO_FUND).length;
    const index = receipt.rank - 1;
    const fund = list.funds[index]!;
    const shortage = list.shortages[index];
    const left = list.exitRank === receipt.rank;
    const funded = fund !== NO_FUND;
    story.classList.toggle('awarded', funded);
    context.textContent =
      (preview ? 'Preview only' : 'Recorded') +
      ' · Rank ' +
      receipt.rank +
      ' of ' +
      list.funds.length;
    heading.textContent =
      student + (left ? ' withdrew' : funded ? ' gets ' + money(BENEFIT_INR) : ' is waitlisted');
    if (left) {
      why.textContent = 'A recipient who withdraws gives up their waiver permanently.';
    } else if (shortage) {
      const { ranks, available, excluded } = shortage;
      if (
        names &&
        receipt.rank === 4 &&
        opening.funds[4] === 3 &&
        ranks.join() === '1,2,3,4' &&
        excluded.join() === 'First-year'
      ) {
        why.textContent =
          list.exitRank === 5
            ? 'Zoya leaves the First-year fund unused. None of the four remaining students qualify for it.'
            : 'The top four students compete for three waivers. Only Zoya can use the First-year fund.';
      } else {
        why.textContent =
          'Ranks ' +
          ranks.join(', ') +
          ' can use at most ' +
          available.length +
          ' of the ' +
          FUNDS.length +
          ' funds. They are all ruled out for ' +
          excluded.join(' and ') +
          '.';
      }
    } else {
      const moves = list.funds
        .flatMap((f, i) =>
          f !== NO_FUND && opening.funds[i] !== NO_FUND && f !== opening.funds[i]
            ? [person(i + 1) + ' moves to ' + fundName(f)]
            : [],
        )
        .reverse();
      why.textContent =
        [...moves, student + ' receives the ' + fundName(fund) + ' waiver'].join('. ') + '.';
    }
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(list === lists[i])));
    number.replaceChildren(String(count), el('small', ' / ' + FUNDS.length));
    amount.textContent = money(count * BENEFIT_INR);
    state.textContent = preview
      ? 'Preview'
      : receipt.phase === Phase.Final
        ? 'Round final'
        : 'Round open';
    board.classList.toggle('preview', preview);
    rows.forEach(({ arc, owner }, f) => {
      const rank = list.funds.indexOf(f) + 1;
      const start = opening.funds.indexOf(f) + 1;
      arc.classList.toggle('empty', !rank);
      const label = (r: number) => (r ? person(r) : 'Unassigned');
      const name = el('span', label(rank));
      owner.replaceChildren(name);
      if (rank !== start) owner.prepend(el('span', label(start), 'previous'), icon('arrow'));
      name.classList.toggle('changed', rank !== start && !!rank);
    });
  }
  show(current);
}
