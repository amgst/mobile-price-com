import fs from "fs";
import path from "path";
import type { Express, Request, Response } from "express";
import { storage } from "./storage.js";
import {
  brandDisplayName,
  buildBrandSummary,
  buildPhoneFaqs,
  buildPhoneOverview,
  faqJsonLd,
  findPriceRivals,
  formatPkr,
  fullPhoneName,
  getPricePkr,
  isEstimatedPrice,
  phonePath,
  stripHtml,
} from "../shared/phone-content.js";
import {
  type ComparisonContent,
  type PricePageContent,
  PRICE_PAGES,
  buildComparison,
  buildPricePage,
  comparisonPath,
  comparisonsForPhone,
  findPricePage,
  indexablePricePages,
  parseComparisonSlug,
  pricePageForPhone,
  pricePagePath,
  suggestedComparisons,
} from "../shared/landing-pages.js";

function getBaseUrl(): string {
  return process.env.VITE_SITE_URL || "https://mobile-price.com";
}

function escapeHtml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeJsonForScriptTag(json: string): string {
  // Prevent premature </script> termination when embedding JSON-LD.
  return json.replace(/</g, "\\u003c");
}

// Kept under ~60 chars where the mobile/brand name allows it, since Ahrefs
// (and Google's SERP truncation) flags longer titles as "Title too long".
function generateMobileTitle(mobile: any): string {
  const price = getPricePkr(mobile);
  const priceSuffix = price ? ` - ${formatPkr(price)}` : "";
  return `${fullPhoneName(mobile)} Price in Pakistan${priceSuffix}`;
}

// Kept under ~155 chars for the same reason ("Meta description too long").
function generateMobileDescription(mobile: any): string {
  const specs: string[] = [];
  const shortSpecs = mobile.shortSpecs || {};

  if (shortSpecs.ram) specs.push(`${shortSpecs.ram} RAM`);
  if (shortSpecs.storage) specs.push(`${shortSpecs.storage} storage`);
  if (shortSpecs.camera) {
    const mpMatch = String(shortSpecs.camera).match(/(\d+)\s*MP/i);
    if (mpMatch) specs.push(`${mpMatch[1]}MP camera`);
  }
  if (shortSpecs.battery) specs.push(`${shortSpecs.battery} battery`);

  const price = getPricePkr(mobile);
  const priceText = price ? `${formatPkr(price)}` : "price to be confirmed";
  const specsText = specs.length > 0 ? ` ${specs.slice(0, 3).join(", ")}.` : "";

  return `${fullPhoneName(mobile)} price in Pakistan: ${priceText}.${specsText} Full specs, FAQs and similar phones.`;
}

function generateBrandTitle(brand: any, mobileCount: number): string {
  const count = mobileCount > 0 ? `${mobileCount} ` : "";
  return `${brand.name} Mobile Prices in Pakistan - ${count}Models`;
}

function generateBrandDescription(brand: any, mobiles: any[]): string {
  const summary = buildBrandSummary(brand.name, mobiles);
  const range =
    summary.minPrice && summary.maxPrice && summary.minPrice !== summary.maxPrice
      ? ` from ${formatPkr(summary.minPrice)} to ${formatPkr(summary.maxPrice)}`
      : "";
  return `Latest ${brand.name} mobile prices in Pakistan${range}. Compare ${mobiles.length} models by price and specifications.`;
}

function generateProductSchema(mobile: any, baseUrl: string) {
  const price = getPricePkr(mobile);
  const schema: any = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: fullPhoneName(mobile),
    description: generateMobileDescription(mobile),
    image:
      mobile.carouselImages && mobile.carouselImages.length > 0
        ? mobile.carouselImages
        : [mobile.imageUrl || `${baseUrl}/images/og-default-mobile.jpg`],
    brand: {
      "@type": "Brand",
      name: brandDisplayName(mobile.brand),
    },
  };
  // Only publish an Offer when we have a real price. Estimated prices are
  // not offers anyone can buy at, so they stay out of the structured data.
  if (price && !isEstimatedPrice(mobile)) {
    schema.offers = {
      "@type": "Offer",
      price: String(price),
      priceCurrency: "PKR",
      url: `${baseUrl}${phonePath(mobile)}`,
    };
  }
  return schema;
}

function generateBreadcrumbSchema(
  breadcrumbs: { label: string; href: string }[],
  baseUrl: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.label,
      item: `${baseUrl}${crumb.href}`,
    })),
  };
}

function generateBlogPostingSchema(post: any, baseUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.metaDescription,
    image: [post.coverImage],
    datePublished: post.publishedAt
      ? new Date(post.publishedAt).toISOString()
      : new Date().toISOString(),
    author: { "@type": "Organization", name: "Mobile Price" },
    publisher: {
      "@type": "Organization",
      name: "Mobile Price",
      url: baseUrl,
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": `${baseUrl}/blog/${post.slug}` },
  };
}

