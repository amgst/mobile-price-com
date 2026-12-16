import { Handler } from '@netlify/functions';
import pkg from "pg";
const { Pool } = pkg;
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../shared/schema.ts";
import { eq, like, ilike, or, and, sql, desc } from "drizzle-orm";
import { brands, mobiles, users, usedListings, blogPosts, insertUsedListingSchema, insertMobileSchema, insertBrandSchema } from "../../shared/schema.ts";
import { generateSitemapEntries, generateSitemapXML } from "../../client/src/components/seo/sitemap-generator.js";
import jwt from 'jsonwebtoken';
import { createPresignedUpload, uploadBufferToR2 } from "../../server/r2.ts";
import { aiService } from "../../server/ai-service.ts";
import { extractDraftFromUrl, mirrorImagesToR2 } from "../../server/data-import/url-import-service.ts";
import { generateBlogPost, type BlogGeneratorDataSource } from "../../server/blog/blog-generator.ts";
import { indexablePricePages, pricePagePath } from "../../shared/landing-pages.ts";
import { brandDisplayName, fullPhoneName, getPricePkr, isEstimatedPrice, formatPkr } from "../../shared/phone-content.ts";

// Database connection
const createDbConnection = () => {
  console.log('Checking DATABASE_URL...');
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set in environment variables');
    throw new Error("DATABASE_URL must be set");
  }
  
  console.log('DATABASE_URL found, length:', process.env.DATABASE_URL.length);
  console.log('Creating connection pool...');

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false
    },
    max: 1,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    acquireTimeoutMillis: 10000,
    createTimeoutMillis: 10000,
  });
  
  console.log('Pool created, initializing drizzle...');
  return drizzle(pool, { schema });
};

// JWT secret (in production, use environment variable)
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// Response helper
const response = (statusCode: number, body: any, cookie?: string) => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Cookie',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Credentials': 'true',
    ...(cookie && { 'Set-Cookie': cookie }),
  },
  body: JSON.stringify(body),
});

// Helper to extract JWT from cookies
const extractTokenFromCookies = (cookieHeader: string | undefined): string | null => {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(';').map(c => c.trim());
  const authCookie = cookies.find(c => c.startsWith('auth-token='));
  return authCookie ? authCookie.split('=')[1] : null;
};

// Helper to verify JWT token
const verifyToken = (token: string): any => {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
};

