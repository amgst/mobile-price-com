import { useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { LoadError, isNotFoundError } from "@/components/layout/load-error";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { SEOHead } from "@/components/seo/seo-head";
import { generateArticleSchema, generateBreadcrumbSchema } from "@/components/seo/structured-data";
import { Badge } from "@/components/ui/badge";
import type { BlogPost } from "@shared/schema";

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();

  const { data: post, isLoading, error } = useQuery<BlogPost>({
    queryKey: ["/api/blog", slug],
    enabled: !!slug,
  });

  const breadcrumbs = [
    { label: "Blog", href: "/blog" },
    { label: post?.title || slug || "", href: `/blog/${slug}`, isActive: true },
  ];

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-2/3" />
          <div className="aspect-video bg-gray-200 rounded-lg" />
          <div className="h-4 bg-gray-200 rounded" />
          <div className="h-4 bg-gray-200 rounded" />
          <div className="h-4 bg-gray-200 rounded w-3/4" />
        </div>
      </div>
    );
  }

  if (error && !isNotFoundError(error)) return <LoadError />;

  if (!post) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Post Not Found</h1>
          <p className="text-gray-600">The requested blog post could not be found.</p>
        </div>
        <Footer />
      </div>
    );
  }

  const articleSchema = generateArticleSchema({
    title: post.title,
    metaDescription: post.metaDescription,
    coverImage: post.coverImage,
    publishedAt: post.publishedAt || new Date().toISOString(),
    slug: post.slug,
  });
  const breadcrumbSchema = generateBreadcrumbSchema(breadcrumbs);

  return (
    <>
      <SEOHead
        title={`${post.title} | Mobile Price Blog`}
        description={post.metaDescription}
        canonical={`/blog/${post.slug}`}
        ogImage={post.coverImage}
        jsonLd={[articleSchema, breadcrumbSchema]}
      />

      <div className="min-h-screen bg-gray-50">
        <Header />
        <Breadcrumbs items={breadcrumbs} />

        <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <article>
            <h1 className="text-3xl font-bold text-gray-900 mb-3">{post.title}</h1>
            <div className="flex items-center gap-2 flex-wrap mb-6">
              <span className="text-sm text-gray-500">
                {post.publishedAt ? new Date(post.publishedAt).toLocaleDateString() : ""}
              </span>
              {(post.tags || []).map((tag) => (
                <Badge key={tag} variant="secondary">
                  {tag}
                </Badge>
              ))}
            </div>

            <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden mb-8">
              <img src={post.coverImage} alt={post.title} className="w-full h-full object-cover" />
            </div>

            <div className="prose max-w-none space-y-4">
              {(post.content || []).map((block, index) => {
                if (block.type === "heading") {
                  return (
                    <h2 key={index} className="text-xl font-semibold text-gray-900 mt-6">
                      {block.text}
                    </h2>
                  );
                }
                if (block.type === "list") {
                  return (
                    <ul key={index} className="list-disc pl-6 space-y-1 text-gray-700">
                      {(block.items || []).map((item, itemIndex) => (
                        <li key={itemIndex}>{item}</li>
                      ))}
                    </ul>
                  );
                }
                return (
                  <p key={index} className="text-gray-700 leading-relaxed">
                    {block.text}
                  </p>
                );
              })}
            </div>
          </article>
        </main>

        <Footer />
      </div>
    </>
  );
}
