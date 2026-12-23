import { categories } from '../data/categories.js';
import { products, catalogueUnavailable } from '../data/products.js';
import { productImageMarkup, bindProductImageFallbacks } from '../components/product-image.js';
import { productEnquiryUrl } from '../components/product-content.js';

const controls = document.querySelector('#catalogue-controls');
const search = document.querySelector('#product-search');
const grid = document.querySelector('#product-grid');
const count = document.querySelector('#result-count');
const total = document.querySelector('#total-products');
const empty = document.querySelector('#showroom-empty');
const categoriesNav = document.querySelector('#catalogue-categories');
const params = new URLSearchParams(location.search);
const state = {
  query: '', category: categories.find(c => c.id === params.get('category'))?.id || '',
  subcategory: '', resolution: '', sort: 'default'
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[char]);
const categoryFor = item => categories.find(c => c.id === item.categoryId);
const resolutions = [...new Set(products.filter(p => p.verification?.verifiedFields?.includes('resolutionMp'))
  .map(p => p.resolutionMp).filter(Number.isFinite))].sort((a,b) => a-b);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const filterToggle = document.querySelector('.mobile-filter-toggle');
filterToggle.addEventListener('click', () => {
  const open = filterToggle.getAttribute('aria-expanded') !== 'true';
  filterToggle.setAttribute('aria-expanded', String(open));
  controls.dataset.collapsed = String(!open);
});
const reveal = !reduced.matches && 'IntersectionObserver' in window
  ? new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('card-revealed');
      reveal.unobserve(entry.target);
    }
  }), { threshold:.08 }) : null;

if (!reduced.matches && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let pending = 0, pointer = null;
  grid.addEventListener('pointermove', event => {
    const card = event.target.closest('.catalogue-card');
    if (!card) return;
    pointer = {card, x:event.clientX, y:event.clientY};
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      if (!pointer?.card.isConnected) return;
      const rect = pointer.card.getBoundingClientRect();
      pointer.card.style.setProperty('--tilt-x', ((.5 - (pointer.y - rect.top) / rect.height) * 4).toFixed(2) + 'deg');
      pointer.card.style.setProperty('--tilt-y', (((pointer.x - rect.left) / rect.width - .5) * 4).toFixed(2) + 'deg');
    });
  });
  grid.addEventListener('pointerout', event => {
    const card = event.target.closest('.catalogue-card');
    if (!card || card.contains(event.relatedTarget)) return;
    card.style.removeProperty('--tilt-x');
    card.style.removeProperty('--tilt-y');
    if (pointer?.card === card) pointer = null;
  });
}

function renderCategories() {
  const available = categories.filter(c => products.some(p => p.categoryId === c.id));
  categoriesNav.innerHTML = [{id:'', name:'All'}, ...available].map(c =>
    `<button type="button" data-category="${escape(c.id)}" aria-pressed="${state.category === c.id}">${escape(c.name)}</button>`
  ).join('');
  categoriesNav.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
    state.category = button.dataset.category;
    state.subcategory = '';
    syncControls();
    for (const option of categoriesNav.querySelectorAll('button')) {
      option.setAttribute('aria-pressed', String(option === button));
    }
    centerCategory(button);
    renderProducts();
  }));
  centerCategory(categoriesNav.querySelector('[aria-pressed="true"]'));
}

function centerCategory(button) {
  if (!button || categoriesNav.scrollWidth <= categoriesNav.clientWidth) return;
  categoriesNav.scrollTo({
    left: button.offsetLeft + (button.offsetWidth - categoriesNav.clientWidth) / 2,
    behavior: reduced.matches ? 'instant' : 'smooth'
  });
}

function subcategories() {
  return [...new Set(products.filter(p => !state.category || p.categoryId === state.category)
    .map(p => p.subcategory).filter(Boolean))].sort();
}

function syncControls() {
  const select = controls.querySelector('#subcategory-filter');
  if (!select) return;
  const options = subcategories();
  select.innerHTML = '<option value="">All subcategories</option>' + options.map(name =>
    `<option value="${escape(name)}">${escape(name)}</option>`).join('');
  select.value = state.subcategory;
  select.disabled = !options.length;
  search.value = state.query;
  controls.querySelector('#resolution-filter').value = state.resolution;
  controls.querySelector('#sort-filter').value = state.sort;
}

function renderControls() {
  controls.innerHTML = `<div class="catalogue-controls">
    <label><span>Subcategory</span><select id="subcategory-filter"></select></label>
    <label><span>Resolution</span><select id="resolution-filter"><option value="">All resolutions</option>
      ${resolutions.map(n => `<option value="${n}">${n} MP</option>`).join('')}</select></label>
    <label><span>Sort by</span><select id="sort-filter"><option value="default">Default order</option>
      <option value="az">Model A–Z</option><option value="za">Model Z–A</option>
      <option value="resolution">Resolution</option></select></label>
    <button class="clear-filters" type="button">Clear filters</button>
  </div>`;
  search.addEventListener('input', event => {
    state.query = event.target.value;
    renderProducts();
  });
  for (const [selector, key] of [['#subcategory-filter','subcategory'], ['#resolution-filter','resolution'], ['#sort-filter','sort']]) {
    controls.querySelector(selector).addEventListener('change', event => {
      state[key] = event.target.value;
      renderProducts();
    });
  }
  controls.querySelector('.clear-filters').addEventListener('click', () => {
    Object.assign(state, {query:'', category:'', subcategory:'', resolution:'', sort:'default'});
    syncControls(); renderCategories(); renderProducts();
    search.focus();
  });
  syncControls();
}