export const handler: Handler = async (event, context) => {
  console.log('Function invoked:', {
    path: event.path,
    method: event.httpMethod,
    query: event.queryStringParameters
  });
  
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return response(200, {});
  }

  // Requests arrive either directly (/.netlify/functions/api/brands) or proxied
  // via the /api/* redirect, where event.path keeps the original /api/brands —
  // strip whichever prefix is present so both entry points route identically.
  const path = event.path.replace('/.netlify/functions/api', '').replace(/^\/api(?=\/|$)/, '');
  const method = event.httpMethod;
  
  console.log('Processing request:', { path, method });
  
  try {
    console.log('Creating database connection...');
    const db = createDbConnection();
    console.log('Database connection created successfully');

    // Routes
    if (path === '/brands' && method === 'GET') {
      // Include the real number of phones per brand, matching the Express server.
      const allBrands = await db
        .select({
          id: brands.id,
          name: brands.name,
          slug: brands.slug,
          logo: brands.logo,
          description: brands.description,
          isVisible: brands.isVisible,
          createdAt: brands.createdAt,
          phoneCount: sql<string>`CAST(COUNT(${mobiles.id}) AS TEXT)`.as('phoneCount'),
        })
        .from(brands)
        .leftJoin(mobiles, eq(brands.slug, mobiles.brand))
        .groupBy(brands.id, brands.name, brands.slug, brands.logo, brands.description, brands.isVisible, brands.createdAt)
        .orderBy(brands.name);
      return response(200, allBrands);
    }

    if (path === '/mobiles' && method === 'GET') {
      const brandParam = event.queryStringParameters?.brand;
      const featuredParam = event.queryStringParameters?.featured;
      
      if (brandParam) {
        const brandMobiles = await db.select().from(mobiles).where(eq(mobiles.brand, brandParam));
        return response(200, brandMobiles);
      }
      
      if (featuredParam === 'true') {
        const featuredMobiles = await db.select().from(mobiles).limit(6);
        return response(200, featuredMobiles);
      }
      
      const allMobiles = await db.select().from(mobiles);
      return response(200, allMobiles);
    }

    if (path.startsWith('/brands/') && method === 'GET') {
      const brandSlug = path.split('/')[2];
      const brand = await db.select().from(brands).where(eq(brands.slug, brandSlug)).limit(1);
      
      if (brand.length === 0) {
        return response(404, { message: 'Brand not found' });
      }
      
      return response(200, brand[0]);
    }

    if (path.startsWith('/mobiles/brand/') && method === 'GET') {
      const brandSlug = path.split('/')[3];
      const brandMobiles = await db.select().from(mobiles).where(eq(mobiles.brand, brandSlug));
      return response(200, brandMobiles);
    }

    if (path.startsWith('/mobiles/') && path.split('/').length === 4 && method === 'GET') {
      const [, , brandSlug, mobileSlug] = path.split('/');
      const mobile = await db.select().from(mobiles)
        .where(and(eq(mobiles.brand, brandSlug), eq(mobiles.slug, mobileSlug)))
        .limit(1);
      
      if (mobile.length === 0) {
        return response(404, { message: 'Mobile not found' });
      }
      
      return response(200, mobile[0]);
    }

    if (path === '/search' && method === 'GET') {
      const query = event.queryStringParameters?.q || '';
      
      if (!query) {
        return response(400, { message: 'Query parameter q is required' });
      }

      const searchResults = await db.select().from(mobiles)
        .where(
          or(
            like(mobiles.name, `%${query}%`),
            like(mobiles.brand, `%${query}%`),
            like(mobiles.model, `%${query}%`)
          )
        );

      return response(200, searchResults);
    }

    if (path === '/featured' && method === 'GET') {
      const featuredMobiles = await db.select().from(mobiles).limit(6);
      return response(200, featuredMobiles);
    }

    // Blog (public)
    if (path === '/blog' && method === 'GET') {
      const posts = await db.select().from(blogPosts).orderBy(desc(blogPosts.publishedAt));
      return response(200, posts);
    }

    if (path.startsWith('/blog/') && method === 'GET') {
      const slug = path.split('/')[2];
      const [post] = await db.select().from(blogPosts).where(eq(blogPosts.slug, slug)).limit(1);
      if (!post) {
        return response(404, { message: 'Blog post not found' });
      }
      return response(200, post);
    }

    // Image upload signing (public - used by the sell-your-phone form)
    if (path === '/uploads/sign' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      if (!body.fileName || !body.contentType) {
        return response(400, { message: 'fileName and contentType are required' });
      }
      try {
        const result = await createPresignedUpload(body.fileName, body.contentType);
        return response(200, result);
      } catch (error: any) {
        return response(500, { message: error.message || 'Failed to sign upload' });
      }
    }

    // Used listings (sell-your-phone marketplace)
    if (path === '/listings' && method === 'GET') {
      const brandParam = event.queryStringParameters?.brand;
      const cityParam = event.queryStringParameters?.city;
      const searchParam = event.queryStringParameters?.search;

      const conditions = [eq(usedListings.status, 'approved')];
      if (brandParam) conditions.push(ilike(usedListings.brand, brandParam));
      if (cityParam) conditions.push(ilike(usedListings.city, `%${cityParam}%`));
      if (searchParam) {
        conditions.push(
          or(
            ilike(usedListings.brand, `%${searchParam}%`),
            ilike(usedListings.model, `%${searchParam}%`),
            ilike(usedListings.description, `%${searchParam}%`)
          )!
        );
      }

      const results = await db
        .select()
        .from(usedListings)
        .where(and(...conditions))
        .orderBy(desc(usedListings.createdAt));
      return response(200, results);
    }

    if (path === '/listings' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      try {
        const listingData = insertUsedListingSchema.parse(body);
        const [newListing] = await db.insert(usedListings).values(listingData).returning();
        return response(201, newListing);
      } catch (error: any) {
        return response(400, { message: 'Invalid listing data', error: error.message });
      }
    }

    if (path.startsWith('/listings/') && method === 'GET') {
      const listingId = path.split('/')[2];
      const listing = await db
        .select()
        .from(usedListings)
        .where(and(eq(usedListings.id, listingId), eq(usedListings.status, 'approved')))
        .limit(1);

      if (listing.length === 0) {
        return response(404, { message: 'Listing not found' });
      }
      return response(200, listing[0]);
    }

    // Sitemap XML endpoint
    if (path === '/sitemap.xml' && method === 'GET') {
      const [allMobiles, allBrands, allPosts] = await Promise.all([
        db.select().from(mobiles),
        db.select().from(brands),
        db.select().from(blogPosts),
      ]);

      const entries = generateSitemapEntries(allMobiles, allBrands, allPosts);
      const xml = generateSitemapXML(entries);
      
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/xml',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*'
        },
        body: xml
      };
    }

    // Robots.txt endpoint
    if (path === '/robots.txt' && method === 'GET') {
      const baseUrl = 'https://mobile-price.com';
      
      // One group for everyone: a crawler that matches a named group ignores
      // the "*" group, so naming Googlebot separately used to let it into
      // /admin/ and /api/. Search engines and AI search crawlers are all welcome.
      const robotsTxt = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

# Search engines and AI assistants (ChatGPT, Claude, Perplexity, Gemini, Apple)
# may read and cite every public page.
User-agent: Googlebot
User-agent: Bingbot
User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: ClaudeBot
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Google-Extended
User-agent: Applebot
User-agent: Applebot-Extended
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: ${baseUrl}/sitemap.xml`;
      
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'text/plain',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*'
        },
        body: robotsTxt
      };
    }

    // llms.txt: a plain-text guide for AI assistants to what the site covers.
    if (path === '/llms.txt' && method === 'GET') {
      const baseUrl = 'https://mobile-price.com';
      const rows = (await db.select().from(mobiles)).filter((m: any) => m.slug && m.brand && m.name);
      const brandSlugs = Array.from(new Set(rows.map((m: any) => m.brand as string))).sort();
      const phoneLines = rows
        .sort((a: any, b: any) => String(b.releaseDate || '').localeCompare(String(a.releaseDate || '')))
        .map((m: any) => {
          const pkr = getPricePkr(m);
          const price = pkr && !isEstimatedPrice(m) ? formatPkr(pkr) : 'price in Pakistan not confirmed yet';
          return `- [${fullPhoneName(m)}](${baseUrl}/${m.brand}/${m.slug}): ${price}`;
        });
      const body = [
        '# Mobile Price',
        '',
        '> Mobile phone prices in Pakistan (in Pakistani rupees, PKR), with full specifications, phone-vs-phone comparisons and phones for every budget.',
        '',
        'Prices are the current retail price in Pakistan where one is known. Each phone page lists its display, processor, RAM, storage, camera and battery, plus answers to common questions.',
        '',
        '## Brands',
        ...brandSlugs.map((b) => `- [${brandDisplayName(b)} mobile prices in Pakistan](${baseUrl}/${b})`),
        '',
        '## Phones by budget',
        ...indexablePricePages(rows).map((d) => `- [Mobiles ${d.label}](${baseUrl}${pricePagePath(d)})`),
        '',
        '## Phones',
        ...phoneLines,
        '',
        '## Other pages',
        `- [All mobiles](${baseUrl}/mobiles)`,
        `- [Compare phones](${baseUrl}/compare)`,
        `- [Buying guide](${baseUrl}/guide)`,
        `- [Blog](${baseUrl}/blog)`,
        `- [Sitemap](${baseUrl}/sitemap.xml)`,
        '',
      ].join('\n');
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
        body,
      };
    }

    // Auth endpoints with JWT
    if (path === '/auth/status' && method === 'GET') {
      const token = extractTokenFromCookies(event.headers.cookie);
      
      if (token) {
        const decoded = verifyToken(token);
        if (decoded) {
          return response(200, { isAuthenticated: true, username: decoded.username });
        }
      }
      
      return response(200, { isAuthenticated: false, username: null });
    }

    if (path === '/auth/login' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      
      // Simple auth for demo (in production, use proper user database)
      if (body.username === 'admin' && body.password === 'admin123') {
        const token = jwt.sign(
          { username: 'admin', userId: 1 },
          JWT_SECRET,
          { expiresIn: '24h' }
        );
        
        const isProduction = event.headers.host?.includes('netlify.app') || event.headers.host?.includes('mobile-price.com');
        const cookie = `auth-token=${token}; HttpOnly; ${isProduction ? 'Secure;' : ''} SameSite=Strict; Max-Age=86400; Path=/`;
        
        return response(200, { 
          success: true, 
          message: 'Login successful',
          redirectTo: '/admin'
        }, cookie);
      }
      
      return response(401, { success: false, message: 'Invalid credentials' });
    }

    if (path === '/auth/logout' && method === 'POST') {
      const isProduction = event.headers.host?.includes('netlify.app') || event.headers.host?.includes('mobile-price.com');
      const expiredCookie = `auth-token=; HttpOnly; ${isProduction ? 'Secure;' : ''} SameSite=Strict; Max-Age=0; Path=/`;
      return response(200, { success: true, message: 'Logged out successfully' }, expiredCookie);
    }

    // Admin routes (require authentication)
    const token = extractTokenFromCookies(event.headers.cookie);
    const isAuthenticated = token && verifyToken(token);

    if (path.startsWith('/admin/') && !isAuthenticated) {
      return response(401, { message: 'Unauthorized' });
    }

    // Blog (admin) — generate a new post now (also called by the scheduled function)
    if (path === '/admin/blog/generate' && method === 'POST') {
      try {
        const blogDataSource: BlogGeneratorDataSource = {
          async getRecentBlogPostTitles(limit) {
            const rows = await db
              .select({ title: blogPosts.title })
              .from(blogPosts)
              .orderBy(desc(blogPosts.publishedAt))
              .limit(limit);
            return rows.map((row) => row.title);
          },
          async getFeaturedMobiles() {
            return await db.select().from(mobiles).limit(8);
          },
          async getBlogPostBySlug(slug) {
            const [post] = await db.select().from(blogPosts).where(eq(blogPosts.slug, slug));
            return post;
          },
        };
        const draft = await generateBlogPost(blogDataSource);
        const [newPost] = await db.insert(blogPosts).values(draft as any).returning();
        return response(200, newPost);
      } catch (error: any) {
        console.error('Blog generation failed:', error);
        return response(500, { message: error.message || 'Failed to generate blog post' });
      }
    }

    // Blog (admin) — delete a post
    if (path.startsWith('/admin/blog/') && method === 'DELETE') {
      const postId = path.split('/')[3];
      await db.delete(blogPosts).where(eq(blogPosts.id, postId));
      return response(204, null);
    }

    // AI marketing content for an existing mobile
    if (path === '/admin/ai/enhance-mobile' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      if (!body.mobileData) {
        return response(400, { message: 'Mobile data is required' });
      }
      try {
        const enhancement = await aiService.enhanceMobileData(body.mobileData);
        return response(200, enhancement);
      } catch (error: any) {
        return response(500, { message: error.message || 'Failed to enhance mobile data' });
      }
    }

    // AI detailed specs for an existing mobile
    if (path === '/admin/ai/detailed-specs' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      if (!body.mobileData) {
        return response(400, { message: 'Mobile data is required' });
      }
      try {
        const detailedSpecs = await aiService.generateDetailedSpecs(body.mobileData);
        return response(200, { specifications: detailedSpecs });
      } catch (error: any) {
        return response(500, { message: error.message || 'Failed to generate detailed specs' });
      }
    }

    // Compact one-line-per-phone list for checking the whole catalogue at once.
    if (path === '/admin/mobiles-images' && method === 'GET') {
      // Admin check: does each phone's photo load as an image?
      const rows = await db.select().from(mobiles);
      const check = async (url: string) => {
        if (!url) return 'none';
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 6000);
          const r = await fetch(url, { method: 'GET', signal: ctrl.signal, headers: { Range: 'bytes=0-1023' } });
          clearTimeout(t);
          const type = r.headers.get('content-type') || '';
          return r.ok && type.startsWith('image/') ? 'ok' : `broken (${r.status} ${type})`;
        } catch (e: any) {
          return `broken (${e?.name || 'error'})`;
        }
      };
      const results = await Promise.all(rows.map(async (m: any) => [m.brand ?? '', m.slug ?? '', m.name ?? '', await check(m.imageUrl || ''), m.imageUrl || ''].join(' | ')));
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        body: 'brand | slug | name | photo | imageUrl\n' + results.sort().join('\n'),
      };
    }

    if (path === '/admin/mobiles-summary' && method === 'GET') {
      const rows = await db.select().from(mobiles);
      const lines = rows
        .map((m: any) => [
          m.brand, m.slug, m.name, m.price ?? '', m.pricePkr ?? '', m.releaseDate ?? '',
          m.launchYear ?? '', m.ramGb ?? '', m.storageGb ?? '', m.batteryMah ?? '', m.screenInches ?? '',
          (m.imageUrl || '').slice(0, 60),
          Array.isArray(m.specifications) ? m.specifications.length : 0,
        ].join(' | '))
        .sort();
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        body: 'brand | slug | name | price | pricePkr | releaseDate | launchYear | ram | storage | battery | screen | image | specCategories\n' + lines.join('\n'),
      };
    }

    // Create mobile
    if (path === '/admin/import/status' && method === 'GET') {
      const [brandRows, mobileRows] = await Promise.all([
        db.select({ count: sql<number>`count(*)` }).from(brands),
        db.select({ count: sql<number>`count(*)` }).from(mobiles),
      ]);
      return response(200, {
        totalBrands: Number(brandRows[0]?.count ?? 0),
        totalMobiles: Number(mobileRows[0]?.count ?? 0),
      });
    }

    // Import a mobile from an external page URL: fetch the page, extract specs with AI,
    // and return an editable draft. Nothing is saved until the admin reviews and submits it.
    if (path === '/admin/import/url' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      const url = typeof body.url === 'string' ? body.url.trim() : '';
      if (!url) {
        return response(400, { message: 'url is required' });
      }
      try {
        const draft = await extractDraftFromUrl(url);

        // Resolve the extracted brand against real brands, auto-creating one if needed.
        let brandSlug = draft.brand;
        const allBrands = await db.select().from(brands);
        const matched = allBrands.find(
          (b) => b.slug === brandSlug || b.name.toLowerCase() === brandSlug.replace(/-/g, ' ')
        );
        if (matched) {
          brandSlug = matched.slug;
        } else {
          const brandName = brandSlug
            .split('-')
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
          await db.insert(brands).values({
            name: brandName,
            slug: brandSlug,
            logo: brandName.charAt(0),
            phoneCount: '0',
            description: `${brandName} mobile phones`,
            isVisible: true,
          });
        }

        const [existing] = await db
          .select({ id: mobiles.id })
          .from(mobiles)
          .where(and(eq(mobiles.brand, brandSlug), eq(mobiles.slug, draft.slug)));

        return response(200, {
          ...draft,
          brand: brandSlug,
          alreadyExists: !!existing,
          existingId: existing?.id ?? null,
        });
      } catch (error: any) {
        console.error('URL import failed:', error);
        return response(500, { message: error?.message || 'Failed to import from URL' });
      }
    }

    // Copy externally-hosted images into our R2 bucket; returns source→R2 URL pairs.
    if (path === '/admin/import/mirror-images' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      const urls = Array.isArray(body.urls) ? body.urls.filter((u: unknown) => typeof u === 'string') : [];
      if (urls.length === 0) {
        return response(400, { message: 'urls array is required' });
      }
      try {
        const mirrored = await mirrorImagesToR2(urls);
        return response(200, { mirrored });
      } catch (error: any) {
        console.error('Image mirroring failed:', error);
        return response(500, { message: error?.message || 'Failed to copy images' });
      }
    }

    if (path === '/admin/mobiles' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      try {
        const mobileData = insertMobileSchema.parse(body);
        const [newMobile] = await db.insert(mobiles).values(mobileData).returning();
        return response(201, newMobile);
      } catch (error: any) {
        if (error?.name === 'ZodError') {
          return response(400, { message: 'Invalid mobile data', errors: error.errors });
        }
        if (error?.code === '23505') {
          return response(409, { message: 'Slug already exists. Please use a unique slug.' });
        }
        console.error('Failed to create mobile:', error);
        return response(500, { message: error.message || 'Failed to create mobile' });
      }
    }

    // Create brand
    if (path === '/admin/brands' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      try {
        const brandData = insertBrandSchema.parse(body);
        const [newBrand] = await db.insert(brands).values(brandData).returning();
        return response(201, newBrand);
      } catch (error: any) {
        if (error?.name === 'ZodError') {
          return response(400, { message: 'Invalid brand data', errors: error.errors });
        }
        if (error?.code === '23505') {
          return response(409, { message: 'Slug already exists. Please use a unique slug.' });
        }
        console.error('Failed to create brand:', error);
        return response(500, { message: error.message || 'Failed to create brand' });
      }
    }

    // Update mobile
    if (path.startsWith('/admin/mobiles/') && method === 'PUT') {
      const mobileId = path.split('/')[3];
      const body = JSON.parse(event.body || '{}');
      const updatedMobile = await db.update(mobiles)
        .set(body)
        .where(eq(mobiles.id, mobileId))
        .returning();
      return response(200, updatedMobile[0]);
    }

    // Update brand
    if (path.startsWith('/admin/brands/') && method === 'PUT') {
      const brandId = path.split('/')[3];
      const body = JSON.parse(event.body || '{}');
      const updatedBrand = await db.update(brands)
        .set(body)
        .where(eq(brands.id, brandId))
        .returning();
      return response(200, updatedBrand[0]);
    }

    // Delete mobile
    if (path.startsWith('/admin/mobiles/') && method === 'DELETE') {
      const mobileId = path.split('/')[3];
      await db.delete(mobiles).where(eq(mobiles.id, mobileId));
      return response(204, null);
    }

    // Delete brand
    if (path.startsWith('/admin/brands/') && method === 'DELETE') {
      const brandId = path.split('/')[3];
      await db.delete(brands).where(eq(brands.id, brandId));
      return response(204, null);
    }

    // List all used listings (any status) for moderation
    if (path === '/admin/listings' && method === 'GET') {
      const allListings = await db.select().from(usedListings).orderBy(desc(usedListings.createdAt));
      return response(200, allListings);
    }

    // Admin-created listing (published immediately, no moderation queue)
    if (path === '/admin/listings' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      try {
        const listingData = insertUsedListingSchema.parse(body);
        const [newListing] = await db.insert(usedListings).values({ ...listingData, status: 'approved' }).returning();
        return response(201, newListing);
      } catch (error: any) {
        return response(400, { message: 'Invalid listing data', error: error.message });
      }
    }

    // AI-assisted listing description
    if (path === '/admin/ai/listing-description' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      if (!body.brand || !body.model || !body.condition) {
        return response(400, { message: 'brand, model, and condition are required' });
      }
      try {
        const description = await aiService.generateListingDescription({
          brand: body.brand,
          model: body.model,
          condition: body.condition,
          price: body.price,
          city: body.city,
        });
        return response(200, { description });
      } catch (error: any) {
        return response(500, { message: error.message || 'Failed to generate description' });
      }
    }

    // AI-generated listing photo
    if (path === '/admin/ai/listing-image' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      if (!body.brand || !body.model || !body.condition) {
        return response(400, { message: 'brand, model, and condition are required' });
      }
      try {
        const { buffer, contentType } = await aiService.generateListingImage({
          brand: body.brand,
          model: body.model,
          condition: body.condition,
        });
        const url = await uploadBufferToR2(buffer, contentType, 'png', 'used-listings');
        return response(200, { url });
      } catch (error: any) {
        return response(500, { message: error.message || 'Failed to generate image' });
      }
    }

    // One-shot: type a phone name, get a fully populated draft (specs + AI photo)
    if (path === '/admin/ai/generate-mobile-draft' && method === 'POST') {
      const body = JSON.parse(event.body || '{}');
      const trimmedName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!trimmedName) {
        return response(400, { message: 'name is required' });
      }

      try {
        const draft = await aiService.generateMobileDraft(trimmedName);

        // Resolve the AI-suggested brand against real brands, auto-creating one if needed.
        let brandSlug = draft.brand;
        if (brandSlug) {
          const allBrands = await db.select().from(brands);
          const matched = allBrands.find(
            (b) => b.slug === brandSlug || b.name.toLowerCase() === brandSlug.replace(/-/g, ' ')
          );
          if (matched) {
            brandSlug = matched.slug;
          } else {
            const brandName = brandSlug
              .split('-')
              .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
              .join(' ');
            await db.insert(brands).values({
              name: brandName,
              slug: brandSlug,
              logo: brandName.charAt(0),
              phoneCount: '0',
              description: `${brandName} mobile phones`,
              isVisible: true,
            });
          }
        }

        let imageUrl = '';
        let carouselImages: string[] = [];
        try {
          const images = await aiService.generateMobileImages({ brand: brandSlug, model: draft.model });
          carouselImages = await Promise.all(
            images.map(({ buffer, contentType }) => uploadBufferToR2(buffer, contentType, 'jpg', 'mobiles'))
          );
          imageUrl = carouselImages[0] || '';
        } catch (imageError) {
          console.error('AI mobile photo generation skipped:', imageError);
        }

        const slug = trimmedName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');

        return response(200, {
          name: trimmedName,
          slug,
          brand: brandSlug,
          model: draft.model,
          releaseDate: draft.releaseDate,
          price: draft.price,
          shortSpecs: draft.shortSpecs,
          specifications: draft.specifications,
          dimensions: draft.dimensions,
          buildMaterials: draft.buildMaterials,
          imageUrl,
          carouselImages,
        });
      } catch (error: any) {
        return response(500, { message: error.message || 'Failed to generate mobile draft' });
      }
    }

    // Update used listing status (approve/reject/sold)
    if (path.startsWith('/admin/listings/') && method === 'PUT') {
      const listingId = path.split('/')[3];
      const body = JSON.parse(event.body || '{}');
      if (!['pending', 'approved', 'rejected', 'sold'].includes(body.status)) {
        return response(400, { message: 'Invalid status' });
      }
      const updatedListing = await db.update(usedListings)
        .set({ status: body.status })
        .where(eq(usedListings.id, listingId))
        .returning();
      return response(200, updatedListing[0]);
    }

    // Delete used listing
    if (path.startsWith('/admin/listings/') && method === 'DELETE') {
      const listingId = path.split('/')[3];
      await db.delete(usedListings).where(eq(usedListings.id, listingId));
      return response(204, null);
    }

    // Default route - API information
    if (path === '' || path === '/') {
      return response(200, {
        message: 'Mobile Price API',
        version: '1.0.0',
        endpoints: {
          '/brands': 'GET - Get all brands',
          '/mobiles': 'GET - Get all mobiles (supports ?brand=name and ?featured=true)',
          '/brands/:slug': 'GET - Get brand by slug',
          '/mobiles/brand/:slug': 'GET - Get mobiles by brand slug',
          '/mobiles/:brandSlug/:mobileSlug': 'GET - Get specific mobile',
          '/search': 'GET - Search mobiles (requires ?q=query)',
          '/featured': 'GET - Get featured mobiles',
          '/sitemap.xml': 'GET - XML sitemap for search engines',
          '/robots.txt': 'GET - Robots.txt for search engine crawlers',
          '/auth/status': 'GET - Check auth status',
          '/auth/login': 'POST - Login (username/password)'
        }
      });
    }

    return response(404, { message: 'Not found' });

  } catch (error) {
    console.error('API Error Details:', {
      message: error.message,
      stack: error.stack,
      name: error.name,
      path: path,
      method: method,
      env_check: {
        has_database_url: !!process.env.DATABASE_URL,
        database_url_length: process.env.DATABASE_URL?.length || 0
      }
    });
    return response(500, { 
      message: 'Internal server error',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
};