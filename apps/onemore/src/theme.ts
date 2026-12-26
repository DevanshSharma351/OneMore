import { el } from '@onemore/ui/labels';
import { icon } from './shell.ts';

export function themeButton() {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const key = 'onemore.appearance';
  const button = el('button', '', 'theme-switch');
  const thumb = el('span', '', 'lens');
  thumb.append(el('span', '', 'eclipse'));
  button.append(thumb, icon('sun'), icon('moon'));
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-label', 'Dark mode');
  let preference: string | null = null;
  try {
    preference = localStorage.getItem(key);
  } catch {
    /* Use the OS preference. */
  }
  function apply() {
    const dark = preference === 'dark' || (preference !== 'light' && system.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    button.setAttribute('aria-checked', String(dark));
    button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
  }
  apply();
  system.onchange = apply;
  window.addEventListener('storage', (e) => {
    if (e.key === key || !e.key) {
      preference = e.newValue;
      apply();
    }
  });
  button.onclick = () => {
    preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply();
    try {
      localStorage.setItem(key, preference);
    } catch {
      /* Session only. */
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      thumb.firstElementChild!.animate(
        [
          { opacity: 0, scale: '.4' },
          { opacity: 1, scale: '1', offset: 0.5 },
          { opacity: 0, scale: '.4' },
        ],
        { duration: 570 },
      );
    }
  };
  return button;
}
