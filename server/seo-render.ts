import fs from "fs";
import path from "path";
import type { Express, Request, Response } from "express";
import { storage } from "./storage.js";

const RESERVED_TOP_LEVEL_PATHS = new Set([
  "mobiles",
  "brands",
  "search",
  "compare",
  "reviews",
  "guide",
  "contact",
  "privacy",
  "terms",
  "sitemap",
  "admin",
  "export",
  "api",
]);

function getBaseUrl(): string {
  return process.env.VITE_SITE_URL || "https://mobile-price.com";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeJsonForScriptTag(json: string): string {
  // Prevent premature </script> termination when embedding JSON-LD.
  return json.replace(/</g, "\\u003c");
}

// mobile.name from the DB already includes the brand (e.g. "Samsung Galaxy A07"),
// so prepending brand again produced "Samsung Samsung Galaxy A07" in titles/descriptions.
function fullMobileName(mobile: any): string {
  const brand = mobile.brand.charAt(0).toUpperCase() + mobile.brand.slice(1);
  return mobile.name.toLowerCase().startsWith(mobile.brand.toLowerCase())
    ? mobile.name
    : `${brand} ${mobile.name}`;
}

// Kept under ~60 chars where the mobile/brand name allows it, since Ahrefs
// (and Google's SERP truncation) flags longer titles as "Title too long".
function generateMobileTitle(mobile: any): string {
  const price = (mobile.price || "").replace(/[^\d,₨-]/g, "").trim();
  const priceSuffix = price ? ` - ${price}` : "";
  return `${fullMobileName(mobile)} Price in Pakistan${priceSuffix}`;
}

// Kept under ~155 chars for the same reason ("Meta description too long").
function generateMobileDescription(mobile: any): string {
  const specs: string[] = [];
  const shortSpecs = mobile.shortSpecs || {};

  if (shortSpecs.ram) specs.push(`${shortSpecs.ram} RAM`);
  if (shortSpecs.storage) specs.push(`${shortSpecs.storage} Storage`);
  if (shortSpecs.camera) {
    const mpMatch = String(shortSpecs.camera).match(/(\d+)\s*MP/i);
    if (mpMatch) specs.push(`${mpMatch[1]}MP Camera`);
  }
  if (shortSpecs.battery) specs.push(`${shortSpecs.battery} Battery`);

  const specsText = specs.length > 0 ? ` ${specs.slice(0, 3).join(", ")}.` : "";

  return `${fullMobileName(mobile)} price in Pakistan: ${mobile.price}.${specsText}`;
}

function generateBrandTitle(brand: any, mobileCount: number): string {
  const count = mobileCount > 0 ? `${mobileCount}+ ` : "";
  return `${brand.name} Mobile Phones Price in Pakistan - ${count}Models`;
}

function generateBrandDescription(brand: any, mobileCount: number): string {
  const count = mobileCount > 0 ? `${mobileCount}+ ` : "";
  return `Latest ${brand.name} mobile phone prices in Pakistan. Compare ${count}models with specifications and reviews.`;
}

// Prices we don't have a verified price_pkr for are free-text strings like
// "Rs 119,000 - 139,000 (Est.)". Stripping all non-digits from that concatenates
// both bounds into a nonsensical number, so instead pull just the first digit
// group (the range's lower bound) as a sane, if approximate, single price.
function parseLowerBoundPrice(price: string | undefined): string {
  if (!price) return "0";
  const match = price.match(/[\d,]+/);
  if (!match) return "0";
  return match[0].replace(/[^0-9]/g, "") || "0";
}

function generateProductSchema(mobile: any, baseUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: mobile.name,
    description: `${mobile.name} with ${mobile.shortSpecs?.ram} RAM, ${mobile.shortSpecs?.storage} storage, ${mobile.shortSpecs?.camera} camera. Complete specifications and price in Pakistan.`,
    image:
      mobile.carouselImages && mobile.carouselImages.length > 0
        ? mobile.carouselImages
        : [mobile.imageUrl || `${baseUrl}/images/og-default-mobile.jpg`],
    brand: {
      "@type": "Brand",
      name: mobile.brand,
    },
    offers: {
      "@type": "Offer",
      // Prefer the real numeric price_pkr column; only fall back to
      // parsing the free-text price (which can be a fabricated "(Est.)"
      // range) when it's unset.
      price:
        typeof mobile.pricePkr === "number"
          ? String(mobile.pricePkr)
          : parseLowerBoundPrice(mobile.price),
      priceCurrency: "PKR",
      availability: "https://schema.org/InStock",
      url: `${baseUrl}/${mobile.brand.toLowerCase()}/${mobile.slug}`,
    },
  };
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
    author: { "@type": "Organization", name: "MobilePrices.pk" },
    publisher: {
      "@type": "Organization",
      name: "MobilePrices.pk",
      logo: { "@type": "ImageObject", url: `${baseUrl}/logo.png` },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": `${baseUrl}/blog/${post.slug}` },
  };
}

