/** Plain-language labels shared by the student app and the verifier. DOM helpers only. */
import qrcode from 'qrcode-generator';
import {
  FUNDS,
  NO_FUND,
  Phase,
  Reason,
  Status,
  type Receipt,
} from '@onemore/shared/protocol';

export const PHASES = ['Registering', 'Frozen', 'Open', 'Final'] as const;
export const EXPLORER = 'https://sepolia.basescan.org/';

export function fundName(fund: number): string {
  if (fund === NO_FUND) return 'No fund';
  const name = FUNDS[fund];
  if (!name) throw new Error('Unrecognized fund.');
  return name;
}

export function statusLabel(code: number, fund: number): string {
  switch (code) {
    case Status.Included:
      return 'Registered';
    case Status.Withdrawn:
      return 'Withdrawn';
    case Status.Waitlisted:
      return 'Waitlisted';
    case Status.Offered:
      return fundName(fund) + ' waiver';
    default:
      // Unknown is never shown as a result. A missing record has its own screen.
      throw new Error('Unrecognized receipt status.');
  }
}

export function explanation(r: Receipt): string {
  if (r.reason === Reason.Shortage) {
    return r.phase === Phase.Final
      ? 'The applicants ranked ahead of you, together with you, can use fewer waivers than there are people. The final list keeps you on the waitlist.'
      : 'You and the applicants ahead of you can use fewer waivers than there are people. If someone leaves, this receipt will show whether a place opens for you.';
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

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function explorerLink(path: string, label: string): HTMLAnchorElement {
  const a = el('a', label + ' ↗');
  a.href = EXPLORER + path;
  a.rel = 'noopener noreferrer';
  a.target = '_blank';
  return a;
}

export function facts(rows: readonly (readonly [string, string])[]): HTMLDListElement {
  const dl = el('dl', '', 'facts');
  for (const [k, v] of rows) dl.append(el('dt', k), el('dd', v));
  return dl;
}

/** Inline SVG QR code. The text is the only data encoded. */
export function qr(text: string): HTMLElement {
  // Long answers use lower error correction: fewer, larger squares scan better on a screen.
  const code = qrcode(0, text.length > 300 ? 'L' : 'M');
  code.addData(text);
  code.make();
  const box = el('div', '', 'qr');
  box.innerHTML = code.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  box.querySelector('svg')?.setAttribute('role', 'img');
  box.querySelector('svg')?.setAttribute('aria-label', 'QR code');
  return box;
}

export function short(hex: string): string {
  return hex.slice(0, 8) + '…' + hex.slice(-6);
}
