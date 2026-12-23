import { categories } from '../data/categories.js';
import { products, catalogueUnavailable } from '../data/products.js';
import { snapshot } from '../data/catalogue-mode.js';
import { bindProductImageFallbacks, unavailablePhotoMarkup, productImageMarkup, displayGalleryPaths, publicProductImagePath } from '../components/product-image.js';
import { officialSourceUrl, productEnquiryUrl } from '../components/product-content.js';
import { ENQUIRY_API_URL, PUBLIC_API_BASE_URL } from '../data/contact-config.js';
import { productModels } from '../data/product-models.js';

const target = document.querySelector('#product-detail');
const requestedModel = new URLSearchParams(window.location.search).get('model');
const product = products.find((item) => item.model.toLowerCase() === (requestedModel || '').toLowerCase());

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function displayValue(value) {
  if (Array.isArray(value)) return value.map(displayValue).join(', ');
  if (value && typeof value === 'object') return Object.entries(value).map(([key, item]) => `${key}: ${displayValue(item)}`).join('; ');
  return String(value ?? '');
}

function specificationRows(item) {
  const rows = [['Exact model number', item.model, 'Catalogue record']];

  if (item.resolutionMp !== null && item.resolutionMp !== undefined && !item.verification?.verifiedFields?.includes('resolutionMp')) {
    rows.push(['Resolution (supplied)', `${item.resolutionMp} MP`, 'Not yet verified']);
  }

  for (const [key, value] of Object.entries(item.specifications || {})) {
    const label = key === 'channels' ? 'IP camera input channels' : key;
    const evidence = item.specificationEvidence?.[key];
    const verified = value !== null && evidence?.status === 'verified' && officialSourceUrl(evidence.sourceUrl);
    rows.push([label, verified ? displayValue(value) : 'Not yet verified', verified ? (evidence.sourceUrl.endsWith('.pdf') ? 'Official datasheet' : 'Official page') : 'Needs confirmation']);
  }

  return rows;
}

function setProductMetadata(item, name, description) {
  document.title = item.seoTitle || `${item.model} — ${name} | VisionTech Solutions™`;
  let meta = document.querySelector('meta[name="description"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'description';
    document.head.append(meta);
  }
  meta.content = item.seoDescription || `${item.model}: ${description}`;
  // Static hosting can be at the site root or below a path prefix.
  if (snapshot && location.protocol !== 'https:') return;
  const canonicalUrl = new URL('product-details.html', snapshot ? location.href : 'https://visiontechsolutionmorbi.in/');
  canonicalUrl.searchParams.set('model', item.model);
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.append(canonical);
  }
  canonical.href = canonicalUrl.href;
  document.querySelector('#product-structured-data')?.remove();
  if (item.verification?.status !== 'verified') return;
  const data = {
    '@context': 'https://schema.org', '@type': 'Product', name,
    model: item.model, brand: { '@type': 'Brand', name: item.brand || 'CP PLUS' },
    description, url: canonicalUrl.href
  };
  const image = publicProductImagePath(item);
  if (image) data.image = new URL(image, canonicalUrl.origin).href;
  const script = document.createElement('script');
  script.id = 'product-structured-data';
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(data);
  document.head.append(script);
}

// The art direction and framing were checked against this model's approved photographs only.
const studioModel = 'CP-UNC-DA21L3C-Q';

function studioHighlights(item) {
  const verified = new Set(item.verification?.verifiedFields);
  const value = (field) => verified.has(field) && item.specificationEvidence?.[field]?.status === 'verified'
    ? String(item.specifications?.[field] ?? '') : '';
  const facts = [
    ['Resolution', verified.has('resolutionMp') && Number.isFinite(item.resolutionMp) && `${item.resolutionMp} MP`,
      '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 10V8h3m6 0h3v2M6 14v2h3m6 0h3v-2"/>'],
    ['Lens', value('Lens')?.match(/^[\d.]+\s*mm/i)?.[0],
      '<circle cx="12" cy="12" r="10"/><path d="m7 3 5 9m-9 1 10-1m-7 8 5-9m6 10-5-9m9-1-10 1m7-8-5 9"/>'],
    ['IR range', value('IR')?.match(/\d+\s*Mtr\.?/i)?.[0],
      '<circle cx="12" cy="11" r="1.8"/><path d="M12 13v8M8 7a6 6 0 0 0 0 8m8 0a6 6 0 0 0 0-8M5 4a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14"/>'],
    ['Protection', value('Weatherproof Standard'),
      '<path d="M12 2 3.5 5.5V11q0 7.2 8.5 11 8.5-3.8 8.5-11V5.5Z"/><path d="m8 12 2.5 2.5L16 9"/>']
  ].filter(([,fact]) => fact);
  if (!facts.length) return '';
  return `<dl class="studio-highlights">${facts.map(([label,fact,icon]) =>
    `<div><dt><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</dt><dd>${escapeHtml(fact)}</dd></div>`
  ).join('')}</dl>`;
}

