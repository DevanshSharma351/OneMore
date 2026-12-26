import { el, explorerLink } from '@onemore/ui/labels';
import { deployment } from './config.ts';

import { setupGuide } from './guide.ts';
import { themeButton } from './theme.ts';
import { tabMotion } from './tabs.ts';

const paths = {
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M20 4l-1.5 1.5m-13 13L4 20',
  moon: 'M21 14.1A9.4 9.4 0 0 1 9.9 3 9.5 9.5 0 1 0 21 14.1Z',
  upRight: 'M5 19 19 5M6 5h13v13',
  plus: 'M5 12h14M12 5v14',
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

const tabs = [
  ['/overview/', 'Overview', 'overview'],
  ['/wallet/', 'Wallet', 'wallet'],
  ['/receipt/', 'Receipts', 'receipt'],
  ['/check/', 'Verify', 'check'],
] as const;

export function shell() {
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
  const glass = el('span', '', 'tab-glass');
  glass.setAttribute('aria-hidden', 'true');
  nav.append(glass);
  const links = tabs.map(([path, label, glyph]) => {
    const link = el('a');
    link.href = path;
    const caption = el('span', label, 'tab-caption');
    caption.prepend(icon(glyph));
    const lit = caption.cloneNode(true) as HTMLElement;
    lit.classList.add('lit');
    lit.setAttribute('aria-hidden', 'true');
    link.append(caption, lit);
    nav.append(link);
    return link;
  });
  const actions = el('div', '', 'utilities');
  actions.append(setupGuide(), themeButton());
  bar.append(brand, nav, actions);
  header.append(bar);
  const footer = el('footer', '', 'wrap');
  const network = explorerLink('address/' + deployment.contractAddress, 'Base Sepolia');
  network.className = 'network';
  footer.append(el('span', 'OneMore · Testnet only · No real funds'), network);
  document.body.prepend(header);
  document.body.append(footer);
  const move = tabMotion(nav, glass, links);
  return (path: string) => {
    if (path === '/overview/') {
      links[0]!.href = path + location.search;
    }
    const index = links.findIndex((a) => a.pathname === (path === '/present/' ? '/wallet/' : path));
    links.forEach((link, i) =>
      i === index
        ? link.setAttribute('aria-current', 'page')
        : link.removeAttribute('aria-current'),
    );
    return move(index);
  };
}
