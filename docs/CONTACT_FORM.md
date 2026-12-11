# Contact Form and Enquiry Backend

## Current status

The reviewed branch requires email verification. Start the frontend and staging-guarded API from the repository with `node --env-file=.env scripts/start-local-enquiry-api.mjs --site`. Open `http://127.0.0.1:5500/contact.html`. Private staging previews use same-origin API routes. The GitHub Pages frontend supports local form validation only. The November staging report covers the earlier optional-email contract. [Current verification and rollout dependencies](../reports/MASTER_COMPLETION_AND_VERIFICATION_REPORT.md)

All public contact information switches in `js/data/contact-config.js` default to `false`; all associated values are blank. Do not enable a switch until the corresponding business detail and its publication are approved.

## Frontend integration interface

The browser sends the validated fields below to `POST /api/enquiries/code` with a random UUID in `Idempotency-Key`. HTTP 202 acknowledges provider acceptance of the verification message. The visitor submits the same payload, the same key and a six-digit `code` to `POST /api/enquiries`. Changing enquiry fields requires a fresh challenge.

```json
{
  "name": "Customer name",
  "email": "customer@example.com",
  "phone": "+1 555 010 0200",
  "enquiryType": "product",
  "productModel": "Optional model number",
  "serviceRequirement": "Optional requirement summary",
  "message": "Customer message of at least 20 characters",
  "consent": true,
  "website": ""
}
```

The API returns `{ "accepted": true, "enquiryId": "...", "savedAt": "..." }` after PostgreSQL confirms storage. Staff email delivery runs separately. A code expires after ten minutes or five incorrect attempts. Resends require a one-minute interval. The API keeps the customer's form entries after a service failure. The same verified request can retrieve the original receipt during the verification window.

## Backend requirements

The endpoint must independently validate and normalize every field, enforce the same size limits, reject malformed email/phone/type values, require consent, and safely handle the honeypot field. Never trust browser validation. Escape data at any later display, prevent header injection, and avoid logging message bodies or contact details unnecessarily.

Use HTTPS. Keep mail-provider keys, database credentials and other secrets in the server's environment, never in HTML or JavaScript. Restrict CORS to the deployed site origin, use request-size limits, rate limiting and server-side spam controls, and return generic errors that do not disclose internal configuration. Provide monitoring that does not expose enquiry content.

## Deployment and configuration

1. Deploy Supabase and the Node API following `docs/DEPLOYMENT.md`.
2. Configure the server-only environment variables and email delivery/recipient configuration.
3. Test with synthetic data in staging, including failed email delivery and duplicate retries.
4. Set the public API URL in `js/data/contact-config.js`, then test from the deployed origin.
5. Publish contact details only after the business approves the exact value for display.

VS Code Live Server can run the frontend locally, but it is not an enquiry backend. No production deployment or real email delivery test was performed. Staging credentials remain exclusively in the ignored server environment.

## Privacy and data lifecycle

- The page collects only name, email, phone, enquiry type, optional model, service requirement, message and explicit consent.
- Query parameters may prefill only a catalogue model that matches a current record; service prefill uses a fixed allowlist. Do not put customer information in a URL.
- Without an endpoint, form values remain in page memory until navigation/close and are neither transmitted nor persisted by the site.
- With an endpoint, values are transmitted only after validation and consent. Server/provider handling and retention then apply; the operator must approve a privacy notice, retention period, deletion process, access controls and a response workflow before enabling production submission.
- Do not solicit passwords, payment data, identity documents or other sensitive personal information through this form.
