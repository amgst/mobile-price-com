import { generateOGImageUrl } from "@/lib/seo-utils";
import { buildPhoneFaqs, faqJsonLd, getPricePkr } from "@shared/phone-content";

interface WebsiteSchema {
  "@context": "https://schema.org";
  "@type": "WebSite";
  name: string;
  url: string;
  description: string;
  potentialAction: {
    "@type": "SearchAction";
    target: string;
    "query-input": string;
  };
}

interface ProductSchema {
  "@context": "https://schema.org";
  "@type": "Product";
  name: string;
  description: string;
  image: string[];
  brand: {
    "@type": "Brand";
    name: string;
  };
  offers: {
    "@type": "Offer";
    price: string;
    priceCurrency: string;
    availability: string;
    url?: string;
  };
  aggregateRating?: {
    "@type": "AggregateRating";
    ratingValue: string;
    reviewCount: string;
  };
}

interface BreadcrumbSchema {
  "@context": "https://schema.org";
  "@type": "BreadcrumbList";
  itemListElement: {
    "@type": "ListItem";
    position: number;
    name: string;
    item: string;
  }[];
}

interface FAQSchema {
  "@context": "https://schema.org";
  "@type": "FAQPage";
  mainEntity: {
    "@type": "Question";
    name: string;
    acceptedAnswer: {
      "@type": "Answer";
      text: string;
    };
  }[];
}

interface ReviewSchema {
  "@context": "https://schema.org";
  "@type": "Review";
  reviewRating: {
    "@type": "Rating";
    ratingValue: string;
    bestRating: string;
  };
  author: {
    "@type": "Person";
    name: string;
  };
  reviewBody: string;
  datePublished: string;
}

interface OrganizationSchema {
  "@context": "https://schema.org";
  "@type": "Organization";
  name: string;
  url: string;
  logo: string;
  description: string;
  sameAs?: string[];
}

interface ArticleSchema {
  "@context": "https://schema.org";
  "@type": "BlogPosting";
  headline: string;
  description: string;
  image: string[];
  datePublished: string;
  author: {
    "@type": "Organization";
    name: string;
  };
  publisher: {
    "@type": "Organization";
    name: string;
    logo: {
      "@type": "ImageObject";
      url: string;
    };
  };
  mainEntityOfPage: {
    "@type": "WebPage";
    "@id": string;
  };
}

interface CollectionPageSchema {
  "@context": "https://schema.org";
  "@type": "CollectionPage";
  name: string;
  description: string;
  url: string;
  mainEntity: {
    "@type": "ItemList";
    numberOfItems: number;
    itemListElement: {
      "@type": "Product";
      position: number;
      name: string;
      url: string;
      image: string;
      offers: {
        "@type": "Offer";
        price: string;
        priceCurrency: string;
      };
    }[];
  };
}

export function generateWebsiteSchema(): WebsiteSchema {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Mobile Price",
    url: import.meta.env.VITE_SITE_URL || "https://mobile-price.com",
    description: "Pakistan's trusted mobile phone price comparison website",
    potentialAction: {
      "@type": "SearchAction",
      target: `${import.meta.env.VITE_SITE_URL || "https://mobile-price.com"}/search?q={search_term_string}`,
      "query-input": "required name=search_term_string"
    }
  };
}

export function generateProductSchema(mobile: any): ProductSchema {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: mobile.name,
    description: `${mobile.name} with ${mobile.shortSpecs?.ram} RAM, ${mobile.shortSpecs?.storage} storage, ${mobile.shortSpecs?.camera} camera. Complete specifications and price in Pakistan.`,
    image: mobile.carouselImages && mobile.carouselImages.length > 0 
      ? mobile.carouselImages 
      : [generateOGImageUrl(mobile)],
    brand: {
      "@type": "Brand",
      name: mobile.brand
    },
    offers: {
      "@type": "Offer",
      price: String(getPricePkr(mobile) ?? 0),
      priceCurrency: "PKR",
      availability: "https://schema.org/InStock",
      url: `${import.meta.env.VITE_SITE_URL || "https://mobile-price.com"}/${mobile.brand.toLowerCase()}/${mobile.slug}`
    }
    // No aggregateRating: we don't collect user ratings, and publishing a
    // made-up rating breaks Google's review snippet rules.
  };
}

export function generateBreadcrumbSchema(breadcrumbs: { label: string; href: string }[]): BreadcrumbSchema {
  const baseUrl = import.meta.env.VITE_SITE_URL || "https://mobile-price.com";
  
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.label,
      item: `${baseUrl}${crumb.href}`
    }))
  };
}

// FAQ answers come from the phone's own data, so every page has different,
// accurate answers (see shared/phone-content.ts).
export function generateFAQSchema(mobile: any, catalogue: any[] = []): FAQSchema | null {
  return faqJsonLd(buildPhoneFaqs(mobile, catalogue)) as FAQSchema | null;
}

export function generateArticleSchema(post: {
  title: string;
  metaDescription: string;
  coverImage: string;
  publishedAt: string | Date;
  slug: string;
}): ArticleSchema {
  const baseUrl = import.meta.env.VITE_SITE_URL || "https://mobile-price.com";
  const publishedDate =
    typeof post.publishedAt === "string" ? post.publishedAt : post.publishedAt.toISOString();

  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.metaDescription,
    image: [post.coverImage],
    datePublished: publishedDate,
    author: {
      "@type": "Organization",
      name: "Mobile Price",
    },
    publisher: {
      "@type": "Organization",
      name: "Mobile Price",
      logo: {
        "@type": "ImageObject",
        url: `${baseUrl}/logo.png`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${baseUrl}/blog/${post.slug}`,
    },
  };
}

export function generateOrganizationSchema(): OrganizationSchema {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Mobile Price",
    url: import.meta.env.VITE_SITE_URL || "https://mobile-price.com",
    logo: `${import.meta.env.VITE_SITE_URL || "https://mobile-price.com"}/logo.png`,
    description: "Pakistan's most trusted mobile phone price comparison website providing latest mobile prices, specifications, reviews and comparisons."
  };
}

export function generateCollectionPageSchema(brand: any, mobiles: any[]): CollectionPageSchema {
  const baseUrl = import.meta.env.VITE_SITE_URL || "https://mobile-price.com";
  
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${brand.name} Mobile Phones in Pakistan`,
    description: `Complete collection of ${brand.name} mobile phones with latest prices and specifications in Pakistan.`,
    url: `${baseUrl}/${brand.slug}`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: mobiles.length,
      itemListElement: mobiles.slice(0, 20).map((mobile, index) => ({
        "@type": "Product",
        position: index + 1,
        name: mobile.name,
        url: `${baseUrl}/${brand.slug}/${mobile.slug}`,
        image: generateOGImageUrl(mobile),
        offers: {
          "@type": "Offer",
          price: String(getPricePkr(mobile) ?? 0),
          priceCurrency: "PKR"
        }
      }))
    }
  };
}