function productGalleryMarkup(item, studio) {
  const paths = displayGalleryPaths(item);
  if (!paths.length) return productImageMarkup(item);

  const model = escapeHtml(item.model);
  const thumbnailMarkup = paths.length > 1
    ? `<div class="product-gallery-thumbnails" role="group" aria-label="Product image choices">${paths.map((path, index) => `
        <button class="product-gallery-thumbnail${index === 0 ? ' is-active' : ''}" type="button" data-gallery-thumbnail data-gallery-path="${escapeHtml(path)}" aria-label="Show product image ${index + 1} of ${paths.length}" aria-pressed="${index === 0}">
          <img src="${escapeHtml(path)}" alt="" width="64" height="84" loading="lazy" decoding="async">
        </button>`).join('')}
      </div>`
    : '';

  return `<div class="product-gallery" data-product-gallery data-model="${model}">
    <div class="product-gallery-stage">
      ${studio && item.model === studioModel ? `<picture class="studio-set">
        <source media="(max-width: 600px)" srcset="assets/images/hero/studio/CP-UNC-DA21L3C-Q-mobile.webp">
        <img src="assets/images/hero/studio/CP-UNC-DA21L3C-Q.webp" width="1254" height="1254" alt="" fetchpriority="high">
      </picture>` : ''}
      <button class="product-gallery-open" type="button" data-gallery-open aria-label="Open larger product image for ${model}">
        <img class="product-gallery-main-image" src="${escapeHtml(paths[0])}" alt="${model} product image 1 of ${paths.length}" width="400" height="520" decoding="async" fetchpriority="high" data-gallery-main>
      </button>
      <span class="product-gallery-fallback" data-gallery-fallback hidden>${unavailablePhotoMarkup()}</span>
      ${paths.length > 1 ? `<button class="product-gallery-nav is-previous" type="button" data-gallery-previous aria-label="Previous product image">‹</button><button class="product-gallery-nav is-next" type="button" data-gallery-next aria-label="Next product image">›</button>` : ''}
      <span class="product-gallery-zoom-hint" aria-hidden="true">${studio ? '<svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg> Zoom' : 'Open larger image'}</span>
    </div>
    ${paths.length > 1 ? '<p class="gallery-mobile-status" data-mobile-photo-count aria-live="polite"></p>' : ''}
    ${thumbnailMarkup}
    <dialog class="product-gallery-dialog" data-gallery-dialog aria-label="Product image viewer for ${model}">
      <div class="product-gallery-dialog-panel">
        <button class="product-gallery-close" type="button" data-gallery-close aria-label="Close image viewer">×</button>
          <button class="gallery-zoom-toggle" type="button" data-gallery-zoom aria-pressed="false">Zoom</button>
        <div class="product-gallery-dialog-stage">
          <button class="product-gallery-nav is-previous" type="button" data-dialog-previous aria-label="Previous product image">‹</button>
          <img class="product-gallery-dialog-image" alt="${model} product image 1 of ${paths.length}" width="400" height="520" data-gallery-dialog-image>
          <span data-dialog-fallback hidden>${unavailablePhotoMarkup()}</span>
          <button class="product-gallery-nav is-next" type="button" data-dialog-next aria-label="Next product image">›</button>
        </div>
        <p class="product-gallery-dialog-count" data-gallery-count>Image 1 of ${paths.length}</p>
      </div>
    </dialog>
  </div>`;
}