function generateCollectionPageSchema(brand: any, mobiles: any[], baseUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${brand.name} Mobile Phones in Pakistan`,
    description: `${brand.name} mobile phones with prices and specifications in Pakistan.`,
    url: `${baseUrl}/${brand.slug}`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: mobiles.length,
      itemListElement: mobiles.slice(0, 20).map((mobile, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: `${baseUrl}/${brand.slug}/${mobile.slug}`,
        name: fullPhoneName(mobile),
      })),
    },
  };
}

export interface HeadTags {
  title: string;
  description: string;
  canonical: string;
  ogImage: string;
  // Open Graph type; defaults to "website".
  ogType?: string;
  jsonLd: object[];
  // Real, crawlable markup (h1, text, specs, internal links) injected into
  // #root so bots/clients that don't run the client bundle's JS still see
  // the page's content instead of the bare loading shell — see
  // injectSeoTags. React's createRoot().render() (not hydrateRoot) simply
  // overwrites this once the SPA mounts, so there's no hydration mismatch.
  bodyHtml: string;
  // HTTP status for the page. Unknown addresses must return 404 rather than
  // a 200 copy of the homepage ("soft 404"), which wastes crawl budget and
  // makes the whole site look thin.
  status?: number;
  noindex?: boolean;
}

// Static primary nav + footer links, shared by every page so nothing is left
// as a total orphan even when no route-specific data is available.
function renderBaseLinks(): string {
  const nav = [
    { label: "Brands", href: "/brands" },
    { label: "All Mobiles", href: "/mobiles" },
    { label: "Compare", href: "/compare" },
    { label: "Blog", href: "/blog" },
    { label: "Used Phones", href: "/used-phones" },
    { label: "Sell Phone", href: "/sell" },
  ];
  const brands = [
    { name: "Samsung", slug: "samsung" },
    { name: "Apple", slug: "apple" },
    { name: "Xiaomi", slug: "xiaomi" },
    { name: "Oppo", slug: "oppo" },
    { name: "Vivo", slug: "vivo" },
  ];
  const budgets = PRICE_PAGES.filter((p) => [50000, 100000, 200000].includes(p.max ?? 0) || p.slug === "mobiles-above-200000").map((p) => ({
    label: `Mobiles ${p.label}`,
    href: pricePagePath(p),
  }));
  const footer = [
    { label: "Buying Guide", href: "/guide" },
    { label: "Contact Us", href: "/contact" },
    { label: "Privacy Policy", href: "/privacy" },
    { label: "Terms of Service", href: "/terms" },
    { label: "Sitemap", href: "/sitemap" },
  ];

  const link = (href: string, label: string) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;

  return (
    `<nav aria-label="Primary">${nav.map((i) => link(i.href, i.label)).join(" ")}</nav>` +
    `<nav aria-label="Brands">${brands.map((b) => link(`/${b.slug}`, b.name)).join(" ")}</nav>` +
    `<nav aria-label="Budget">${budgets.map((i) => link(i.href, i.label)).join(" ")}</nav>` +
    `<nav aria-label="Footer">${footer.map((i) => link(i.href, i.label)).join(" ")}</nav>`
  );
}

// Abstracts the data lookups resolveHeadTags needs so it can run against
// either the Express `storage` singleton or a standalone DB connection
// (e.g. a Netlify function, which can't share Express's connection lifecycle).
export interface HeadTagsDataSource {
  getMobileBySlug(brandSlug: string, mobileSlug: string): Promise<any>;
  getBrandBySlug(brandSlug: string): Promise<any>;
  getMobilesByBrand(brandSlug: string): Promise<any[]>;
  getBlogPostBySlug(slug: string): Promise<any>;
  // Used phones currently for sale (approved listings only).
  getApprovedUsedListings(): Promise<any[]>;
  // Optional so older callers keep working; without it phone pages simply
  // skip the "similar price" sections.
  getAllMobiles?(): Promise<any[]>;
}

// Pages that exist in the client router (App.tsx) without a DB lookup. Each
// gets its own title, description and canonical so they stop declaring
// themselves duplicates of the homepage.
const STATIC_PAGES: Record<string, { title: string; description: string; h1: string; noindex?: boolean }> = {
  mobiles: {
    title: "All Mobile Phones Prices in Pakistan | Mobile Price",
    description: "Browse every mobile phone we list with its latest price in Pakistan and key specifications.",
    h1: "All Mobile Phones Prices in Pakistan",
  },
  brands: {
    title: "Mobile Phone Brands in Pakistan | Mobile Price",
    description: "Browse mobile phone brands available in Pakistan and see each brand's models and prices.",
    h1: "Mobile Phone Brands",
  },
  compare: {
    title: "Compare Mobile Phones Side by Side | Mobile Price",
    description: "Compare mobile phones side by side by price, camera, battery, display and performance.",
    h1: "Compare Mobile Phones",
  },
  guide: {
    title: "Mobile Phone Buying Guide for Pakistan | Mobile Price",
    description: "What to check before buying a mobile phone in Pakistan: budget, PTA approval, battery, camera and more.",
    h1: "Mobile Phone Buying Guide",
  },
  "used-phones": {
    title: "Used Mobile Phones for Sale in Pakistan | Mobile Price",
    description: "Browse used mobile phones listed for sale by people across Pakistan.",
    h1: "Used Mobile Phones for Sale",
  },
  sell: {
    title: "Sell Your Used Phone | Mobile Price",
    description: "List your used mobile phone for sale on Mobile Price.",
    h1: "Sell Your Phone",
  },
  contact: {
    title: "Contact Us | Mobile Price",
    description: "Get in touch with the Mobile Price team.",
    h1: "Contact Us",
  },
  privacy: {
    title: "Privacy Policy | Mobile Price",
    description: "How Mobile Price collects and uses information.",
    h1: "Privacy Policy",
  },
  terms: {
    title: "Terms of Service | Mobile Price",
    description: "The terms for using Mobile Price.",
    h1: "Terms of Service",
  },
  sitemap: {
    title: "Sitemap | Mobile Price",
    description: "Every brand and phone page on Mobile Price.",
    h1: "Sitemap",
  },
  // Search results and the reviews hub have no unique content of their own,
  // and admin/export are private tools: keep them out of the index.
  search: { title: "Search Mobile Phones | Mobile Price", description: "Search mobile phones by name or brand.", h1: "Search", noindex: true },
  reviews: { title: "Mobile Phone Reviews | Mobile Price", description: "Mobile phone reviews.", h1: "Reviews", noindex: true },
  admin: { title: "Admin | Mobile Price", description: "Admin", h1: "Admin", noindex: true },
  export: { title: "Export | Mobile Price", description: "Export", h1: "Export", noindex: true },
};

// Sub-paths that the client router also serves under a static top-level page.
const STATIC_SUBPATHS: Record<string, (rest: string[]) => boolean> = {
  admin: (rest) => rest.length === 1 && ["import", "blog", "login"].includes(rest[0]),
};

function notFoundTags(baseUrl: string, reqPath: string): HeadTags {
  return {
    title: "Page Not Found | Mobile Price",
    description: "The page you are looking for does not exist.",
    canonical: `${baseUrl}${reqPath}`,
    ogImage: `${baseUrl}/images/og-default.jpg`,
    jsonLd: [],
    bodyHtml: `<h1>Page not found</h1><p>The page you are looking for does not exist. Try the <a href="/brands">brands list</a> or <a href="/mobiles">all mobiles</a>.</p>`,
    status: 404,
    noindex: true,
  };
}

function renderSpecsTable(mobile: any): string {
  const groups: any[] = Array.isArray(mobile.specifications) ? mobile.specifications : [];
  const rows = groups
    .map((group) => {
      const specs = (group.specs || []).filter((s: any) => s && s.feature && s.value);
      if (!specs.length) return "";
      return (
        `<h3>${escapeHtml(group.category)}</h3><table><tbody>` +
        specs
          .map(
            (s: any) =>
              `<tr><th scope="row">${escapeHtml(s.feature)}</th><td>${escapeHtml(stripHtml(s.value))}</td></tr>`,
          )
          .join("") +
        `</tbody></table>`
      );
    })
    .join("");
  if (!rows) return "";
  return `<h2>${escapeHtml(fullPhoneName(mobile))} specifications</h2>${rows}`;
}

function renderFaqHtml(faqs: { question: string; answer: string }[], name: string): string {
  if (!faqs.length) return "";
  return (
    `<h2>${escapeHtml(name)} FAQs</h2>` +
    faqs.map((f) => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`).join("")
  );
}