function matchingProducts() {
  const query = state.query.trim().toLowerCase();
  const results = products.filter(p => {
    const text = [p.model, p.name, p.officialName, categoryFor(p)?.name, p.subcategory].filter(Boolean).join(' ').toLowerCase();
    return (!query || text.includes(query)) && (!state.category || p.categoryId === state.category)
      && (!state.subcategory || p.subcategory === state.subcategory)
      && (!state.resolution || (p.verification?.verifiedFields?.includes('resolutionMp') && p.resolutionMp === Number(state.resolution)));
  });
  if (state.sort === 'az') results.sort((a,b) => a.model.localeCompare(b.model));
  if (state.sort === 'za') results.sort((a,b) => b.model.localeCompare(a.model));
  if (state.sort === 'resolution') results.sort((a,b) => (a.resolutionMp ?? Infinity) - (b.resolutionMp ?? Infinity) || a.model.localeCompare(b.model));
  return results;
}

function cardFacts(item) {
  const verified = new Set(item.verification?.verifiedFields || []);
  const facts = [];
  if (verified.has('resolutionMp') && Number.isFinite(item.resolutionMp)) facts.push(['Resolution', item.resolutionMp + ' MP']);
  const preferred = ['Lens','IR','IP Camera Input','PoE Ports','PoE ports','Maximum Power','Network Port','Video Output','Cell Type'];
  for (const key of preferred) {
    const value = item.specifications?.[key];
    if (verified.has(key) && typeof value === 'string' && value.length < 65 && !facts.some(([label]) => label.toLowerCase() === key.toLowerCase())) {
      facts.push([key, value]);
    }
    if (facts.length === 2) break;
  }
  return facts.slice(0,2);
}

function card(item) {
  const category = categoryFor(item)?.name || 'Equipment';
  const categoryLabel = category.endsWith(' Cameras') && item.subcategory?.endsWith(' Cameras')
    ? escape(category.slice(0, -8)) + '<span> Cameras</span>'
    : escape(category);
  const name = item.officialName || item.name || item.model;
  const url = 'product-details.html?model=' + encodeURIComponent(item.model);
  const facts = cardFacts(item);
  return `<article class="catalogue-card" data-format="${item.subcategory === 'Bullet Cameras' || item.categoryId === 'nvr' ? 'wide' : 'portrait'}">
    <a class="catalogue-card-image" href="${escape(url)}" aria-label="View ${escape(item.model)} details">
      ${productImageMarkup(item, {className:'catalogue-card-photo'})}
    </a>
    <div class="catalogue-card-body">
      <p class="card-category">${categoryLabel}${item.subcategory ? ' / ' + escape(item.subcategory) : ''}</p>
      <h2><a href="${escape(url)}">${escape(name)}</a></h2>
      <p class="card-model"><strong>${escape(item.model)}</strong></p>
      ${facts.length ? `<dl class="card-facts">${facts.map(([label,value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>` : '<p class="card-facts-empty">See details for available specifications</p>'}
      <p class="card-price">Contact for price</p>
      <div class="card-actions"><a href="${escape(url)}" aria-label="View details for ${escape(item.model)}"><span>View</span> Details <span aria-hidden="true">↗</span></a>
        <a href="${escape(productEnquiryUrl(item))}">Enquire</a></div>
    </div>
  </article>`;
}

function renderProducts() {
  if (catalogueUnavailable) {
    document.querySelector('.catalogue-tools').hidden = true;
    total.textContent = '—';
    count.textContent = 'Catalogue unavailable';
    grid.hidden = true; empty.hidden = false;
    empty.innerHTML = '<p>The published catalogue could not be loaded.</p><button type="button">Retry catalogue</button>';
    empty.querySelector('button').addEventListener('click', () => location.reload());
    return;
  }
  const results = matchingProducts();
  filterToggle.classList.toggle('has-filters', Boolean(state.subcategory || state.resolution || state.sort !== 'default'));
  total.textContent = String(products.length);
  count.textContent = `${results.length} of ${products.length} models`;
  grid.hidden = !results.length;
  empty.hidden = !!results.length;
  empty.innerHTML = results.length ? '' : '<h2>No matching equipment</h2><p>Try another search or clear the filters.</p>';
  reveal?.disconnect();
  grid.innerHTML = results.map(card).join('');
  bindProductImageFallbacks(grid);
  for (const image of grid.querySelectorAll('.catalogue-card-photo img')) {
    const frame = () => {
      if (image.naturalWidth === 400 && image.naturalHeight === 520) {
        image.dataset.framing = image.closest('.catalogue-card').dataset.format;
      }
    };
    if (image.complete && image.naturalWidth) frame();
    else image.addEventListener('load', frame, { once:true });
  }
  grid.querySelectorAll('.catalogue-card').forEach(element => reveal?.observe(element));
}

if (!catalogueUnavailable) { renderCategories(); renderControls(); }
renderProducts();
