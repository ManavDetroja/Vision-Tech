export const config = {
  supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '',
  secretKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  appOrigin: process.env.APP_ORIGIN || '',
  rateSecret: process.env.RATE_LIMIT_HASH_SECRET || '',
  resendKey: process.env.RESEND_API_KEY || '',
  notificationRecipients: process.env.NOTIFICATION_APPROVED_RECIPIENTS || '{}',
  emailFrom: process.env.ENQUIRY_FROM_EMAIL || '',
  enquiryNotificationEmail: (process.env.ENQUIRY_NOTIFICATION_EMAIL || '').trim().toLowerCase(),
  adminUrl: process.env.ADMIN_DASHBOARD_URL || '',
  trustedProxy: process.env.TRUST_PROXY === 'true',
  port: Number(process.env.ADMIN_API_PORT || 4175),
  production: process.env.NODE_ENV === 'production',
  staffInvitationTemplateApproved: process.env.STAFF_INVITATION_TEMPLATE_APPROVED === 'true',
  staffInvitationRedirectApproved: process.env.STAFF_INVITATION_REDIRECT_APPROVED === 'true',
  staffInvitationDeliveryApproved: process.env.STAFF_INVITATION_DELIVERY_APPROVED === 'true',
  staffInvitationRedirectUrl: process.env.STAFF_INVITATION_REDIRECT_URL || ''
};

export function invitationReadiness() {
  let redirectUrl = '';
  try {
    const originAllowed = validOrigin(config.appOrigin) && (!config.production || config.appOrigin.startsWith('https://'));
    if (originAllowed) {
      redirectUrl = new URL('/admin/accept-invitation.html', config.appOrigin).href;
    }
  } catch { /* The fail-closed result below leaves invitations disabled. */ }
  const redirectApproved = Boolean(redirectUrl && config.staffInvitationRedirectUrl === redirectUrl);
  const redirectAllowlistApproved = config.staffInvitationRedirectApproved === true;
  const templateApproved = config.staffInvitationTemplateApproved === true;
  const deliveryApproved = config.staffInvitationDeliveryApproved === true;
  return { enabled: Boolean(redirectApproved && redirectAllowlistApproved && templateApproved && deliveryApproved), redirectUrl,
    checks: { redirectApproved, redirectAllowlistApproved, templateApproved, deliveryApproved } };
}

export function missingConfig() {
  const missing = [];
  if (!validOrigin(config.supabaseUrl)) missing.push('SUPABASE_URL');
  if (!config.publishableKey) missing.push('SUPABASE_PUBLISHABLE_KEY');
  if (!config.secretKey) missing.push('SUPABASE_SECRET_KEY');
  if (!validOrigin(config.appOrigin)) missing.push('APP_ORIGIN');
  if (config.rateSecret.length < 32) missing.push('RATE_LIMIT_HASH_SECRET');
  return missing;
}

export function missingPublicConfig() {
  return missingConfig();
}

function validOrigin(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && url.origin === value
      && !url.username && !url.password && (url.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  } catch { return false; }
}
