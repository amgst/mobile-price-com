import { Handler } from '@netlify/functions';
import pkg from "pg";
const { Pool } = pkg;
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../shared/schema.ts";
import { eq, desc } from "drizzle-orm";
import { blogPosts, mobiles } from "../../shared/schema.ts";
import { generateBlogPost, type BlogGeneratorDataSource } from "../../server/blog/blog-generator.ts";

// Scheduled once daily via netlify.toml ([functions."scheduled-blog"].schedule).
// Netlify invokes this directly (no HTTP route/redirect involved).

const createDbConnection = () => {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set");
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 1,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  return drizzle(pool, { schema });
};

export const handler: Handler = async () => {
  try {
    const db = createDbConnection();
    const dataSource: BlogGeneratorDataSource = {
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

    const draft = await generateBlogPost(dataSource);
    const [newPost] = await db.insert(blogPosts).values(draft as any).returning();

    console.log('Scheduled blog post published:', newPost.slug);
    return { statusCode: 200, body: JSON.stringify({ success: true, slug: newPost.slug }) };
  } catch (error: any) {
    console.error('Scheduled blog generation failed:', error);
    return { statusCode: 500, body: JSON.stringify({ success: false, message: error.message }) };
  }
};
