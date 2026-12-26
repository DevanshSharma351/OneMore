export type PageContext = {
  url: URL;
  signal: AbortSignal;
  go: (target: string) => void;
};

const pages = {
  '/': ['Tuition waivers', () => import('./landing.ts')],
  '/overview/': ['Overview', () => import('./overview.ts')],
  '/wallet/': ['Wallet', () => import('./home.ts')],
  '/receipt/': ['Receipts', () => import('./receipt.ts')],
  '/check/': ['Verify', () => import('./check.ts')],
  '/present/': ['Share one fact', () => import('./present.ts')],
} as const;
type Route = keyof typeof pages;
const known = (path: string): path is Route => Object.hasOwn(pages, path);

export function startRouter(select: (path: string) => number) {
  let current = document.querySelector('main')!;
  let controller = new AbortController();
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let transition: ViewTransition | undefined;
  let active = '';
  const scrollTop = () => {
    document.body.scrollTop = 0;
    window.scrollTo(0, 0);
  };
  function go(target: string) {
    const url = new URL(target, location.href);
    if (url.origin !== location.origin || !known(url.pathname)) return;
    if (url.href !== location.href) history.pushState(null, '', url);
    void show(url);
  }
  async function show(url: URL, initial = false) {
    if (
      url.pathname === '/' &&
      (url.searchParams.has('roundId') || url.searchParams.has('applicationId'))
    ) {
      url.pathname = '/receipt/';
      history.replaceState(null, '', url);
    }
    if (!known(url.pathname)) return;
    const path = url.pathname;
    // Strip a proof before doing any asynchronous work. Only its verifier receives the fragment.
    if (path === '/check/' && url.hash) history.replaceState(null, '', path);
    active = location.href;
    controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    document.querySelectorAll('dialog[open]').forEach((d) => (d as HTMLDialogElement).close());
    transition?.skipTransition();
    const direction = select(path);
    const [title, load] = pages[path];
    document.title = 'OneMore · ' + title;
    const next = document.createElement('main');
    next.tabIndex = -1;
    next.className =
      path === '/' ? 'landing' : path === '/overview/' ? 'wrap dashboard' : 'workspace';
    current.inert = true;
    try {
      const { mount } = await load();
      if (signal.aborted) return;
      const swap = () => {
        if (signal.aborted) return;
        current.replaceWith(next);
        current = next;
        scrollTop();
        mount(next, { url, signal, go });
        if (!initial && !document.activeElement?.closest('header'))
          next.focus({ preventScroll: true });
      };
      if (!initial && motion.matches && document.startViewTransition) {
        document.documentElement.classList.toggle('backward', direction < 0);
        current.style.viewTransitionName = 'outgoing';
        const animation = document.startViewTransition(swap);
        transition = animation;
        // A second tap can cancel the snapshot before ready resolves. The DOM
        // update has its own promise and still reports real mount failures.
        void Promise.allSettled([animation.ready, animation.finished]).then(() => {
          if (transition === animation) transition = undefined;
        });
        await animation.updateCallbackDone;
      } else swap();
    } catch (error) {
      if (signal.aborted) return;
      const retry = document.createElement('button');
      retry.className = 'text-button';
      retry.textContent = 'Unable to load this screen. Try again';
      retry.onclick = () => void show(url);
      current.inert = false;
      current.replaceChildren(retry);
      console.error('Screen failed to load', error instanceof Error ? error.name : '');
    }
  }
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    const link =
      e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !known(url.pathname)) return;
    e.preventDefault();
    if (link.closest('nav') && link.href === active) {
      scrollTop();
      return;
    }
    go(link.href);
  });
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => void show(new URL(location.href)));
  window.addEventListener('hashchange', () => {
    if (active !== location.href) void show(new URL(location.href));
  });
  void show(new URL(location.href), true);
}