function phoneListItem(m: any): string {
  const price = getPricePkr(m);
  return `<li><a href="${escapeHtml(phonePath(m))}">${escapeHtml(fullPhoneName(m))}</a>${
    price ? ` - ${escapeHtml(formatPkr(price))}` : ""
  }</li>`;
}

function compareTable(c: ComparisonContent): string {
  const head = `<tr><th scope="col">Spec</th><th scope="col">${escapeHtml(fullPhoneName(c.a))}</th><th scope="col">${escapeHtml(fullPhoneName(c.b))}</th></tr>`;
  const row = (r: { label: string; a: string; b: string }) =>
    `<tr><th scope="row">${escapeHtml(r.label)}</th><td>${escapeHtml(r.a)}</td><td>${escapeHtml(r.b)}</td></tr>`;
  let html = c.keyRows.length ? `<h2>Key specs side by side</h2><table><thead>${head}</thead><tbody>${c.keyRows.map(row).join("")}</tbody></table>` : "";
  if (c.specGroups.length) {
    html +=
      `<h2>Full specifications</h2>` +
      c.specGroups
        .map((g) => `<h3>${escapeHtml(g.category)}</h3><table><thead>${head}</thead><tbody>${g.rows.map(row).join("")}</tbody></table>`)
        .join("");
  }
  return html;
}

function comparisonLinks(phone: any, others: any[]): string {
  return others
    .map((o) => `<li><a href="${escapeHtml(comparisonPath(phone, o))}">${escapeHtml(fullPhoneName(phone))} vs ${escapeHtml(fullPhoneName(o))}</a></li>`)
    .join("");
}

