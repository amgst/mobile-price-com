import { Handler } from '@netlify/functions';
import { existsSync, readFileSync } from "fs";
import path from "path";
import pkg from "pg";
const { Pool } = pkg;
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../shared/schema.ts";
import { eq, and } from "drizzle-orm";
import { brands, mobiles, blogPosts } from "../../shared/schema.ts";
import { renderSeoPage, withoutCanonical, type HeadTagsDataSource } from "../../server/seo-render.ts";

// Every page route (product pages, brand pages, everything else /* falls
// through to) is proxied here by netlify.toml so it can get a per-page
// <title>/description/canonical/JSON-LD instead of the static index.html
// shell — without that, every page reported the same canonical URL as the
// homepage and Google collapsed them all into ~2 indexed pages.

// Created once per warm function container and reused across invocations —
// creating a new Pool per request (as this used to) leaks a Postgres
// connection on every call since it's never closed, exhausting Neon's
// connection limit under sustained crawl traffic and forcing every
// subsequent request into the no-DB fallback below.
let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;

const getDb = () => {
  if (cachedDb) return cachedDb;
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set");
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  cachedDb = drizzle(pool, { schema });
  return cachedDb;
};

// The page shell (index.html) names the hashed JS/CSS files of the current
// deploy. If a warm container keeps an older copy, every page it renders points
// at asset files that no longer exist and the site shows only bare links. So:
// 1. prefer the index.html bundled with this function (included_files in
//    netlify.toml), which always belongs to the same deploy;
// 2. otherwise fetch it, bypassing caches, and re-check it every minute.
let cachedTemplate: { html: string; at: number; bundled: boolean } | null = null;
const TEMPLATE_TTL_MS = 60_000;

function readBundledTemplate(): string | null {
  const here = typeof __dirname === 'string' ? __dirname : process.cwd();
  const candidates = [
    path.join(process.cwd(), 'dist/public/index.html'),
    path.join(here, 'dist/public/index.html'),
    path.join(here, '../../dist/public/index.html'),
  ];
  for (const file of candidates) {
    try {
      if (existsSync(file)) return readFileSync(file, 'utf8');
    } catch {
      // try the next location
    }
  }
  return null;
}

async function getTemplate(host: string, proto: string): Promise<string> {
  if (cachedTemplate && (cachedTemplate.bundled || Date.now() - cachedTemplate.at < TEMPLATE_TTL_MS)) {
    return cachedTemplate.html;
  }
  const bundled = readBundledTemplate();
  if (bundled) {
    cachedTemplate = { html: bundled, at: Date.now(), bundled: true };
    return bundled;
  }
  const res = await fetch(`${proto}://${host}/index.html?shell=${Date.now()}`, {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!res.ok) {
    if (cachedTemplate) return cachedTemplate.html;
    throw new Error(`Failed to fetch index.html template: ${res.status}`);
  }
  const html = await res.text();
  cachedTemplate = { html, at: Date.now(), bundled: false };
  return html;
}

function temporarilyUnavailable(body: string) {
  return {
    statusCode: 503,
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-store',
      'Retry-After': '120',
    },
    body,
  };
}

export const handler: Handler = async (event) => {
  const host = event.headers.host || 'mobile-price.com';
  const proto = event.headers['x-forwarded-proto'] || 'https';

  let template: string;
  try {
    template = await getTemplate(host, proto);
  } catch (error) {
    console.error('Failed to load page template:', error);
    return { statusCode: 502, body: 'Failed to load page' };
  }

  try {
    const db = getDb();
    const dataSource: HeadTagsDataSource = {
      async getMobileBySlug(brandSlug, mobileSlug) {
        const [mobile] = await db
          .select()
          .from(mobiles)
          .where(and(eq(mobiles.brand, brandSlug), eq(mobiles.slug, mobileSlug)));
        return mobile;
      },
      async getBrandBySlug(brandSlug) {
        const [brand] = await db.select().from(brands).where(eq(brands.slug, brandSlug));
        return brand;
      },
      async getMobilesByBrand(brandSlug) {
        return await db.select().from(mobiles).where(eq(mobiles.brand, brandSlug));
      },
      async getBlogPostBySlug(slug) {
        const [post] = await db.select().from(blogPosts).where(eq(blogPosts.slug, slug));
        return post;
      },
      async getAllMobiles() {
        return await db.select().from(mobiles);
      },
    };

    const page = await renderSeoPage(template, { path: event.path }, dataSource);
    if (page.status === 503) return temporarilyUnavailable(page.html);

    return {
      statusCode: page.status,
      headers: {
        'Content-Type': 'text/html; charset=UTF-8',
        'Cache-Control': 'public, max-age=60, s-maxage=3600',
      },
      body: page.html,
    };
  } catch (error) {
    // A DB/SEO-tag hiccup must not hand Google the bare shell with a 200:
    // its title and canonical are the homepage's, so Google would treat this
    // page as a duplicate of /. A 503 asks crawlers to retry; visitors still
    // get the shell and the SPA renders client-side.
    console.error('SEO render failed for', event.path, error);
    return temporarilyUnavailable(withoutCanonical(template));
  }
};
