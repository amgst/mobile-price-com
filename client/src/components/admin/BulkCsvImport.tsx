import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader2, Upload, CheckCircle2, XCircle } from 'lucide-react';
import { apiRequest } from '@/lib/queryClient';

// Columns the CSV may have. Only name, brand and slug are required.
// spec_url: a page with the phone's specification table (brand site or review site).
// image_url: the main photo; when set, only this photo is used (spec pages often
// show colour dots or other phones' thumbnails rather than the phone itself).
const COLUMNS = ['name', 'brand', 'slug', 'price_pkr', 'image_url', 'spec_url', 'release_date', 'action'] as const;
type Row = Partial<Record<(typeof COLUMNS)[number], string>>;

type RowResult = { label: string; state: 'waiting' | 'working' | 'saved' | 'updated' | 'deleted' | 'failed'; note?: string };

// Small CSV parser: handles quoted fields, escaped quotes and commas inside quotes.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

function toRows(text: string): Row[] {
  const [header, ...body] = parseCsv(text.replace(/^﻿/, ''));
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return body.map((cells) => {
    const row: Row = {};
    keys.forEach((k, i) => {
      if ((COLUMNS as readonly string[]).includes(k)) row[k as keyof Row] = (cells[i] || '').trim();
    });
    return row;
  });
}

const formatPrice = (pkr: number) => `Rs ${pkr.toLocaleString('en-US')}`;

const emptyDraft = () => ({
  model: '', releaseDate: '', ramGb: null, storageGb: null, batteryMah: null, screenInches: null,
  launchYear: null, imageUrl: '', carouselImages: [] as string[],
  shortSpecs: { ram: '', storage: '', camera: '' },
  specifications: [] as unknown[],
  dimensions: { height: '', width: '', thickness: '', weight: '' },
  buildMaterials: { frame: '', back: '', protection: '' },
});

async function findExistingId(brand: string, slug: string): Promise<string | null> {
  try {
    const res = await apiRequest(`/api/mobiles/${encodeURIComponent(brand)}/${encodeURIComponent(slug)}`);
    const mobile = await res.json();
    return mobile?.id ?? null;
  } catch {
    return null; // 404 means it's new
  }
}

async function mirrorOne(url: string): Promise<string> {
  const res = await apiRequest('/api/admin/import/mirror-images', {
    method: 'POST',
    body: JSON.stringify({ urls: [url] }),
    headers: { 'Content-Type': 'application/json' },
  });
  const { mirrored } = (await res.json()) as { mirrored: { source: string; url: string }[] };
  const copy = mirrored.find((m) => m.source === url)?.url;
  // A link that doesn't load as a picture is refused, so the phone keeps its old photo.
  if (!copy) throw new Error('photo link did not load as an image; old photo kept');
  return copy;
}

