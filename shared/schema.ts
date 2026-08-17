import { sql } from "drizzle-orm";
import { pgTable, text, varchar, jsonb, timestamp, boolean, integer, numeric, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const brands = pgTable("brands", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  phoneCount: text("phone_count").default("0"),
  description: text("description"),
  isVisible: boolean("is_visible").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const mobiles = pgTable("mobiles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  brand: text("brand").notNull(),
  model: text("model").notNull(),
  imageUrl: text("image_url").notNull(),
  imagekitPath: text("imagekit_path"),
  releaseDate: text("release_date").notNull(),
  price: text("price"),
  ramGb: integer("ram_gb"),
  storageGb: integer("storage_gb"),
  batteryMah: integer("battery_mah"),
  screenInches: numeric("screen_inches", { precision: 4, scale: 2 }),
  pricePkr: integer("price_pkr"),
  launchYear: integer("launch_year"),
  shortSpecs: jsonb("short_specs").$type<{
    ram: string;
    storage: string;
    camera: string;
    battery?: string;
    display?: string;
    processor?: string;
  }>().notNull(),
  carouselImages: jsonb("carousel_images").$type<string[]>().notNull(),
  specifications: jsonb("specifications").$type<{
    category: string;
    specs: { feature: string; value: string; }[];
  }[]>().notNull(),
  dimensions: jsonb("dimensions").$type<{
    height: string;
    width: string;
    thickness: string;
    weight: string;
  }>(),
  buildMaterials: jsonb("build_materials").$type<{
    frame: string;
    back: string;
    protection: string;
  }>(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => ({
  brandIdx: index("mobiles_brand_idx").on(table.brand),
  pricePkrIdx: index("mobiles_price_pkr_idx").on(table.pricePkr),
  launchYearIdx: index("mobiles_launch_year_idx").on(table.launchYear),
}));

export const insertBrandSchema = createInsertSchema(brands).omit({
  id: true,
  createdAt: true,
});

export const insertMobileSchema = createInsertSchema(mobiles).omit({
  id: true,
  createdAt: true,
});

export type InsertBrand = z.infer<typeof insertBrandSchema>;
export type Brand = typeof brands.$inferSelect;
export type InsertMobile = z.infer<typeof insertMobileSchema>;
export type Mobile = typeof mobiles.$inferSelect;

export const blogPosts = pgTable("blog_posts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  metaDescription: text("meta_description").notNull(),
  excerpt: text("excerpt").notNull(),
  coverImage: text("cover_image").notNull(),
  content: jsonb("content").$type<{
    type: "heading" | "paragraph" | "list";
    text?: string;
    items?: string[];
  }[]>().notNull(),
  tags: jsonb("tags").$type<string[]>().notNull(),
  publishedAt: timestamp("published_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertBlogPostSchema = createInsertSchema(blogPosts).omit({
  id: true,
  createdAt: true,
});

export type InsertBlogPost = z.infer<typeof insertBlogPostSchema>;
export type BlogPost = typeof blogPosts.$inferSelect;

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const usedListingConditions = ["New", "Excellent", "Good", "Fair"] as const;
export const usedListingStatuses = ["pending", "approved", "rejected", "sold"] as const;

export const usedListings = pgTable("used_listings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  brand: text("brand").notNull(),
  model: text("model").notNull(),
  condition: text("condition").notNull(),
  price: text("price").notNull(),
  description: text("description"),
  city: text("city"),
  images: jsonb("images").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  sellerName: text("seller_name").notNull(),
  sellerPhone: text("seller_phone").notNull(),
  sellerEmail: text("seller_email"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertUsedListingSchema = createInsertSchema(usedListings)
  .omit({
    id: true,
    createdAt: true,
    status: true,
  })
  .extend({
    condition: z.enum(usedListingConditions),
    images: z.array(z.string()).min(1, "Add at least one photo").max(6, "Up to 6 photos allowed"),
    sellerPhone: z.string().min(7, "Enter a valid phone number"),
    sellerEmail: z.union([z.string().email(), z.literal("")]).optional(),
  });

export type InsertUsedListing = z.infer<typeof insertUsedListingSchema>;
export type UsedListing = typeof usedListings.$inferSelect;
