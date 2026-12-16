import { useQuery } from "@tanstack/react-query";
import { getPricePkr, isEstimatedPrice } from "@shared/phone-content";
import { indexablePricePages } from "@shared/landing-pages";

interface SiteStats {
  totalMobiles: number;
  totalBrands: number;
  confirmedPrices: number;
  budgetPages: number;
}

export function useStats() {
  const { data: mobiles } = useQuery<any[]>({
    queryKey: ["/api/mobiles"],
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  const { data: brands } = useQuery<any[]>({
    queryKey: ["/api/brands"],
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  const list = mobiles || [];
  const stats: SiteStats = {
    totalMobiles: list.length,
    totalBrands: brands?.filter((b) => b.isVisible !== false)?.length || 0,
    // Phones whose price in Pakistan is a real figure, not a guessed range.
    confirmedPrices: list.filter((m) => getPricePkr(m) !== null && !isEstimatedPrice(m)).length,
    // Budget pages that have phones in them, e.g. "Mobiles under 50,000".
    budgetPages: list.length ? indexablePricePages(list).length : 0,
  };

  return stats;
}