function renderComparisonTags(c: ComparisonContent, baseUrl: string): HeadTags {
  const nameA = fullPhoneName(c.a);
  const nameB = fullPhoneName(c.b);
  const jsonLd: object[] = [
    generateBreadcrumbSchema(
      [
        { label: "Home", href: "/" },
        { label: "Compare", href: "/compare" },
        { label: `${nameA} vs ${nameB}`, href: c.path },
      ],
      baseUrl,
    ),
  ];
  const faqSchema = faqJsonLd(c.faqs);
  if (faqSchema) jsonLd.push(faqSchema);
  const more = comparisonLinks(c.a, c.moreForA) + comparisonLinks(c.b, c.moreForB);
  return {
    title: `${c.title} | Mobile Price`,
    description: c.description,
    canonical: `${baseUrl}${c.path}`,
    noindex: !c.indexable,
    ogImage: (c.a as any).imageUrl || `${baseUrl}/images/og-default-mobile.jpg`,
    jsonLd,
    bodyHtml:
      `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/compare">Compare</a></nav>` +
      `<h1>${escapeHtml(c.h1)}</h1>` +
      c.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
      (c.differences.length
        ? `<h2>Main differences</h2><ul>${c.differences.map((d) => `<li>${escapeHtml(d)}</li>`).join("")}</ul>`
        : "") +
      compareTable(c) +
      renderFaqHtml(c.faqs, `${nameA} vs ${nameB}`) +
      `<h2>See each phone</h2><ul>${phoneListItem(c.a)}${phoneListItem(c.b)}</ul>` +
      (more ? `<h2>More comparisons</h2><ul>${more}</ul>` : ""),
  };
}

