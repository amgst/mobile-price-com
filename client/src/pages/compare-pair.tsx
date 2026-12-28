import { useMemo } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { LoadError } from "@/components/layout/load-error";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { SEOHead } from "@/components/seo/seo-head";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Mobile } from "@shared/schema";
import { faqJsonLd, formatPkr, fullPhoneName, getPricePkr, phonePath } from "@shared/phone-content";
import { buildComparison, comparisonPath, parseComparisonSlug } from "@shared/landing-pages";
import NotFound from "@/pages/not-found";

// Phone-vs-phone pages: /compare/<slug-a>-vs-<slug-b>. The same content is
// pre-rendered on the server (server/seo-render.ts) from shared/landing-pages.ts.
export default function ComparePair() {
  const { pair } = useParams<{ pair: string }>();

  const { data: catalogue, isLoading, error } = useQuery<Mobile[]>({
    queryKey: ["/api/mobiles"],
  });

  const content = useMemo(() => {
    if (!catalogue || !pair) return null;
    const found = parseComparisonSlug(pair, catalogue as any);
    return found ? buildComparison(found.a, found.b, catalogue as any) : null;
  }, [catalogue, pair]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="max-w-5xl mx-auto px-4 py-8">
          <div className="h-8 w-2/3 bg-gray-200 rounded animate-pulse mb-4" />
          <div className="h-64 bg-white border rounded animate-pulse" />
        </main>
        <Footer />
      </div>
    );
  }

  if (error) return <LoadError />;
  if (!content) return <NotFound />;

  const { a, b } = content;
  const nameA = fullPhoneName(a);
  const nameB = fullPhoneName(b);
  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "Compare", href: "/compare" },
    { label: `${nameA} vs ${nameB}`, href: content.path, isActive: true },
  ];
  const faqSchema = faqJsonLd(content.faqs);
  const more = [
    ...content.moreForA.map((o) => ({ phone: a, other: o })),
    ...content.moreForB.map((o) => ({ phone: b, other: o })),
  ];

  const phoneHeader = (phone: Mobile) => {
    const price = getPricePkr(phone as any);
    return (
      <Link href={phonePath(phone as any)}>
        <div className="flex flex-col items-center text-center cursor-pointer">
          {phone.imageUrl && (
            <img src={phone.imageUrl} alt={fullPhoneName(phone as any)} className="h-40 object-contain mb-3" loading="lazy" />
          )}
          <p className="font-semibold text-gray-900 hover:text-blue-600">{fullPhoneName(phone as any)}</p>
          {price && <p className="text-blue-600 font-bold">{formatPkr(price)}</p>}
        </div>
      </Link>
    );
  };

  const table = (rows: { label: string; a: string; b: string }[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm bg-white border rounded-lg">
        <thead>
          <tr className="bg-gray-50">
            <th className="text-left p-3 w-1/4">Spec</th>
            <th className="text-left p-3">{nameA}</th>
            <th className="text-left p-3">{nameB}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t">
              <th scope="row" className="text-left p-3 font-medium text-gray-600 align-top">{r.label}</th>
              <td className="p-3 text-gray-900 align-top">{r.a}</td>
              <td className="p-3 text-gray-900 align-top">{r.b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <SEOHead
        title={`${content.title} | Mobile Price`}
        description={content.description}
        canonical={content.path}
        noIndex={!content.indexable}
        ogImage={(a as any).imageUrl || undefined}
        jsonLd={faqSchema ? [faqSchema] : undefined}
      />

      <div className="min-h-screen bg-gray-50">
        <Header />
        <Breadcrumbs items={breadcrumbs} />

        <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-6">{content.h1}</h1>

          <div className="grid grid-cols-2 gap-6 mb-8">
            {phoneHeader(a as Mobile)}
            {phoneHeader(b as Mobile)}
          </div>

          <div className="space-y-3 mb-8">
            {content.paragraphs.map((p, i) => (
              <p key={i} className="text-gray-700">{p}</p>
            ))}
          </div>

          {content.differences.length > 0 && (
            <section className="mb-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Main differences</h2>
              <ul className="list-disc pl-6 space-y-2 text-gray-700">
                {content.differences.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </section>
          )}

          {content.keyRows.length > 0 && (
            <section className="mb-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Key specs side by side</h2>
              {table(content.keyRows)}
            </section>
          )}

          {content.specGroups.length > 0 && (
            <section className="mb-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Full specifications</h2>
              <div className="space-y-6">
                {content.specGroups.map((g) => (
                  <div key={g.category}>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{g.category}</h3>
                    {table(g.rows)}
                  </div>
                ))}
              </div>
            </section>
          )}

          {content.faqs.length > 0 && (
            <section className="mb-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Frequently asked questions</h2>
              <div className="space-y-4">
                {content.faqs.map((faq) => (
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

          {more.length > 0 && (
            <section>
              <h2 className="text-2xl font-bold text-gray-900 mb-4">More comparisons</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {more.map(({ phone, other }) => (
                  <li key={`${phone.slug}-${other.slug}`}>
                    <Link href={comparisonPath(phone, other)} className="text-blue-600 hover:underline">
                      {fullPhoneName(phone)} vs {fullPhoneName(other)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>

        <Footer />
      </div>
    </>
  );
}
