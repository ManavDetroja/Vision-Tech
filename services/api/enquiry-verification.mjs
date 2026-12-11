import { createHmac, randomInt } from 'node:crypto';
import { config } from './config.mjs';
import { sb } from './supabase.mjs';
import { HttpError } from './http.mjs';
import { emailProviderReadiness, sendEmail, validSender } from './email-provider.mjs';

export { validSender };

export function missingOtpConfig() {
  const missing = [];
  if (!validSender(config.emailFrom)) missing.push('ENQUIRY_FROM_EMAIL');
  // The API accepts plain HTTP origins only on loopback. Local delivery is opt-in.
  if (config.appOrigin.startsWith('http://') &&
      (!validSender(config.localOtpRecipient) || config.localOtpRecipient.includes('<'))) {
    missing.push('LOCAL_OTP_TEST_RECIPIENT');
  }
  const readiness = emailProviderReadiness({ purpose: 'otp', recipients: [config.localOtpRecipient] });
  if (!readiness.ready) {
    if (config.emailProvider === 'resend') {
      if (!config.resendKey.trim()) missing.push('RESEND_API_KEY');
    } else if (config.emailProvider === 'smtp') {
      const host = String(config.smtpHost || '').trim().toLowerCase();
      const localHost = ['localhost','127.0.0.1','::1'].includes(host);
      if (!host) missing.push('SMTP_HOST');
      if (!Number.isInteger(config.smtpPort) || config.smtpPort < 1 || config.smtpPort > 65535) missing.push('SMTP_PORT');
      if (localHost) {
        if (config.smtpSecure || config.smtpUsername || config.smtpPassword || !readiness.localOnly) {
          missing.push('LOCAL_SMTP_SCOPE');
        }
      } else {
        if (!config.smtpSecure) missing.push('SMTP_SECURE');
        if (!config.smtpUsername) missing.push('SMTP_USERNAME');
        if (!config.smtpPassword) missing.push('SMTP_PASSWORD');
      }
    } else {
      missing.push('EMAIL_PROVIDER');
    }
  }
  return missing;
}

function tag(purpose, ...parts) {
  return createHmac('sha256', config.rateSecret).update(JSON.stringify([purpose, ...parts])).digest('hex');
}

// validateEnquiry constructs these normalized fields in a fixed order.
export const enquiryProof = (payload, key, code) => tag('enquiry-otp-v1', key, payload, code);

export async function issueCode(payload, key, rateHash) {
  const readiness = emailProviderReadiness({ purpose: 'otp', recipients: [payload.email] });
  if (missingOtpConfig().length || !readiness.ready) {
    throw new HttpError(503, 'EMAIL_UNAVAILABLE', 'Email verification is unavailable. Please try again later.');
  }
  if (config.appOrigin.startsWith('http://') && payload.email !== config.localOtpRecipient) {
    throw new HttpError(403, 'TEST_RECIPIENT_REQUIRED', 'Use the approved test mailbox for local verification.');
  }
  const code = randomInt(1000000).toString().padStart(6, '0');
  const proof = enquiryProof(payload, key, code);
  const issued = await sb('/rest/v1/rpc/issue_enquiry_challenge', {
    service: true, method: 'POST', body: { p_id: key, p_email_tag: tag('otp-email', payload.email),
      p_ip_tag: tag('otp-ip', rateHash), p_proof: proof }
  });
  if (issued === 'limited') throw new HttpError(429, 'RATE_LIMITED', 'Please wait before requesting another code.');
  if (issued !== 'issued') throw new HttpError(409, 'CHALLENGE_UNAVAILABLE', 'Refresh the form before requesting a new code.');
  try {
    await sendEmail({ from: config.emailFrom, to: [payload.email], subject: 'Verify your VisionTech enquiry',
      text: 'Your enquiry verification code is ' + code + '. It expires in 10 minutes. If you did not request it, you can ignore this email.' },
    { purpose: 'otp', idempotencyKey: 'vt-code-' + tag('otp-delivery', key, proof) });
  } catch { /* Provider details and the code must never enter logs or public responses. */
    throw new HttpError(503, 'EMAIL_UNAVAILABLE', 'Code delivery could not be confirmed. Retry after one minute.');
  }
  return { verificationRequired: true, expiresIn: 600, resendAfter: 60 };
}
