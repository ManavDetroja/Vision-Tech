# Contact Form and Enquiry Backend

## Current status

Hosted pages send enquiries to same-origin `/api/enquiries`. The local preview at `http://127.0.0.1:5500` sends enquiries to the existing loopback API on port 4175. Start both processes using the [local backend diagnostic and startup guide](LOCAL_BACKEND_DIAGNOSTIC_REPORT.md). Staging API and browser submission with email passed on 2026-11-16, with synthetic cleanup verified. Email is optional in the form/API and its approved staging RPC; no-email HTTP storage was verified after deployment. See [ENQUIRY_API_TEST_REPORT.md](ENQUIRY_API_TEST_REPORT.md) for the exact tested scope. No production deployment occurred.

All public contact information switches in `js/data/contact-config.js` default to `false`; all associated values are blank. Do not enable a switch until the corresponding business detail and its publication are approved.

## Frontend integration interface

The contact form uses `ENQUIRY_API_URL` first. It falls back to `PUBLIC_API_BASE_URL` plus `/api/enquiries` only when the enquiry URL is empty. The frontend sends a JSON `POST` request with:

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

The supplied API returns success only after Supabase confirms the enquiry, notifications, and outbox were saved, with `{ "accepted": true, "enquiryId": "...", "savedAt": "..." }`. Email is attempted after commit; its status is tracked separately. Non-success responses, invalid acknowledgements, timeouts and network errors display failure feedback and leave the entered values in place. Stable idempotency keys prevent a retry from creating a second enquiry.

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
