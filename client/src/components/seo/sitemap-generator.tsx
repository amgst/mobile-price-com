// Builds the XML sitemap. Used by the Netlify function and the Express server.
import { indexablePricePages, pricePagePath, suggestedComparisons } from "../../../../shared/landing-pages.js";

export interface SitemapEntry {
  loc: string;
  lastmod: string;
  changefreq: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority: number;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(value as any);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function latest(dates: (string | null)[]): string | null {
  const valid = dates.filter((d): d is string => !!d).sort();
  return valid.length ? valid[valid.length - 1] : null;
}

// lastmod must reflect when a page's content actually changed. Stamping every
// URL with "now" on each request teaches Google to ignore the field entirely.
export function generateSitemapEntries(mobiles: any[], brands: any[], blogPosts: any[] = []): SitemapEntry[] {
  const baseUrl = 'https://mobile-price.com';
  const entries: SitemapEntry[] = [];
  const add = (path: string, lastmod: string | null, changefreq: SitemapEntry['changefreq'], priority: number) => {
    entries.push({ loc: `${baseUrl}${path}`, lastmod: lastmod || '', changefreq, priority });
  };

  const validMobiles = mobiles.filter((m) => m && /^[a-z0-9-]+$/i.test(String(m.slug || '')) && /^[a-z0-9-]+$/i.test(String(m.brand || '')));
  const validBrands = brands.filter((b) => b && typeof b.slug === 'string' && /^[a-z0-9-]+$/i.test(b.slug));
  const mobileDate = (m: any) => toIso(m.updatedAt) || toIso(m.createdAt);
  const allMobileDates = validMobiles.map(mobileDate);
  const blogDates = blogPosts.map((p) => toIso(p.publishedAt));

  // Home page
  add('/', latest([...allMobileDates, ...blogDates]), 'daily', 1.0);

  // Brand pages: changed whenever one of their phones changed. A brand without
  // phones is an empty page (and noindex), so it isn't listed.
  validBrands.forEach((brand) => {
    const dates = validMobiles
      .filter((m) => String(m.brand).toLowerCase() === String(brand.slug).toLowerCase())
      .map(mobileDate);
    if (!dates.length) return;
    add(`/${brand.slug}`, latest([...dates, toIso(brand.createdAt)]), 'weekly', 0.8);
  });

  // Mobile detail pages
  validMobiles.forEach((mobile) => {
    add(`/${String(mobile.brand).toLowerCase()}/${mobile.slug}`, mobileDate(mobile), 'weekly', 0.9);
  });

  // Blog index + posts
  add('/blog', latest(blogDates), 'daily', 0.7);
  blogPosts
    .filter((post) => post && post.slug)
    .forEach((post) => {
      add(`/blog/${post.slug}`, toIso(post.publishedAt), 'monthly', 0.6);
    });

  // Budget pages ("mobiles under Rs 50,000"), only those with enough phones
  const catalogueDate = latest(allMobileDates);
  indexablePricePages(validMobiles).forEach((def) => {
    add(pricePagePath(def), catalogueDate, 'weekly', 0.8);
  });

  // Phone-vs-phone comparisons: each phone against its closest rivals in price
  suggestedComparisons(validMobiles, 2).forEach((pair) => {
    add(`/compare/${pair.slug}`, latest([mobileDate(pair.a), mobileDate(pair.b)]), 'monthly', 0.6);
  });

  // Static pages worth indexing (search results are noindex, so not listed)
  [
    { path: '/mobiles', priority: 0.7 },
    { path: '/brands', priority: 0.7 },
    { path: '/compare', priority: 0.5 },
    { path: '/guide', priority: 0.5 },
  ].forEach((page) => add(page.path, null, 'monthly', page.priority));

  return entries;
}

export function generateSitemapXML(entries: SitemapEntry[]): string {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map(entry => `  <url>
    <loc>${entry.loc}</loc>${entry.lastmod ? `
    <lastmod>${entry.lastmod}</lastmod>` : ''}
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`).join('\n')}
</urlset>`;
  
  return xml;
}