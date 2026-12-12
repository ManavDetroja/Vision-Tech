import { categories } from '../data/categories.js';
import { products, catalogueUnavailable } from '../data/products.js';
import { bindProductImageFallbacks, productImageMarkup } from '../components/product-image.js';
import { productEnquiryUrl } from '../components/product-content.js';

const controls = document.querySelector('#catalogue-controls');
const grid = document.querySelector('#product-grid');
const count = document.querySelector('#result-count');
const totalProducts = document.querySelector('#total-products');
const parameters = new URLSearchParams(window.location.search);
const cards = new Map();
const state = {
  query: '',
  category: categories.find(category => category.id === parameters.get('category'))?.id || '',
  subcategory: '',
  resolution: '',
  sort: 'default'
};

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function categoryFor(product) {
  return categories.find((category) => category.id === product.categoryId);
}

function renderControls() {
  controls.innerHTML = `
    <div class="catalogue-controls">
      <div class="search-field">
        <label for="product-search">Search products</label>
        <div class="search-input-wrap">
          <input id="product-search" type="search" placeholder="Search model, category or subcategory" value="${escapeHtml(state.query)}">
          <button class="clear-search" type="button" aria-label="Clear search">Clear</button>
        </div>
      </div>
      <label>Category
        <select id="category-filter">
          <option value="">All categories</option>
          ${categories.map((category) => `<option value="${category.id}" ${state.category === category.id ? 'selected' : ''}>${category.name}</option>`).join('')}
        </select>
      </label>
      <label>Subcategory
        <select id="subcategory-filter"><option value="">All subcategories</option></select>
      </label>
      <label>Resolution
        <select id="resolution-filter"><option value="">All resolutions</option>${[...new Set(products.map(p=>p.resolutionMp).filter(Number.isFinite))].sort((a,b)=>a-b).map((value) => `<option value="${value}" ${state.resolution === String(value) ? 'selected' : ''}>${value} MP</option>`).join('')}</select>
      </label>
      <label>Sort by
        <select id="sort-filter">
          <option value="default">Default order</option>
          <option value="az">Model number A–Z</option>
          <option value="za">Model number Z–A</option>
          <option value="resolution">Resolution</option>
        </select>
      </label>
      <button class="button button-secondary clear-filters" type="button">Clear all filters</button>
    </div>`;

  controls.querySelector('#product-search').addEventListener('input', (event) => {
    state.query = event.target.value.trim().toLowerCase();
    renderProducts();
  });
  controls.querySelector('.clear-search').addEventListener('click', () => {
    state.query = '';
    controls.querySelector('#product-search').value = '';
    controls.querySelector('#product-search').focus();
    renderProducts();
  });
  controls.querySelector('#category-filter').addEventListener('change', (event) => {
    state.category = event.target.value;
    state.subcategory = '';
    renderSubcategoryOptions();
    renderProducts();
  });
  controls.querySelector('#subcategory-filter').addEventListener('change', (event) => {
    state.subcategory = event.target.value;
    renderProducts();
  });
  controls.querySelector('#resolution-filter').addEventListener('change', (event) => {
    state.resolution = event.target.value;
    renderProducts();
  });
  controls.querySelector('#sort-filter').addEventListener('change', (event) => {
    state.sort = event.target.value;
    renderProducts();
  });
  controls.querySelector('.clear-filters').addEventListener('click', () => {
    Object.assign(state, { query: '', category: '', subcategory: '', resolution: '', sort: 'default' });
    renderControls();
    controls.querySelector('#product-search').focus();
    renderProducts();
  });
  renderSubcategoryOptions();
}

function renderSubcategoryOptions() {
  const select = controls.querySelector('#subcategory-filter');
  const matching = products.filter(item => !state.category || item.categoryId === state.category);
  const options = [...new Set(matching.map(item => item.subcategory).filter(Boolean))].sort();
  select.innerHTML = `<option value="">All subcategories</option>${options.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}`;
  select.disabled = options.length === 0;
}

function filterProducts() {
  const filtered = products.filter((product) => {
    const category = categoryFor(product);
    const searchable = [product.model, product.name, product.officialName, category?.name, product.subcategory].filter(Boolean).join(' ').toLowerCase();
    return (!state.query || searchable.includes(state.query)) &&
      (!state.category || product.categoryId === state.category) &&
      (!state.subcategory || product.subcategory === state.subcategory) &&
      (!state.resolution || product.resolutionMp === Number(state.resolution));
  });

  if (state.sort === 'default') filtered.sort((a,b)=>Number(!!b.featured)-Number(!!a.featured));
  if (state.sort === 'az') filtered.sort((a, b) => a.model.localeCompare(b.model));
  if (state.sort === 'za') filtered.sort((a, b) => b.model.localeCompare(a.model));
  if (state.sort === 'resolution') filtered.sort((a, b) => (a.resolutionMp || 0) - (b.resolutionMp || 0) || a.model.localeCompare(b.model));
  return filtered;
}

function productCard(product) {
  if (cards.has(product.model)) return cards.get(product.model);
  const category = categoryFor(product);
  const detailUrl = `product-details.html?model=${encodeURIComponent(product.model)}`;
  const description = product.shortDescription || product.description || 'Product details available on request.';
  const priceLabel = product.priceLabel || 'Contact for Price';

  const template = document.createElement('template');
  template.innerHTML = `
    <article class="product-card" data-model="${escapeHtml(product.model)}">
      <a class="product-art" href="${detailUrl}" aria-label="View details for ${escapeHtml(product.model)}">
        ${productImageMarkup(product, { className: 'catalogue-product-image-frame' })}
      </a>
      <div class="product-card-body">
        <p class="product-category">${escapeHtml(category?.name || '')}${product.subcategory ? ` / ${escapeHtml(product.subcategory)}` : ''}</p>
        <h2>${escapeHtml(product.officialName || product.name || product.model)}</h2>
        <p class="product-model">Model: ${escapeHtml(product.model)}</p>
        <p class="product-card-description">${escapeHtml(description)}</p>
        <p class="product-price">${escapeHtml(priceLabel)}</p>
        <div class="product-card-actions">
          <a class="button button-primary" href="${detailUrl}" aria-label="View details for ${escapeHtml(product.model)}">View Details</a>
          <a class="button button-secondary" href="${escapeHtml(productEnquiryUrl(product))}" aria-label="Enquire about ${escapeHtml(product.model)}">Enquire Now</a>
        </div>
      </div>
    </article>`;
  const card = template.content.firstElementChild;
  cards.set(product.model, card);
  return card;
}

function renderProducts() {
  if (catalogueUnavailable) {
    totalProducts.textContent = '—';
    count.textContent = 'Catalogue unavailable';
    grid.innerHTML = '<div class="empty-state"><p>The published catalogue could not be loaded.</p><button class="button button-secondary" type="button">Retry catalogue</button></div>';
    grid.querySelector('button').addEventListener('click', () => location.reload());
    return;
  }
  totalProducts.textContent = String(products.length);
  if (!products.length) {
    count.textContent = '0 published models';
    grid.innerHTML = '<div class="empty-state"><h2>No published products yet</h2></div>';
    return;
  }
  const results = filterProducts();
  count.textContent = `${results.length} of ${products.length} models`;
  if (results.length) {
    // Keep the original image elements and their fallback state across searches and sorts.
    grid.replaceChildren(...results.map(productCard));
    bindProductImageFallbacks(grid);
  } else {
    grid.innerHTML = '<div class="empty-state"><h2>No matching products</h2><p>Try another model number or clear some filters.</p></div>';
  }
}

if (!catalogueUnavailable && products.length) renderControls();
renderProducts();
