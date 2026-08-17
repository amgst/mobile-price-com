import type { Express, Request, Response } from "express";
import { storage } from "./storage.js";
import { generateBlogPost } from "./blog/blog-generator.js";

async function runGeneration() {
  const post = await generateBlogPost();
  return storage.createBlogPost(post);
}

export function registerBlogRoutes(app: Express) {
  // Public: list published posts
  app.get("/api/blog", async (req: Request, res: Response) => {
    try {
      const posts = await storage.getAllBlogPosts();
      res.json(posts);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch blog posts" });
    }
  });

  // Public: single post
  app.get("/api/blog/:slug", async (req: Request, res: Response) => {
    try {
      const post = await storage.getBlogPostBySlug(req.params.slug);
      if (!post) {
        return res.status(404).json({ message: "Blog post not found" });
      }
      res.json(post);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch blog post" });
    }
  });

  // Admin (protected by app.use('/api/admin', requireJWTAuth) in routes.ts): manual trigger
  app.post("/api/admin/blog/generate", async (req: Request, res: Response) => {
    try {
      const post = await runGeneration();
      res.json(post);
    } catch (error) {
      console.error("Manual blog generation failed:", error);
      res.status(500).json({ message: "Failed to generate blog post" });
    }
  });

  // Admin: delete a post
  app.delete("/api/admin/blog/:id", async (req: Request, res: Response) => {
    try {
      await storage.deleteBlogPost(req.params.id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ message: "Failed to delete blog post" });
    }
  });

  // Cron: daily trigger, called by Vercel Cron (see vercel.json). Not behind JWT since
  // the cron job can't log in; guarded by CRON_SECRET when that env var is set.
  app.post("/api/cron/generate-blog", async (req: Request, res: Response) => {
    const secret = process.env.CRON_SECRET;
    if (secret) {
      const authHeader = req.headers.authorization;
      if (authHeader !== `Bearer ${secret}`) {
        return res.status(401).json({ message: "Unauthorized" });
      }
    }

    try {
      const post = await runGeneration();
      res.json({ success: true, post });
    } catch (error) {
      console.error("Scheduled blog generation failed:", error);
      res.status(500).json({ message: "Failed to generate blog post" });
    }
  });
}
