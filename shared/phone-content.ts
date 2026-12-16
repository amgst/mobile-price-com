// Data-driven page content for phone and brand pages.
//
// Everything here is built only from facts already stored for a phone (price,
// specs, release date) and from how those facts compare with the rest of the
// catalogue. Nothing is invented: no ratings, no review counts, no claims that
// the data doesn't support. A sentence or FAQ is left out when the fact it
// needs is missing, so each page says something different and true.
//
// Used by both the server (pre-rendered HTML + JSON-LD) and the React client,
// so it must stay free of browser-only and Node-only imports.

export interface PhoneLike {
  id?: string;
  slug: string;
  name: string;
  brand: string;
  releaseDate?: string | null;
  price?: string | null;
  pricePkr?: number | null;
  ramGb?: number | null;
  storageGb?: number | null;
  batteryMah?: number | null;
  screenInches?: string | number | null;
  launchYear?: number | null;
  shortSpecs?: {
    ram?: string;
    storage?: string;
    camera?: string;
    battery?: string;
    display?: string;
    processor?: string;
  } | null;
  specifications?: { category: string; specs: { feature: string; value: string }[] }[] | null;
  dimensions?: { height?: string; width?: string; thickness?: string; weight?: string } | null;
}

export interface Faq {
  question: string;
  answer: string;
}

export function currentYear(): number {
  return new Date().getFullYear();
}

