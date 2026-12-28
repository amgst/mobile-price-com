import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { LoadError, isNotFoundError } from "@/components/layout/load-error";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { SEOHead } from "@/components/seo/seo-head";
import { RichMetaTags } from "@/components/seo/meta-tags";
import { generateProductSchema, generateBreadcrumbSchema, generateFAQSchema } from "@/components/seo/structured-data";
import { generateOGImageUrl } from "@/lib/seo-utils";
import { TechnicalHighlights, PriceAnalysis, FrequentlyAskedQuestions, PhoneOverview } from "@/components/seo/rich-content";
import { findPriceRivals, fullPhoneName, getPricePkr, formatPkr } from "@shared/phone-content";
import { comparisonPath, pricePageForPhone, pricePagePath } from "@shared/landing-pages";
import { ComparisonTable } from "@/components/seo/comparison-table";
import { InternalLinks } from "@/components/seo/internal-links";
import { LastUpdated } from "@/components/seo/last-updated";
import { MobileHero } from "@/components/mobile/mobile-hero";
import { SpecsTable } from "@/components/mobile/specs-table";
import { ImageGallery } from "@/components/mobile/image-gallery";
import { MobileCard } from "@/components/mobile/mobile-card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { Edit } from "lucide-react";
import type { Mobile } from "@shared/schema";