function renderPricePageTags(page: PricePageContent, baseUrl: string): HeadTags {
  const path = pricePagePath(page.def);
  const jsonLd: object[] = [
    generateBreadcrumbSchema(
      [
        { label: "Home", href: "/" },
        { label: page.h1, href: path },
      ],
      baseUrl,
    ),
  ];
  if (page.phones.length) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: page.h1,
      numberOfItems: page.phones.length,
      itemListElement: page.phones.slice(0, 50).map((m, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${baseUrl}${phonePath(m)}`,
        name: fullPhoneName(m),
      })),
    });
  }
  const faqSchema = faqJsonLd(page.faqs);
  if (faqSchema) jsonLd.push(faqSchema);
  return {
    title: `${page.title} | Mobile Price`,
    description: page.description,
    canonical: `${baseUrl}${path}`,
    ogImage: `${baseUrl}/images/og-default.jpg`,
    jsonLd,
    noindex: !page.indexable,
    bodyHtml:
      `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/mobiles">Mobiles</a></nav>` +
      `<h1>${escapeHtml(page.h1)}</h1>` +
      page.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
      (page.picks.length
        ? `<h2>Quick picks</h2><ul>${page.picks
            .map(
              (p) =>
                `<li>${escapeHtml(p.label)}: <a href="${escapeHtml(phonePath(p.phone))}">${escapeHtml(fullPhoneName(p.phone))}</a> (${escapeHtml(p.detail)})</li>`,
            )
            .join("")}</ul>`
        : "") +
      (page.phones.length
        ? `<h2>All phones ${escapeHtml(page.def.label)}</h2><ol>${page.phones.slice(0, 100).map(phoneListItem).join("")}</ol>`
        : `<p>We don't list any phones in this budget yet.</p>`) +
      renderFaqHtml(page.faqs, page.h1) +
      `<h2>Other budgets</h2><ul>${page.related
        .map((d) => `<li><a href="${escapeHtml(pricePagePath(d))}">Mobiles ${escapeHtml(d.label)}</a></li>`)
        .join("")}</ul>`,
  };
}

// For pages that are nothing without the phone list. A failed read must throw
// (and become a 503): with an empty list every comparison would answer 404 and
// every budget page would say "no phones", telling Google to drop real pages.
async function loadCatalogue(dataSource: HeadTagsDataSource): Promise<any[]> {
  if (!dataSource.getAllMobiles) return [];
  const rows = await dataSource.getAllMobiles();
  // A row saved without a slug, brand or name has no page to link to.
  return rows.filter((m: any) => m && m.slug && m.brand && m.name);
}

// For pages that still make sense without the phone list.
async function loadCatalogueIfAvailable(dataSource: HeadTagsDataSource): Promise<any[]> {
  try {
    return await loadCatalogue(dataSource);
  } catch {
    return [];
  }
}

function listingName(listing: any): string {
  return `${listing.brand} ${listing.model}`;
}

function renderListingTags(listing: any, baseUrl: string): HeadTags {
  const name = listingName(listing);
  const place = listing.city ? ` in ${listing.city}` : "";
  return {
    title: `Used ${name} for Sale${place} | Mobile Price`,
    description: `Used ${name} in ${String(listing.condition).toLowerCase()} condition for sale at ${listing.price}${place}.`,
    canonical: `${baseUrl}/used-phones/${listing.id}`,
    ogImage: String(listing.images?.[0] || "").startsWith("http") ? listing.images[0] : `${baseUrl}/images/og-default-mobile.jpg`,
    jsonLd: [],
    bodyHtml:
      `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/used-phones">Used Phones</a></nav>` +
      `<h1>Used ${escapeHtml(name)} for sale</h1>` +
      `<p>Price: ${escapeHtml(listing.price)}. Condition: ${escapeHtml(listing.condition)}.${
        listing.city ? ` City: ${escapeHtml(listing.city)}.` : ""
      }</p>` +
      (listing.description ? `<p>${escapeHtml(listing.description)}</p>` : ""),
  };
}

function brandLinks(catalogue: any[]): string {
  const counts = new Map<string, number>();
  for (const m of catalogue) counts.set(m.brand, (counts.get(m.brand) || 0) + 1);
  return Array.from(counts.keys())
    .sort()
    .map((b) => `<li><a href="/${escapeHtml(b)}">${escapeHtml(brandDisplayName(b))} mobile prices</a> (${counts.get(b)})</li>`)
    .join("");
}

function newestFirst(a: any, b: any): number {
  const da = String(a.releaseDate || a.launchYear || "");
  const db = String(b.releaseDate || b.launchYear || "");
  return db.localeCompare(da);
}

// The homepage is the site's strongest page, so it gets real content in the
// pre-rendered HTML: newest phones with prices, every brand, budget pages and
// popular comparisons, plus Organization and WebSite structured data.
function renderHomeTags(catalogue: any[], baseUrl: string): HeadTags {
  const year = new Date().getFullYear();
  const brandSlugs = Array.from(new Set(catalogue.map((m) => m.brand))).sort();
  const latest = [...catalogue].sort(newestFirst).slice(0, 24);
  const budgets = indexablePricePages(catalogue);
  const pairs = suggestedComparisons(catalogue, 1).slice(0, 12);

  const brandNames = brandSlugs.map((b) => brandDisplayName(b));
  const description =
    `Latest mobile prices in Pakistan for ${catalogue.length || "hundreds of"} phones from ${brandNames.slice(0, 4).join(", ")} and more, with full specs and comparisons.`.slice(0, 158);

  const jsonLd: object[] = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Mobile Price",
      url: baseUrl,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Mobile Price",
      url: baseUrl,
      inLanguage: "en-PK",
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${baseUrl}/search?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
  ];
  if (latest.length) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `Latest mobile phones in Pakistan ${year}`,
      itemListElement: latest.map((m, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${baseUrl}${phonePath(m)}`,
        name: fullPhoneName(m),
      })),
    });
  }

  const bodyHtml =
    `<h1>Mobile Prices in Pakistan ${year}</h1>` +
    `<p>Mobile Price lists the latest prices in Pakistani rupees for ${catalogue.length} mobile phones from ${brandSlugs.length} brands, with full specifications, phone-vs-phone comparisons and picks for every budget.</p>` +
    (latest.length ? `<h2>Latest mobile phones</h2><ul>${latest.map(phoneListItem).join("")}</ul>` : "") +
    (brandSlugs.length
      ? `<h2>Mobile phone brands</h2><ul>${brandSlugs
          .map((b) => `<li><a href="/${escapeHtml(b)}">${escapeHtml(brandDisplayName(b))} mobile prices</a></li>`)
          .join("")}</ul>`
      : "") +
    (budgets.length
      ? `<h2>Mobiles by budget</h2><ul>${budgets
          .map((d) => `<li><a href="${escapeHtml(pricePagePath(d))}">Mobiles ${escapeHtml(d.label)}</a></li>`)
          .join("")}</ul>`
      : "") +
    (pairs.length
      ? `<h2>Popular comparisons</h2><ul>${pairs
          .map((p) => `<li><a href="/compare/${escapeHtml(p.slug)}">${escapeHtml(fullPhoneName(p.a))} vs ${escapeHtml(fullPhoneName(p.b))}</a></li>`)
          .join("")}</ul>`
      : "");

  return {
    title: `Mobile Prices in Pakistan ${year}: Latest Phones & Specs | Mobile Price`,
    description,
    canonical: `${baseUrl}/`,
    ogImage: `${baseUrl}/images/og-default.jpg`,
    jsonLd,
    bodyHtml,
  };
}

export async function resolveHeadTags(
  reqPath: string,
  dataSource: HeadTagsDataSource = storage,
): Promise<HeadTags | null> {
  const baseUrl = getBaseUrl();
  const segments = reqPath.split("/").filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });

  if (segments.length === 0) return renderHomeTags(await loadCatalogueIfAvailable(dataSource), baseUrl);

  // Phone-vs-phone pages: /compare/<slug-a>-vs-<slug-b>
  if (segments[0] === "compare" && segments.length === 2) {
    const catalogue = await loadCatalogue(dataSource);
    const pair = parseComparisonSlug(segments[1], catalogue);
    if (!pair) return notFoundTags(baseUrl, reqPath);
    return renderComparisonTags(buildComparison(pair.a, pair.b, catalogue), baseUrl);
  }

  // Budget pages: /mobiles-under-50000
  if (segments.length === 1) {
    const def = findPricePage(segments[0]);
    if (def) {
      const catalogue = await loadCatalogue(dataSource);
      return renderPricePageTags(buildPricePage(def, catalogue), baseUrl);
    }
  }

  // One used phone. Sold, removed and made-up ids are a real 404.
  if (segments[0] === "used-phones" && segments.length === 2) {
    const listing = (await dataSource.getApprovedUsedListings()).find((l) => l.id === segments[1]);
    return listing ? renderListingTags(listing, baseUrl) : notFoundTags(baseUrl, reqPath);
  }

  const staticPage = Object.prototype.hasOwnProperty.call(STATIC_PAGES, segments[0]) ? STATIC_PAGES[segments[0]] : undefined;
  if (staticPage) {
    const rest = segments.slice(1);
    if (rest.length > 0 && !(STATIC_SUBPATHS[segments[0]]?.(rest))) {
      return notFoundTags(baseUrl, reqPath);
    }
    const isSub = rest.length > 0;
    let extra = "";
    let noindex = staticPage.noindex;
    if (segments[0] === "used-phones") {
      const listings = await dataSource.getApprovedUsedListings();
      if (listings.length) {
        extra = `<h2>Phones for sale</h2><ul>${listings
          .map((l) => `<li><a href="/used-phones/${escapeHtml(l.id)}">${escapeHtml(listingName(l))}</a> - ${escapeHtml(l.price)}</li>`)
          .join("")}</ul>`;
      } else {
        // "No phones found" on a normal page is what Google calls a soft 404.
        noindex = true;
      }
    }
    if (segments[0] === "brands" || segments[0] === "sitemap") {
      const links = brandLinks(await loadCatalogueIfAvailable(dataSource));
      if (links) extra = `<h2>Mobile phone brands</h2><ul>${links}</ul>`;
    }
    if (!isSub && (segments[0] === "compare" || segments[0] === "mobiles")) {
      const catalogue = await loadCatalogueIfAvailable(dataSource);
      if (segments[0] === "compare") {
        const pairs = suggestedComparisons(catalogue, 2).slice(0, 60);
        if (pairs.length) {
          extra = `<h2>Popular comparisons</h2><ul>${pairs
            .map((p) => `<li><a href="/compare/${escapeHtml(p.slug)}">${escapeHtml(fullPhoneName(p.a))} vs ${escapeHtml(fullPhoneName(p.b))}</a></li>`)
            .join("")}</ul>`;
        }
      } else {
        const all = [...catalogue].sort(newestFirst);
        if (all.length) extra += `<h2>All mobile phones</h2><ul>${all.map(phoneListItem).join("")}</ul>`;
        const budgets = indexablePricePages(catalogue);
        if (budgets.length) {
          extra += `<h2>Mobiles by budget</h2><ul>${budgets
            .map((d) => `<li><a href="${escapeHtml(pricePagePath(d))}">Mobiles ${escapeHtml(d.label)}</a></li>`)
            .join("")}</ul>`;
        }
      }
    }
    return {
      title: staticPage.title,
      description: staticPage.description,
      canonical: `${baseUrl}/${segments.join("/")}`,
      ogImage: `${baseUrl}/images/og-default.jpg`,
      jsonLd: [],
      bodyHtml: isSub ? "" : `<h1>${escapeHtml(staticPage.h1)}</h1><p>${escapeHtml(staticPage.description)}</p>${extra}`,
      noindex,
    };
  }

  if (segments[0] === "blog") {
    if (segments.length === 1) {
      return {
        title: "Mobile Phone Blog - Buying Guides & Comparisons | Mobile Price",
        description:
          "Guides, comparisons, and buying advice for mobile phones in Pakistan.",
        canonical: `${baseUrl}/blog`,
        ogImage: `${baseUrl}/images/og-default.jpg`,
        jsonLd: [],
        bodyHtml:
          `<h1>Mobile Phone Blog</h1>` +
          `<p>Guides, comparisons, and buying advice for mobile phones in Pakistan.</p>`,
      };
    }

    if (segments.length === 2) {
      const post = await dataSource.getBlogPostBySlug(segments[1]);
      if (!post) return notFoundTags(baseUrl, reqPath);

      const canonical = `${baseUrl}/blog/${post.slug}`;
      return {
        title: `${post.title} | Mobile Price Blog`,
        description: post.metaDescription,
        canonical,
        // data: URIs aren't valid og:image values for social crawlers, so fall back to the site default
        ogImage: String(post.coverImage || "").startsWith("http")
          ? post.coverImage
          : `${baseUrl}/images/og-default.jpg`,
        jsonLd: [
          generateBlogPostingSchema(post, baseUrl),
          generateBreadcrumbSchema(
            [
              { label: "Blog", href: "/blog" },
              { label: post.title, href: `/blog/${post.slug}` },
            ],
            baseUrl,
          ),
        ],
        bodyHtml:
          `<nav aria-label="Breadcrumb"><a href="/blog">Blog</a></nav>` +
          `<h1>${escapeHtml(post.title)}</h1>` +
          `<p>${escapeHtml(post.metaDescription || "")}</p>`,
      };
    }

    return notFoundTags(baseUrl, reqPath);
  }

  if (segments.length === 2) {
    const [brandSlug, mobileSlug] = segments;
    const mobile = await dataSource.getMobileBySlug(brandSlug, mobileSlug);
    if (!mobile) return notFoundTags(baseUrl, reqPath);

    const canonical = `${baseUrl}/${brandSlug}/${mobileSlug}`;
    const fullName = fullPhoneName(mobile);
    const brandName = brandDisplayName(mobile.brand);

    const [brandMobiles, catalogue] = await Promise.all([
      dataSource.getMobilesByBrand(brandSlug),
      dataSource.getAllMobiles ? dataSource.getAllMobiles().catch(() => []) : Promise.resolve([]),
    ]);

    const overview = buildPhoneOverview(mobile, catalogue);
    const faqs = buildPhoneFaqs(mobile, catalogue);
    const rivals = findPriceRivals(mobile, catalogue, 6);
    const compareWith = comparisonsForPhone(mobile, catalogue, 3);
    const budgetPage = pricePageForPhone(mobile);

    const relatedLinks = brandMobiles
      .filter((m) => m.slug !== mobileSlug)
      .slice(0, 12)
      .map(phoneListItem)
      .join("");

    const jsonLd: object[] = [
      generateProductSchema(mobile, baseUrl),
      generateBreadcrumbSchema(
        [
          { label: "Home", href: "/" },
          { label: brandName, href: `/${brandSlug}` },
          { label: fullName, href: `/${brandSlug}/${mobileSlug}` },
        ],
        baseUrl,
      ),
    ];
    const faqSchema = faqJsonLd(faqs);
    if (faqSchema) jsonLd.push(faqSchema);

    return {
      title: generateMobileTitle(mobile),
      description: generateMobileDescription(mobile),
      canonical,
      ogImage: mobile.imageUrl || `${baseUrl}/images/og-default-mobile.jpg`,
      ogType: "product",
      jsonLd,
      bodyHtml:
        `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/${escapeHtml(brandSlug)}">${escapeHtml(brandName)}</a></nav>` +
        `<h1>${escapeHtml(fullName)} Price in Pakistan</h1>` +
        overview.map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
        renderSpecsTable(mobile) +
        (rivals.length
          ? `<h2>Phones at a similar price</h2><ul>${rivals.map(phoneListItem).join("")}</ul>`
          : "") +
        (compareWith.length ? `<h2>Compare the ${escapeHtml(fullName)}</h2><ul>${comparisonLinks(mobile, compareWith)}</ul>` : "") +
        (budgetPage
          ? `<p>See all <a href="${escapeHtml(pricePagePath(budgetPage))}">mobiles ${escapeHtml(budgetPage.label)}</a>.</p>`
          : "") +
        renderFaqHtml(faqs, fullName) +
        (relatedLinks ? `<h2>More ${escapeHtml(brandName)} phones</h2><ul>${relatedLinks}</ul>` : ""),
    };
  }

  if (segments.length === 1) {
    const brandSlug = segments[0];
    const brand = await dataSource.getBrandBySlug(brandSlug);
    if (!brand) return notFoundTags(baseUrl, reqPath);

    const mobiles = await dataSource.getMobilesByBrand(brandSlug);
    const canonical = `${baseUrl}/${brandSlug}`;
    const summary = buildBrandSummary(brand.name, mobiles);

    const sorted = [...mobiles].sort((a, b) => (getPricePkr(a) ?? Infinity) - (getPricePkr(b) ?? Infinity));
    const mobileLinks = sorted.slice(0, 100).map(phoneListItem).join("");

    return {
      title: generateBrandTitle(brand, mobiles.length),
      description: generateBrandDescription(brand, mobiles),
      canonical,
      // A brand we list no phones for is an empty page: Google reports those as
      // soft 404s. It becomes indexable again as soon as it has a phone.
      noindex: mobiles.length === 0,
      ogImage: `${baseUrl}/images/og-default.jpg`,
      jsonLd: [
        generateCollectionPageSchema(brand, mobiles, baseUrl),
        generateBreadcrumbSchema(
          [
            { label: "Home", href: "/" },
            { label: brand.name, href: `/${brandSlug}` },
          ],
          baseUrl,
        ),
      ],
      bodyHtml:
        `<nav aria-label="Breadcrumb"><a href="/">Home</a></nav>` +
        `<h1>${escapeHtml(brand.name)} Mobile Prices in Pakistan</h1>` +
        (brand.description ? `<p>${escapeHtml(brand.description)}</p>` : "") +
        summary.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
        (mobileLinks ? `<h2>${escapeHtml(brand.name)} phones by price</h2><ul>${mobileLinks}</ul>` : ""),
    };
  }

  return notFoundTags(baseUrl, reqPath);
}