function generateCollectionPageSchema(brand: any, mobiles: any[], baseUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${brand.name} Mobile Phones in Pakistan`,
    description: `Complete collection of ${brand.name} mobile phones with latest prices and specifications in Pakistan.`,
    url: `${baseUrl}/${brand.slug}`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: mobiles.length,
      itemListElement: mobiles.slice(0, 20).map((mobile, index) => ({
        "@type": "Product",
        position: index + 1,
        name: mobile.name,
        url: `${baseUrl}/${brand.slug}/${mobile.slug}`,
        image: mobile.imageUrl || `${baseUrl}/images/og-default-mobile.jpg`,
        offers: {
          "@type": "Offer",
          price:
            typeof mobile.pricePkr === "number"
              ? String(mobile.pricePkr)
              : parseLowerBoundPrice(mobile.price),
          priceCurrency: "PKR",
          availability: "https://schema.org/InStock",
        },
      })),
    },
  };
}

export interface HeadTags {
  title: string;
  description: string;
  canonical: string;
  ogImage: string;
  jsonLd: object[];
  // Real, crawlable markup (h1, breadcrumbs, internal links) injected into
  // #root so bots/clients that don't run the client bundle's JS still see
  // an H1 and outgoing links instead of the bare loading shell — see
  // injectSeoTags. React's createRoot().render() (not hydrateRoot) simply
  // overwrites this once the SPA mounts, so there's no hydration mismatch.
  bodyHtml: string;
}

// Static primary nav + footer links, shared by every page so nothing is left
// as a total orphan even when no route-specific data is available (home,
// static pages, or when resolveHeadTags itself returns null).
function renderBaseLinks(): string {
  const nav = [
    { label: "Brands", href: "/brands" },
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
}

export async function resolveHeadTags(
  reqPath: string,
  dataSource: HeadTagsDataSource = storage,
): Promise<HeadTags | null> {
  const baseUrl = getBaseUrl();
  const segments = reqPath.split("/").filter(Boolean);

  if (segments.length === 0) return null;
  if (RESERVED_TOP_LEVEL_PATHS.has(segments[0])) return null;

  if (segments[0] === "blog") {
    if (segments.length === 1) {
      return {
        title: "Mobile Phone Blog - Buying Guides & Comparisons | Mobile Price",
        description:
          "Daily updated guides, comparisons, and buying advice for mobile phones in Pakistan.",
        canonical: `${baseUrl}/blog`,
        ogImage: `${baseUrl}/images/og-default.jpg`,
        jsonLd: [],
        bodyHtml:
          `<h1>Mobile Phone Blog</h1>` +
          `<p>Daily updated guides, comparisons, and buying advice for mobile phones in Pakistan.</p>`,
      };
    }

    if (segments.length === 2) {
      const post = await dataSource.getBlogPostBySlug(segments[1]);
      if (!post) return null;

      const canonical = `${baseUrl}/blog/${post.slug}`;
      return {
        title: `${post.title} | Mobile Price Blog`,
        description: post.metaDescription,
        canonical,
        // data: URIs aren't valid og:image values for social crawlers, so fall back to the site default
        ogImage: post.coverImage.startsWith("http")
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

    return null;
  }

  if (segments.length === 2) {
    const [brandSlug, mobileSlug] = segments;
    const mobile = await dataSource.getMobileBySlug(brandSlug, mobileSlug);
    if (!mobile) return null;

    const canonical = `${baseUrl}/${brandSlug}/${mobileSlug}`;
    const fullName = fullMobileName(mobile);

    const specs = mobile.shortSpecs || {};
    const specsList = [
      specs.ram && `${specs.ram} RAM`,
      specs.storage && `${specs.storage} Storage`,
      specs.camera && `${specs.camera} Camera`,
      specs.battery && `${specs.battery} Battery`,
      specs.display && `${specs.display} Display`,
      specs.processor && `${specs.processor} Processor`,
    ]
      .filter(Boolean)
      .join(", ");

    // Reused for an internal-links block on the page — brand pages already
    // fetch this list, so this is the only branch adding an extra query.
    const brandMobiles = await dataSource.getMobilesByBrand(brandSlug);
    const relatedLinks = brandMobiles
      .filter((m) => m.slug !== mobileSlug)
      .slice(0, 12)
      .map((m) => `<li><a href="/${brandSlug}/${m.slug}">${escapeHtml(m.name)}</a></li>`)
      .join("");

    return {
      title: generateMobileTitle(mobile),
      description: generateMobileDescription(mobile),
      canonical,
      ogImage: mobile.imageUrl || `${baseUrl}/images/og-default-mobile.jpg`,
      jsonLd: [
        generateProductSchema(mobile, baseUrl),
        generateBreadcrumbSchema(
          [
            { label: "Home", href: "/" },
            { label: mobile.brand, href: `/${brandSlug}` },
            { label: mobile.name, href: `/${brandSlug}/${mobileSlug}` },
          ],
          baseUrl,
        ),
      ],
      bodyHtml:
        `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/${brandSlug}">${escapeHtml(mobile.brand)}</a></nav>` +
        `<h1>${escapeHtml(fullName)} Price in Pakistan</h1>` +
        `<p>${escapeHtml(fullName)} price in Pakistan is ${escapeHtml(mobile.price || "")}.${
          specsList ? ` Key specifications: ${escapeHtml(specsList)}.` : ""
        }</p>` +
        (relatedLinks ? `<h2>More ${escapeHtml(mobile.brand)} phones</h2><ul>${relatedLinks}</ul>` : ""),
    };
  }

  if (segments.length === 1) {
    const brandSlug = segments[0];
    const brand = await dataSource.getBrandBySlug(brandSlug);
    if (!brand) return null;

    const mobiles = await dataSource.getMobilesByBrand(brandSlug);
    const canonical = `${baseUrl}/${brandSlug}`;

    const mobileLinks = mobiles
      .slice(0, 50)
      .map((m) => `<li><a href="/${brandSlug}/${m.slug}">${escapeHtml(m.name)}</a></li>`)
      .join("");

    return {
      title: generateBrandTitle(brand, mobiles.length),
      description: generateBrandDescription(brand, mobiles.length),
      canonical,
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
        `<h1>${escapeHtml(brand.name)} Mobile Phones Price in Pakistan</h1>` +
        `<p>Browse the latest ${escapeHtml(brand.name)} mobile phones with prices and specifications in Pakistan.</p>` +
        (mobileLinks ? `<ul>${mobileLinks}</ul>` : ""),
    };
  }

  return null;
}

