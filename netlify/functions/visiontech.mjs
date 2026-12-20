import { getStore } from '@netlify/blobs';
import { coreRequest } from '../../services/core-host.mjs';

export const config = {
  path: '/api/*',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip'], windowSize: 60, windowLimit: 90 }
};

export default async function visiontech(request, context) {
  // A production alias must never inherit this branch's staging database.
  if (context.deploy?.context !== 'branch-deploy' || !context.site?.name ||
      new URL(request.url).host !== 'visiontech-staging--' + context.site.name + '.netlify.app') {
    return Response.json({error:'Site API unavailable.'}, {status:503,headers:{'Cache-Control':'no-store'}});
  }
  return coreRequest(request, context.ip, () =>
    getStore({name: 'visiontech-staging-sessions', consistency: 'strong'}),
    'https://fszrsispjxunckknphaw.supabase.co');
}
