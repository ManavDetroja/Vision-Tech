import { renderFooter, renderNavbar } from './components/layout.js';
import { createModalController } from './components/modal.js';
import { initRevealAnimations } from './features/reveal.js';

const siteRoot = document.body.dataset.root || '.';
const currentPage = document.body.dataset.page;

renderNavbar(document.querySelector('#site-header'), {
  root: siteRoot,
  page: currentPage
});

renderFooter(document.querySelector('#site-footer'), {
  root: siteRoot
});

createModalController(document.querySelector('#modal-root'));

const scene = document.querySelector('[data-cinematic-hero]');
if (scene && 'IntersectionObserver' in window && 'DecompressionStream' in window &&
    !navigator.connection?.saveData && !(navigator.deviceMemory && navigator.deviceMemory < 3)) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    const load = async () => {
      if (!window.WebGL2RenderingContext) return;
      try {
        const { initializeCinematicScene } = await import('./features/cinematic-scene.js');
        initializeCinematicScene(scene);
      } catch { /* The still and all navigation stay usable. */ }
    };
    if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout:750 });
    else setTimeout(load,0);
  }, { rootMargin:'160px' });
  observer.observe(scene);
}

if (currentPage === 'home') {
  const { renderHomePage } = await import('./features/home.js');
  renderHomePage(document.querySelector('#home-sections'));

}

if (currentPage === 'services') {
  const { renderServicesPage } = await import('./features/services.js');
  await renderServicesPage(document);
}

if (currentPage === 'about') {
  const { renderAboutPage } = await import('./features/about.js');
  renderAboutPage(document);
}

if (currentPage === 'contact') {
  const { renderContactPage } = await import('./features/contact.js');
  renderContactPage(document);
}

initRevealAnimations();

if (['localhost','127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('measure') === '1') {
  import('./features/preview-metrics.js').then(({ showPreviewMetrics }) => showPreviewMetrics());
}
