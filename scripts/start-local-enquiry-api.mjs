// Start the existing HTTP API without starting the background mail/queue worker.
import { createApiServer } from '../services/admin-api.mjs';
import { config, missingConfig } from '../services/api/config.mjs';
import { missingOtpConfig } from '../services/api/enquiry-verification.mjs';
import { createServer } from 'node:http';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import { realpath } from 'node:fs/promises';
import { serveSiteFile } from '../services/api/static-site.mjs';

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
  const missingOtp = missingOtpConfig();
  if (missingOtp.length) {
    console.warn('Local OTP delivery disabled. Missing or invalid settings: ' + missingOtp.join(', '));
  } else {
    console.log('Local OTP restricted to the configured test mailbox. Sender and database readiness require separate verification.');
  }
});

if (process.argv.includes('--site')) {
  const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
  const site = createServer((req, res) => {
    serveSiteFile(req, res, root, true).catch(() => {
      if (res.headersSent) res.destroy();
      else res.writeHead(500).end();
    });
  });
  // Windows may allow a loopback listener to shadow Live Server's wildcard bind.
  const inUse = () => console.log('Port 5500 already has a listener. Check the existing frontend.');
  const openSite = () => {
    const probe = createConnection({ host: '127.0.0.1', port: 5500 });
    probe.once('connect', () => {
      probe.destroy();
      inUse();
    });
    probe.once('error', error => {
      if (error.code !== 'ECONNREFUSED') {
        console.error('Could not check the local frontend port:', error.code || 'CONNECTION_ERROR');
        return;
      }
      site.listen(5500, '127.0.0.1', () => console.log('Local frontend ready on http://127.0.0.1:5500/'));
    });
  };
  if (server.listening) openSite();
  else server.once('listening', openSite);
  site.on('error', error => {
    if (error.code === 'EADDRINUSE') inUse();
    else { console.error('Local preview failed:', error.code || 'LISTEN_ERROR'); server.close(); process.exitCode = 1; }
  });
}
