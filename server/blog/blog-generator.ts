import OpenAI from "openai";
import { InsertBlogPost } from "../../shared/schema.js";
import { storage } from "../storage.js";
import { PRODUCT_IMAGE_PLACEHOLDER_DATA_URI } from "../../client/src/lib/product-image.js";

// the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

type ContentBlock = {
  type: "heading" | "paragraph" | "list";
  text?: string;
  items?: string[];
};

const FALLBACK_TOPICS = [
  "Best Phones Under 50000 PKR Right Now",
  "Top 5 Camera Phones Worth Buying This Year",
  "Flagship vs Mid-Range: Which Phone Actually Fits Your Budget",
  "Battery Life Champions: Phones That Last All Day",
  "What to Check Before Buying a Used Phone",
  "Gaming Phones That Won't Break the Bank",
  "5G Phones You Can Actually Afford",
  "How RAM and Storage Affect Everyday Phone Performance",
];

// Abstracts the lookups generateBlogPost needs so it can run against either
// the Express `storage` singleton or a standalone DB connection (e.g. a
// Netlify function, which can't share Express's connection lifecycle) —
// same pattern as HeadTagsDataSource in server/seo-render.ts.
export interface BlogGeneratorDataSource {
  getRecentBlogPostTitles(limit: number): Promise<string[]>;
  getFeaturedMobiles(): Promise<any[]>;
  getBlogPostBySlug(slug: string): Promise<{ slug: string } | undefined>;
}

function isAIAvailable(): boolean {
  return !!openai;
}

async function isAvailableSlug(slug: string, dataSource: BlogGeneratorDataSource): Promise<string> {
  const existing = await dataSource.getBlogPostBySlug(slug);
  if (!existing) return slug;
  return `${slug}-${Date.now().toString(36)}`;
}

async function generateWithAI(
  recentTitles: string[],
  dataSource: BlogGeneratorDataSource,
): Promise<InsertBlogPost> {
  if (!openai) throw new Error("OpenAI not configured");

  const avoidList = recentTitles.length
    ? `Avoid repeating these already-published topics:\n${recentTitles.map((t) => `- ${t}`).join("\n")}`
    : "";

  const topicResponse = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [
      {
        role: "system",
        content:
          "You pick fresh blog topics for MobilePrices.pk, a Pakistan-focused mobile phone price comparison site. Respond with JSON only.",
      },
      {
        role: "user",
        content: `Pick one fresh, specific blog topic about mobile phones (comparisons, buying guides, "best phones under X PKR", feature explainers, or phone news/trends). ${avoidList}\n\nReturn JSON: { "topic": string, "title": string, "imagePrompt": string }. imagePrompt should describe an editorial cover photo (no text/logos/watermarks) illustrating the topic.`,
      },
    ],
    response_format: { type: "json_object" },
    temperature: 0.9,
  });

  const topicResult = JSON.parse(topicResponse.choices[0].message.content || "{}");
  const topic: string = topicResult.topic || "Mobile Phone Buying Guide";
  const title: string = topicResult.title || topic;
  const imagePrompt: string =
    topicResult.imagePrompt || `Editorial photo illustrating: ${topic}, smartphones, modern tech photography`;

  const [articleResponse, imageResponse] = await Promise.all([
    openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "system",
          content:
            "You are a mobile phone journalist writing for MobilePrices.pk, a Pakistan-focused mobile phone price comparison site. Write authentic, useful, specific content. Respond with JSON only.",
        },
        {
          role: "user",
          content: `Write a full blog post about: "${topic}" (working title: "${title}").

Return JSON with:
- title: refined, SEO-friendly title (under 70 chars)
- metaDescription: SEO meta description, 150-160 characters
- excerpt: 1-2 sentence summary for a listing card
- tags: array of 3-5 short topical tags
- content: array of 4-6 blocks, each { "type": "heading" | "paragraph" | "list", "text": string (for heading/paragraph), "items": string[] (for list) }. Start with a paragraph, use headings to break up sections, include at least one list.`,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.7,
    }),
    openai.images.generate({
      model: "gpt-image-1",
      prompt: imagePrompt,
      size: "1024x1024",
    }),
  ]);

  const article = JSON.parse(articleResponse.choices[0].message.content || "{}");
  const b64 = imageResponse.data?.[0]?.b64_json;
  const coverImage = b64 ? `data:image/png;base64,${b64}` : PRODUCT_IMAGE_PLACEHOLDER_DATA_URI;

  const finalTitle: string = article.title || title;
  const slug = await isAvailableSlug(slugify(finalTitle), dataSource);

  const content: ContentBlock[] = Array.isArray(article.content) && article.content.length
    ? article.content
    : [{ type: "paragraph", text: `An overview of ${topic}.` }];

  return {
    slug,
    title: finalTitle,
    metaDescription: article.metaDescription || `${finalTitle} - MobilePrices.pk`,
    excerpt: article.excerpt || finalTitle,
    coverImage,
    content,
    tags: Array.isArray(article.tags) && article.tags.length ? article.tags : ["mobile phones"],
  };
}

async function generateFallback(
  recentTitles: string[],
  dataSource: BlogGeneratorDataSource,
): Promise<InsertBlogPost> {
  const unused = FALLBACK_TOPICS.filter((t) => !recentTitles.includes(t));
  const topic = unused.length
    ? unused[Math.floor(Math.random() * unused.length)]
    : FALLBACK_TOPICS[Math.floor(Math.random() * FALLBACK_TOPICS.length)];

  const featured = await dataSource.getFeaturedMobiles();
  const highlights = featured.slice(0, 4);

  const content: ContentBlock[] = [
    {
      type: "paragraph",
      text: `Choosing the right phone means balancing price, performance, and the features that matter most to you. Here's a quick look at ${topic.toLowerCase()}.`,
    },
    {
      type: "heading",
      text: "Phones worth a look",
    },
    {
      type: "list",
      items: highlights.length
        ? highlights.map(
            (m) => `${m.name} - ${m.shortSpecs?.ram ?? ""} RAM, ${m.shortSpecs?.storage ?? ""} storage${m.price ? `, ${m.price}` : ""}`,
          )
        : ["Check back soon as we add more phones to compare."],
    },
    {
      type: "heading",
      text: "What to keep in mind",
    },
    {
      type: "paragraph",
      text: "Prioritize the specs you'll actually use daily: battery life for heavy users, camera quality for photography, and enough RAM/storage for smooth multitasking. Compare prices across retailers before buying.",
    },
  ];

  const slug = await isAvailableSlug(slugify(topic), dataSource);

  return {
    slug,
    title: topic,
    metaDescription: `${topic} - compare prices and specifications on MobilePrices.pk.`,
    excerpt: `A quick guide to ${topic.toLowerCase()}.`,
    coverImage: PRODUCT_IMAGE_PLACEHOLDER_DATA_URI,
    content,
    tags: ["buying guide", "mobile phones"],
  };
}

export async function generateBlogPost(
  dataSource: BlogGeneratorDataSource = storage,
): Promise<InsertBlogPost> {
  const recentTitles = await dataSource.getRecentBlogPostTitles(15);

  if (!isAIAvailable()) {
    return generateFallback(recentTitles, dataSource);
  }

  try {
    return await generateWithAI(recentTitles, dataSource);
  } catch (error) {
    console.error("AI blog generation failed, using fallback:", error);
    return generateFallback(recentTitles, dataSource);
  }
}
