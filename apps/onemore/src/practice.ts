import { el } from '@onemore/ui/labels';
import { allocate, MAX_FUNDS, MAX_RANKS } from './planning.ts';
import { money } from './rounds.ts';

// Keep fictional inputs only for this document's lifetime. No persistent storage.
let draft:
  | {
      people: number;
      funds: number;
      amount: string;
      names: string[];
      eligible: boolean[][];
      departure: number;
    }
  | undefined;

export function practice(root: HTMLElement) {
  const settings = el('div', '', 'practice paper');
  const output = el('div', '', 'practice paper');
  const controls = el('div', '', 'practice-controls');
  function count(name: string, max: number, initial: number) {
    const label = el('label', name);
    const select = el('select');
    for (let i = 1; i <= max; i++) select.add(new Option(String(i)));
    select.value = String(initial);
    label.append(select);
    controls.append(label);
    select.onchange = build;
    return select;
  }
  const people = count('Students', MAX_RANKS, draft?.people ?? 3);
  const funds = count('Funds', MAX_FUNDS, draft?.funds ?? 2);
  const amount = el('input');
  amount.type = 'number';
  amount.min = '1';
  amount.max = '100000000';
  amount.required = true;
  amount.value = draft?.amount ?? '10000';
  const label = el('label', 'Waiver (₹)');
  label.append(amount);
  controls.append(label);
  const matrix = el('div', '', 'matrix');
  const names =
    draft?.names ??
    Array.from({ length: MAX_FUNDS }, (_, i) => 'Fund ' + String.fromCharCode(65 + i));
  const eligible =
    draft?.eligible ??
    Array.from({ length: MAX_RANKS }, (_, i) =>
      names.map((_, f) => i === f || (i === 1 && f === 0) || (i === 2 && f === 1)),
    );
  const exit = el('select');
  const pick = el('label', 'Compare a departure');
  pick.append(exit);
  const results = el('div');
  results.setAttribute('aria-live', 'polite');
  const reset = el('button', 'Reset round', 'text-button');
  reset.onclick = () => {
    draft = undefined;
    root.replaceChildren();
    practice(root);
    root.querySelector('select')?.focus();
  };
  const actions = el('div', '', 'section-head');
  actions.append(el('span', 'In this tab only', 'eyebrow'), reset);
  settings.append(
    actions,
    el('h2', 'Build your own round'),
    controls,
    el(
      'p',
      'Name the funds and tick each student’s eligible choices. Each fund has one place. The top row has first priority.',
      'hint',
    ),
    matrix,
  );
  output.append(
    el('h2', 'Allocation preview'),
    pick,
    results,
    el(
      'p',
      'This simulation maximizes awards, then favors higher ranks and earlier funds. It creates no public records.',
      'hint',
    ),
  );
  root.append(settings, output);
  function build() {
    matrix.replaceChildren();
    const table = el('table');
    const header = table.createTHead().insertRow();
    header.append(el('th', 'Rank'));
    names.slice(0, Number(funds.value)).forEach((name, f) => {
      const input = el('input');
      input.value = name;
      input.maxLength = 28;
      input.setAttribute('aria-label', 'Fund ' + (f + 1) + ' name');
      input.oninput = () => {
        names[f] = input.value;
        update();
      };
      const th = el('th');
      th.append(input);
      header.append(th);
    });
    const body = table.createTBody();
    eligible.slice(0, Number(people.value)).forEach((row, i) => {
      const tr = body.insertRow();
      tr.append(el('th', String(i + 1)));
      row.slice(0, Number(funds.value)).forEach((on, f) => {
        const check = el('input');
        check.type = 'checkbox';
        check.checked = on;
        check.setAttribute('aria-label', 'Rank ' + (i + 1) + ', fund ' + (f + 1));
        check.onchange = () => {
          row[f] = check.checked;
          update();
        };
        tr.insertCell().append(check);
      });
    });
    matrix.append(table);
    update();
  }
  function update() {
    const grid = eligible
      .slice(0, Number(people.value))
      .map((row) => row.slice(0, Number(funds.value)));
    const opening = allocate(grid);
    const selected = exit.options.length ? Number(exit.value) : (draft?.departure ?? 0);
    exit.replaceChildren(new Option('Opening list', '0'));
    opening.forEach((f, i) => {
      if (f !== -1) exit.add(new Option('Rank ' + (i + 1) + ' leaves', String(i + 1)));
    });
    if ((opening[selected - 1] ?? -1) !== -1) exit.value = String(selected);
    const rank = Number(exit.value);
    draft = {
      people: Number(people.value),
      funds: Number(funds.value),
      amount: amount.value,
      names,
      eligible,
      departure: rank,
    };
    const current = rank ? allocate(grid, rank) : opening;
    const count = current.filter((f) => f !== -1).length;
    const total = amount.validity.valid
      ? money(count * amount.valueAsNumber)
      : 'Enter a whole amount from ₹1 to ₹10,00,00,000';
    results.replaceChildren(
      el('strong', total),
      el('p', count + ' of ' + grid[0]!.length + ' funds assigned', 'hint'),
    );
    const name = (f: number) => (f === -1 ? 'Waitlisted' : names[f]?.trim() || 'Fund ' + (f + 1));
    current.forEach((f, i) => {
      const row = el('div', '', 'practice-row');
      const end = i + 1 === rank ? 'Left' : name(f);
      row.append(
        el('span', 'Rank ' + (i + 1)),
        el('span', (f === opening[i] ? '' : name(opening[i]!) + ' → ') + end),
      );
      results.append(row);
    });
  }
  exit.onchange = update;
  amount.oninput = update;
  build();
}
