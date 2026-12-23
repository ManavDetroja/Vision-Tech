// Decorative reading progress. The page remains fully usable without this module.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const layers = Array.from(document.querySelectorAll('[data-depth]'));
  const bar = document.createElement('div');
  bar.className = 'public-reading-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.append(bar);
  let scheduled = false;
  const update = () => {
    scheduled = false;
    const distance = document.documentElement.scrollHeight - innerHeight;
    const progress = distance > 0 ? Math.max(0, Math.min(1, scrollY / distance)) : 0;
    for (const layer of layers) {
      const box=layer.parentElement.getBoundingClientRect();
      if (box.bottom>0 && box.top<innerHeight) {
        layer.style.transform='translateY('+Math.round(-box.top*.075)+'px) scale(1.09)';
      }
    }
    bar.style.transform = `scaleX(${progress})`;
  };
  const schedule = () => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(update);
    }
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);
  schedule();
}
