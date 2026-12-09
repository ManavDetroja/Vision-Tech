import { renderFooter, renderNavbar } from './components/layout.js';
import { createModalController } from './components/modal.js';
import { initRevealAnimations } from './features/reveal.js';
import { initializeThemeToggle } from './features/theme.js';

const siteRoot = document.body.dataset.root || '.';
const currentPage = document.body.dataset.page;

renderNavbar(document.querySelector('#site-header'), {
  root: siteRoot,
  page: currentPage
});
initializeThemeToggle(document.querySelector('#site-header'));

renderFooter(document.querySelector('#site-footer'), {
  root: siteRoot
});

createModalController(document.querySelector('#modal-root'));

if (currentPage === 'home') {
  const { renderHomePage, initializeHeroMotion } = await import('./features/home.js');
  initializeHeroMotion(document.querySelector('[data-logo-stage]'));
  renderHomePage(document.querySelector('#home-sections'));
}

if (currentPage === 'services') {
  const { renderServicesPage } = await import('./features/services.js');
  renderServicesPage(document);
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
