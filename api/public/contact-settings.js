import { publicSiteContent } from '../../services/api/public-site-content.mjs';

export default function publishedContent(req, res) {
  return publicSiteContent(req, res, 'contact-settings');
}
