// Assemble the public host from approved directories. Never publish the project root.
import { writeFile, mkdir, readdir, copyFile, realpath, lstat, mkdtemp, rename } from 'node:fs/promises';
import { join, resolve, dirname, basename, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
if(!process.argv[2]) throw Error('Supply a new output directory.');
const output=resolve(process.argv[2]);
// Vercel requires a literal buildCommand. Select its package mode here, after config validation.
const mode = process.argv[3] === '--vercel'
  ? (process.env.VISIONTECH_CORE_API === 'enabled' ? '--core' : '--static-catalogue')
  : process.argv[3];
if (process.argv.length > 4 || (mode && !['--static-catalogue', '--review-photos', '--core'].includes(mode))) {
  throw Error('Expected an output path and optional --core, --static-catalogue, --vercel or --review-photos.');
}
const review = mode === '--review-photos';
// A reused Netlify branch workspace can contain a previous publication. Build
// beside dist and swap only after the complete allowlisted package is ready.
const branchBuild = process.env.NETLIFY === 'true' && process.env.CONTEXT === 'branch-deploy' &&
  process.argv[3] === '--core' && output === resolve(root, 'dist');
const workspace = branchBuild ? await mkdtemp(join(root, '.vt-package-')) : null;
const destination = workspace ? join(workspace, 'next') : output;
let catalogue;
if (review) {
  const parent = await realpath(dirname(destination));
  const temporary = await realpath(tmpdir());
  const hosted = ['CI', 'VERCEL', 'VERCEL_ENV', 'CF_PAGES', 'NETLIFY'].some(key => process.env[key]);
  if (hosted || parent !== temporary ||
      (parent + sep).toLowerCase().startsWith(root.toLowerCase())) {
    throw Error('Private photo review requires a fresh directory directly under the local system temp directory.');
  }
  console.warn('Local photo review only. Never publish this temporary package.');
}
if (mode) {
  const { buildCatalogue } = await import('./package-catalogue.mjs');
  catalogue = await buildCatalogue(review);
  // Empty releases are valid for withdrawals. Make the consequence explicit.
  if (!catalogue.files.size) {
    console.warn('No approved product photos in this build. Every product will display a placeholder.');
  }
}
if(['js','assets','css','admin'].some(dir=>destination.toLowerCase().startsWith(resolve(root,dir).toLowerCase())))throw Error('Choose an output directory outside the input folders.');
await mkdir(destination); // refuse to reuse a directory containing stale assets
const coreAdminPages = new Set(['index.html','dashboard.html','enquiries.html','enquiry-details.html','activity.html','notifications.html','staff.html','products.html','product-images.html']);
async function copy(relative) {
  if (mode === '--core' && dirname(relative) === 'admin' && !coreAdminPages.has(basename(relative))) return;
  if (catalogue && relative === join('js', 'data', 'catalogue-mode.js')) return;
  await mkdir(dirname(join(destination,relative)),{recursive:true});
  if (mode === '--core' && relative === join('js','data','core-site.js')) {
    return writeFile(join(destination,relative), 'export const coreSite = true;\n', {flag:'wx'});
  }
  await copyFile(join(root,relative),join(destination,relative));
}
async function include(relative,extensions){
  for(const entry of await readdir(join(root,relative),{withFileTypes:true})){
    const path=join(relative,entry.name);
    if(entry.isDirectory()) await include(path,extensions);
    else if(entry.isFile() && extensions.test(entry.name)) await copy(path);
  }
}
for(const entry of await readdir(root,{withFileTypes:true})){
  if(entry.isFile() && /\.html$/.test(entry.name)) await copy(entry.name);
}
for(const [dir,pattern] of [['admin',/\.html$/],['css',/\.css$/],['js',/\.js$/],
  ['assets/icons',/\.(svg|png|ico)$/],['assets/images/logo',/\.(jpe?g|png|webp|svg|ico)$/],
  ['assets/images/hero',/\.(jpe?g|png|webp)$/],['assets/images/services',/\.(jpe?g|png|webp)$/]]) await include(dir,pattern);
if (catalogue) {
  const { writeCatalogue } = await import('./package-catalogue.mjs');
  await writeCatalogue(destination, catalogue);
}
if (workspace) {
  const prior = await lstat(output).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (prior && !prior.isDirectory()) throw Error('Refusing to replace a file or symbolic link at dist.');
  const previous = join(workspace, 'previous');
  if (prior) await rename(output, previous);
  try {
    await rename(destination, output);
  } catch (error) {
    if (prior) await rename(previous, output);
    throw error;
  }
  // Retain any previous directory outside the publish root for the life of this build.
}
console.log('Static site packaged. Route remaining /api requests to the backend on the same origin.');
