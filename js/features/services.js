import { categories } from '../data/categories.js';
import { products } from '../data/products.js';
import { installationSteps, serviceFaqs, services } from '../data/services.js';
import { publicCollection } from '../data/public-content.js';
import {
  renderProductCategoryLink,
  renderProcessStep,
  renderServiceCard,
  renderServiceDetail,
  renderServiceFaq
} from '../components/service-sections.js';

export async function renderServicesPage(root = document) {
  const overview = root.querySelector('#service-overview-grid');
  const details = root.querySelector('#service-detail-list');
  const process = root.querySelector('#installation-process');
  const faqs = root.querySelector('#services-faq-list');
  const productCategories = root.querySelector('#service-product-categories');

  try {
    const activeServices = await publicCollection('services', () => services);
    if (overview) overview.innerHTML = activeServices.map(renderServiceCard).join('') || '<p>No published services.</p>';
    if (details) details.innerHTML = activeServices.map((service) => renderServiceDetail(service, categories, products)).join('');
    if (overview && details && activeServices.length) {
      const choices = [...overview.querySelectorAll('a')];
      const panels = [...details.querySelectorAll('article')];
      function selectService(id, scroll = false) {
        const current = panels.find(panel => panel.id === id) || panels[0];
        panels.forEach(panel => { panel.hidden = panel !== current; });
        choices.forEach(link => {
          if (link.hash === '#' + current.id) link.setAttribute('aria-current','true');
          else link.removeAttribute('aria-current');
        });
        if (scroll) {
          const mobile = matchMedia('(max-width:800px)').matches;
          const area = mobile ? current : overview;
          area.scrollIntoView({block:'start'});
          if (mobile) {
            current.tabIndex=-1;
            current.focus({preventScroll:true});
          }
        }
      }
      const sync = () => {
        const id = location.hash.slice(1);
        selectService(id, panels.some(panel => panel.id === id));
      };
      overview.addEventListener('click',event => {
        const choice = event.target.closest('a');
        if (!choice || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (choice.hash !== location.hash) history.pushState(null,'',choice.hash);
        selectService(choice.hash.slice(1),true);
      });
      window.addEventListener('hashchange',sync);
      sync();
    }
  } catch {
    if (overview) overview.textContent = 'The published services could not be loaded. Refresh to retry.';
  }
  if (process) process.innerHTML = installationSteps.map(renderProcessStep).join('');
  if (faqs) faqs.innerHTML = serviceFaqs.map(renderServiceFaq).join('');
  if (productCategories) productCategories.innerHTML = categories.map(renderProductCategoryLink).join('');
}
