import { vercelDatabase } from './services/api/vercel-target.mjs';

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
  const noCache = { src: '^/api/.*$', headers: { 'Cache-Control': 'private, no-store' }, continue: true };
  if (env.VISIONTECH_CORE_API === 'enabled') {
    const database = vercelDatabase(env);
    if (!database || env.SUPABASE_URL !== database || env.VISIONTECH_STAGING_API_ORIGIN) {
      throw Error('Check the Vercel target, trusted origin and database. Do not combine core and proxy modes.');
    }
    // Fail the build instead of promoting another unusable login/contact page.
    const missing = ['SUPABASE_PUBLISHABLE_KEY','SUPABASE_SECRET_KEY','RATE_LIMIT_HASH_SECRET']
      .filter(name => !env[name]?.trim());
    if (missing.length) throw Error('Missing server configuration: ' + missing.join(', '));
    if (env.SUPABASE_SECRET_KEY === env.SUPABASE_PUBLISHABLE_KEY || env.RATE_LIMIT_HASH_SECRET.trim().length < 32 ||
        env.EMAIL_PROVIDER !== 'disabled' || env.NOTIFICATION_WORKER_ENABLED !== 'false') {
      throw Error('Check the distinct server keys, rate secret and disabled delivery settings.');
    }
    return [
      noCache,
      { src: '^/api/((?:auth|admin)(?:/[a-z0-9-]+)*|enquiries(?:/code)?|public/(?:contact-settings|services))$',
        has: [{ type: 'host', value: new URL(env.APP_ORIGIN).host }], dest: '/api/core?__vt=$1' },
      { src: '^/api/(?:auth|admin|enquiries|health)(?:/.*)?$', dest: '/api/staging-unavailable' }
    ];
  }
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
  return [noCache, ...routes];
}

export const config = {
  buildCommand: process.env.VISIONTECH_CORE_API === 'enabled'
    ? 'node services/package-static-site.mjs dist --core'
    : 'node services/package-static-site.mjs dist --static-catalogue',
  outputDirectory: 'dist',
  routes: deploymentRoutes(process.env)
};

export default config;
