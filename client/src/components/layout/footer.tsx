import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { indexablePricePages, pricePagePath } from "@shared/landing-pages";
import { Smartphone } from "lucide-react";

export function Footer() {
  const popularBrands = [
    { name: "Samsung", slug: "samsung" },
    { name: "Apple", slug: "apple" },
    { name: "Xiaomi", slug: "xiaomi" },
    { name: "Oppo", slug: "oppo" },
    { name: "Vivo", slug: "vivo" },
  ];

  const quickLinks = [
    { name: "Latest Mobiles", href: "/?filter=latest" },
    { name: "Price Comparison", href: "/compare" },
    { name: "Buying Guide", href: "/guide" },
    { name: "Blog", href: "/blog" },
    { name: "Contact Us", href: "/contact" },
  ];

  // Budget links: only pages that have phones in them, so none leads to an empty page.
  const { data: mobiles } = useQuery<any[]>({ queryKey: ["/api/mobiles"], staleTime: 5 * 60 * 1000 });
  const fallbackRanges = [
    { name: "Under Rs 50,000", href: "/mobiles-under-50000" },
    { name: "Under Rs 100,000", href: "/mobiles-under-100000" },
    { name: "Under Rs 200,000", href: "/mobiles-under-200000" },
    { name: "Above Rs 200,000", href: "/mobiles-above-200000" },
  ];
  const preferred = [30000, 40000, 50000, 100000, 200000];
  const liveRanges = (mobiles?.length ? indexablePricePages(mobiles) : [])
    .filter((p) => p.max === null || preferred.includes(p.max))
    .map((p) => ({
      name: p.max !== null ? `Under Rs ${p.max.toLocaleString("en-US")}` : `Above Rs ${(p.min ?? 0).toLocaleString("en-US")}`,
      href: pricePagePath(p),
    }));
  // Keep the footer short: the cheapest budgets, then the top one.
  const priceRanges = liveRanges.length
    ? liveRanges.length > 5
      ? [...liveRanges.slice(0, 4), liveRanges[liveRanges.length - 1]]
      : liveRanges
    : fallbackRanges;

  return (
    <footer className="bg-gray-900 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Company Info */}
          <div className="md:col-span-1">
            <div className="flex items-center mb-4">
              <Smartphone className="h-8 w-8 text-primary mr-2" />
              <span className="text-xl font-bold">Mobile Price</span>
            </div>
            <p className="text-gray-400 text-sm mb-4">
              Your trusted mobile phone price comparison website. Find the best deals on smartphones from all major brands with detailed specifications and reviews.
            </p>
            
            
          </div>

          {/* Popular Brands */}
          <div>
            <h3 className="font-semibold mb-4">Popular Brands</h3>
            <ul className="space-y-2 text-sm">
              {popularBrands.map((brand) => (
                <li key={brand.slug}>
                  <Link 
                    href={`/${brand.slug}`} 
                    className="text-gray-400 hover:text-white transition-colors"
                    data-testid={`footer-brand-${brand.slug}`}
                  >
                    {brand.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-semibold mb-4">Quick Links</h3>
            <ul className="space-y-2 text-sm">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link 
                    href={link.href} 
                    className="text-gray-400 hover:text-white transition-colors"
                    data-testid={`footer-link-${link.name.toLowerCase().replace(/\s+/g, '-')}`}
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Price Ranges */}
          <div>
            <h3 className="font-semibold mb-4">Price Ranges</h3>
            <ul className="space-y-2 text-sm">
              {priceRanges.map((range) => (
                <li key={range.href}>
                  <Link 
                    href={range.href} 
                    className="text-gray-400 hover:text-white transition-colors"
                    data-testid={`footer-price-${range.name.toLowerCase().replace(/[₨\s,-]/g, '')}`}
                  >
                    {range.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="border-t border-gray-800 mt-8 pt-8">
          <div className="flex flex-col md:flex-row justify-between items-center">
            <p className="text-gray-400 text-sm">
              © {new Date().getFullYear()} Mobile Price. All rights reserved.
            </p>
            <div className="flex space-x-6 mt-4 md:mt-0 text-sm">
              <Link 
                href="/privacy" 
                className="text-gray-400 hover:text-white transition-colors"
                data-testid="footer-privacy"
              >
                Privacy Policy
              </Link>
              <Link 
                href="/terms" 
                className="text-gray-400 hover:text-white transition-colors"
                data-testid="footer-terms"
              >
                Terms of Service
              </Link>
              <Link 
                href="/sitemap" 
                className="text-gray-400 hover:text-white transition-colors"
                data-testid="footer-sitemap"
              >
                Sitemap
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
