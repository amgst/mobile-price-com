import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, Smartphone, Camera, Battery, Cpu, HardDrive, Wifi } from "lucide-react";
import { getProductImageUrl, PRODUCT_IMAGE_PLACEHOLDER_DATA_URI } from "@/lib/product-image";
import type { Mobile } from "@shared/schema";
import {
  buildPhoneFaqs,
  buildPhoneOverview,
  formatPkr,
  getPricePkr,
  isEstimatedPrice,
  priceTier,
} from "@shared/phone-content";

interface RichContentProps {
  mobile: Mobile;
  // Every phone we list, used to say how this phone compares. Optional so the
  // components still render (with less detail) while it loads.
  catalogue?: Mobile[];
}

export function TechnicalHighlights({ mobile }: RichContentProps) {
  const highlights = [
    {
      icon: <Cpu className="w-5 h-5" />,
      title: "Processor",
      value: mobile.shortSpecs.processor || "Advanced Chipset",
      description: "High-performance processing power"
    },
    {
      icon: <Camera className="w-5 h-5" />,
      title: "Camera",
      value: mobile.shortSpecs.camera,
      description: "Professional photography capabilities"
    },
    {
      icon: <HardDrive className="w-5 h-5" />,
      title: "Storage",
      value: `${mobile.shortSpecs.ram} + ${mobile.shortSpecs.storage}`,
      description: "Memory and storage capacity"
    },
    {
      icon: <Battery className="w-5 h-5" />,
      title: "Battery",
      value: mobile.shortSpecs.battery || "All-day battery",
      description: "Long-lasting power performance"
    }
  ];

  return (
    <section className="mb-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Key Highlights</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {highlights.map((highlight, index) => (
          <Card key={index} className="border-l-4 border-l-blue-500">
            <CardContent className="p-4">
              <div className="flex items-start space-x-3">
                <div className="text-blue-600 mt-1">{highlight.icon}</div>
                <div className="flex-1">
                  <h3 className="font-semibold text-gray-900 text-sm">{highlight.title}</h3>
                  <p className="text-lg font-bold text-gray-900 mt-1">{highlight.value}</p>
                  <p className="text-xs text-gray-600 mt-1">{highlight.description}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

export function PriceAnalysis({ mobile, catalogue = [] }: RichContentProps) {
  const price = getPricePkr(mobile);
  if (!price) return null;

  const tier = priceTier(price);
  const others = catalogue
    .filter((m) => m.id !== mobile.id)
    .map((m) => getPricePkr(m))
    .filter((p): p is number => !!p);
  const cheaper = others.filter((p) => p < price).length;
  const share = others.length >= 10 ? Math.round((cheaper / others.length) * 100) : null;

  return (
    <section className="mb-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Price in Pakistan</h2>
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <p className="text-3xl font-bold text-green-600">{formatPkr(price)}</p>
            <Badge variant="secondary" className="capitalize">{tier}</Badge>
            {isEstimatedPrice(mobile) && <Badge variant="outline">Estimated</Badge>}
          </div>
          {share !== null && (
            <p className="text-gray-700">
              Priced higher than about {share}% of the {others.length} phones we list.
            </p>
          )}
          <p className="text-sm text-gray-500 mt-2">
            Shop prices can differ slightly between cities and retailers.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}

export function FrequentlyAskedQuestions({ mobile, catalogue = [] }: RichContentProps) {
  const faqs = buildPhoneFaqs(mobile as any, catalogue as any);
  if (faqs.length === 0) return null;

  return (
    <section className="mb-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Frequently Asked Questions</h2>
      <div className="space-y-4">
        {faqs.map((faq, index) => (
          <Card key={index}>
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
  );
}

export function ComparisonSuggestions({ mobile, relatedMobiles }: RichContentProps & { relatedMobiles?: Mobile[] }) {
  if (!relatedMobiles || relatedMobiles.length <= 1) return null;

  const suggestions = relatedMobiles
    .filter(related => related.id !== mobile.id)
    .slice(0, 3);

  return (
    <section className="mb-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Compare with Similar Models</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {suggestions.map((suggestion) => (
          <Card key={suggestion.id} className="hover:shadow-md transition-shadow">
            <CardContent className="p-4">
              <div className="flex items-center space-x-3 mb-3">
                <img 
                  src={getProductImageUrl(suggestion.imageUrl)}
                  alt={suggestion.name}
                  className="w-12 h-12 object-cover rounded"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src !== PRODUCT_IMAGE_PLACEHOLDER_DATA_URI) {
                      target.src = PRODUCT_IMAGE_PLACEHOLDER_DATA_URI;
                    }
                  }}
                />
                <div>
                  <h3 className="font-semibold text-gray-900 text-sm">{suggestion.name}</h3>
                  <p className="text-green-600 font-bold">{suggestion.price}</p>
                </div>
              </div>
              <div className="space-y-1 text-xs text-gray-600">
                <div className="flex justify-between">
                  <span>RAM:</span>
                  <span>{suggestion.shortSpecs.ram}</span>
                </div>
                <div className="flex justify-between">
                  <span>Camera:</span>
                  <span>{suggestion.shortSpecs.camera}</span>
                </div>
                <div className="flex justify-between">
                  <span>Storage:</span>
                  <span>{suggestion.shortSpecs.storage}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

// Plain, factual overview built from the phone's own data. Replaces the old
// "Expert Review", which showed the same made-up rating, pros and cons on
// every phone.
export function PhoneOverview({ mobile, catalogue = [] }: RichContentProps) {
  const paragraphs = buildPhoneOverview(mobile as any, catalogue as any);
  if (paragraphs.length === 0) return null;
  return (
    <section className="mb-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-6">{mobile.name} Overview</h2>
      <Card>
        <CardContent className="p-6 space-y-3">
          {paragraphs.map((p, i) => (
            <p key={i} className="text-gray-700">{p}</p>
          ))}
        </CardContent>
      </Card>
    </section>
  );
}
