import { icon } from './shell.ts';
import './explorer.css';
import { savedList } from './saved.ts';
import { el, explainShortage, fundName } from '@onemore/ui/labels';
import { decisionReader } from '@onemore/ui/chain';
import { BENEFIT_INR, FUNDS, NO_FUND, Phase } from '@onemore/shared/protocol';
import { parseReceiptLink, receiptLink, type DecisionReport } from '@onemore/shared/reader';
import { money, roundLabel, rounds, sampleLink } from './rounds.ts';
import { deployment, receiptBase } from './config.ts';
import { pastedReceipt } from './paste.ts';

import type { PageContext } from './router.ts';
import { thinkingSphere } from './sphere.ts';
import { practice } from './practice.ts';

export function mount(root: HTMLElement, { url, signal, go }: PageContext) {
  const local = url.search === '?practice=1';
  const head = el('div', '', 'section-head modes');
  const tabs = el('div', '', 'mode-picker');
  for (const [label, path, active] of [
    ['Live rounds', '/overview/', !local],
    ['Practice', '/overview/?practice=1', local],
  ] as const) {
    const a = el('a', label);
    a.href = path;
    if (active) a.setAttribute('aria-current', 'page');
    tabs.append(a);
  }
  head.append(el('h1', 'Waiver explorer'), tabs);
  root.append(head);
  const region = el('section', '', 'summary');
  region.id = 'allocation';
  if (local) {
    region.classList.add('sandbox');
    root.append(region);
    practice(region);
    return;
  }
  region.setAttribute('aria-live', 'polite');
  savedList(root, signal);
  const form = el('form', '', 'round-input');
  const input = el('input');
  input.inputMode = 'url';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.placeholder = 'Paste a receipt link';
  input.required = true;
  input.setAttribute('aria-label', 'Receipt link');
  input.oninput = () => input.setCustomValidity('');
  const open = el('button', 'Explore', 'text-button');
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      const ref = pastedReceipt(input.value);
      go('/overview/' + receiptLink(receiptBase, ref).search);
    } catch (error) {
      input.setCustomValidity(error instanceof Error ? error.message : 'Check the link.');
      input.reportValidity();
    }
  };
  const select = el('select');
  select.id = 'round';
  select.setAttribute('aria-label', 'Round');
  const picker = el('div', '', 'picker');
  picker.append(select, icon('down'));
  const reload = el('button', '', 'circle');
  reload.type = 'button';
  reload.id = 'reload';
  reload.setAttribute('aria-label', 'Refresh round');
  reload.append(icon('refresh'));
  const controls = el('div', '', 'controls');
  controls.append(picker, reload);
  const entry = el('div', '', 'entry');
  entry.append(input, open);
  form.append(entry, controls);
  root.append(form, region);
  const custom = !!(url.search || url.hash);
  if (custom) select.add(new Option('Linked receipt', 'custom'));
  rounds.forEach((_, i) => select.add(new Option(roundLabel(i), String(i))));
  if (!select.length) {
    region.append(el('p', 'Enter a receipt link above to see its allocation.'));
    controls.hidden = true;
    return;
  }
  const read = decisionReader(deployment);
  let attempt = 0;
  async function refresh() {
    const id = ++attempt;
    reload.disabled = true;
    region.setAttribute('aria-busy', 'true');
    const panel = preparePanel(region);
    try {
      const source = select.value === 'custom' ? url : sampleLink(rounds[Number(select.value)]!);
      const ref = parseReceiptLink(source);
      const href = receiptLink(receiptBase, ref);
      const report = await read(ref);
      if (signal.aborted || id !== attempt) return;
      render(panel, report, href);
    } catch {
      if (signal.aborted || id !== attempt) return;
      const retry = el('button', 'Try again', 'secondary');
      retry.onclick = refresh;
      region.replaceChildren(
        el(
          'p',
          'No verified allocation available. Check the link and connection. Offers may not have opened yet.',
          'hint',
        ),
        retry,
      );
      if (select.value === 'custom') {
        try {
          const a = el('a', 'Check registration and receipt', 'link-out');
          a.href = receiptLink(receiptBase, parseReceiptLink(url)).href;
          region.append(a);
        } catch {
          /* Never replace invalid input with another round. */
        }
      }
    } finally {
      if (id === attempt) {
        reload.disabled = false;
        region.removeAttribute('aria-busy');
      }
    }
  }
  reload.onclick = refresh;
  select.onchange = refresh;
  window.addEventListener(
    'pageshow',
    (e) => {
      if (e.persisted) void refresh();
    },
    { signal },
  );
  void refresh();
}

type Outcome = DecisionReport['current'];

// Use the same two cards while the chain responds. Populate only verified results.
function preparePanel(region: HTMLElement) {
  const story = el('div', '', 'story');
  const art = el('div', '', 'art');
  thinkingSphere(art);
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
  return { art, story, context, heading, why, options, bottom, number, amount, state, board, rows };
}

function render(panel: ReturnType<typeof preparePanel>, report: DecisionReport, href: URL) {
  const { receipt, lists, current } = report;
  const opening = lists[0]!;
  const person = (rank: number) => 'Rank ' + rank;
  const student = person(receipt.rank);
  const { story, context, heading, why, options, bottom, number, amount, state, board, rows } =
    panel;
  panel.art.replaceChildren(icon('receipt'));
  const link = el('a', 'View rank ' + receipt.rank + ' receipt');
  link.append(icon('arrow'));
  link.href = href.href;
  bottom.append(link, el('span', 'Read only'));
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
      why.textContent = explainShortage(shortage);
    } else {
      const moves = list.funds
        .flatMap((f, i) =>
          i !== index && f !== NO_FUND && opening.funds[i] !== NO_FUND && f !== opening.funds[i]
            ? [person(i + 1) + ' moves to ' + fundName(f)]
            : [],
        )
        .reverse();
      why.textContent =
        [...moves, student + ' receives the ' + fundName(fund) + ' waiver'].join('. ') + '.';
    }
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(list === lists[i])));
    if (lists.length === 1) {
      options.hidden = true;
      story.querySelector('strong')!.textContent = 'No recipients can withdraw.';
    }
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
