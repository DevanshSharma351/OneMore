import { el } from '@onemore/ui/labels';
import { icon } from './shell.ts';
import type { PageContext } from './router.ts';
import './landing.css';

export function mount(root: HTMLElement, { signal }: PageContext) {
  root.innerHTML = `
  <section class="hero">
    <div class="sky" aria-hidden="true"><div class="sunset"><div class="eec-stage"></div></div></div>
    <div class="wrap hero-inner">
      <div class="headline">
        <div class="kicker">Student financial aid</div>
        <h1>Your waiver,<br><em>explained.</em></h1>
        <p>Prove eligibility with one signed answer. Check your tuition waiver and see how the waitlist changes when a place opens up.</p>
        <div class="hero-links">
          <a class="reveal" href="/wallet/?demo=1">Try a proof<span></span></a>
          <a href="/receipt/">Check a receipt</a>
        </div>
      </div>
    </div>
  </section>
  <section class="wrap routes" aria-label="Get started"></section>
 `;
  const sky = root.querySelector<HTMLElement>('.sky')!;
  const sunset = sky.querySelector<HTMLElement>('.sunset')!;
  root.querySelector('.reveal span')!.append(icon('arrow'));
  root.querySelector('.hero-links a:last-child')!.append(icon('upRight'));
  const routes = root.querySelector('.routes')!;
  for (const [title, body, glyph, path] of [
    [
      'Student wallet',
      'Add a student kit to review your eligibility and manage an offer.',
      'wallet',
      '/wallet/',
    ],
    [
      'Verify eligibility',
      'Request one signed answer and check it against the issuer’s record.',
      'check',
      '/check/',
    ],
    [
      'Explore a round',
      'Compare approved outcomes on Base Sepolia or build your own practice round.',
      'cap',
      '/overview/',
    ],
  ] as const) {
    const link = el('a');
    link.href = path;
    const label = el('h2', title);
    label.append(icon('upRight'));
    link.append(icon(glyph), label, el('p', body));
    routes.append(link);
  }
  // Sculpt the foreground from layered, finely spaced contour lines.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 1440 620');
  svg.setAttribute('preserveAspectRatio', 'none');
  const lines = [
    [535, 585, 700, 215, 330, 618, 435, 125],
    [586, 430, 670, 568, 411, 265, 555, 270],
    [610, 655, 476, 358, 557, 483, 645, 352],
  ];
  svg.innerHTML = lines
    .map(([a, b, c, d, e, f, g, h], layer) => {
      const curve = (v: number) =>
        `M0 ${a! + v * 100} C500 ${b! + v * 130} 710 ${c! + v * 35} 1010 ${e! + v * (f! - e!)} S1340 ${d! + v * (g! - d!)} 1480 ${h! + v * 300}`;
      return `<defs><linearGradient id="s${layer}" x1="0" x2="1" y1=".2" y2=".7">
    <stop stop-color="var(--ridge-a)"/><stop offset=".41" stop-color="var(--ridge-b)"/>
    <stop offset=".68" stop-color="var(--ridge-c)"/><stop offset=".84" stop-color="var(--ridge-a)"/><stop offset="1" stop-color="var(--ridge-b)"/>
   </linearGradient></defs>
   <g><path d="${curve(0)}V850H0Z" fill="url(#s${layer})"/>
   <path d="${curve(0)}" stroke="var(--rim)" fill="none" stroke-width="1.5"/>
   <path d="${Array.from({ length: 84 }, (_, i) => curve((i + 1) / 84)).join(' ')}" fill="none" stroke="var(--engraving)" stroke-width=".56"/></g>`;
    })
    .join('');
  sky.append(svg);
  void import('./third-party/ember-eclipse.engine.js')
    .then(({ buildEmberEclipse }) => {
      if (signal.aborted) return;
      const stop = buildEmberEclipse(sunset, {
        size: 0.23,
        flames: 0.43,
        embers: 0.12,
        ripples: 0.32,
        speed: 0.35,
        interactive: false,
        background: '#100e0e',
        disc: '#141211',
      });
      signal.addEventListener('abort', stop, { once: true });
    })
    .catch(() => {
      /* The CSS eclipse also works offline or without WebGL. */
    });
}
