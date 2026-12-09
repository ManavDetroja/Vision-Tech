// Start the existing HTTP API without starting the background mail/queue worker.
import { createApiServer } from '../services/admin-api.mjs';
import { config, missingConfig } from '../services/api/config.mjs';

const missing = missingConfig();
if (missing.length) {
  throw new Error('Missing or invalid configuration: ' + missing.join(', '));
}
const upstream = new URL(config.supabaseUrl);
const disposableLocal = upstream.protocol === 'http:' && upstream.hostname === '127.0.0.1';
if (!disposableLocal && upstream.origin !== 'https://fszrsispjxunckknphaw.supabase.co') {
  throw new Error('Select the verified VisionTech staging project or a disposable loopback database.');
}
if (config.production || config.trustedProxy || config.appOrigin !== 'http://127.0.0.1:5500' || config.port !== 4175) {
  throw new Error('Local startup requires development mode, direct loopback access and the documented Live Server origin and API port.');
}
const server = createApiServer();
server.on('error', (error) => {
  console.error('Could not start the local API:', error.code || 'LISTEN_ERROR');
  process.exitCode = 1;
});
server.listen(config.port, '127.0.0.1', () => {
  console.log('Local enquiry API ready on 127.0.0.1:4175. Background notification worker disabled.');
});
