// Only an owner-configured staging preview can proxy private requests.
export function stagingRoutes(env) {
  const fallback = '/api/staging-unavailable';
  const routes = ['/api/auth/:path*', '/api/admin/:path*', '/api/enquiries', '/api/enquiries/code',
    '/api/health'];
  // The private API checks publication and retrieves the bytes. Preview functions need only the publishable key.
  if (env.VERCEL_ENV === 'preview' && env.VISIONTECH_CATALOGUE_PUBLISHABLE_KEY === undefined) {
    routes.push('/api/public/product-images/:id');
  }
  let origin, site;
  if (env.VERCEL_ENV === 'preview' && env.VISIONTECH_STAGING_API_ORIGIN) {
    origin = new URL(env.VISIONTECH_STAGING_API_ORIGIN);
    site = new URL(env.VISIONTECH_STAGING_SITE_ORIGIN);
    if (![origin, site].every(url => url.protocol === 'https:' && url.href === url.origin + '/' &&
        !url.username && !url.password) || origin.host === site.host ||
        env.VISIONTECH_STAGING_PROJECT_REF !== 'fszrsispjxunckknphaw') {
      throw Error('Invalid staging backend configuration.');
    }
  }
  return routes.flatMap(source => [
    ...(origin ? [{ source, has: [{ type: 'host', value: site.host }], destination: origin.origin + source }] : []),
    { source, destination: fallback }
  ]);
}

// Low-level routes let the edge set a private upstream header from the
// deployment environment. The generated manifest contains only its name.
export function deploymentRoutes(env) {
  const routes = stagingRoutes(env).map(({ source, has, destination }) => {
    const pattern = source.replace('/:path*', '(?:/.*)?').replace('/:id', '/[^/]+');
    const src = '^/(' + pattern.slice(1) + ')$';
    if (!has) return { src, dest: destination };
    return {
      src, has, dest: new URL(destination).origin + '/$1',
      transforms: [{
        type: 'request.headers', op: 'set', target: { key: 'x-visiontech-ingress' },
        args: '$STAGING_INGRESS_SECRET', env: ['STAGING_INGRESS_SECRET']
      }]
    };
  });
  return [{ src: '^/api/.*$', headers: { 'Cache-Control': 'private, no-store' }, continue: true }, ...routes];
}

export const config = {
  buildCommand: 'node services/package-static-site.mjs dist --static-catalogue',
  outputDirectory: 'dist',
  routes: deploymentRoutes(process.env)
};

export default config;
