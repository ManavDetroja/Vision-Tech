// Only the loopback source preview loads the checked-in photo manifest.
const previews = new WeakMap();
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLocalPreview() {
  return loopbackHosts.has(globalThis.location?.hostname);
}

export function registerPreviewPhotos(product, source) {
  if (!source || !isLocalPreview() || source.model !== product.model ||
      source.imageDisplayApproval !== 'OWNER_DIRECTED_RIGHTS_UNCONFIRMED' ||
      source.imageModelMatchVerified !== true || !/^[A-Z0-9-]+$/.test(product.model)) return;

  const file = new RegExp('^' + product.model + '(?:_[0-9]+)?\\.(?:png|jpe?g|webp)$', 'i');
  const verified = new Set((source.imageAssets || [])
    .filter(asset => asset.mapping === 'EXACT_MANIFEST_HASH')
    .map(asset => asset.path));
  const paths = (source.galleryPaths || []).filter(path =>
    verified.has(path) && /^assets\/images\/products\/(?:[\w-]+\/)+[\w.-]+$/.test(path) &&
    file.test(path.split('/').pop()));
  previews.set(product, [...new Set(paths)]);
}

export function previewPhotos(product) {
  return previews.get(product) || [];
}
