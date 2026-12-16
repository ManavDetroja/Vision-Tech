import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, inflateSync } from 'node:zlib';
import { categories } from '../js/data/categories.js';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const retired = new Set(['CP-Z42Q', 'CP-UNC-DA41L3C-Q2', 'CP-DNW-HPU8G2-6-V3']);
const fields = [
  'id', 'model', 'categoryId', 'name', 'officialName', 'brand', 'subcategory', 'resolutionMp',
  'description', 'shortDescription', 'featured', 'priceLabel', 'features', 'featureSource',
  'specifications', 'applications', 'verifiedOn', 'datasheetSourceUrl', 'seoTitle', 'seoDescription'
];

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function storefront(row) {
  const result = Object.fromEntries(fields.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
  result.verification = { status: row.verification?.status, verifiedFields: row.verification?.verifiedFields };
  result.officialSourceUrls = { productPage: row.officialSourceUrls?.productPage };
  result.specificationEvidence = Object.fromEntries(Object.entries(row.specificationEvidence ?? {})
    .map(([field, { status, sourceUrl }]) => [field, { status, sourceUrl }]));
  result.researchIssues = (row.researchIssues ?? []).map(({ field, reason }) => ({ field, reason }));
  return result;
}

// All current display files are non-interlaced 8-bit RGBA PNGs. Validate that
// narrow format, including decompressed scanlines. Preserve the pixels and
// strip text, EXIF and other ancillary chunks without changing the source.
export function displayPng(bytes) {
  const signature = bytes.subarray(0, 8);
  const invalid = () => { throw Error('Invalid or unsupported catalogue PNG'); };
  if (signature.toString('hex') !== '89504e470d0a1a0a' || bytes.length > 8388608) invalid();
  const chunks = [signature], parts = [];
  let stride, height;
  for (let pos = 8; pos + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(pos);
    const end = pos + length + 12;
    const tag = bytes.toString('latin1', pos + 4, pos + 8);
    if (end > bytes.length || crc32(bytes.subarray(pos + 4, end - 4)) !== bytes.readUInt32BE(end - 4)) invalid();
    const data = bytes.subarray(pos + 8, end - 4);
    if (tag === 'IHDR') {
      if (pos !== 8 || length !== 13 || data.subarray(8).toString('hex') !== '0806000000') invalid();
      const width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (!width || !height || width > 2048 || height > 2048) invalid();
      stride = 4 * width + 1;
    } else if (!stride) invalid();
    else if (tag === 'IDAT') parts.push(data);
    else if (tag === 'IEND') {
      if (length || end !== bytes.length || !parts.length) invalid();
      const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: stride * height });
      if (raw.length !== stride * height) invalid();
      for (let offset = 0; offset < raw.length; offset += stride) if (raw[offset] > 4) invalid();
      return Buffer.concat([...chunks, bytes.subarray(pos, end)]);
    } else if (!/^[a-z][A-Za-z]{3}$/.test(tag)) invalid();
    if (['IHDR', 'IDAT', 'sRGB', 'gAMA'].includes(tag)) chunks.push(bytes.subarray(pos, end));
    pos = end;
  }
  invalid();
}

async function input(path) {
  const file = resolve(root, path);
  if (!file.startsWith(root + sep)) throw Error('Catalogue path outside project');
  const info = await lstat(file);
  if (!info.isFile() || info.size > 8388608 || await realpath(file) !== file) throw Error('Unsafe catalogue input');
  return readFile(file);
}

