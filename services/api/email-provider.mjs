import { createHash } from 'node:crypto';
import { connect as connectTls } from 'node:tls';
import { createConnection } from 'node:net';
import { config } from './config.mjs';

export class EmailProviderError extends Error {
  constructor(code, { ambiguous = false } = {}) {
    super('Email delivery failed.');
    this.name = 'EmailProviderError';
    this.code = code;
    this.ambiguous = ambiguous;
  }
}

export function validSender(value) {
  return typeof value === 'string' && !/[\r\n,;]/.test(value) &&
    /^(?:[^<>@]+ <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/.test(value);
}

function mailbox(value) {
  return typeof value === 'string' && /^[^\s@,<>;]+@[^\s@,<>;]+\.[^\s@,<>;]+$/.test(value);
}

function address(value) {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) throw new EmailProviderError('INVALID_MESSAGE');
  const match = value.match(/^(?:\s*([^<>]*)\s*<([^<>]+)>\s*|\s*([^<>]+)\s*)$/);
  const email = match?.[2] || match?.[3];
  if (!mailbox(email)) throw new EmailProviderError('INVALID_MESSAGE');
  return { email, header: match?.[2] ? `${safeHeader(match[1])} <${email}>` : email };
}

function safeHeader(value) {
  if (typeof value !== 'string' || /[\r\n\x00-\x1f\x7f]/.test(value)) {
    throw new EmailProviderError('INVALID_MESSAGE');
  }
  return value.trim();
}

function loopbackHost(host) {
  return ['localhost', '127.0.0.1', '::1'].includes(String(host).toLowerCase());
}

function recipientsFor(message) {
  const to = Array.isArray(message.to) ? message.to : [message.to];
  const bcc = Array.isArray(message.bcc) ? message.bcc : message.bcc ? [message.bcc] : [];
  return [...to, ...bcc].map(value => address(value).email);
}

export function emailProviderReadiness({ purpose = 'general', recipients = [] } = {}) {
  if (!validSender(config.emailFrom)) return { ready: false, localOnly: false, reason: 'SENDER_MISSING' };

  if (config.emailProvider === 'resend') {
    return config.resendKey.trim()
      ? { ready: true, localOnly: false, reason: null }
      : { ready: false, localOnly: false, reason: 'PROVIDER_CONFIGURATION_MISSING' };
  }

  if (config.emailProvider !== 'smtp') {
    return { ready: false, localOnly: false, reason: 'PROVIDER_DISABLED' };
  }

  const host = String(config.smtpHost || '').trim();
  const port = Number(config.smtpPort);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    return { ready: false, localOnly: false, reason: 'PROVIDER_CONFIGURATION_MISSING' };
  }

  const localOnly = loopbackHost(host) && config.smtpSecure === false &&
    !config.smtpUsername && !config.smtpPassword;
  if (localOnly) {
    const exactMailbox = recipients.length === 1 && recipients[0] === config.localOtpRecipient;
    let localRuntime = false;
    try {
      const origin = new URL(config.appOrigin);
      localRuntime = !config.production && !process.env.VERCEL_ENV && origin.protocol === 'http:' &&
        origin.origin === config.appOrigin && loopbackHost(origin.hostname);
    } catch { /* Invalid origins fail closed. */ }
    return purpose === 'otp' && localRuntime && exactMailbox && mailbox(config.localOtpRecipient)
      ? { ready: true, localOnly: true, reason: null }
      : { ready: false, localOnly: true, reason: 'LOCAL_PROVIDER_SCOPE' };
  }

  if (!config.smtpSecure || !config.smtpUsername || !config.smtpPassword) {
    return { ready: false, localOnly: false, reason: 'SECURE_SMTP_CONFIGURATION_REQUIRED' };
  }
  // SMTP has no standard idempotency contract. Durable queue sends therefore
  // require a provider with idempotency support; OTPs can use authenticated TLS SMTP.
  if (purpose === 'notification') {
    return { ready: false, localOnly: false, reason: 'QUEUE_PROVIDER_IDEMPOTENCY_REQUIRED' };
  }
  return { ready: true, localOnly: false, reason: null };
}

