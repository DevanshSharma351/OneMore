import { NO_FUND, Phase } from '@onemore/shared/protocol';
import type { DecisionReport } from '@onemore/shared/reader';
import { el, explorerLink, fundName } from '@onemore/ui/labels';

type List = DecisionReport['current'];

function assignment(list: List, index: number) {
  if (list.exitRank === index + 1) return 'Withdrew';
  const fund = list.funds[index]!;
  return fund === NO_FUND ? 'Waitlisted' : fundName(fund);
}

export function decisionPanel(report: DecisionReport) {
  const { receipt, current, lists, blockNumber } = report;
  const opening = lists[0]!;
  const panel = el('section', '', 'decisions');
  const select = el('select');
  const label = el('label', 'Check an approved outcome');
  label.append(select);
  const output = el('div');
  output.setAttribute('aria-live', 'polite');
  for (const list of lists) {
    const name = list.exitRank ? 'Rank ' + list.exitRank + ' leaves' : 'Opening list';
    select.add(new Option(name + (list === current ? ' · current' : ''), String(list.exitRank)));
  }
  select.value = String(current.exitRank);
  function show(list: List) {
    const preview = list !== current;
    const count = list.funds.filter((fund) => fund !== NO_FUND).length;
    const shortage = list.shortages[receipt.rank - 1];
    const title = preview ? 'Comparison only' : 'Recorded outcome';
    const caption = preview
      ? 'This approved list is for comparison. Your receipt stays unchanged.'
      : receipt.phase === Phase.Final
        ? 'This round is final.'
        : 'Only a recipient can activate their own exit before the deadline.';
    const rows = el('table');
    const head = rows.createTHead().insertRow();
    for (const name of ['Rank', 'Opening', preview ? 'Comparison' : 'Current'])
      head.append(el('th', name));
    const body = rows.createTBody();
    list.funds.forEach((_, i) => {
      const row = body.insertRow();
      const mine = receipt.rank === i + 1;
      const rank = el('th', String(i + 1) + (mine ? ' · You' : ''));
      rank.scope = 'row';
      if (mine) row.className = 'mine';
      const start = assignment(opening, i);
      const end = assignment(list, i);
      row.append(rank, el('td', start), el('td', end, start === end ? '' : 'changed'));
    });
    output.replaceChildren(
      el('h2', title + ' · ' + count + ' of 4 funded'),
      el('p', caption),
      rows,
    );
    if (shortage) {
      const { ranks, available, excluded } = shortage;
      output.append(
        el('h3', 'Why the waitlist?'),
        el(
          'p',
          (ranks.length === 1 ? 'Rank ' : 'Ranks ') +
            ranks.join(', ') +
            ' can use at most ' +
            available.length +
            (available.length === 1 ? ' waiver' : ' waivers') +
            '. The public record rules out ' +
            excluded.join(', ') +
            ' for every listed rank. Unshared answers count as possible matches.',
        ),
      );
    }
  }
  select.onchange = () => show(lists[select.selectedIndex]!);
  show(current);
  const source = el('p', '', 'hint');
  source.append(
    'Checked awards and shortages at ',
    explorerLink('block/' + blockNumber, 'block ' + blockNumber),
    '.',
  );
  panel.append(label, output, source);
  return panel;
}
