import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { SEOHead } from "@/components/seo/seo-head";
import { MobileCard } from "@/components/mobile/mobile-card";
import { Button } from "@/components/ui/button";
import { PRICE_RANGES } from "@/data/mobiles";
import type { Mobile } from "@shared/schema";
import { indexablePricePages, pricePagePath } from "@shared/landing-pages";

export default function Mobiles() {
  const [location, setLocation] = useLocation();
  const [filter, setFilter] = useState<'all' | 'budget' | 'midrange' | 'flagship'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(20);

  // Price filtering/sorting is done server-side against the real numeric
  // price_pkr column, not by regex-parsing the free-text price string.
  const priceQuery =
    filter === 'all'
      ? ''
      : `?priceMin=${PRICE_RANGES[filter].min}${
          Number.isFinite(PRICE_RANGES[filter].max) ? `&priceMax=${PRICE_RANGES[filter].max}` : ''
        }`;

  const { data: mobiles, isLoading } = useQuery<Mobile[]>({
    queryKey: [`/api/mobiles${priceQuery}`],
  });

  const { data: catalogue } = useQuery<Mobile[]>({
    queryKey: ["/api/mobiles"],
  });
  const budgetPages = catalogue ? indexablePricePages(catalogue as any) : [];

  useEffect(() => {
    const [, search] = location.split("?");
    const params = new URLSearchParams(search || "");
    const priceFilter = params.get("price");

    const derivedFilter: 'all' | 'budget' | 'midrange' | 'flagship' =
      priceFilter === "budget" || priceFilter === "midrange" || priceFilter === "flagship"
        ? priceFilter
        : "all";

    setFilter((current) => (current === derivedFilter ? current : derivedFilter));
  }, [location]);

  const updateFilter = (nextFilter: 'all' | 'budget' | 'midrange' | 'flagship') => {
    setFilter(nextFilter);
    const [pathname, search] = location.split("?");
    const params = new URLSearchParams(search || "");

    if (nextFilter === "all") {
      params.delete("price");
    } else {
      params.set("price", nextFilter);
    }

    params.delete("page");

    const queryString = params.toString();
    const nextLocation = queryString ? `${pathname}?${queryString}` : pathname;

    if (nextLocation !== location) {
      setLocation(nextLocation);
    }
  };

  const filteredMobiles = mobiles ?? [];

  // Reset to page 1 when filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [filter]);

  const breadcrumbs = [
    { label: "Home", href: "/" },
    { label: "All Mobiles", href: "/mobiles", isActive: true }
  ];

  return (
    <>
      <SEOHead 
        title="All Mobile Phones - Mobile Price"
        description="Browse all mobile phones with prices and specifications. Compare smartphones from all brands."
        canonical="/mobiles"
      />
      
      <div className="min-h-screen bg-gray-50">
        <Header />
        <Breadcrumbs items={breadcrumbs} />
        
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex items-center justify-between mb-6">
            <h1 className="text-3xl font-bold text-gray-900">All Mobile Phones</h1>
            <div className="flex space-x-2">
              <Button 
                variant={filter === 'all' ? 'default' : 'outline'} 
                size="sm" 
                onClick={() => updateFilter('all')}
              >
                All
              </Button>
              <Button 
                variant={filter === 'budget' ? 'default' : 'outline'} 
                size="sm" 
                onClick={() => updateFilter('budget')}
              >
                Budget
              </Button>
              <Button 
                variant={filter === 'midrange' ? 'default' : 'outline'} 
                size="sm" 
                onClick={() => updateFilter('midrange')}
              >
                Mid-Range
              </Button>
              <Button 
                variant={filter === 'flagship' ? 'default' : 'outline'} 
                size="sm" 
                onClick={() => updateFilter('flagship')}
              >
                Flagship
              </Button>
            </div>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="bg-white rounded-lg border overflow-hidden animate-pulse">
                  <div className="aspect-square bg-gray-200"></div>
                  <div className="p-4 space-y-3">
                    <div className="h-4 bg-gray-200 rounded w-3/4"></div>
                    <div className="h-6 bg-gray-200 rounded w-1/2"></div>
                    <div className="space-y-2">
                      <div className="h-3 bg-gray-200 rounded"></div>
                      <div className="h-3 bg-gray-200 rounded"></div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="mb-4 text-sm text-gray-600">
                Showing {Math.min((currentPage - 1) * itemsPerPage + 1, filteredMobiles.length)} - {Math.min(currentPage * itemsPerPage, filteredMobiles.length)} of {filteredMobiles.length} mobile phones
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredMobiles.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((mobile) => (
                  <MobileCard key={mobile.id} mobile={mobile} />
                ))}
              </div>
              {Math.ceil(filteredMobiles.length / itemsPerPage) > 1 && (
                <div className="flex justify-center mt-8 gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                  >
                    Previous
                  </Button>
                  <span className="flex items-center px-4 text-sm">
                    Page {currentPage} of {Math.ceil(filteredMobiles.length / itemsPerPage)}
                  </span>
                  <Button
                    variant="outline"
                    onClick={() => setCurrentPage(p => Math.min(Math.ceil(filteredMobiles.length / itemsPerPage), p + 1))}
                    disabled={currentPage === Math.ceil(filteredMobiles.length / itemsPerPage)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          )}

          {budgetPages.length > 0 && (
            <section className="mt-12">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Mobiles by budget</h2>
              <div className="flex flex-wrap gap-3">
                {budgetPages.map((d) => (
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
          )}
        </main>

        <Footer />
      </div>
    </>
  );
}