async function importRow(row: Row): Promise<'saved' | 'updated' | 'deleted'> {
  const name = row.name || '';
  const brand = (row.brand || '').toLowerCase();
  const slug = (row.slug || '').toLowerCase();
  const action = (row.action || '').toLowerCase();
  if (!brand || !slug) throw new Error('brand and slug are required');

  // action=delete removes the phone with this brand and slug.
  if (action === 'delete') {
    const id = await findExistingId(brand, slug);
    if (!id) throw new Error('not found');
    await apiRequest(`/api/admin/mobiles/${id}`, { method: 'DELETE' });
    return 'deleted';
  }

  // An existing phone with no spec_url: change only the fields the CSV fills in,
  // so its specs and gallery stay as they are.
  if (!row.spec_url) {
    const id = await findExistingId(brand, slug);
    if (id) {
      const patch: Record<string, unknown> = {};
      if (name) patch.name = name;
      if (row.price_pkr) {
        const pkr = Number(row.price_pkr.replace(/[^\d]/g, ''));
        if (pkr) { patch.pricePkr = pkr; patch.price = formatPrice(pkr); }
      }
      if (row.release_date) patch.releaseDate = row.release_date.trim();
      if (row.image_url) patch.imageUrl = await mirrorOne(row.image_url);
      if (Object.keys(patch).length === 0) throw new Error('nothing to change: fill in price_pkr, image_url, release_date or name');
      await apiRequest(`/api/admin/mobiles/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
        headers: { 'Content-Type': 'application/json' },
      });
      return 'updated';
    }
  }
  if (!name) throw new Error('name is required for a new phone');

  // 1) Specs from the spec page, if one is given.
  let draft: any = emptyDraft();
  if (row.spec_url) {
    const res = await apiRequest('/api/admin/import/url', {
      method: 'POST',
      body: JSON.stringify({ url: row.spec_url }),
      headers: { 'Content-Type': 'application/json' },
    });
    draft = { ...draft, ...(await res.json()) };
  }

  // 2) The CSV wins for identity, price, date and photo.
  const pricePkr = row.price_pkr ? Number(row.price_pkr.replace(/[^\d]/g, '')) || null : draft.pricePkr ?? null;
  const mainSource = row.image_url || draft.imageUrl || '';
  const wanted = row.image_url ? [row.image_url] : Array.from(new Set([draft.imageUrl].filter(Boolean)));

  let mainImage = mainSource;
  let gallery: string[] = wanted;
  if (wanted.length > 0) {
    const mirrorRes = await apiRequest('/api/admin/import/mirror-images', {
      method: 'POST',
      body: JSON.stringify({ urls: wanted }),
      headers: { 'Content-Type': 'application/json' },
    });
    const { mirrored } = (await mirrorRes.json()) as { mirrored: { source: string; url: string }[] };
    const map = new Map(mirrored.map((m) => [m.source, m.url]));
    mainImage = map.get(mainSource) || mainSource;
    gallery = wanted.map((u) => map.get(u) || u);
  }

  const existingId = await findExistingId(brand, slug);
  const payload = {
    slug,
    name,
    brand,
    model: draft.model || name.replace(new RegExp(`^${brand}\\s+`, 'i'), ''),
    imageUrl: mainImage,
    releaseDate: (row.release_date || draft.releaseDate || '').trim(),
    price: pricePkr ? formatPrice(pricePkr) : draft.price || null,
    pricePkr,
    ramGb: draft.ramGb,
    storageGb: draft.storageGb,
    batteryMah: draft.batteryMah,
    screenInches: draft.screenInches,
    launchYear: draft.launchYear,
    shortSpecs: draft.shortSpecs,
    carouselImages: gallery.length > 0 ? gallery : [mainImage].filter(Boolean),
    specifications: draft.specifications,
    dimensions: draft.dimensions,
    buildMaterials: draft.buildMaterials,
  };

  await apiRequest(existingId ? `/api/admin/mobiles/${existingId}` : '/api/admin/mobiles', {
    method: existingId ? 'PUT' : 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
  return existingId ? 'updated' : 'saved';
}

export function BulkCsvImport() {
  const [results, setResults] = useState<RowResult[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const queryClient = useQueryClient();

  const handleFile = async (file: File) => {
    setError('');
    const rows = toRows(await file.text());
    if (rows.length === 0) {
      setError(`No rows found. The first line must be the column names: ${COLUMNS.join(', ')}`);
      return;
    }
    const list: RowResult[] = rows.map((r) => ({ label: r.name || r.slug || '(no name)', state: 'waiting' }));
    setResults(list);
    setRunning(true);
    for (let i = 0; i < rows.length; i++) {
      setResults((prev) => prev.map((r, j) => (j === i ? { ...r, state: 'working' } : r)));
      try {
        const outcome = await importRow(rows[i]);
        setResults((prev) => prev.map((r, j) => (j === i ? { ...r, state: outcome } : r)));
      } catch (e) {
        const note = e instanceof Error ? e.message : 'Failed';
        setResults((prev) => prev.map((r, j) => (j === i ? { ...r, state: 'failed', note } : r)));
      }
    }
    setRunning(false);
    queryClient.invalidateQueries({ queryKey: ['/api/admin/import/status'] });
    queryClient.invalidateQueries({ queryKey: ['/api/mobiles'] });
  };

  const done = results.filter((r) => r.state === 'saved' || r.state === 'updated' || r.state === 'deleted').length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Upload className="h-5 w-5" />
          Bulk import from CSV
        </CardTitle>
        <CardDescription>
          Columns: {COLUMNS.join(', ')}. Brand and slug find the phone. Specs are read from spec_url; the CSV's
          price, photo and date win. An existing phone with no spec_url only gets the fields you fill in. Put
          delete in the action column to remove that phone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={running}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = '';
          }}
          className="block text-sm"
        />
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {results.length > 0 && (
          <div className="space-y-1 text-sm">
            <p className="font-medium">
              {running ? 'Importing' : 'Finished'}: {done} of {results.length} done
            </p>
            {results.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                {r.state === 'working' && <Loader2 className="h-4 w-4 animate-spin" />}
                {(r.state === 'saved' || r.state === 'updated' || r.state === 'deleted') && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                {r.state === 'failed' && <XCircle className="h-4 w-4 text-red-600" />}
                {r.state === 'waiting' && <span className="inline-block h-4 w-4" />}
                <span>{r.label}</span>
                <span className="text-muted-foreground">
                  {r.state === 'saved' ? 'added' : r.state === 'updated' ? 'updated' : r.state === 'deleted' ? 'deleted' : r.state === 'failed' ? r.note : ''}
                </span>
              </div>
            ))}
          </div>
        )}
        <Button variant="outline" size="sm" disabled={running} asChild>
          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(COLUMNS.join(',') + '\n')}`}
            download="phones-template.csv"
          >
            Download empty template
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}
