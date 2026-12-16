import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { SEOHead } from "@/components/seo/seo-head";
import { MobileCard } from "@/components/mobile/mobile-card";
import type { Mobile } from "@shared/schema";

// This page used to show hard-coded "expert reviews" with star ratings that
// nobody had written. Until real reviews exist it points visitors to the
// newest phone pages instead, and stays out of the search index.
function ReviewsPage() {
  const { data: mobiles } = useQuery<Mobile[]>({
    queryKey: ["/api/mobiles"],
  });

  const newest = [...(mobiles || [])]
    .sort((a, b) => String(b.releaseDate || "").localeCompare(String(a.releaseDate || "")))
    .slice(0, 12);

  return (
    <div className="min-h-screen bg-gray-50">
      <SEOHead
        title="Mobile Phone Reviews | Mobile Price"
        description="Mobile phone reviews are coming soon. Meanwhile, see full specifications and prices for the newest phones."
        canonical="/reviews"
        noIndex
      />

      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">Mobile Phone Reviews</h1>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto">
            We don't publish reviews yet. Each phone page below has its full specifications,
            price in Pakistan and the phones it competes with.
          </p>
        </div>

        {newest.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Newest phones</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {newest.map((mobile) => (
                <MobileCard key={mobile.id} mobile={mobile} />
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}

export default ReviewsPage;
