import './style.css';
import './navigation.css';
import { el, explorerLink } from '@onemore/ui/labels';
import { deployment } from './config.ts';

const paths = {
  overview:
    'M3 5a2 2 0 0 1 2-2h4v7H3zM15 3h4a2 2 0 0 1 2 2v5h-6zM3 15h6v6H5a2 2 0 0 1-2-2zM15 15h6v4a2 2 0 0 1-2 2h-4z',
  wallet: 'M20 10V7H5a2 2 0 0 1 0-4h12v4M3 5v13a2 2 0 0 0 2 2h15v-4M21 11h-5a2.5 2.5 0 0 0 0 5h5z',
  receipt: 'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 9h6M9 14h4',
  check: 'M12 2l9 4v5q-1 8-9 11-8-3-9-11V6zM8.5 12l2.5 2.5 5-5',
  refresh: 'M20 10a8 8 0 1 0-1.5 7M20 4v6h-6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.83q-1 .5-1 2M12 17h.01',
  cap: 'M2 9l10-5 10 5-10 5zM6 12v5q6 4 12 0v-5M22 9v7',
  code: 'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
  building: 'M4 21V5l12-2v18M16 10h4v11M2 21h20M8 9h.5m3 0h.5M8 13h.5m3 0h.5M9 21v-4h2v4',
  sprout: 'M12 21v-6Q12 7 3 8q0 8 9 7M12 15q0-11 9-12 1 9-9 10M7 21h10',
  close: 'M6 6l12 12M6 18L18 6',
  down: 'M6 9l6 6 6-6',
};
export function icon(name: keyof typeof paths) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('class', 'icon');
  const path = document.createElementNS(node.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  node.append(path);
  return node;
}

const header = el('header');
const bar = el('div', '', 'bar wrap');
const brand = el('a', 'OneMore', 'brand');
brand.href = '/';
const mark = el('img');
mark.src = '/mark.svg';
mark.alt = '';
brand.prepend(mark);
const nav = el('nav');
nav.setAttribute('aria-label', 'Main');
const tabs = [
  ['', 'Overview', 'overview'],
  ['wallet', 'Wallet', 'wallet'],
  ['receipt', 'Receipts', 'receipt'],
  ['check', 'Verify', 'check'],
] as const;

function tabIndex(pathname: string) {
  const route = pathname.split('/')[1];
  return tabs.findIndex(([path]) => path === (route === 'present' ? 'wallet' : route));
}

const selected = tabIndex(location.pathname);
tabs.forEach(([path, label, glyph], index) => {
  const a = el('a');
  const caption = el('span', label, 'tab-caption');
  caption.prepend(icon(glyph));
  a.href = path ? '/' + path + '/' : '/';
  if (index === selected) {
    a.setAttribute('aria-current', 'page');
    const lens = el('span', '', 'tab-glass');
    lens.setAttribute('aria-hidden', 'true');
    a.append(lens);
    // A second tap on this exact route should not throw away an in-progress form.
    a.onclick = (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.href !== location.href) return;
      e.preventDefault();
      const scroller = document.body.scrollTop ? document.body : document.scrollingElement;
      scroller?.scrollTo({
        top: 0,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    };
  }
  a.append(caption);
  nav.append(a);
});

// With no-referrer the previous URL is deliberately unavailable. Pass only the
// tab number between documents, including when Back restores a cached page.
const originTab = 'onemore.transition.tab';
window.addEventListener('pageswap', (e) => {
  if (!e.viewTransition) return;
  try {
    sessionStorage.setItem(originTab, String(selected));
  } catch {
    /* Motion still works with storage disabled. */
  }
});
window.addEventListener('pagereveal', (e) => {
  if (!e.viewTransition) return;
  let previous = -1;
  try {
    previous = Number(sessionStorage.getItem(originTab) ?? -1);
    sessionStorage.removeItem(originTab);
  } catch {
    /* Default to the forward transition. */
  }
  document.documentElement.classList.toggle('backward', previous > selected);
  document.documentElement.classList.toggle('same-tab', previous === selected);
});

const network = explorerLink('address/' + deployment.contractAddress, 'Base Sepolia');
network.className = 'network';
network.textContent = 'Base Sepolia';
network.title = 'View the testnet contract on BaseScan';
bar.append(brand, nav, network);
header.append(bar);
const footer = el('footer', '', 'wrap');
footer.append(
  el('span', 'OneMore · Testnet demo'),
  el('span', 'Fictional applications · No real funds'),
);
document.body.prepend(header);
document.body.append(footer);
