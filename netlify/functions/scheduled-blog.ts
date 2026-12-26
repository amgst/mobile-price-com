import { Handler } from '@netlify/functions';
import { eq, desc } from "drizzle-orm";
import { blogPosts, mobiles } from "../../shared/schema.ts";
import { getDb, purgePublicCache } from "../../server/netlify-data.ts";
import { generateBlogPost, type BlogGeneratorDataSource } from "../../server/blog/blog-generator.ts";

// Scheduled once daily via netlify.toml ([functions."scheduled-blog"].schedule).
// Netlify invokes this directly (no HTTP route/redirect involved).

export const handler: Handler = async (_event, context) => {
  try {
    const db = getDb();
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

    await purgePublicCache(context);
    console.log('Scheduled blog post published:', newPost.slug);
    return { statusCode: 200, body: JSON.stringify({ success: true, slug: newPost.slug }) };
  } catch (error: any) {
    console.error('Scheduled blog generation failed:', error);
    return { statusCode: 500, body: JSON.stringify({ success: false, message: error.message }) };
  }
};
