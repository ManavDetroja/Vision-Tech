import { publicCatalogue } from '../../services/api/public-catalogue.mjs';

export default function products(req, res) {
  return publicCatalogue(req, res);
}
