import type { MetadataRoute } from 'next';
import { urlAbsoluta } from '@/lib/formato';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/inicio/'] },
    sitemap: [urlAbsoluta('/sitemap.xml'), urlAbsoluta('/sitemap-noticias.xml')],
  };
}