function applyHeadTags(html: string, tags: HeadTags): string {
  let result = html;

  result = result.replace(/<title>.*?<\/title>/s, `<title>${escapeHtml(tags.title)}</title>`);

  result = result.replace(
    /<meta name="description" content=".*?"\s*\/?>/s,
    `<meta name="description" content="${escapeHtml(tags.description)}" />`,
  );

  if (tags.noindex) {
    // A noindex page shouldn't claim a canonical at all.
    result = result.replace(
      /<link rel="canonical" href=".*?"\s*\/?>/s,
      `<meta name="robots" content="noindex,follow" />`,
    );
  } else {
    result = result.replace(
      /<link rel="canonical" href=".*?"\s*\/?>/s,
      `<link rel="canonical" href="${escapeHtml(tags.canonical)}" />`,
    );
  }

  const jsonLdScripts = tags.jsonLd
    .map(
      (schema) =>
        `<script type="application/ld+json">${escapeJsonForScriptTag(JSON.stringify(schema))}</script>`,
    )
    .join("\n    ");

  const ogTags = `<meta property="og:title" content="${escapeHtml(tags.title)}" />
    <meta property="og:description" content="${escapeHtml(tags.description)}" />
    <meta property="og:url" content="${escapeHtml(tags.canonical)}" />
    <meta property="og:type" content="${tags.ogType || "website"}" />
    <meta property="og:locale" content="en_PK" />
    <meta property="og:image" content="${escapeHtml(tags.ogImage)}" />
    <meta property="og:site_name" content="Mobile Price" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(tags.title)}" />
    <meta name="twitter:description" content="${escapeHtml(tags.description)}" />
    <meta name="twitter:image" content="${escapeHtml(tags.ogImage)}" />`;

  result = result.replace("</head>", `${ogTags}\n    ${jsonLdScripts}\n  </head>`);

  return result;
}

