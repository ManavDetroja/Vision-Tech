import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';

const allowed = /^\/(?:[\w-]+\.html|admin\/[\w-]+\.html|(?:css|js)\/(?:[\w-]+\/)*[\w.-]+\.(?:css|js)|assets\/(?:icons|images\/(?:logo|hero|services))\/(?:[\w-]+\/)*[\w.-]+\.(?:svg|png|jpe?g|webp|ico))$/;
const types = {html:'text/html', json:'application/json', js:'text/javascript', css:'text/css', svg:'image/svg+xml', png:'image/png', jpeg:'image/jpeg', jpg:'image/jpeg', webp:'image/webp', ico:'image/x-icon'};
const catalogue = /^\/catalogue\/(?:products\.json|images\/[a-f0-9]{64}\.png)$/;

// Local product archives are preview-only. Hosted callers serve the packaged public allowlist.
export async function serveSiteFile(req, res, root, localPreview = false) {
  const path = new URL(req.url, 'http://localhost').pathname;
  const route = path.endsWith('/') ? path + 'index.html' : path;
  let file;
  const previewAsset = localPreview && (route === '/js/data/products.json' ||
    /^\/assets\/images\/products\/(?:[\w-]+\/)*[\w.-]+\.(?:jpe?g|webp|png)$/i.test(route));
  if ((allowed.test(route) || catalogue.test(route) || previewAsset) && ['GET','HEAD'].includes(req.method)) {
    try { file = await realpath(resolve(root, '.' + route)); }
    catch (error) { if (!['ENOENT','ENOTDIR'].includes(error.code)) throw error; }
  }
  if (!file || !file.startsWith(root + sep) || !(await stat(file)).isFile()) {
    res.writeHead(404).end();
    return true;
  }
  res.writeHead(200, {'Content-Type': types[extname(file).slice(1)], 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff'});
  if (req.method === 'HEAD') res.end();
  else await pipeline(createReadStream(file), res);
  return true;
}
