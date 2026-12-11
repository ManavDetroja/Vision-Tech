import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../api/config.mjs';
import { emailProviderReadiness, sendEmail, EmailProviderError } from '../api/email-provider.mjs';
import { createSmtpCapture } from './helpers/smtp-capture.mjs';

const original = { ...config };
const originalVercelEnv = process.env.VERCEL_ENV;
test.after(() => {
  Object.assign(config, original);
  if (originalVercelEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = originalVercelEnv;
});

function localConfig(capture, overrides = {}) {
  Object.assign(config, {
    emailProvider: 'smtp', emailFrom: 'VisionTech Test <qa@example.invalid>',
    smtpHost: capture.host, smtpPort: capture.port, smtpSecure: false,
    smtpUsername: '', smtpPassword: '', localOtpRecipient: 'otp-test@example.invalid',
    appOrigin: 'http://127.0.0.1:4175', production: false,
    ...overrides
  });
  delete process.env.VERCEL_ENV;
}

function extractText(message) {
  const match = message.match(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/);
  assert.ok(match, 'captured MIME message has a base64 body');
  return Buffer.from(match[1].replace(/\s/g, ''), 'base64').toString('utf8');
}

test('loopback SMTP delivers a synthetic OTP to the exact local test mailbox', async t => {
  const capture = await createSmtpCapture();
  t.after(() => capture.close());
  localConfig(capture);
  assert.deepEqual(emailProviderReadiness({purpose:'otp',recipients:[config.localOtpRecipient]}),
    {ready:true,localOnly:true,reason:null});
  const result = await sendEmail({from:config.emailFrom,to:[config.localOtpRecipient],
    subject:'Verify your VisionTech enquiry',text:'Synthetic OTP 123456.'},
  {purpose:'otp',idempotencyKey:'test-otp-unique-1'});
  assert.equal(result.accepted,true);
  assert.equal(result.provider,'smtp');
  const message = await capture.waitForMessage(0);
  assert.match(message,/To: otp-test@example\.invalid/);
  assert.match(extractText(message),/Synthetic OTP 123456/);
  assert.doesNotMatch(message,/^Bcc:/mi);
});

test('local SMTP refuses non-OTP, non-loopback, production and other recipient use before connecting', async t => {
  const capture = await createSmtpCapture();
  t.after(() => capture.close());
  localConfig(capture);
  const message={from:config.emailFrom,to:['otp-test@example.invalid'],subject:'test',text:'synthetic'};
  await assert.rejects(sendEmail(message,{purpose:'notification',idempotencyKey:'queue-test'}),
    e=>e instanceof EmailProviderError && e.code==='LOCAL_PROVIDER_SCOPE');
  await assert.rejects(sendEmail({...message,to:['other@example.invalid']},{purpose:'otp',idempotencyKey:'wrong-recipient'}),
    e=>e instanceof EmailProviderError && e.code==='LOCAL_PROVIDER_SCOPE');
  config.smtpHost='mail.example.invalid';
  await assert.rejects(sendEmail(message,{purpose:'otp',idempotencyKey:'remote-host'}),
    e=>e instanceof EmailProviderError && e.code==='SECURE_SMTP_CONFIGURATION_REQUIRED');
  config.smtpHost=capture.host;
  config.appOrigin='https://visiontech.example.invalid';
  await assert.rejects(sendEmail(message,{purpose:'otp',idempotencyKey:'hosted-origin'}),
    e=>e instanceof EmailProviderError && e.code==='LOCAL_PROVIDER_SCOPE');
  config.appOrigin='http://127.0.0.1:4175';
  config.production=true;
  await assert.rejects(sendEmail(message,{purpose:'otp',idempotencyKey:'production'}),
    e=>e instanceof EmailProviderError && e.code==='LOCAL_PROVIDER_SCOPE');
  assert.equal(capture.messages.length,0);
});

test('SMTP failure after DATA is marked ambiguous so callers do not automatically duplicate it', async t => {
  const capture = await createSmtpCapture({dropAfterData:true});
  t.after(() => capture.close());
  localConfig(capture);
  await assert.rejects(sendEmail({from:config.emailFrom,to:[config.localOtpRecipient],subject:'test',text:'synthetic'},
    {purpose:'otp',idempotencyKey:'ambiguous-test'}),
  e=>e instanceof EmailProviderError && e.ambiguous===true);
  assert.equal(capture.messages.length,1);
});

test('generic SMTP cannot be used for durable notifications without provider idempotency', async () => {
  Object.assign(config,{emailProvider:'smtp',smtpHost:'smtp.example.invalid',smtpPort:465,smtpSecure:true,
    smtpUsername:'fixture-user',smtpPassword:'fixture-password',production:false,appOrigin:'https://staging.example.invalid'});
  delete process.env.VERCEL_ENV;
  const readiness=emailProviderReadiness({purpose:'notification',recipients:['ops@example.invalid']});
  assert.equal(readiness.ready,false);
  assert.equal(readiness.reason,'QUEUE_PROVIDER_IDEMPOTENCY_REQUIRED');
});

test('provider rejects header injection, empty recipients and malformed idempotency keys', async () => {
  const capture=await createSmtpCapture();
  try {
    localConfig(capture);
    const message={from:config.emailFrom,to:[config.localOtpRecipient],subject:'test',text:'synthetic'};
    await assert.rejects(sendEmail(message,{purpose:'otp',idempotencyKey:'bad\r\nheader'}),
      e=>e instanceof EmailProviderError && e.code==='IDEMPOTENCY_KEY_REQUIRED');
    await assert.rejects(sendEmail({...message,to:[]},{purpose:'otp',idempotencyKey:'empty-recipient'}),
      e=>e instanceof EmailProviderError && e.code==='INVALID_MESSAGE');
    await assert.rejects(sendEmail({...message,subject:'hello\r\nBcc: victim@example.invalid'},
      {purpose:'otp',idempotencyKey:'header-injection'}),
    e=>e instanceof EmailProviderError && e.code==='INVALID_MESSAGE');
    assert.equal(capture.messages.length,0);
  } finally { await capture.close(); }
});
