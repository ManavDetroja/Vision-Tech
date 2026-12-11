export default function unavailable(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = 503;
  res.end(JSON.stringify({ code: 'STAGING_API_UNAVAILABLE', error: 'The private staging API has not been configured for this site.' }));
}
