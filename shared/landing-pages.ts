// Price-band pages ("mobiles under Rs 50,000") and phone-vs-phone comparison
// pages. Like phone-content.ts, every sentence here comes from data we store
// for the phones; a line is dropped when the data it needs is missing.
//
// Shared by the server (pre-rendered HTML) and the React client.

import {
  type Faq,
  type PhoneLike,
  batteryMah,
  brandDisplayName,
  deviceType,
  findPriceRivals,
  findSpec,
  formatPkr,
  fullPhoneName,
  getPricePkr,
  isEstimatedPrice,
  phonePath,
  ramGb,
  readableReleaseDate,
  screenInches,
  stripHtml,
  supports5G,
} from "./phone-content.js";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] || "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function storageGb(phone: PhoneLike): number | null {
  if (phone.storageGb) return phone.storageGb;
  const m = phone.shortSpecs?.storage?.match(/(\d+)\s*(GB|TB)/i);
  if (!m) return null;
  const value = parseInt(m[1], 10);
  return /TB/i.test(m[2]) ? value * 1024 : value;
}

export function mainCameraMp(phone: PhoneLike): number | null {
  const text = phone.shortSpecs?.camera || findSpec(phone, /main|primary|rear|triple|dual|quad|single/i, /camera/i) || "";
  const m = text.match(/(\d+(\.\d+)?)\s*MP/i);
  return m ? parseFloat(m[1]) : null;
}

export function processorName(phone: PhoneLike): string | null {
  const value = phone.shortSpecs?.processor || findSpec(phone, /chipset|processor|soc/i);
  if (!value) return null;
  const clean = stripHtml(value);
  if (/^(octa|hexa|quad)[- ]?core$/i.test(clean)) return null;
  return clean;
}

function releaseKey(phone: PhoneLike): string {
  return String(phone.releaseDate || "");
}