export function brandDisplayName(brand: string): string {
  if (!brand) return "";
  const special: Record<string, string> = {
    oneplus: "OnePlus",
    iqoo: "iQOO",
    zte: "ZTE",
    htc: "HTC",
    tcl: "TCL",
    lg: "LG",
    hmd: "HMD",
  };
  const key = brand.toLowerCase();
  if (special[key]) return special[key];
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function fullPhoneName(phone: Pick<PhoneLike, "name" | "brand">): string {
  const brand = brandDisplayName(phone.brand);
  return phone.name.toLowerCase().startsWith(phone.brand.toLowerCase())
    ? phone.name
    : `${brand} ${phone.name}`;
}

export function stripHtml(value: string): string {
  return String(value ?? "")
    .replace(/<br\s*\/?>/gi, ", ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatPkr(amount: number): string {
  return `Rs ${amount.toLocaleString("en-US")}`;
}

// Prefer the verified numeric price; otherwise take the first number in the
// free-text price (the lower bound of a range like "Rs 119,000 - 139,000").
export function getPricePkr(phone: PhoneLike): number | null {
  if (typeof phone.pricePkr === "number" && phone.pricePkr > 0) return phone.pricePkr;
  const match = (phone.price || "").match(/\d[\d,]*/);
  if (!match) return null;
  const value = parseInt(match[0].replace(/,/g, ""), 10);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function isEstimatedPrice(phone: PhoneLike): boolean {
  return typeof phone.pricePkr !== "number" && /est|expected|approx/i.test(phone.price || "");
}

export type PriceTier = "budget" | "mid-range" | "upper mid-range" | "flagship";

export function priceTier(pkr: number): PriceTier {
  if (pkr < 40000) return "budget";
  if (pkr < 100000) return "mid-range";
  if (pkr < 200000) return "upper mid-range";
  return "flagship";
}

// Rounded bands that people actually search for ("phones under 50000").
export const PRICE_BANDS = [25000, 40000, 50000, 70000, 100000, 150000, 200000, 300000];

export function priceBandFor(pkr: number): number | null {
  for (const band of PRICE_BANDS) {
    if (pkr <= band) return band;
  }
  return null;
}

function allSpecs(phone: PhoneLike): { category: string; feature: string; value: string }[] {
  const out: { category: string; feature: string; value: string }[] = [];
  for (const group of phone.specifications || []) {
    for (const spec of group.specs || []) {
      if (!spec || !spec.value) continue;
      out.push({ category: group.category || "", feature: spec.feature || "", value: stripHtml(spec.value) });
    }
  }
  return out;
}

export function findSpec(phone: PhoneLike, feature: RegExp, category?: RegExp): string | undefined {
  const hit = allSpecs(phone).find(
    (s) => feature.test(s.feature) && (!category || category.test(s.category)),
  );
  return hit?.value || undefined;
}

// true / false when the specs say so, undefined when we simply don't know.
export function supports5G(phone: PhoneLike): boolean | undefined {
  const network = allSpecs(phone).filter(
    (s) => /network|technology|connectivity|bands?/i.test(s.category) || /technology|network|5g|bands?/i.test(s.feature),
  );
  if (network.length === 0) {
    if (/\b5G\b/i.test(phone.name)) return true;
    return undefined;
  }
  const text = network.map((s) => `${s.feature} ${s.value}`).join(" ");
  if (/\b5G\b/i.test(text) && !/no\s*5G|5G\s*:\s*no/i.test(text)) return true;
  if (/\b5G\b/i.test(phone.name)) return true;
  if (/\b4G\b|LTE/i.test(text)) return false;
  return undefined;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const m = value.match(/\d+(\.\d+)?/);
    if (m) return parseFloat(m[0]);
  }
  return null;
}

export function batteryMah(phone: PhoneLike): number | null {
  if (phone.batteryMah) return phone.batteryMah;
  const fromShort = phone.shortSpecs?.battery?.match(/(\d{3,5})\s*mAh/i);
  if (fromShort) return parseInt(fromShort[1], 10);
  const spec = findSpec(phone, /capacity|battery/i);
  const fromSpec = spec?.match(/(\d{3,5})\s*mAh/i);
  return fromSpec ? parseInt(fromSpec[1], 10) : null;
}

export function ramGb(phone: PhoneLike): number | null {
  if (phone.ramGb) return phone.ramGb;
  const m = phone.shortSpecs?.ram?.match(/(\d+)\s*GB/i);
  return m ? parseInt(m[1], 10) : null;
}

export function screenInches(phone: PhoneLike): number | null {
  const direct = num(phone.screenInches);
  if (direct) return direct;
  const m = phone.shortSpecs?.display?.match(/(\d+(\.\d+)?)\s*(\"|inch|in\b|”)/i);
  return m ? parseFloat(m[1]) : null;
}

export function releaseYear(phone: PhoneLike): number | null {
  if (phone.launchYear) return phone.launchYear;
  const m = (phone.releaseDate || "").match(/(19|20)\d{2}/);
  return m ? parseInt(m[0], 10) : null;
}

export function readableReleaseDate(phone: PhoneLike): string | null {
  const raw = (phone.releaseDate || "").trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (iso) {
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const month = months[parseInt(iso[2], 10) - 1];
    return month ? `${month} ${iso[1]}` : iso[1];
  }
  return raw;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] || "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function samePhone(a: PhoneLike, b: PhoneLike): boolean {
  if (a.id && b.id) return a.id === b.id;
  return a.slug === b.slug && a.brand === b.brand;
}

// The catalogue also holds tablets and smartwatches. Budget lists and
// comparisons should only put like with like.
export type DeviceType = "phone" | "tablet" | "wearable";

export function deviceType(phone: Pick<PhoneLike, "name">): DeviceType {
  const name = phone.name || "";
  if (/\bwatch\w*\b|\bband\s*\d*\b|\bbuds\w*\b/i.test(name)) return "wearable";
  if (/\bi?pad\w*\b|matepad|\btab\b|\btab\s?[a-z]?\d|\btablet\b/i.test(name)) return "tablet";
  return "phone";
}

export function phonePath(phone: Pick<PhoneLike, "brand" | "slug">): string {
  return `/${phone.brand.toLowerCase()}/${phone.slug}`;
}

// Phones from other brands closest in price: the ones a shopper actually
// weighs against this one.
export function findPriceRivals(phone: PhoneLike, catalogue: PhoneLike[], limit = 6): PhoneLike[] {
  const price = getPricePkr(phone);
  if (!price) return [];
  return catalogue
    .filter(
      (p) =>
        !samePhone(p, phone) &&
        p.brand.toLowerCase() !== phone.brand.toLowerCase() &&
        deviceType(p) === deviceType(phone),
    )
    .map((p) => ({ p, price: getPricePkr(p) }))
    .filter((x): x is { p: PhoneLike; price: number } => !!x.price && Math.abs(x.price - price) / price <= 0.25)
    .sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))
    .slice(0, limit)
    .map((x) => x.p);
}

export function buildPhoneOverview(phone: PhoneLike, catalogue: PhoneLike[] = []): string[] {
  const name = fullPhoneName(phone);
  const brand = brandDisplayName(phone.brand);
  const price = getPricePkr(phone);
  const paragraphs: string[] = [];

  // 1. What it is, when it came out and what it costs.
  const intro: string[] = [];
  const released = readableReleaseDate(phone);
  if (price) {
    const tier = priceTier(price);
    const estimate = isEstimatedPrice(phone) ? " (estimated, not yet confirmed by the brand)" : "";
    intro.push(
      `The ${name} is a ${tier} ${brand} phone priced at ${formatPkr(price)} in Pakistan${estimate}.`,
    );
  } else {
    intro.push(`The ${name} is a ${brand} phone. Its official price in Pakistan has not been confirmed yet.`);
  }
  if (released) intro.push(`It was released in ${released}.`);
  paragraphs.push(intro.join(" "));

  // 2. Where it sits against the rest of the phones we list.
  const priced = catalogue
    .filter((p) => !samePhone(p, phone))
    .map((p) => getPricePkr(p))
    .filter((p): p is number => !!p);
  if (price && priced.length >= 10) {
    const cheaper = priced.filter((p) => p < price).length;
    const share = Math.round((cheaper / priced.length) * 100);
    const band = priceBandFor(price);
    const position =
      share >= 80
        ? "one of the more expensive phones we list"
        : share <= 20
          ? "one of the most affordable phones we list"
          : `more expensive than about ${share}% of the ${priced.length} phones we list`;
    const bandText = band ? ` It falls in the under ${formatPkr(band)} bracket.` : "";
    paragraphs.push(`At this price it is ${position}.${bandText}`);
  }

  // 3. The hardware, compared with the catalogue where that says something.
  const hw: string[] = [];
  const processor = phone.shortSpecs?.processor || findSpec(phone, /chipset|processor|soc/i);
  const genericChip = !processor || /^(octa|hexa|quad)[- ]?core$/i.test(processor.trim());
  if (!genericChip) hw.push(`It runs on the ${processor}`);
  const ram = phone.shortSpecs?.ram;
  const storage = phone.shortSpecs?.storage;
  if (ram && storage) hw.push(`${hw.length ? "with" : "It has"} ${ram} of RAM and ${storage} of storage`);
  if (hw.length) paragraphs.push(`${hw.join(" ")}.`);

  const extra: string[] = [];
  const display = phone.shortSpecs?.display || findSpec(phone, /size/i, /display/i);
  const displayType = findSpec(phone, /type/i, /display/i);
  if (display) {
    extra.push(`The screen is ${stripHtml(display)}${displayType ? ` (${displayType})` : ""}.`);
  }
  const camera = phone.shortSpecs?.camera;
  const front = findSpec(phone, /front|selfie/i);
  if (camera) extra.push(`The main camera is ${camera}${front ? `, with a ${front} front camera` : ""}.`);

  const battery = batteryMah(phone);
  const charging = findSpec(phone, /charging|charge/i);
  if (battery) {
    const others = catalogue
      .filter((p) => !samePhone(p, phone))
      .map((p) => batteryMah(p))
      .filter((b): b is number => !!b);
    const mid = median(others);
    let compare = "";
    if (mid && others.length >= 10) {
      if (battery >= mid * 1.08) compare = " That is larger than most phones we list.";
      else if (battery <= mid * 0.92) compare = " That is smaller than most phones we list.";
      else compare = " That is about average for the phones we list.";
    }
    extra.push(
      `It has a ${battery.toLocaleString("en-US")} mAh battery${charging && !/^yes$/i.test(charging) ? ` with ${charging} charging` : ""}.${compare}`,
    );
  }
  const has5g = supports5G(phone);
  if (has5g === true) extra.push("It supports 5G networks.");
  if (has5g === false) extra.push("It works on 4G networks and does not support 5G.");
  if (extra.length) paragraphs.push(extra.join(" "));

  // 4. What to look at instead.
  const rivals = findPriceRivals(phone, catalogue, 3);
  if (rivals.length) {
    paragraphs.push(
      `Phones from other brands at a similar price include ${joinList(rivals.map((r) => `the ${fullPhoneName(r)}`))}.`,
    );
  }

  return paragraphs;
}

export function buildPhoneFaqs(phone: PhoneLike, catalogue: PhoneLike[] = []): Faq[] {
  const name = fullPhoneName(phone);
  const faqs: Faq[] = [];
  const price = getPricePkr(phone);

  if (price) {
    faqs.push({
      question: `What is the price of the ${name} in Pakistan?`,
      answer: `The ${name} costs ${formatPkr(price)} in Pakistan${isEstimatedPrice(phone) ? ". This is an estimate until the brand confirms an official price" : ""}. Shop prices can differ slightly from city to city.`,
    });
  }

  const released = readableReleaseDate(phone);
  if (released) {
    faqs.push({
      question: `When was the ${name} released?`,
      answer: `The ${name} was released in ${released}.`,
    });
  }

  const has5g = supports5G(phone);
  if (has5g !== undefined) {
    faqs.push({
      question: `Does the ${name} support 5G?`,
      answer: has5g
        ? `Yes, the ${name} supports 5G networks.`
        : `No, the ${name} supports 4G but not 5G.`,
    });
  }

  const ram = phone.shortSpecs?.ram;
  const storage = phone.shortSpecs?.storage;
  if (ram && storage) {
    faqs.push({
      question: `How much RAM and storage does the ${name} have?`,
      answer: `The ${name} has ${ram} of RAM and ${storage} of storage.`,
    });
  }

  const battery = batteryMah(phone);
  if (battery) {
    const charging = findSpec(phone, /charging|charge/i);
    faqs.push({
      question: `What is the battery capacity of the ${name}?`,
      answer: `The ${name} has a ${battery.toLocaleString("en-US")} mAh battery${charging && !/^yes$/i.test(charging) ? ` with ${charging} charging` : ""}.`,
    });
  }

  const processor = phone.shortSpecs?.processor || findSpec(phone, /chipset|processor|soc/i);
  if (processor && !/^(octa|hexa|quad)[- ]?core$/i.test(processor.trim())) {
    faqs.push({
      question: `Which processor does the ${name} use?`,
      answer: `The ${name} uses the ${processor}.`,
    });
  }

  const rivals = findPriceRivals(phone, catalogue, 3);
  if (rivals.length) {
    faqs.push({
      question: `What are the alternatives to the ${name} at the same price?`,
      answer: `Similarly priced phones include ${joinList(
        rivals.map((r) => {
          const p = getPricePkr(r);
          return `the ${fullPhoneName(r)}${p ? ` (${formatPkr(p)})` : ""}`;
        }),
      )}.`,
    });
  }

  return faqs;
}

export interface BrandSummary {
  count: number;
  minPrice: number | null;
  maxPrice: number | null;
  cheapest: PhoneLike | null;
  priciest: PhoneLike | null;
  newest: PhoneLike | null;
  fiveGCount: number;
  paragraphs: string[];
}

export function buildBrandSummary(brandName: string, phones: PhoneLike[]): BrandSummary {
  const priced = phones
    .map((p) => ({ p, price: getPricePkr(p) }))
    .filter((x): x is { p: PhoneLike; price: number } => !!x.price)
    .sort((a, b) => a.price - b.price);
  const cheapest = priced[0]?.p ?? null;
  const priciest = priced[priced.length - 1]?.p ?? null;
  const minPrice = priced[0]?.price ?? null;
  const maxPrice = priced[priced.length - 1]?.price ?? null;
  const newest =
    [...phones]
      .filter((p) => p.releaseDate)
      .sort((a, b) => String(b.releaseDate).localeCompare(String(a.releaseDate)))[0] ?? null;
  const fiveGCount = phones.filter((p) => supports5G(p) === true).length;

  const paragraphs: string[] = [];
  if (phones.length) {
    let first = `We list ${phones.length} ${brandName} phone${phones.length === 1 ? "" : "s"} with prices in Pakistan`;
    if (minPrice && maxPrice && minPrice !== maxPrice) {
      first += `, from ${formatPkr(minPrice)} to ${formatPkr(maxPrice)}`;
    }
    paragraphs.push(`${first}.`);
    const second: string[] = [];
    if (cheapest && priciest && cheapest !== priciest) {
      second.push(
        `The most affordable is the ${fullPhoneName(cheapest)} and the most expensive is the ${fullPhoneName(priciest)}.`,
      );
    }
    if (newest) {
      const released = readableReleaseDate(newest);
      second.push(`The newest model we list is the ${fullPhoneName(newest)}${released ? `, released in ${released}` : ""}.`);
    }
    if (fiveGCount) {
      second.push(`${fiveGCount} of these phones support 5G.`);
    }
    if (second.length) paragraphs.push(second.join(" "));
  }

  return { count: phones.length, minPrice, maxPrice, cheapest, priciest, newest, fiveGCount, paragraphs };
}

export function faqJsonLd(faqs: Faq[]): object | null {
  if (faqs.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}