export function withoutCanonical(html: string): string {
  return html.replace(/<link rel="canonical" href=".*?"\s*\/?>/s, "");
}

// Injects real markup into the empty #root shell so bots/clients that don't
// run the SPA's JS see the page's content. React's createRoot().render()
// overwrites this on mount rather than reconciling against it, so a mismatch
// here can't break the client app.
function injectBodyHtml(html: string, bodyHtml: string): string {
  return html.replace('<div id="root"></div>', `<div id="root">${bodyHtml}</div>`);
}

const HOME_BODY_HTML =
  `<h1>Compare Mobile Phone Prices in Pakistan</h1>` +
  `<p>Find the latest smartphone prices and specifications from top brands, and compare phones side by side.</p>`;

export interface RenderedPage {
  html: string;
  status: number;
}

export async function renderSeoPage(
  html: string,
  req: { path: string },
  dataSource: HeadTagsDataSource = storage,
): Promise<RenderedPage> {
  try {
    const tags = await resolveHeadTags(req.path, dataSource);
    const baseLinks = renderBaseLinks();

    if (!tags) {
      // Only the homepage resolves to null.
      return { html: injectBodyHtml(html, baseLinks + HOME_BODY_HTML), status: 200 };
    }

    const withHead = applyHeadTags(html, tags);
    return { html: injectBodyHtml(withHead, baseLinks + tags.bodyHtml), status: tags.status ?? 200 };
  } catch (error) {
    // Serving the bare shell here would hand Google a copy of the homepage
    // (same title, canonical pointing at /) and it would fold this page into
    // the homepage. A 503 tells crawlers to come back later instead; visitors
    // still get the shell and the app renders in their browser.
    console.error("SEO injection failed for", req.path, error);
    return { html: withoutCanonical(html), status: 503 };
  }
}

// Kept for callers that only need the HTML.
export async function injectSeoTags(
  html: string,
  req: { path: string },
  dataSource: HeadTagsDataSource = storage,
): Promise<string> {
  return (await renderSeoPage(html, req, dataSource)).html;
}

export function registerSeoPageRoutes(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");
  let cachedTemplate: string | null = null;

  function readTemplate(): string {
    if (cachedTemplate) return cachedTemplate;
    const indexPath = path.resolve(distPath, "index.html");
    cachedTemplate = fs.readFileSync(indexPath, "utf-8");
    return cachedTemplate;
  }

  app.get("*", async (req: Request, res: Response) => {
    try {
      const template = readTemplate();
      const page = await renderSeoPage(template, req);
      const headers: Record<string, string> = { "Content-Type": "text/html" };
      if (page.status === 503) {
        headers["Retry-After"] = "120";
        headers["Cache-Control"] = "no-store";
      }
      res.status(page.status).set(headers).end(page.html);
    } catch (error) {
      console.error("Failed to serve SEO-rendered page:", error);
      res.status(500).send("Internal server error");
    }
  });
}
