import { publicCatalogue } from '../../../services/api/public-catalogue.mjs';

export default function productImage(req, res) {
  const path = new URL(req.url, 'http://api.local').pathname;
  return publicCatalogue(req, res, req.query?.id ?? path.split('/').pop());
}
