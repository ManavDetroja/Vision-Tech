import { sb } from './supabase.mjs';
import { HttpError } from './http.mjs';

export async function saveEnquiry(payload, key, rateHash, proof) {
  const result = await sb('/rest/v1/rpc/verify_enquiry_challenge', { method: 'POST', service: true,
    body: { p_payload: payload, p_idempotency_key: key, p_rate_hash: rateHash, p_proof: proof } });
  if (result?.verified === false) throw new HttpError(422, 'CODE_INVALID', 'The code is invalid or expired. Request another code if needed.');
  if (result?.accepted !== true || typeof result.enquiryCode !== 'string' || !result.enquiryCode
      || !Number.isFinite(Date.parse(result.createdAt))) {
    throw new HttpError(502, 'DATABASE_UNAVAILABLE', 'The database did not confirm that the enquiry was saved.');
  }
  return result;
}
