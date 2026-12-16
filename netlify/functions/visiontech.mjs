import { getStore } from '@netlify/blobs';
import { coreRequest } from '../../services/core-host.mjs';

export const config = {
  path: '/api/*',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip'], windowSize: 60, windowLimit: 90 }
};

export default async function visiontech(request, context) {
  return coreRequest(request, context.ip, () =>
    getStore({name: 'visiontech-staging-sessions', consistency: 'strong'}));
}