function bindStudioMotion(root) {
  const stage = root.querySelector('.product-gallery-stage');
  const set = stage.querySelector('.studio-set img');
  const hideSet = () => { set.parentElement.hidden = true; };
  set?.addEventListener('error', hideSet, { once:true });
  if (set?.complete && !set.naturalWidth) hideSet();
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  if (!motion.matches || navigator.connection?.saveData) return;
  let frame = 0, x = 0;
  function update() {
    frame = 0;
    const bounds = stage.getBoundingClientRect();
    if (bounds.bottom < 0 || bounds.top > innerHeight) return;
    const travel = Math.min(1, Math.max(0, -bounds.top / bounds.height));
    stage.style.setProperty('--track', x.toFixed(2) + 'px');
    stage.style.setProperty('--dolly', travel.toFixed(3));
  }
  function schedule() {
    if (!frame && motion.matches) frame = requestAnimationFrame(update);
  }
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
    stage.addEventListener('pointermove', event => {
      const rect = stage.getBoundingClientRect();
      x = (event.clientX - rect.left - rect.width / 2) * .027;
      schedule();
    });
    stage.addEventListener('pointerleave', () => { x = 0; schedule(); });
  }
  addEventListener('scroll', schedule, { passive:true });
  addEventListener('pagehide', event => {
    if (event.persisted) return;
    removeEventListener('scroll', schedule);
    cancelAnimationFrame(frame);
  });
}

