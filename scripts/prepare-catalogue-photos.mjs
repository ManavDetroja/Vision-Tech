// Run locally after a reviewer records decisions in config/catalogue-release.json.
// Never add a decision, copy the raw archive or overwrite an existing derivative.
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, prepareCatalogue } from '../services/package-catalogue.mjs';

export async function preparePhotos(records, release, source, assetsDirectory) {
  // Use the same validation and PNG processing as the private review. Run
  // the release filter again before writing even one byte to the public input.
  const review = await prepareCatalogue(records, release, source, true);
  const selected = await prepareCatalogue(records, release, path => {
    const match = /^assets\/catalogue-approved\/([a-f0-9]{64})\.png$/.exec(path);
    const file = match && review.files.get(match[1]);
    if (!file) throw Error('Approved derivative missing from the verified gallery');
    return file;
  });
  const result = {
    candidates: review.files.size, approved: selected.files.size,
    models: JSON.parse(selected.json).products.filter(p => p.images.length).length,
    added: 0
  };
  if (!selected.files.size) return result;

  const directory = join(assetsDirectory, 'catalogue-approved');
  if (await realpath(assetsDirectory) !== assetsDirectory) throw Error('Unexpected assets directory');
  await mkdir(directory, { recursive: true });
  if (await realpath(directory) !== directory) throw Error('Unexpected derivative directory');
  const pending = [];
  for (const [hash, bytes] of selected.files) {
    const file = join(directory, hash + '.png');
    const info = await lstat(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!info) pending.push([file, bytes]);
    else if (!info.isFile() || info.size !== bytes.length || digest(await readFile(file)) !== hash) {
      throw Error('Existing derivative differs. No files were overwritten.');
    }
  }
  for (const [file, bytes] of pending) {
    await writeFile(file, bytes, { flag: 'wx' });
    result.added++;
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
  const read = async path => {
    const file = join(root, path);
    if (await realpath(file) !== file || (await lstat(file)).size > 8388608) throw Error('Invalid catalogue input');
    return readFile(file);
  };
  const result = await preparePhotos(JSON.parse(await read('js/data/products.json')),
    JSON.parse(await read('config/catalogue-release.json')), read, join(root, 'assets'));
  console.log(result);
  if (!result.approved) {
    console.error('No approved images. Publishing the current release will display placeholders.');
    process.exitCode = 2;
  }
}
