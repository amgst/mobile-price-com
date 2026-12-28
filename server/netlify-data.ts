import pkg from "pg";
const { Pool } = pkg;
import { drizzle } from "drizzle-orm/node-postgres";
import { desc, eq, sql } from "drizzle-orm";
import { purgeCache } from "@netlify/functions";
import * as schema from "../shared/schema.ts";
import { brands, mobiles, blogPosts, usedListings } from "../shared/schema.ts";

// Shared by the Netlify functions. The database is on a plan with a monthly
// transfer limit, so public reads go through Netlify's CDN: the full lists
// (/mobiles, /brands, /blog) are read from Postgres about once a day, and
// everything else is worked out from those cached lists.

type Db = ReturnType<typeof drizzle<typeof schema>>;

// One pool per warm function container. A pool per request is never closed,
// so it leaks a Postgres connection on every call.
let cachedDb: Db | null = null;

export function getDb(): Db {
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
  // Without a listener, Postgres dropping an idle connection (as it does when
  // Neon suspends) is an uncaught error that kills the function.
  pool.on("error", (error) => console.error("Idle database connection lost:", error.message));
  cachedDb = drizzle(pool, { schema });
  return cachedDb;
}

const CACHE_TAG = "site-data";

// A day, or until an admin edit purges it. Changes made directly in the
// database (SQL editor, import scripts) show up within about two days, because
// a page can be built from a list that is itself nearly a day old. A new deploy
// clears the cache at once.
// "durable" shares one copy between all CDN locations.
// After that day the old copy may still be served for a week while a new one is
// fetched in the background, so a database outage doesn't have to turn pages
// that were working into server errors.
export function cdnCacheHeaders(vary: string): Record<string, string> {
  return {
    "Netlify-CDN-Cache-Control": "public, durable, max-age=86400, stale-while-revalidate=604800",
    "Netlify-Cache-Tag": CACHE_TAG,
    "Netlify-Vary": vary,
  };
}

// Never throws: the edit is already saved, so a failed purge only means the
// public pages catch up later.
export async function purgePublicCache(context: any): Promise<void> {
  const purge = () =>
    purgeCache({ tags: [CACHE_TAG], token: context?.clientContext?.custom?.purge_api_token });
  try {
    await purge();
  } catch {
    // Netlify allows two purges of a tag per five seconds, which a bulk import exceeds.
    await new Promise((resolve) => setTimeout(resolve, 3000));
    try {
      await purge();
    } catch (error) {
      console.error("Could not clear the public cache:", error);
    }
  }
}

export interface PublicLists {
  mobiles(): Promise<any[]>;
  brands(): Promise<any[]>;
  posts(): Promise<any[]>;
  listings(): Promise<any[]>;
}

export const databaseLists: PublicLists = {
  async mobiles() {
    return await getDb().select().from(mobiles);
  },
  async brands() {
    // Include the real number of phones per brand, matching the Express server.
    return await getDb()
      .select({
        id: brands.id,
        name: brands.name,
        slug: brands.slug,
        logo: brands.logo,
        description: brands.description,
        isVisible: brands.isVisible,
        createdAt: brands.createdAt,
        phoneCount: sql<string>`CAST(COUNT(${mobiles.id}) AS TEXT)`.as("phoneCount"),
      })
      .from(brands)
      .leftJoin(mobiles, eq(brands.slug, mobiles.brand))
      .groupBy(brands.id, brands.name, brands.slug, brands.logo, brands.description, brands.isVisible, brands.createdAt)
      .orderBy(brands.name);
  },
  async posts() {
    return await getDb().select().from(blogPosts).orderBy(desc(blogPosts.publishedAt));
  },
  async listings() {
    return await getDb()
      .select()
      .from(usedListings)
      .where(eq(usedListings.status, "approved"))
      .orderBy(desc(usedListings.createdAt));
  },
};

// Reads the lists from this site's own cached API, falling back to the
// database. Create one per request: each list is loaded at most once.
export function cachedLists(headers: Record<string, string | undefined>): PublicLists {
  const base = `${headers["x-forwarded-proto"] || "https"}://${headers.host || "mobile-price.com"}/.netlify/functions/api`;

  const load = (name: string, fallback: () => Promise<any[]>) => {
    let result: Promise<any[]> | undefined;
    const read = async () => {
      try {
        const res = await fetch(`${base}/${name}`, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) throw new Error(`status ${res.status}`);
        const rows = await res.json();
        if (!Array.isArray(rows)) throw new Error("not a list");
        return rows;
      } catch (error: any) {
        console.error(`Cached ${name} list unavailable, reading the database:`, error?.message);
        return fallback();
      }
    };
    return () => (result ??= read());
  };

  return {
    mobiles: load("mobiles", databaseLists.mobiles),
    brands: load("brands", databaseLists.brands),
    posts: load("blog", databaseLists.posts),
    listings: load("listings", databaseLists.listings),
  };
}
