// Port of beUI Tabs to native links, including its spring and shared label masks.
// https://beui.dev/r/tabs.json · MIT, see third-party/beUI-LICENSE.
export function tabMotion(nav: HTMLElement, glass: HTMLElement, links: HTMLElement[]) {
  const labels = links.map((a) => a.querySelector<HTMLElement>('.lit')!);
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let selected = -1,
    position = 0,
    velocity = 0,
    raf = 0,
    last = 0;
  const draw = () => {
    const width = links[0]!.getBoundingClientRect().width;
    glass.style.transform =
      'translate3d(' +
      position * 100 +
      '%,0,0) scale(' +
      (1 + Math.min(Math.abs(velocity) * 0.012, 0.19)) +
      ',' +
      (1 - Math.min(Math.abs(velocity) * 0.006, 0.09)) +
      ')';
    const stretch = Math.min(Math.abs(velocity) * 0.006, 0.095);
    const clips = labels.map((_, i) => {
      const left = Math.max(0, Math.min(1, position - i - stretch)) * width;
      const right = Math.max(0, Math.min(1, i - position - stretch)) * width;
      return 'inset(0 ' + right + 'px 0 ' + left + 'px)';
    });
    labels.forEach((label, i) => (label.style.clipPath = clips[i]!));
  };
  function step(now: number) {
    let dt = Math.min((now - last) / 1000, 0.045);
    last = now;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 120);
      velocity += ((245 * (selected - position) - 36 * velocity) / 1.2) * h;
      position += velocity * h;
      dt -= h;
    }
    if (!motion.matches || (Math.abs(selected - position) < 0.001 && Math.abs(velocity) < 0.02)) {
      position = selected;
      velocity = raf = 0;
    } else raf = requestAnimationFrame(step);
    draw();
  }
  new ResizeObserver(() => {
    if (selected >= 0) draw();
  }).observe(nav);
  return (index: number) => {
    const previous = selected;
    selected = index;
    nav.classList.toggle('unselected', index < 0);
    if (index < 0 || previous < 0 || !motion.matches) {
      cancelAnimationFrame(raf);
      raf = velocity = 0;
      position = Math.max(0, index);
      draw();
    } else if (!raf && index !== previous) {
      last = performance.now();
      raf = requestAnimationFrame(step);
    }
    return index - previous;
  };
}