function gbText(gb: number): string {
  return gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024} TB` : `${gb} GB`;
}

// ---------------------------------------------------------------------------
// Price-band pages
// ---------------------------------------------------------------------------

export interface PricePageDef {
  slug: string; // used as the whole path: /mobiles-under-50000
  min: number | null; // exclusive lower bound (only for "above" pages)
  max: number | null; // inclusive upper bound
  label: string; // "under Rs 50,000"
}

// The budgets people in Pakistan search for most.
const UNDER = [15000, 20000, 25000, 30000, 40000, 50000, 60000, 70000, 80000, 100000, 150000, 200000];

export const PRICE_PAGES: PricePageDef[] = [
  ...UNDER.map((max) => ({ slug: `mobiles-under-${max}`, min: null, max, label: `under ${formatPkr(max)}` })),
  { slug: "mobiles-above-200000", min: 200000, max: null, label: `above ${formatPkr(200000)}` },
];

// A page needs this many phones before we publish it in the sitemap and let
// search engines index it.
export const MIN_PHONES_FOR_PRICE_PAGE = 3;
// Price pages list phones only; tablets and smartwatches are left out.

export function pricePagePath(def: PricePageDef): string {
  return `/${def.slug}`;
}

export function findPricePage(slug: string): PricePageDef | undefined {
  return PRICE_PAGES.find((p) => p.slug === slug.toLowerCase());
}

export function phonesForPricePage(def: PricePageDef, catalogue: PhoneLike[]): PhoneLike[] {
  return catalogue
    .filter((p) => deviceType(p) === "phone")
    .map((p) => ({ p, price: getPricePkr(p) }))
    .filter((x): x is { p: PhoneLike; price: number } => {
      if (!x.price) return false;
      if (def.max !== null && x.price > def.max) return false;
      if (def.min !== null && x.price <= def.min) return false;
      return true;
    })
    // Most phone for the money first: highest price within the budget.
    .sort((a, b) => b.price - a.price || releaseKey(b.p).localeCompare(releaseKey(a.p)))
    .map((x) => x.p);
}

export interface PricePick {
  label: string; // "Biggest battery"
  phrase: string; // "the biggest battery", for use inside a sentence
  phone: PhoneLike;
  detail: string; // "6,000 mAh"
}

export interface PricePageContent {
  def: PricePageDef;
  title: string;
  h1: string;
  description: string;
  phones: PhoneLike[];
  paragraphs: string[];
  picks: PricePick[];
  faqs: Faq[];
  indexable: boolean;
  related: PricePageDef[];
}

function pickMax(
  phones: PhoneLike[],
  value: (p: PhoneLike) => number | null,
): { phone: PhoneLike; value: number } | null {
  let best: { phone: PhoneLike; value: number } | null = null;
  for (const phone of phones) {
    const v = value(phone);
    if (v === null || v === undefined) continue;
    if (!best || v > best.value) best = { phone, value: v };
  }
  return best;
}

export function buildPricePage(def: PricePageDef, catalogue: PhoneLike[]): PricePageContent {
  const phones = phonesForPricePage(def, catalogue);
  const n = phones.length;
  const labelCap = def.label.charAt(0).toUpperCase() + def.label.slice(1);

  const title = `Mobile Phones ${labelCap} in Pakistan${n ? ` - ${n} Models` : ""}`;
  const h1 = `Mobile phones ${def.label} in Pakistan`;
  const description = n
    ? `Compare ${n} mobile phones ${def.label} in Pakistan by price, battery, RAM, camera and 5G support.`
    : `Mobile phones ${def.label} in Pakistan.`;

  const prices = phones.map((p) => getPricePkr(p)!).sort((a, b) => a - b);
  const cheapest = phones[phones.length - 1];
  const brands = Array.from(new Set(phones.map((p) => p.brand.toLowerCase())));
  const fiveG = phones.filter((p) => supports5G(p) === true);
  const newest = [...phones].filter((p) => p.releaseDate).sort((a, b) => releaseKey(b).localeCompare(releaseKey(a)))[0];
  const battery = pickMax(phones, batteryMah);
  const ram = pickMax(phones, ramGb);
  const storage = pickMax(phones, storageGb);
  const camera = pickMax(phones, mainCameraMp);
  const screen = pickMax(phones, screenInches);

  const paragraphs: string[] = [];
  if (n) {
    const brandNames = brands.map(brandDisplayName);
    paragraphs.push(
      `We list ${n} mobile phone${n === 1 ? "" : "s"} ${def.label} in Pakistan` +
        (prices.length > 1 ? `, priced from ${formatPkr(prices[0])} to ${formatPkr(prices[prices.length - 1])}` : "") +
        `, from ${brands.length === 1 ? "one brand" : `${brands.length} brands`}: ${joinList(brandNames)}.`,
    );
    const second: string[] = [];
    if (cheapest) second.push(`The cheapest is the ${fullPhoneName(cheapest)}.`);
    if (newest) {
      const date = readableReleaseDate(newest);
      second.push(`The newest is the ${fullPhoneName(newest)}${date ? `, released in ${date}` : ""}.`);
    }
    if (fiveG.length) {
      second.push(
        fiveG.length === n
          ? `All of them support 5G.`
          : `${fiveG.length} of them support 5G${fiveG.length <= 3 ? `: the ${joinList(fiveG.map(fullPhoneName))}` : ""}.`,
      );
    } else if (phones.some((p) => supports5G(p) === false)) {
      second.push(`None of the phones in this budget that we list support 5G.`);
    }
    if (second.length) paragraphs.push(second.join(" "));
    paragraphs.push(
      `The list is sorted from the highest price to the lowest, so the phones that use most of the budget come first. Prices are what we have on record for Pakistan and can change in shops.`,
    );
  }

  const picks: PricePick[] = [];
  if (battery) picks.push({ label: "Biggest battery", phrase: "the biggest battery", phone: battery.phone, detail: `${battery.value.toLocaleString("en-US")} mAh` });
  if (ram) picks.push({ label: "Most RAM", phrase: "the most RAM", phone: ram.phone, detail: `${ram.value} GB` });
  if (storage) picks.push({ label: "Most storage", phrase: "the most storage", phone: storage.phone, detail: gbText(storage.value) });
  if (camera) picks.push({ label: "Highest resolution main camera", phrase: "the highest resolution main camera", phone: camera.phone, detail: `${camera.value} MP` });
  if (screen) picks.push({ label: "Largest screen", phrase: "the largest screen", phone: screen.phone, detail: `${screen.value} inches` });
  if (newest) {
    const date = readableReleaseDate(newest);
    if (date) picks.push({ label: "Newest", phrase: "the newest release", phone: newest, detail: date });
  }

  const faqs: Faq[] = [];
  if (n) {
    // Group the picks by phone so one phone isn't named three times in a row.
    const byPhone = new Map<PhoneLike, string[]>();
    for (const p of picks.filter((p) => p.label !== "Newest").slice(0, 4)) {
      if (!byPhone.has(p.phone)) byPhone.set(p.phone, []);
      byPhone.get(p.phone)!.push(`${p.phrase} (${p.detail})`);
    }
    const pickLines = Array.from(byPhone.entries()).map(
      ([phone, things]) => `the ${fullPhoneName(phone)} has ${joinList(things)}`,
    );
    faqs.push({
      question: `Which is the best mobile phone ${def.label} in Pakistan?`,
      answer:
        `It depends on what matters most to you. Of the ${n} phones ${def.label} we list` +
        (pickLines.length ? `, ${pickLines.join("; ")}.` : ".") +
        (fiveG.length && fiveG.length < n ? ` If you want 5G, look at the ${fullPhoneName(fiveG[0])}.` : ""),
    });
    if (cheapest) {
      faqs.push({
        question: `What is the cheapest mobile phone ${def.label}?`,
        answer: `The ${fullPhoneName(cheapest)} is the lowest-priced phone in this list, at ${formatPkr(getPricePkr(cheapest)!)}.`,
      });
    }
    faqs.push({
      question: `Can I get a 5G phone ${def.label}?`,
      answer: fiveG.length
        ? `Yes. ${fiveG.length} of the phones we list in this budget support 5G, including the ${joinList(fiveG.slice(0, 3).map(fullPhoneName))}.`
        : `Not among the phones we currently list. The phones in this budget work on 4G networks.`,
    });
    if (newest) {
      const date = readableReleaseDate(newest);
      faqs.push({
        question: `What is the latest phone ${def.label}?`,
        answer: `The newest phone in this list is the ${fullPhoneName(newest)}${date ? `, released in ${date}` : ""}.`,
      });
    }
  }

  // Link only to nearby budgets that actually have phones, so no link leads to an empty page.
  const idx = PRICE_PAGES.indexOf(def);
  const related = indexablePricePages(catalogue)
    .filter((p) => p !== def)
    .sort((a, b) => Math.abs(PRICE_PAGES.indexOf(a) - idx) - Math.abs(PRICE_PAGES.indexOf(b) - idx))
    .slice(0, 4)
    .sort((a, b) => PRICE_PAGES.indexOf(a) - PRICE_PAGES.indexOf(b));

  return {
    def,
    title,
    h1,
    description,
    phones,
    paragraphs,
    picks,
    faqs,
    indexable: n >= MIN_PHONES_FOR_PRICE_PAGE,
    related,
  };
}

export function indexablePricePages(catalogue: PhoneLike[]): PricePageDef[] {
  return PRICE_PAGES.filter((def) => phonesForPricePage(def, catalogue).length >= MIN_PHONES_FOR_PRICE_PAGE);
}

// The budget page a phone belongs on: the smallest "under" page that includes it.
export function pricePageForPhone(phone: PhoneLike): PricePageDef | null {
  if (deviceType(phone) !== "phone") return null;
  const price = getPricePkr(phone);
  if (!price) return null;
  for (const def of PRICE_PAGES) {
    if (def.max !== null && price <= def.max) return def;
    if (def.min !== null && price > def.min) return def;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Comparison pages: /compare/<slug-a>-vs-<slug-b>
// ---------------------------------------------------------------------------

export function comparisonSlug(a: PhoneLike, b: PhoneLike): string {
  const [x, y] = [a.slug, b.slug].sort();
  return `${x}-vs-${y}`;
}

export function comparisonPath(a: PhoneLike, b: PhoneLike): string {
  return `/compare/${comparisonSlug(a, b)}`;
}

// Split "x-vs-y" into two phones from the catalogue. Slugs may themselves
// contain "-vs-", so try every split point.
export function parseComparisonSlug(
  slug: string,
  catalogue: PhoneLike[],
): { a: PhoneLike; b: PhoneLike } | null {
  const lower = slug.toLowerCase();
  const bySlug = new Map<string, PhoneLike>();
  for (const p of catalogue) if (!bySlug.has(p.slug.toLowerCase())) bySlug.set(p.slug.toLowerCase(), p);
  let idx = lower.indexOf("-vs-");
  while (idx !== -1) {
    const a = bySlug.get(lower.slice(0, idx));
    const b = bySlug.get(lower.slice(idx + 4));
    if (a && b && a !== b && deviceType(a) === deviceType(b) && deviceType(a) !== "wearable") return { a, b };
    idx = lower.indexOf("-vs-", idx + 1);
  }
  return null;
}

// A comparison page is only worth indexing when we can line up enough of the
// two phones' key specs. Pages where one side is mostly "-" read as thin,
// auto-generated content and pull down how Google rates the whole site.
export const MIN_SHARED_SPECS_FOR_COMPARISON = 5;

function knownKeySpecs(phone: PhoneLike): Set<string> {
  const known = new Set<string>();
  if (getPricePkr(phone)) known.add("price");
  if (readableReleaseDate(phone)) known.add("released");
  if (screenInches(phone)) known.add("screen");
  if (processorName(phone)) known.add("processor");
  if (ramGb(phone)) known.add("ram");
  if (storageGb(phone)) known.add("storage");
  if (mainCameraMp(phone)) known.add("camera");
  if (batteryMah(phone)) known.add("battery");
  if (supports5G(phone) !== undefined) known.add("5g");
  return known;
}

export function sharedKeySpecCount(a: PhoneLike, b: PhoneLike): number {
  const knownB = knownKeySpecs(b);
  let n = 0;
  for (const key of Array.from(knownKeySpecs(a))) if (knownB.has(key)) n++;
  return n;
}

export function isWorthComparing(a: PhoneLike, b: PhoneLike): boolean {
  return sharedKeySpecCount(a, b) >= MIN_SHARED_SPECS_FOR_COMPARISON;
}

// Closest price rivals that also make a comparison worth reading.
function comparableRivals(phone: PhoneLike, catalogue: PhoneLike[], limit: number): PhoneLike[] {
  return findPriceRivals(phone, catalogue, limit * 4)
    .filter((rival) => isWorthComparing(phone, rival))
    .slice(0, limit);
}

// The comparisons we link to and list in the sitemap: each phone against its
// closest rivals in price from other brands.
export function suggestedComparisons(catalogue: PhoneLike[], perPhone = 3): { a: PhoneLike; b: PhoneLike; slug: string }[] {
  const seen = new Map<string, { a: PhoneLike; b: PhoneLike; slug: string }>();
  for (const phone of catalogue) {
    if (deviceType(phone) === "wearable") continue;
    for (const rival of comparableRivals(phone, catalogue, perPhone)) {
      const slug = comparisonSlug(phone, rival);
      if (!seen.has(slug)) {
        const [a, b] = phone.slug < rival.slug ? [phone, rival] : [rival, phone];
        seen.set(slug, { a, b, slug });
      }
    }
  }
  return Array.from(seen.values());
}

export function comparisonsForPhone(phone: PhoneLike, catalogue: PhoneLike[], limit = 3): PhoneLike[] {
  if (deviceType(phone) === "wearable") return [];
  return comparableRivals(phone, catalogue, limit);
}

export interface CompareRow {
  label: string;
  a: string;
  b: string;
}

export interface SpecGroupRow {
  category: string;
  rows: CompareRow[];
}

export interface ComparisonContent {
  a: PhoneLike;
  b: PhoneLike;
  slug: string;
  path: string;
  // False when too few key specs are known for both phones: the page still
  // works for visitors but is kept out of Google's index and the sitemap.
  indexable: boolean;
  title: string;
  h1: string;
  description: string;
  paragraphs: string[];
  differences: string[];
  keyRows: CompareRow[];
  specGroups: SpecGroupRow[];
  faqs: Faq[];
  moreForA: PhoneLike[];
  moreForB: PhoneLike[];
}

function shortName(phone: PhoneLike): string {
  return fullPhoneName(phone);
}

export function buildComparison(a: PhoneLike, b: PhoneLike, catalogue: PhoneLike[] = []): ComparisonContent {
  // Always present the pair in the canonical order.
  if (b.slug < a.slug) [a, b] = [b, a];
  const nameA = shortName(a);
  const nameB = shortName(b);
  const slug = comparisonSlug(a, b);

  const priceA = getPricePkr(a);
  const priceB = getPricePkr(b);
  const batA = batteryMah(a);
  const batB = batteryMah(b);
  const ramA = ramGb(a);
  const ramB = ramGb(b);
  const stA = storageGb(a);
  const stB = storageGb(b);
  const camA = mainCameraMp(a);
  const camB = mainCameraMp(b);
  const scrA = screenInches(a);
  const scrB = screenInches(b);
  const fgA = supports5G(a);
  const fgB = supports5G(b);
  const relA = readableReleaseDate(a);
  const relB = readableReleaseDate(b);
  const cpuA = processorName(a);
  const cpuB = processorName(b);

  const paragraphs: string[] = [];
  if (priceA && priceB) {
    if (priceA === priceB) {
      paragraphs.push(`The ${nameA} and the ${nameB} cost the same in Pakistan, ${formatPkr(priceA)}.`);
    } else {
      const [hi, lo, hiP, loP] = priceA > priceB ? [nameA, nameB, priceA, priceB] : [nameB, nameA, priceB, priceA];
      const pct = Math.round(((hiP - loP) / loP) * 100);
      paragraphs.push(
        `The ${hi} costs ${formatPkr(hiP)} in Pakistan, ${formatPkr(hiP - loP)} (about ${pct}%) more than the ${lo} at ${formatPkr(loP)}.`,
      );
    }
    if (isEstimatedPrice(a) || isEstimatedPrice(b)) {
      paragraphs.push(`At least one of these prices is an estimate and may change once the phone is sold here.`);
    }
  } else if (priceA || priceB) {
    const [known, price, unknown] = priceA ? [nameA, priceA, nameB] : [nameB, priceB!, nameA];
    paragraphs.push(`The ${known} costs ${formatPkr(price)} in Pakistan. We don't have a price for the ${unknown} yet.`);
  }
  if (relA && relB) {
    paragraphs.push(
      relA === relB
        ? `Both phones were released in ${relA}.`
        : `The ${nameA} was released in ${relA} and the ${nameB} in ${relB}.`,
    );
  }

  const differences: string[] = [];
  const more = (x: number, y: number) => (x > y ? nameA : nameB);
  const less = (x: number, y: number) => (x > y ? nameB : nameA);
  if (batA && batB && batA !== batB) {
    differences.push(
      `The ${more(batA, batB)} has the bigger battery: ${Math.max(batA, batB).toLocaleString("en-US")} mAh against ${Math.min(batA, batB).toLocaleString("en-US")} mAh.`,
    );
  }
  if (ramA && ramB && ramA !== ramB) {
    differences.push(`The ${more(ramA, ramB)} has more RAM: ${Math.max(ramA, ramB)} GB against ${Math.min(ramA, ramB)} GB.`);
  }
  if (stA && stB && stA !== stB) {
    differences.push(
      `The ${more(stA, stB)} has more storage: ${gbText(Math.max(stA, stB))} against ${gbText(Math.min(stA, stB))}.`,
    );
  }
  if (camA && camB && camA !== camB) {
    differences.push(
      `The ${more(camA, camB)} has the higher resolution main camera: ${Math.max(camA, camB)} MP against ${Math.min(camA, camB)} MP. Megapixels alone don't decide photo quality.`,
    );
  }
  if (scrA && scrB && Math.abs(scrA - scrB) >= 0.1) {
    differences.push(
      `The ${more(scrA, scrB)} has the larger screen, ${Math.max(scrA, scrB)} inches against ${Math.min(scrA, scrB)} inches, so the ${less(scrA, scrB)} is the more compact choice.`,
    );
  }
  if (fgA !== undefined && fgB !== undefined && fgA !== fgB) {
    differences.push(`Only the ${fgA ? nameA : nameB} supports 5G.`);
  } else if (fgA === true && fgB === true) {
    differences.push(`Both phones support 5G.`);
  }
  if (cpuA && cpuB && cpuA !== cpuB) {
    differences.push(`The ${nameA} uses the ${cpuA}, while the ${nameB} uses the ${cpuB}.`);
  }

  const val = (v: number | null, unit: string) => (v ? `${v.toLocaleString("en-US")}${unit}` : "-");
  const keyRows: CompareRow[] = [
    { label: "Price in Pakistan", a: priceA ? formatPkr(priceA) : "-", b: priceB ? formatPkr(priceB) : "-" },
    { label: "Released", a: relA || "-", b: relB || "-" },
    { label: "Screen", a: scrA ? `${scrA} inches` : "-", b: scrB ? `${scrB} inches` : "-" },
    { label: "Processor", a: cpuA || "-", b: cpuB || "-" },
    { label: "RAM", a: val(ramA, " GB"), b: val(ramB, " GB") },
    { label: "Storage", a: stA ? gbText(stA) : "-", b: stB ? gbText(stB) : "-" },
    { label: "Main camera", a: val(camA, " MP"), b: val(camB, " MP") },
    { label: "Battery", a: val(batA, " mAh"), b: val(batB, " mAh") },
    {
      label: "5G",
      a: fgA === undefined ? "-" : fgA ? "Yes" : "No",
      b: fgB === undefined ? "-" : fgB ? "Yes" : "No",
    },
  ].filter((r) => r.a !== "-" || r.b !== "-");

  // Full specs, lined up by category and feature name.
  const groups = new Map<string, Map<string, CompareRow>>();
  const add = (phone: PhoneLike, side: "a" | "b") => {
    for (const group of phone.specifications || []) {
      const cat = group.category || "Other";
      if (!groups.has(cat)) groups.set(cat, new Map());
      const rows = groups.get(cat)!;
      for (const spec of group.specs || []) {
        if (!spec?.value) continue;
        const key = (spec.feature || "").trim();
        if (!rows.has(key)) rows.set(key, { label: key, a: "-", b: "-" });
        rows.get(key)![side] = stripHtml(spec.value);
      }
    }
  };
  add(a, "a");
  add(b, "b");
  const specGroups: SpecGroupRow[] = Array.from(groups.entries())
    .map(([category, rows]) => ({ category, rows: Array.from(rows.values()) }))
    .filter((g) => g.rows.length > 0);

  const faqs: Faq[] = [];
  if (priceA && priceB && priceA !== priceB) {
    faqs.push({
      question: `Which is cheaper, the ${nameA} or the ${nameB}?`,
      answer: `The ${priceA < priceB ? nameA : nameB} is cheaper, at ${formatPkr(Math.min(priceA, priceB))} against ${formatPkr(Math.max(priceA, priceB))}.`,
    });
  }
  if (batA && batB && batA !== batB) {
    faqs.push({
      question: `Which has the bigger battery, the ${nameA} or the ${nameB}?`,
      answer: `The ${more(batA, batB)}, with ${Math.max(batA, batB).toLocaleString("en-US")} mAh. The ${less(batA, batB)} has ${Math.min(batA, batB).toLocaleString("en-US")} mAh.`,
    });
  }
  if (ramA && ramB && ramA !== ramB) {
    faqs.push({
      question: `Which has more RAM, the ${nameA} or the ${nameB}?`,
      answer: `The ${more(ramA, ramB)} has ${Math.max(ramA, ramB)} GB of RAM, against ${Math.min(ramA, ramB)} GB on the ${less(ramA, ramB)}.`,
    });
  }
  if (fgA !== undefined && fgB !== undefined) {
    faqs.push({
      question: `Do the ${nameA} and the ${nameB} support 5G?`,
      answer:
        fgA && fgB
          ? `Yes, both support 5G.`
          : !fgA && !fgB
            ? `No, neither supports 5G. Both work on 4G networks.`
            : `Only the ${fgA ? nameA : nameB} supports 5G.`,
    });
  }

  const title = `${nameA} vs ${nameB}: Price in Pakistan and Specs Compared`;
  const h1 = `${nameA} vs ${nameB}`;
  const description =
    priceA && priceB
      ? `${nameA} (${formatPkr(priceA)}) vs ${nameB} (${formatPkr(priceB)}): compare price in Pakistan, battery, RAM, camera, screen and 5G side by side.`
      : `${nameA} vs ${nameB}: compare price in Pakistan, battery, RAM, camera, screen and 5G side by side.`;

  return {
    a,
    b,
    slug,
    path: `/compare/${slug}`,
    indexable: isWorthComparing(a, b),
    title,
    h1,
    description,
    paragraphs,
    differences,
    keyRows,
    specGroups,
    faqs,
    moreForA: comparisonsForPhone(a, catalogue, 4).filter((p) => p.slug !== b.slug).slice(0, 3),
    moreForB: comparisonsForPhone(b, catalogue, 4).filter((p) => p.slug !== a.slug).slice(0, 3),
  };
}

export { phonePath };