function encodeHeader(value) {
  const clean = safeHeader(value);
  return /[^\x20-\x7e]/.test(clean) ? `=?UTF-8?B?${Buffer.from(clean).toString('base64')}?=` : clean;
}

function base64Lines(value) {
  const encoded = Buffer.from(value, 'utf8').toString('base64');
  return encoded.match(/.{1,76}/g)?.join('\r\n') || '';
}

function mimeMessage(message, to, id) {
  const from = address(message.from).header;
  const toHeader = to.map(value => address(value).header).join(', ');
  const subject = encodeHeader(message.subject || '');
  const text = typeof message.text === 'string' ? message.text : '';
  const html = typeof message.html === 'string' ? message.html : '';
  if (!text && !html) throw new EmailProviderError('INVALID_MESSAGE');
  const headers = [
    `From: ${from}`,
    `To: ${toHeader}`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${id}`,
    'MIME-Version: 1.0'
  ];
  if (text && html) {
    const boundary = 'vt-' + createHash('sha256').update(id).digest('hex').slice(0, 32);
    return headers.concat(`Content-Type: multipart/alternative; boundary="${boundary}"`, '',
      `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
      base64Lines(text), `--${boundary}`, 'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64', '', base64Lines(html), `--${boundary}--`, '').join('\r\n');
  }
  const content = html || text;
  const type = html ? 'text/html' : 'text/plain';
  return headers.concat(`Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '',
    base64Lines(content), '').join('\r\n');
}

class SmtpSession {
  #socket;
  #buffer = '';
  #lines = [];
  #waiters = [];
  #closed;

  constructor(socket) {
    this.#socket = socket;
    this.#closed = new Promise((_, reject) => {
      socket.once('error', () => reject(new EmailProviderError('SMTP_CONNECTION_FAILED')));
      socket.once('close', () => reject(new EmailProviderError('SMTP_CONNECTION_CLOSED')));
      socket.once('timeout', () => reject(new EmailProviderError('SMTP_TIMEOUT')));
    });
    // The promise is raced by active reads/writes, but can also reject after a
    // successful transaction when the socket is deliberately destroyed.
    this.#closed.catch(() => {});
    socket.on('data', chunk => {
      this.#buffer += chunk.toString('utf8');
      let end;
      while ((end = this.#buffer.indexOf('\n')) !== -1) {
        const line = this.#buffer.slice(0, end).replace(/\r$/, '');
        this.#buffer = this.#buffer.slice(end + 1);
        const waiter = this.#waiters.shift();
        if (waiter) waiter(line);
        else this.#lines.push(line);
      }
    });
  }

  async #line() {
    if (this.#lines.length) return this.#lines.shift();
    return Promise.race([new Promise(resolve => this.#waiters.push(resolve)), this.#closed]);
  }

  async response() {
    const lines = [];
    let code;
    while (true) {
      const line = await this.#line();
      const match = line.match(/^(\d{3})([ -])/);
      if (!match) throw new EmailProviderError('SMTP_PROTOCOL_ERROR');
      code ??= Number(match[1]);
      if (Number(match[1]) !== code) throw new EmailProviderError('SMTP_PROTOCOL_ERROR');
      lines.push(line);
      if (match[2] === ' ') return { code, lines };
    }
  }

  async write(data) {
    await Promise.race([new Promise((resolve, reject) => {
      this.#socket.write(data, error => error ? reject(new EmailProviderError('SMTP_CONNECTION_FAILED')) : resolve());
    }), this.#closed]);
  }

  async command(command, expected) {
    await this.write(command + '\r\n');
    const result = await this.response();
    if (!expected.includes(result.code)) throw new EmailProviderError('SMTP_REJECTED');
    return result;
  }

  destroy() { this.#socket.destroy(); }
}

function openSmtpSocket() {
  return new Promise((resolve, reject) => {
    const options = { host: config.smtpHost, port: Number(config.smtpPort) };
    const socket = config.smtpSecure ? connectTls({ ...options, servername: config.smtpHost }) : createConnection(options);
    const event = config.smtpSecure ? 'secureConnect' : 'connect';
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new EmailProviderError('SMTP_TIMEOUT'));
    }, 12000);
    socket.setTimeout(12000);
    socket.once(event, () => { clearTimeout(timeout); resolve(socket); });
    socket.once('error', () => { clearTimeout(timeout); reject(new EmailProviderError('SMTP_CONNECTION_FAILED')); });
  });
}

function smtpMessageId(idempotencyKey) {
  const digest = createHash('sha256').update(idempotencyKey).digest('hex');
  return `<${digest}@visiontech.local>`;
}

async function sendSmtp(message, idempotencyKey) {
  const from = address(message.from).email;
  const to = Array.isArray(message.to) ? message.to : [message.to];
  const bcc = Array.isArray(message.bcc) ? message.bcc : message.bcc ? [message.bcc] : [];
  const allRecipients = [...to, ...bcc].map(value => address(value).email);
  const messageId = smtpMessageId(idempotencyKey);
  const body = mimeMessage(message, to, messageId).replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
  const socket = await openSmtpSocket();
  const session = new SmtpSession(socket);
  let dataSubmitted = false;
  try {
    if ((await session.response()).code !== 220) throw new EmailProviderError('SMTP_REJECTED');
    await session.command('EHLO visiontech.local', [250]);
    if (config.smtpUsername || config.smtpPassword) {
      const credentials = Buffer.from(`\0${config.smtpUsername}\0${config.smtpPassword}`).toString('base64');
      await session.command('AUTH PLAIN ' + credentials, [235]);
    }
    await session.command(`MAIL FROM:<${from}>`, [250]);
    for (const recipient of allRecipients) await session.command(`RCPT TO:<${recipient}>`, [250, 251]);
    await session.command('DATA', [354]);
    dataSubmitted = true;
    await session.write(body + '\r\n.\r\n');
    const accepted = await session.response();
    dataSubmitted = false;
    if (accepted.code !== 250) throw new EmailProviderError('SMTP_REJECTED');
    return { accepted: true, provider: 'smtp', id: messageId };
  } catch (error) {
    if (dataSubmitted && error instanceof EmailProviderError) error.ambiguous = true;
    if (error instanceof EmailProviderError) throw error;
    throw new EmailProviderError('SMTP_DELIVERY_FAILED', { ambiguous: dataSubmitted });
  } finally {
    session.destroy();
  }
}

async function sendResend(message, idempotencyKey) {
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { Authorization: 'Bearer ' + config.resendKey, 'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(message)
    });
  } catch {
    throw new EmailProviderError('PROVIDER_CONNECTION_FAILED', { ambiguous: true });
  }
  const result = response.ok ? await response.json().catch(() => null) : null;
  if (!response.ok || typeof result?.id !== 'string' || !result.id.trim()) {
    throw new EmailProviderError('PROVIDER_REJECTED');
  }
  return { accepted: true, provider: 'resend', id: result.id };
}

export async function sendEmail(message, { idempotencyKey, purpose = 'general' } = {}) {
  if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{1,200}$/.test(idempotencyKey)) {
    throw new EmailProviderError('IDEMPOTENCY_KEY_REQUIRED');
  }
  if (!Array.isArray(message?.to) && typeof message?.to !== 'string') {
    throw new EmailProviderError('INVALID_MESSAGE');
  }
  const recipients = recipientsFor(message);
  if (recipients.length < 1 || recipients.length > 50) throw new EmailProviderError('INVALID_MESSAGE');
  const readiness = emailProviderReadiness({ purpose, recipients });
  if (!readiness.ready) throw new EmailProviderError(readiness.reason);
  if (config.emailProvider === 'resend') return sendResend(message, idempotencyKey);
  return sendSmtp(message, idempotencyKey);
}
