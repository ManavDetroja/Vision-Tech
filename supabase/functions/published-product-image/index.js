// Public GET for approved JPEG derivatives. Every upstream path belongs to the staging project.
const origin = 'https://fszrsispjxunckknphaw.supabase.co';
const noStore = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

function unavailable() {
  return new Response(null, { status: 404, headers: { ...noStore, 'X-VisionTech-Media': 'unavailable' } });
}

export async function publishedImage(request, env, requestUpstream = fetch) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...noStore, Allow: 'GET' } });
  const path = new URL(request.url).pathname;
  const match = /^\/(?:functions\/v1\/)?published-product-image\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(path);
  if (!match) return unavailable();
  const id = match[1];
  try {
    if (env('SUPABASE_URL') !== origin) throw Error();
    const publicKey = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}').default;
    if (!publicKey?.startsWith('sb_publishable_')) throw Error();
    async function get(path, key) {
      const response = await requestUpstream(origin + path, {
        headers: { apikey: key }, redirect: 'error', signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw Error();
      return response;
    }
    async function publishedModel() {
      const response = await get('/rest/v1/published_product_media?select=model&id=eq.' + id, publicKey);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw Error();
      return rows[0]?.model;
    }
    const model = await publishedModel();
    if (!model) return unavailable();
    if (!/^[A-Z0-9][A-Z0-9-]{0,99}$/.test(model)) throw Error();
    const key = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
    if (!key?.startsWith('sb_secret_')) throw Error();
    const metadata = await get('/rest/v1/product_media?select=jpeg_sha,jpeg_bytes&id=eq.' + id + '&model=eq.' + model, key);
    const [row] = await metadata.json();
    if (!row) return unavailable();
    if (!/^[a-f0-9]{64}$/.test(row.jpeg_sha) || !Number.isInteger(row.jpeg_bytes) ||
        row.jpeg_bytes <= 0 || row.jpeg_bytes > 8388608) throw Error();
    const object = await get('/storage/v1/object/visiontech-product-media/' + model + '/jpeg/' + row.jpeg_sha, key);
    const bytes = await object.arrayBuffer();
    if (bytes.byteLength !== row.jpeg_bytes) throw Error();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') !== row.jpeg_sha) throw Error();
    if (await publishedModel() !== model) return unavailable();
    return new Response(bytes, { headers: { ...noStore, 'Content-Type': 'image/jpeg' } });
  } catch {
    return new Response(null, { status: 503, headers: noStore });
  }
}

if (typeof Deno !== 'undefined') Deno.serve(request => publishedImage(request, name => Deno.env.get(name)));
