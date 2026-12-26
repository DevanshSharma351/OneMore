import type { ReceiptRef } from '@onemore/shared/protocol';
import { receiptLink } from '@onemore/shared/reader';
import { el, short } from '@onemore/ui/labels';
import { icon } from './shell.ts';
import { bookmarks } from './bookmarks.ts';
import { deployment, receiptBase } from './config.ts';
import { rounds, roundLabel } from './rounds.ts';
import './saved.css';

const store = bookmarks(deployment, receiptBase);

function watch(signal: AbortSignal, render: () => void) {
  window.addEventListener(
    'storage',
    (e) => {
      if (!e.key || e.key.startsWith(store.prefix)) render();
    },
    { signal },
  );
  window.addEventListener(
    'pageshow',
    (e) => {
      if (e.persisted) render();
    },
    { signal },
  );
  render();
}

export function savedList(parent: HTMLElement, signal: AbortSignal) {
  const section = el('section', '', 'saved');
  const title = el('h2', 'Saved on this device');
  const message = el('p');
  message.setAttribute('role', 'status');
  parent.prepend(section);
  watch(signal, render);
  function render() {
    const items = store.list();
    section.hidden = !items.length;
    section.replaceChildren(title);
    for (const ref of items) {
      const index = rounds.findIndex((r) => r.roundId === ref.roundId);
      const label = index < 0 ? 'Round ' + short(ref.roundId) : roundLabel(index);
      const item = el('div', '', 'bookmark');
      const link = el('a', label);
      link.append(el('span', short(ref.applicationId)));
      link.href = receiptLink(receiptBase, ref).href;
      const remove = el('button');
      remove.setAttribute('aria-label', 'Remove saved receipt ' + link.innerText);
      remove.title = 'Remove from this device';
      remove.append(icon('close'));
      remove.onclick = () => {
        try {
          store.set(ref, false);
          message.textContent = '';
          render();
          (
            section.querySelector('a') ?? document.querySelector<HTMLElement>('nav [aria-current]')
          )?.focus();
        } catch {
          message.textContent = 'Allow site storage to remove this shortcut.';
        }
      };
      item.append(link, remove);
      section.append(item);
    }
    section.append(message);
  }
}

export function saveControl(
  button: HTMLButtonElement,
  message: HTMLElement,
  ref: ReceiptRef,
  signal: AbortSignal,
) {
  watch(signal, () => {
    render();
    message.textContent = '';
  });
  function render() {
    const saved = store.list().some((r) => store.key(r) === store.key(ref));
    button.textContent = saved ? 'Remove saved receipt' : 'Save on this device';
    button.setAttribute('aria-pressed', String(saved));
    button.onclick = () => {
      try {
        store.set(ref, !saved);
        render();
        message.textContent = saved
          ? 'Shortcut removed.'
          : 'Saved in Overview and Receipts. Anyone using this browser can open it.';
      } catch {
        message.textContent = 'Allow site storage to manage saved receipts.';
      }
    };
  }
}