export default function MobileDetail() {
  const { brand: brandSlug, model: mobileSlug } = useParams<{ brand: string; model: string }>();
  const { isAuthenticated } = useAuth();

  const { data: mobile, isLoading, error } = useQuery<Mobile>({
    queryKey: ["/api/mobiles", brandSlug, mobileSlug],
    enabled: !!brandSlug && !!mobileSlug,
  });

  // The whole catalogue (a few hundred rows) is already cached by the home
  // and brand pages; it lets this page show same-brand and same-price phones.
  const { data: catalogue } = useQuery<Mobile[]>({
    queryKey: ["/api/mobiles"],
  });
  const relatedMobiles = (catalogue || []).filter(
    (m) => m.brand.toLowerCase() === (brandSlug || "").toLowerCase(),
  );
  const priceRivals = mobile ? (findPriceRivals(mobile as any, (catalogue || []) as any, 4) as Mobile[]) : [];

  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Brands", href: "/brands" },
    { label: mobile?.brand || brandSlug || "", href: `/${brandSlug}` },
    { label: mobile?.name || mobileSlug || "", href: `/${brandSlug}/${mobileSlug}`, isActive: true }
  ];

  const uniqueGalleryImages = Array.from(new Set((mobile?.carouselImages || []).filter(Boolean)));

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="animate-pulse">
            <div className="h-8 bg-gray-200 rounded w-1/3 mb-8"></div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-12">
              <div className="aspect-square bg-gray-200 rounded-lg"></div>
              <div className="space-y-4">
                <div className="h-6 bg-gray-200 rounded w-1/4"></div>
                <div className="h-8 bg-gray-200 rounded w-3/4"></div>
                <div className="h-10 bg-gray-200 rounded w-1/3"></div>
                <div className="space-y-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-4 bg-gray-200 rounded"></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !isNotFoundError(error)) return <LoadError />;

  if (!mobile) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center py-12">
            <h1 className="text-2xl font-bold text-gray-900 mb-4">Mobile Not Found</h1>
            <p className="text-gray-600">The requested mobile phone could not be found.</p>
          </div>
        </div>
      </div>
    );
  }

  // Generate comprehensive structured data
  const productSchema = generateProductSchema(mobile);
  const breadcrumbSchema = generateBreadcrumbSchema(breadcrumbs);
  const faqSchema = generateFAQSchema(mobile, catalogue || []);

  // Combine all structured data
  const combinedSchema = [productSchema, breadcrumbSchema, ...(faqSchema ? [faqSchema] : [])];
  const price = getPricePkr(mobile as any);

  return (
    <>
      <SEOHead 
        title={`${fullPhoneName(mobile as any)} Price in Pakistan${price ? ` - ${formatPkr(price)}` : ""}`}
        description={`${fullPhoneName(mobile as any)} price in Pakistan: ${price ? formatPkr(price) : "price to be confirmed"}. ${mobile.shortSpecs.ram} RAM, ${mobile.shortSpecs.storage} storage, ${mobile.shortSpecs.camera} camera. Full specs, FAQs and similar phones.`}
        canonical={`/${brandSlug}/${mobileSlug}`}
        ogImage={generateOGImageUrl(mobile)}
        jsonLd={combinedSchema}
        mobileData={{
          name: mobile.name,
          brand: mobile.brand,
          price: mobile.price,
          shortSpecs: {
            ram: mobile.shortSpecs?.ram,
            storage: mobile.shortSpecs?.storage,
            camera: mobile.shortSpecs?.camera,
            battery: mobile.shortSpecs?.battery,
            display: mobile.shortSpecs?.display,
            processor: mobile.shortSpecs?.processor,
          },
        }}
      />
      <RichMetaTags mobile={mobile} page="mobile" />
      
      <div className="min-h-screen bg-gray-50">
        <Header />
        <Breadcrumbs items={breadcrumbs} />
        
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Admin Edit Button */}
          {isAuthenticated && (
            <div className="mb-6 flex justify-end">
              <Button
                onClick={() => window.location.href = `/admin?edit=${mobile.id}`}
                variant="outline"
                size="sm"
              >
                <Edit className="w-4 h-4 mr-2" />
                Edit Mobile
              </Button>
            </div>
          )}

          {/* Mobile Hero Section */}
          <MobileHero mobile={mobile} />
          
          {/* Last Updated Date */}
          <div className="mb-6">
            <LastUpdated date={mobile.createdAt} />
          </div>

          {/* Technical Highlights - Rich Content */}
          <TechnicalHighlights mobile={mobile} />

          {/* Price Analysis - Rich Content */}
          <PriceAnalysis mobile={mobile} catalogue={catalogue} />

          {/* Image Gallery */}
          {uniqueGalleryImages.length > 1 && (
            <section className="mb-12">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Gallery</h2>
              <ImageGallery images={uniqueGalleryImages} alt={mobile.name} />
            </section>
          )}

          {/* Overview built from this phone's own data */}
          <PhoneOverview mobile={mobile} catalogue={catalogue} />

          {/* Detailed Specifications */}
          <section id="detailed-specifications" className="mb-12">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Detailed Specifications</h2>
            <SpecsTable specifications={mobile.specifications} />
          </section>

          {/* Dimensions & Build */}
          {mobile.dimensions && (
            <section className="mb-12">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Dimensions & Build</h2>
              <div className="bg-white rounded-lg border p-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="text-center">
                    <div className="text-lg font-semibold text-gray-900">{mobile.dimensions.height}</div>
                    <div className="text-sm text-gray-600">Height</div>
                  </div>
                  <div className="text-center">
                    <div className="text-lg font-semibold text-gray-900">{mobile.dimensions.width}</div>
                    <div className="text-sm text-gray-600">Width</div>
                  </div>
                  <div className="text-center">
                    <div className="text-lg font-semibold text-gray-900">{mobile.dimensions.thickness}</div>
                    <div className="text-sm text-gray-600">Thickness</div>
                  </div>
                  <div className="text-center">
                    <div className="text-lg font-semibold text-gray-900">{mobile.dimensions.weight}</div>
                    <div className="text-sm text-gray-600">Weight</div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Comparison Table - SEO Rich Content */}
          <ComparisonTable mobile={mobile} relatedMobiles={relatedMobiles} />

          {/* Head-to-head comparison pages with the closest rivals in price */}
          {priceRivals.length > 0 && (
            <section className="mb-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Compare the {fullPhoneName(mobile as any)}</h2>
              <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {priceRivals.slice(0, 3).map((rival) => (
                  <li key={rival.id}>
                    <Link
                      href={comparisonPath(mobile as any, rival as any)}
                      className="block bg-white border rounded-lg p-4 hover:border-blue-500 hover:text-blue-600"
                    >
                      {fullPhoneName(mobile as any)} vs {fullPhoneName(rival as any)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Other brands at the same price */}
          {priceRivals.length > 0 && (
            <section className="mb-12">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Phones at a similar price</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {priceRivals.map((rival) => (
                  <MobileCard key={rival.id} mobile={rival} />
                ))}
              </div>
              {(() => {
                const budget = pricePageForPhone(mobile as any);
                return budget ? (
                  <p className="mt-4 text-gray-700">
                    See all{" "}
                    <Link href={pricePagePath(budget)} className="text-blue-600 hover:underline">
                      mobiles {budget.label}
                    </Link>
                    .
                  </p>
                ) : null;
              })()}
            </section>
          )}

          {/* Internal Links - SEO Boost */}
          <InternalLinks mobile={mobile} relatedMobiles={relatedMobiles} />

          {/* Frequently Asked Questions - Rich Content */}
          <FrequentlyAskedQuestions mobile={mobile} catalogue={catalogue} />

          {/* Related Mobiles */}
          {relatedMobiles && relatedMobiles.length > 1 && (
            <section className="mb-12">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">More from {mobile.brand}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {relatedMobiles
                  .filter(related => related.id !== mobile.id)
                  .slice(0, 4)
                  .map((relatedMobile) => (
                    <MobileCard key={relatedMobile.id} mobile={relatedMobile} />
                  ))}
              </div>
            </section>
          )}
        </main>

        <Footer />
      </div>
    </>
  );
}