// Measure the transparent margin on the active photo only. Keep its source,
// aspect ratio and full-resolution zoom unchanged.
function frameStudioPhoto(image, stage, multiple) {
  const side = 128;
  const sample = document.createElement('canvas');
  sample.width = sample.height = side;
  const context = sample.getContext('2d');
  if (!context || !image.naturalWidth) return;
  let pixels;
  try {
    context.drawImage(image, 0, 0, side, side);
    pixels = context.getImageData(0, 0, side, side).data;
  } catch {
    return; // A cross-origin image can still use the normal contain layout.
  }
  let left = side, top = side, right = 0, bottom = 0;
  for (let i = 0; i < side * side; i++) {
    if (pixels[4 * i + 3] < 12) continue;
    const x = i % side, y = Math.floor(i / side);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  if (right <= left || bottom <= top) return;
  const aspect = image.naturalWidth / image.naturalHeight;
  const height = Math.min(55 / (bottom - top), (multiple ? 65 : 78) / ((right - left) * aspect));
  const width = height * aspect;
  const lift = Math.max(0, (48 - (bottom - top) * height) * .36);
  const pct = value => value.toFixed(3) + '%';
  stage.style.setProperty('--lift', pct(lift));
  Object.assign(image.style, {
    width: pct(width * side), height: pct(height * side),
    left: pct(50 - width * (left + right) / 2), top: pct(71 - lift - height * bottom)
  });
}

function bindProductGallery(root) {
  const gallery = root.querySelector('[data-product-gallery]');
  if (!gallery) return;

  const mainImage = gallery.querySelector('[data-gallery-main]');
  const dialogImage = gallery.querySelector('[data-gallery-dialog-image]');
  const openButton = gallery.querySelector('[data-gallery-open]');
  const fallback = gallery.querySelector('[data-gallery-fallback]');
  const dialog = gallery.querySelector('[data-gallery-dialog]');
  const count = gallery.querySelector('[data-gallery-count]');
  const zoom = gallery.querySelector('[data-gallery-zoom]');
  const dialogStage = gallery.querySelector('.product-gallery-dialog-stage');
  let items = [...gallery.querySelectorAll('[data-gallery-thumbnail]')].map((button) => ({
    button,
    path: button.dataset.galleryPath
  }));

  if (!items.length) {
    items = [{ button: null, path: mainImage?.getAttribute('src') || '' }].filter((item) => item.path);
  }

  let currentIndex = 0;
  let requestedPath = items[0]?.path || '';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let photoChanged = false;

  function showCurrent(index) {
    if (!items.length) return;
    currentIndex = (index + items.length) % items.length;
    requestedPath = items[currentIndex].path;
    photoChanged = mainImage.getAttribute('src') !== requestedPath;
    dialogStage.classList.remove('is-zoomed');
    zoom.setAttribute('aria-pressed', 'false');
    zoom.textContent = 'Zoom';
    const alt = `${gallery.dataset.model} product image ${currentIndex + 1} of ${items.length}`;
    if (mainImage.getAttribute('src') !== requestedPath) mainImage.src = requestedPath;
    mainImage.alt = alt;
    mainImage.hidden = false;
    fallback.hidden = true;
    if (dialog.open && dialogImage) {
      if (dialogImage.getAttribute('src') !== requestedPath || dialogImage.hidden) {
        dialogImage.hidden = false;
        gallery.querySelector('[data-dialog-fallback]').hidden = true;
        dialogImage.src = requestedPath;
      }
      dialogImage.alt = alt;
    }
    if (count) count.textContent = `Image ${currentIndex + 1} of ${items.length}`;
    const mobileCount = gallery.querySelector('[data-mobile-photo-count]');
    if (mobileCount) {
      const swipe = root.classList.contains('studio-pilot') || items.length < 2 ? '' : ' · Swipe to browse';
      mobileCount.textContent = `Photo ${currentIndex + 1} of ${items.length}${swipe}`;
    }
    items.forEach((item, itemIndex) => {
      if (!item.button) return;
      item.button.classList.toggle('is-active', itemIndex === currentIndex);
      item.button.setAttribute('aria-pressed', String(itemIndex === currentIndex));
    });
    gallery.querySelectorAll('[data-gallery-previous], [data-gallery-next], [data-dialog-previous], [data-dialog-next]').forEach((button) => {
      button.hidden = items.length < 2;
    });
    gallery.querySelector('.product-gallery-thumbnails')?.toggleAttribute('hidden', items.length < 2);
  }

  function removeFailedImage(path) {
    const failedIndex = items.findIndex((item) => item.path === path);
    if (failedIndex < 0) return;
    items[failedIndex].button?.remove();
    items.splice(failedIndex, 1);
    if (!items.length) {
      mainImage.hidden = true;
      fallback.hidden = false;
      openButton.hidden = true;
      gallery.querySelector('.product-gallery-zoom-hint').hidden = true;
      gallery.querySelector('[data-mobile-photo-count]')?.setAttribute('hidden','');
      if (dialog.open) dialog.close();
      gallery.querySelectorAll('[data-gallery-previous], [data-gallery-next], [data-dialog-previous], [data-dialog-next]').forEach((button) => { button.hidden = true; });
      gallery.querySelector('.product-gallery-thumbnails')?.setAttribute('hidden', '');
      return;
    }
    const selected = items.findIndex(item => item.path === requestedPath);
    showCurrent(selected >= 0 ? selected : Math.min(failedIndex, items.length - 1));
  }

  if (root.classList.contains('studio-standard')) {
    const stage = gallery.querySelector('.product-gallery-stage');
    const frame = () => frameStudioPhoto(mainImage, stage, items.length > 1);
    mainImage.addEventListener('load', frame);
    if (mainImage.complete) frame();
  }
  mainImage.addEventListener('error', () => removeFailedImage(requestedPath));
  mainImage.addEventListener('load', () => {
    if (photoChanged && !reducedMotion.matches && mainImage.animate) {
      mainImage.animate([{opacity:.65,transform:'scale(.95)'},{opacity:1,transform:'none'}], {duration:260,easing:'ease-out'});
    }
    photoChanged = false;
  });
  dialogImage.addEventListener('error', () => {
    if (!dialog.open) return;
    dialogImage.hidden = true;
    gallery.querySelector('[data-dialog-fallback]').hidden = false;
  });
  gallery.querySelectorAll('[data-gallery-thumbnail] img').forEach((image) => {
    const path = image.closest('[data-gallery-thumbnail]')?.dataset.galleryPath;
    image.addEventListener('error', () => removeFailedImage(path), { once: true });
  });
  gallery.querySelectorAll('[data-gallery-thumbnail]').forEach((button) => {
    button.addEventListener('click', () => showCurrent(items.findIndex((item) => item.button === button)));
  });
  gallery.querySelectorAll('[data-gallery-next], [data-dialog-next]').forEach((button) => {
    button.addEventListener('click', () => showCurrent(currentIndex + 1));
  });
  gallery.querySelectorAll('[data-gallery-previous], [data-dialog-previous]').forEach((button) => {
    button.addEventListener('click', () => showCurrent(currentIndex - 1));
  });
  openButton.addEventListener('click', () => {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    showCurrent(currentIndex);
    gallery.querySelector('[data-gallery-close]')?.focus();
  });
  zoom.addEventListener('click', () => {
    const active = dialogStage.classList.toggle('is-zoomed');
    if (active) {
      dialogStage.scrollLeft = (dialogStage.scrollWidth - dialogStage.clientWidth) / 2;
      dialogStage.scrollTop = (dialogStage.scrollHeight - dialogStage.clientHeight) / 2;
    }
    zoom.setAttribute('aria-pressed', String(active));
    zoom.textContent = active ? 'Reset zoom' : 'Zoom';
  });
  let touch = null, suppressOpen = false;
  openButton.addEventListener('click', event => {
    if (suppressOpen) {
      event.stopImmediatePropagation();
      suppressOpen = false;
    }
  }, {capture:true});
  for (const surface of [gallery.querySelector('.product-gallery-stage'), dialogStage]) {
    surface.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' || surface.classList.contains('is-zoomed')) return;
      touch = {x:event.clientX, y:event.clientY, id:event.pointerId};
    });
    surface.addEventListener('pointerup', event => {
      if (!touch || touch.id !== event.pointerId) return;
      const dx = event.clientX - touch.x, dy = event.clientY - touch.y;
      touch = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        suppressOpen = surface !== dialogStage;
        if (suppressOpen) setTimeout(() => { suppressOpen = false; }, 350);
        showCurrent(currentIndex + (dx < 0 ? 1 : -1));
      }
    });
    surface.addEventListener('pointercancel', () => { touch = null; });
  }
  gallery.querySelector('[data-gallery-close]')?.addEventListener('click', () => {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    openButton.focus();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      showCurrent(currentIndex + 1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showCurrent(currentIndex - 1);
    }
  });
  showCurrent(0);
  if (mainImage.complete && !mainImage.naturalWidth) removeFailedImage(requestedPath);
}