export async function prepareCatalogue(records, release, read = input, review = false) {
  const seen = new Set(), candidates = new Set(), approved = new Map(), files = new Map();
  if (release.version !== 1 || !Array.isArray(release.approvals) || !records.length ||
      records.length !== release.products.length) {
    throw Error('Incomplete catalogue release');
  }
  // The owner's one-time permission covers only the original model/digest pairs.
  // A different photo or model must pass the independent review path below.
  const ownerBatch = digest(JSON.stringify(release.products.map(p => [p.model, p.gallery]))) ===
    'ba75898c3102b9fca048c084e0b3bf181605be6297063a0f6fd0b98edc6f98a7';
  for (const { model, sha256, ownerConfirmation, evidenceRef, uploaderRef, reviewerRef } of release.approvals) {
    if (ownerConfirmation === 'Manav-20261216' && ownerBatch && !approved.has(sha256) &&
        release.products.some(p => p.model === model && p.gallery.includes(sha256))) {
      approved.set(sha256, model);
      continue;
    }
    // References identify the independently reviewed decision. The build does
    // not issue rights approvals or grant access to the underlying evidence.
    if (![evidenceRef, uploaderRef, reviewerRef].every(v => typeof v === 'string' && /^[\w-]{1,100}$/.test(v)) ||
        uploaderRef.toLowerCase() === reviewerRef.toLowerCase() || approved.has(sha256)) {
      throw Error('Missing or conflicting independent approval');
    }
    approved.set(sha256, model);
  }
  const products = [];
  for (const row of records) {
    const { model, categoryId, subcategory, galleryPaths } = row;
    const pin = release.products.find(item => item.model === model);
    const category = categories.find(c => c.id === categoryId);
    if (!pin || !/^[A-Z0-9-]+$/.test(model) || row.id !== model.toLowerCase() || retired.has(model) ||
        seen.has(model) || !category || (subcategory && !category.subcategories.includes(subcategory)) ||
        pin.recordSha256 !== digest(JSON.stringify(row))) throw Error('Catalogue identity or record drift');
    seen.add(model);
    if (galleryPaths.length !== pin.gallery.length || (model === 'CP-E31Q' && pin.gallery.length)) {
      throw Error('Unverified gallery assignment');
    }
    const images = [];
    for (const [index, hash] of pin.gallery.entries()) {
      const path = galleryPaths[index];
      const entry = row.imageAssets[index];
      if (!row.imageModelMatchVerified || entry?.path !== path || entry.mapping !== 'EXACT_MANIFEST_HASH' ||
          !/^assets\/images\/products\/(?:[\w-]+\/)+[\w-]+\.png$/.test(path) ||
          !new RegExp('^' + model + '(?:_[0-9]+)?\\.png$').test(path.split('/').pop()) ||
          !/^[a-f0-9]{64}$/.test(hash) || candidates.has(hash)) throw Error('Invalid gallery reference');
      candidates.add(hash);
      if (!review && !approved.has(hash)) continue;
      if (approved.has(hash) && approved.get(hash) !== model) throw Error('Approval model mismatch');
      const png = displayPng(await read(review ? path : 'assets/catalogue-approved/' + hash + '.png'));
      if (digest(png) !== hash) throw Error('Catalogue image digest mismatch');
      files.set(hash, png);
      images.push(hash);
    }
    products.push({ ...storefront(row), images });
  }
  for (const hash of approved.keys()) if (!files.has(hash)) throw Error('Unknown approval reference');
  const json = JSON.stringify({ version: 1, products });
  if (/sb_(?:publishable|secret)_|-----BEGIN .*PRIVATE KEY|eyJ[\w-]+\.[\w-]+\.[\w-]+|assets\/images\/products\//i.test(json)) {
    throw Error('Unexpected private or archive content');
  }
  const integrity = 'sha256-' + createHash('sha256').update(json).digest('base64');
  return { json, files, snapshot: { integrity, count: products.length } };
}

export async function buildCatalogue(review) {
  const records = JSON.parse(await input('js/data/products.json'));
  const release = JSON.parse(await input('config/catalogue-release.json'));
  return prepareCatalogue(records, release, input, review);
}

export async function writeCatalogue(destination, { json, files, snapshot }) {
  const directory = join(destination, 'catalogue');
  await mkdir(join(directory, 'images'), { recursive: true });
  for (const [hash, bytes] of files) await writeFile(join(directory, 'images', hash + '.png'), bytes, { flag: 'wx' });
  await writeFile(join(directory, 'products.json'), json, { flag: 'wx' });
  await writeFile(join(destination, 'js/data/catalogue-mode.js'),
    'export const snapshot = ' + JSON.stringify(snapshot) + ';\n', { flag: 'wx' });
  console.log('Static catalogue:', snapshot.count, 'products,', files.size, 'images.');
}
