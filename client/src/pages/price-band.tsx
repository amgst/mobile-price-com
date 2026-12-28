import { useMemo } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { LoadError } from "@/components/layout/load-error";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { SEOHead } from "@/components/seo/seo-head";
import { MobileCard } from "@/components/mobile/mobile-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Mobile } from "@shared/schema";
import { faqJsonLd, fullPhoneName, phonePath } from "@shared/phone-content";
import { buildPricePage, findPricePage, pricePagePath } from "@shared/landing-pages";
import NotFound from "@/pages/not-found";

// "Mobiles under Rs 50,000" and similar budget pages. The same content is
// pre-rendered on the server (server/seo-render.ts) from shared/landing-pages.ts.
export default function PriceBand() {
  const [location] = useLocation();
  const slug = location.split("?")[0].replace(/^\/+|\/+$/g, "");
  const def = findPricePage(slug);

  const { data: catalogue, isLoading, error } = useQuery<Mobile[]>({
    queryKey: ["/api/mobiles"],
  });

  const page = useMemo(
    () => (def ? buildPricePage(def, (catalogue || []) as any) : null),
    [def, catalogue],
  );

  if (!def || !page) return <NotFound />;
  if (error) return <LoadError />;

  const path = pricePagePath(def);
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Mobiles", href: "/mobiles" },
    { label: `Mobiles ${def.label}`, href: path, isActive: true },
  ];
  const faqSchema = faqJsonLd(page.faqs);

  return (
    <>
      <SEOHead
        title={`${page.title} | Mobile Price`}
        description={page.description}
        canonical={path}
        noIndex={!isLoading && !page.indexable}
        jsonLd={faqSchema ? [faqSchema] : undefined}
      />

      <div className="min-h-screen bg-gray-50">
        <Header />
        <Breadcrumbs items={breadcrumbs} />

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">{page.h1}</h1>
          <div className="max-w-3xl space-y-3 mb-8">
            {page.paragraphs.map((p, i) => (
              <p key={i} className="text-gray-700">{p}</p>
            ))}
          </div>

          {page.picks.length > 0 && (
            <section className="mb-10">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Quick picks</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {page.picks.map((pick) => (
                  <Link key={pick.label} href={phonePath(pick.phone)}>
                    <Card className="h-full hover:shadow-md transition-shadow cursor-pointer">
                      <CardContent className="p-4">
                        <p className="text-sm text-gray-500">{pick.label}</p>
                        <p className="font-semibold text-gray-900">{fullPhoneName(pick.phone)}</p>
                        <p className="text-blue-600 text-sm">{pick.detail}</p>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="mb-10">
            <h2 className="text-2xl font-bold text-gray-900 mb-4">All phones {def.label}</h2>
            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="bg-white rounded-lg border aspect-[3/4] animate-pulse" />
                ))}
              </div>
            ) : page.phones.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {(page.phones as Mobile[]).map((mobile) => (
                  <MobileCard key={mobile.id} mobile={mobile} />
                ))}
              </div>
            ) : (
              <p className="text-gray-600">We don't list any phones in this budget yet.</p>
            )}
          </section>

          {page.faqs.length > 0 && (
            <section className="mb-10">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Frequently asked questions</h2>
              <div className="space-y-4">
                {page.faqs.map((faq) => (
                  <Card key={faq.question}>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg text-gray-900">{faq.question}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-gray-700">{faq.answer}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="text-2xl font-bold text-gray-900 mb-4">Other budgets</h2>
            <div className="flex flex-wrap gap-3">
              {page.related.map((d) => (
                <Link
                  key={d.slug}
                  href={pricePagePath(d)}
                  className="px-4 py-2 bg-white border rounded-full text-sm text-gray-700 hover:border-blue-500 hover:text-blue-600"
                >
                  Mobiles {d.label}
                </Link>
              ))}
            </div>
          </section>
        </main>

        <Footer />
      </div>
    </>
  );
}
