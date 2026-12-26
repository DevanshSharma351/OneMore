// Adapted from OrbUI Thinking Sphere and dots.ts. MIT, see third-party/OrbUI-LICENSE.
export function thinkingSphere(parent: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.height = canvas.width = 88;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  parent.prepend(canvas);
  const points = Array.from({ length: 140 }, (_, i) => {
    const y = 1 - (i / 139) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = Math.PI * (3 - Math.sqrt(5)) * i;
    return [r * Math.cos(a), y, r * Math.sin(a)] as const;
  });
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  function draw(now: number) {
    if (!canvas.isConnected || !ctx) return;
    const time = now / 1000,
      yaw = time * 0.5,
      pitch = 0.35 + Math.sin(time * 0.3) * 0.15;
    const wave = Math.sin(time * 1.6);
    ctx.fillStyle = getComputedStyle(canvas).color;
    ctx.clearRect(0, 0, 88, 88);
    for (const [x, y, z] of points) {
      const y1 = y * Math.cos(pitch) - z * Math.sin(pitch);
      const z1 = y * Math.sin(pitch) + z * Math.cos(pitch);
      const x2 = x * Math.cos(yaw) + z1 * Math.sin(yaw);
      const z2 = -x * Math.sin(yaw) + z1 * Math.cos(yaw);
      const k = 3.2 / (3.2 - z2);
      const lit = Math.exp(-((y - wave) ** 2) * 9);
      ctx.globalAlpha = Math.min(1, (0.18 + (z2 + 1) * 0.275) * (0.55 + lit * 0.9));
      ctx.beginPath();
      ctx.arc(44 + x2 * k * 36, 44 - y1 * k * 36, 1.8 * k * (0.75 + lit * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    if (motion.matches) requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
