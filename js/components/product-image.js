import { previewPhotos } from '../data/preview-media.js';
import { PUBLIC_API_BASE_URL } from '../data/contact-config.js';
import { companionOrigin } from '../data/public-content.js';

const mediaId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const pageRoot = new URL('../../', import.meta.url);

function publishedPaths(product) {
  const ids = Array.isArray(product?.publishedMedia) ? product.publishedMedia : [];
  return [...new Set(ids.filter(id => typeof id === 'string' && mediaId.test(id)))]
    .map(id => '/api/public/product-images/' + id);
}

// Canonical metadata must never contain a workstation URL or an archive path.
export function publicProductImagePath(product) {
  return publishedPaths(product)[0] || '';
}

export function displayGalleryPaths(product) {
  const approved = publishedPaths(product);
  if (approved.length) {
    const origin = PUBLIC_API_BASE_URL || companionOrigin;
    return approved.map(path => origin + path);
  }
  return previewPhotos(product).map(path => new URL(path, pageRoot).href);
}

export function unavailablePhotoMarkup() {
  return '<span class="photo-unavailable">Product photograph unavailable</span>';
}

export function productImageMarkup(product, { className = '' } = {}) {
  const [first, ...remaining] = displayGalleryPaths(product);
  const frame = 'product-image-frame ' + className;
  if (!first) return `<span class="${escapeHtml(frame)}" data-product-image-frame>${unavailablePhotoMarkup()}</span>`;
  const name = product.officialName || product.name || 'Security product';
  return `<span class="${escapeHtml(frame)}" data-product-image-frame><img
    src="${escapeHtml(first)}" alt="${escapeHtml(name)} (${escapeHtml(product.model)})"
    width="400" height="520" loading="lazy" decoding="async"
    data-product-image data-alternates="${escapeHtml(JSON.stringify(remaining))}"></span>`;
}

export function bindProductImageFallbacks(root = document) {
  for (const image of root.querySelectorAll('[data-product-image]')) {
    if (image.dataset.fallbackBound) continue;
    image.dataset.fallbackBound = 'true';
    const frame = image.closest('[data-product-image-frame]');
    if (!frame) continue;
    const remaining = JSON.parse(image.dataset.alternates || '[]');
    function retry() {
      if (remaining.length) image.src = remaining.shift();
      else {
        image.removeEventListener('error', retry);
        frame.innerHTML = unavailablePhotoMarkup();
      }
    }
    image.addEventListener('error', retry);
    if (image.complete && !image.naturalWidth) retry();
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}