function applyHeadTags(html: string, tags: HeadTags): string {
  let result = html;

  result = result.replace(/<title>.*?<\/title>/s, `<title>${escapeHtml(tags.title)}</title>`);

  result = result.replace(
    /<meta name="description" content=".*?"\s*\/?>/s,
    `<meta name="description" content="${escapeHtml(tags.description)}" />`,
  );

  result = result.replace(
    /<link rel="canonical" href=".*?"\s*\/?>/s,
    `<link rel="canonical" href="${escapeHtml(tags.canonical)}" />`,
  );

  const jsonLdScripts = tags.jsonLd
    .map(
      (schema) =>
        `<script type="application/ld+json">${escapeJsonForScriptTag(JSON.stringify(schema))}</script>`,
    )
    .join("\n    ");

  const ogTags = `<meta property="og:title" content="${escapeHtml(tags.title)}" />
    <meta property="og:description" content="${escapeHtml(tags.description)}" />
    <meta property="og:url" content="${escapeHtml(tags.canonical)}" />
    <meta property="og:type" content="website" />
    <meta property="og:image" content="${escapeHtml(tags.ogImage)}" />
    <meta property="og:site_name" content="Mobile Price" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(tags.title)}" />
    <meta name="twitter:description" content="${escapeHtml(tags.description)}" />
    <meta name="twitter:image" content="${escapeHtml(tags.ogImage)}" />`;

  result = result.replace("</head>", `${ogTags}\n    ${jsonLdScripts}\n  </head>`);

  return result;
}

// Injects real markup into the empty #root shell so bots/clients that don't
// run the SPA's JS see an H1 and outgoing links instead of nothing. React's
// createRoot().render() overwrites this on mount rather than reconciling
// against it, so a mismatch here can't break the client app.
function injectBodyHtml(html: string, bodyHtml: string): string {
  return html.replace('<div id="root"></div>', `<div id="root">${bodyHtml}</div>`);
}

const HOME_BODY_HTML =
  `<h1>Compare Mobile Phone Prices in Pakistan</h1>` +
  `<p>Find the latest smartphone prices, specifications, and reviews from top brands.</p>`;

export async function injectSeoTags(
  html: string,
  req: { path: string },
  dataSource: HeadTagsDataSource = storage,
): Promise<string> {
  try {
    const tags = await resolveHeadTags(req.path, dataSource);
    const baseLinks = renderBaseLinks();

    if (!tags) {
      const isHome = req.path === "/" || req.path === "";
      return injectBodyHtml(html, baseLinks + (isHome ? HOME_BODY_HTML : ""));
    }

    const withHead = applyHeadTags(html, tags);
    return injectBodyHtml(withHead, baseLinks + tags.bodyHtml);
  } catch (error) {
    console.error("SEO injection failed for", req.path, error);
    return html;
  }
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
      const html = await injectSeoTags(template, req);
      res.status(200).set({ "Content-Type": "text/html" }).end(html);
    } catch (error) {
      console.error("Failed to serve SEO-rendered page:", error);
      res.status(500).send("Internal server error");
    }
  });
}