function renderNotFound() {
  document.title = 'Product Not Found | VisionTech Solutions™';
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex';
  document.head.append(robots);
  target.innerHTML = `
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="index.html">Home</a><span aria-hidden="true">/</span><a href="products.html">Products</a><span aria-hidden="true">/</span><span>Not found</span>
    </nav>
    <div class="empty-state detail-error">
      <span class="detail-status">Catalogue lookup</span>
      <h1>Product not found</h1>
      <p>No product in the current catalogue matches that model number.</p>
      <a class="button button-primary" href="products.html">Back to catalogue</a>
    </div>`;
}

function renderProduct(item) {
  const category = categories.find((entry) => entry.id === item.categoryId);
  if (!category) return renderNotFound();

  const relatedProducts = products.filter((entry) => entry.categoryId === item.categoryId && entry.id !== item.id);
  const rows = specificationRows(item);
  const isVerified = item.verification?.status === 'verified';
  const features = (isVerified || item.featureSource) && Array.isArray(item.features) ? item.features.filter(Boolean) : [];
  const name = item.officialName || item.name || `Model ${item.model}`;
  const description = item.description?.trim() || 'A model-specific description is not yet verified for this product.';
  const studio = displayGalleryPaths(item).length > 0;
  target.classList.toggle('studio-standard', studio && item.model !== studioModel);
  target.classList.toggle('studio-pilot', studio);
  const gallery = productGalleryMarkup(item, studio);

  const officialPage = officialSourceUrl(item.officialSourceUrls?.productPage);
  const datasheet = officialSourceUrl(item.datasheetSourceUrl);
  const sourceNotes = (item.researchIssues || []).filter((issue) => item.specifications?.[issue.field] === null);
  const position = products.findIndex(p => p.model === item.model);
  const previous = products[(position - 1 + products.length) % products.length];
  const next = products[(position + 1) % products.length];
  const overview = `
    <span class="verification-badge${isVerified ? ' is-verified' : ''}">${isVerified ? 'Official sources reviewed' : 'Product details not yet verified'}</span>
    <p class="detail-description">${escapeHtml(description)}</p>`;
  const sourceLinks = officialPage ? `<div class="detail-source-links"><a href="${escapeHtml(officialPage)}" target="_blank" rel="noopener noreferrer">Official product page ↗</a>${datasheet ? `<a href="${escapeHtml(datasheet)}" target="_blank" rel="noopener noreferrer">Manufacturer datasheet ↗</a>` : ''}</div>` : '';
  setProductMetadata(item, name, description);
  target.innerHTML = `
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      ${studio ? '<a class="studio-return" href="products.html">← Catalogue</a>' : ''}
      <a href="index.html">Home</a>
      <span aria-hidden="true">/</span>
      <a href="products.html">Products</a>
      <span aria-hidden="true">/</span>
      <a href="products.html?category=${encodeURIComponent(item.categoryId)}">${escapeHtml(category.name)}</a>
      <span aria-hidden="true">/</span>
      <span aria-current="page">${escapeHtml(item.model)}</span>
    </nav>

    <article class="product-detail-page" aria-labelledby="detail-title">
      <section class="detail-layout">
        <div class="detail-media-column">
          <div class="product-art detail-art" aria-label="Product image area">
            <div class="detail-model-viewer" data-model-viewer hidden></div>${gallery}
          </div>
        </div>

        <div class="detail-copy">
          <div class="detail-category-line">
            <span class="badge">${escapeHtml(category.name)}</span>
            ${item.subcategory ? `<span class="detail-subcategory">${escapeHtml(item.subcategory)}</span>` : ''}
          </div>
          <h1 id="detail-title">${escapeHtml(name)}</h1>
          <p class="detail-model"><span>Model number</span><strong>${escapeHtml(item.model)}</strong></p>
          ${studio ? studioHighlights(item) : overview}
          <p class="detail-price">Contact for price</p>
          <a class="button button-primary detail-enquiry-button" href="${escapeHtml(productEnquiryUrl(item))}">
            ${studio ? 'Enquire now <span aria-hidden="true">↗</span>' : 'Enquire About This Product'}
          </a>
          ${studio ? '<a class="studio-spec-link" href="#specifications-title">Specifications <span aria-hidden="true">↓</span></a>' : '<a class="detail-back-link" href="products.html">← Back to catalogue</a>'}
          <p class="detail-enquiry-note">${ENQUIRY_API_URL || PUBLIC_API_BASE_URL ? 'The contact form will include this exact product model.' : 'Prepare your product enquiry in the contact form. Live submission is not configured yet.'}</p>
          ${studio ? '' : sourceLinks}
        </div>
      </section>

      ${products.length > 1 ? `<nav class="detail-product-nav" aria-label="Browse adjacent products">
        <a href="product-details.html?model=${encodeURIComponent(previous.model)}"><span>← Previous product</span><strong>${escapeHtml(previous.model)}</strong></a>
        <a href="product-details.html?model=${encodeURIComponent(next.model)}"><span>Next product →</span><strong>${escapeHtml(next.model)}</strong></a>
      </nav>` : ''}

      <div class="detail-content-grid">
        <section class="detail-panel" aria-labelledby="features-title">
          <div class="detail-section-heading">
            <p class="eyebrow">Product information</p>
            <h2 id="features-title">Key features</h2>
          </div>
          ${studio ? `<div class="studio-sources">${overview}${sourceLinks}</div>` : ''}
          ${features.length
            ? `<ul class="detail-feature-list">${features.map((feature) => `<li><span aria-hidden="true">✓</span><span>${escapeHtml(feature)}</span><small>Official source</small></li>`).join('')}</ul>`
            : '<p class="detail-unavailable">Not yet verified. No model-specific features are available in the product record.</p>'}
        </section>

        <section class="detail-panel detail-specifications" aria-labelledby="specifications-title">
          <div class="detail-section-heading">
            <p class="eyebrow">Technical data</p>
            <h2 id="specifications-title">Specifications</h2>
          </div>
          <div class="spec-table-wrap" tabindex="0" role="region" aria-label="Product specifications, scroll horizontally if needed">
            <table class="spec-table">
              <caption>Specifications for ${escapeHtml(item.model)}</caption>
              <thead><tr><th scope="col">Specification</th><th scope="col">Details</th><th scope="col">Status</th></tr></thead>
              <tbody>${rows.map(([label, value, status]) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value || 'Not yet verified')}</td><td><span class="spec-status ${status === 'Catalogue record' ? 'spec-status-record' : ''}">${escapeHtml(status)}</span></td></tr>`).join('')}
              ${rows.length === 1 ? '<tr><th scope="row">Additional specifications</th><td>Not yet verified</td><td><span class="spec-status">Not yet verified</span></td></tr>' : ''}</tbody>
            </table>
          </div>
          ${sourceNotes.length ? `<details class="detail-source-notes"><summary>Fields awaiting manufacturer clarification</summary><ul>${sourceNotes.map((issue) => `<li><strong>${escapeHtml(issue.field)}:</strong> ${escapeHtml(issue.reason)}</li>`).join('')}</ul></details>` : ''}
          <p class="detail-source-note">${isVerified ? `Official sources reviewed on ${escapeHtml(item.verifiedOn)}. Unavailable or conflicting fields are labelled individually. Warranty terms are not yet verified.` : 'No authoritative technical source for this exact model has been verified. Specifications from similar models are not used.'}</p>
        </section>

        <section class="detail-panel detail-applications" aria-labelledby="applications-title">
          <div class="detail-section-heading">
            <p class="eyebrow">Planning guidance</p>
            <h2 id="applications-title">Applications &amp; use cases</h2>
          </div>
          ${isVerified && item.applications?.length ? `<ul class="detail-feature-list">${item.applications.map((application) => `<li><span aria-hidden="true">✓</span><span>${escapeHtml(application)}</span></li>`).join('')}</ul>` : '<p class="detail-unavailable">Model-specific application guidance is not yet verified. Confirm suitability for your installation before choosing this product.</p>'}
        </section>
      </div>

      <section class="related-products detail-related" aria-labelledby="related-title">
        <div class="detail-section-heading">
          <p class="eyebrow">Explore the catalogue</p>
          <h2 id="related-title">Related ${escapeHtml(category.name)}</h2>
        </div>
        ${relatedProducts.length
          ? `<div class="related-product-grid">${relatedProducts.map((entry) => `
              <a class="related-product-card" href="product-details.html?model=${encodeURIComponent(entry.model)}">
                ${productImageMarkup(entry, { className: 'related-product-image-frame' })}
                <span class="related-product-category">${escapeHtml(entry.subcategory || category.name)}</span>
                <strong>${escapeHtml(entry.officialName || entry.name || entry.model)}</strong>
                <span class="related-product-model">${escapeHtml(entry.model)}</span>
                <span class="related-product-link">View product details <span aria-hidden="true">→</span></span>
              </a>`).join('')}</div>`
          : '<p class="detail-unavailable">There are no other products listed in this category yet.</p>'}
      </section>

      <div class="detail-bottom-actions">
        <a class="button button-secondary" href="products.html?category=${encodeURIComponent(item.categoryId)}">Back to ${escapeHtml(category.name)}</a>
        <a class="button button-primary" href="contact.html?type=product&amp;model=${encodeURIComponent(item.model)}">Enquire About This Product</a>
      </div>
    </article>`;
  bindProductGallery(target);
  if (studio) bindStudioMotion(target);
  bindProductImageFallbacks(target);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  target.querySelectorAll('.detail-product-nav a').forEach(link => link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || reduceMotion.matches) return;
    event.preventDefault();
    const page = target.querySelector('.product-detail-page');
    if (page.classList.contains('is-leaving')) return;
    page.style.setProperty('--travel', link === target.querySelector('.detail-product-nav a') ? '1' : '-1');
    page.classList.add('is-leaving');
    setTimeout(() => location.assign(link.href), 180);
  }));
  addEventListener('pageshow', () => target.querySelector('.product-detail-page')?.classList.remove('is-leaving'));
  const modelAsset = productModels[item.model];
  if (modelAsset) {
    import('./detail-model-viewer.js').then(({ mountProductModel }) => {
      mountProductModel(target.querySelector('[data-model-viewer]'), modelAsset);
    }).catch(() => { /* The product photographs remain available. */ });
  }

}

if (catalogueUnavailable) target.textContent = 'The published catalogue could not be loaded. Refresh to retry.';
else if (!product) renderNotFound();
else renderProduct(product);
