import { createHash } from 'node:crypto';
import { InputError, pdfPages, type Cell, type Page } from './pdf';
import { assess, columns, quantity, type Column, type Mapping, type Slip } from './model';

const labels: Record<Column, string[]> = {
  sku: [
    'sku',
    'item',
    'itemno',
    'itemnumber',
    'itemcode',
    'productcode',
    'part',
    'partno',
    'partnumber',
    'article',
    'code',
    'productid',
    'stockcode',
  ],
  description: ['description', 'desc', 'itemdescription', 'product', 'productdescription', 'details', 'name'],
  quantity_ordered: [
    'ordered',
    'qtyordered',
    'orderedqty',
    'qtyord',
    'orderqty',
    'ord',
    'quantityordered',
    'orderedquantity',
  ],
  quantity_shipped: [
    'shipped',
    'qtyshipped',
    'shippedqty',
    'qtyship',
    'qtyshp',
    'delivered',
    'qtydelivered',
    'deliveredqty',
    'quantityshipped',
    'shippedquantity',
    'qty',
    'quantity',
    'shipqty',
    'sent',
    'packed',
  ],
  backordered: [
    'backordered',
    'backorder',
    'bo',
    'backord',
    'balance',
    'qtybo',
    'qtybackordered',
    'backorderqty',
  ],
  unit: ['unit', 'uom', 'units', 'um'],
  lot_number: ['lot', 'lotno', 'lotnumber', 'batch', 'batchno', 'batchnumber'],
};
const fields = {
  purchase_order: /^(?:purchase\s*order|p\.?\s*o\.?)(?:\s*(?:number|no\.?|#))?(?:\s*[:#=]\s*|\s+|$)/i,
  shipment_date:
    /^(?:ship(?:ment|ped)?\s*date|date\s*shipped|delivery date|dispatch date)(?:\s*[:#=]\s*|\s+|$)/i,
  tracking_number: /^(?:tracking|waybill|awb)(?:\s*(?:number|no\.?|#))?(?:\s*[:#=]\s*|\s+|$)/i,
  supplier_name: /^(?:supplier(?: name)?|vendor|ship from|from)(?:\s*[:#=]\s*|\s+|$)/i,
  ship_to: /^(?:ship\s*to|deliver\s*to|consignee|recipient)(?:\s*[:#=]\s*|\s+|$)/i,
};
function textPage(text: string): Page {
  const rows: Page = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const sep = line.includes('|') ? /\s*\|\s*/ : line.includes('\t') ? /\t/ : / {2,}/;
    rows.push(
      line
        .trim()
        .split(sep)
        .map((text, x) => ({ text: text.trim(), x, y: -rows.length })),
    );
  }
  return rows;
}
function parsePage(rows: Page, page: number, out: Slip, mapping: Mapping) {
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const known = new Map<string, Column>();
  for (const key of columns) for (const label of labels[key]) known.set(label, key);
  for (const key of columns) if (mapping[key]) known.set(normalize(mapping[key]), key);
  type Anchor = { key: Column | undefined; x: number };
  let anchors: Anchor[] = [];
  let loose = false;
  for (const [i, row] of rows.entries()) {
    if (row.length > 512 || row.some((c) => c.text.length > 16384))
      throw new InputError('Oversized document row');
    const single = row.length === 1;
    const pieces = single
      ? row[0].text
          .replace(/\b(qty|quantity)\s+(ordered|shipped|delivered)\b/gi, '$1$2')
          .replace(/\b(lot|item|part)\s+(no\.?|number|#)/gi, '$1$2')
          .split(/\s+/)
          .map((text, x) => ({ text, x }))
      : row;
    const candidate = pieces.map((c) => ({ key: known.get(normalize(c.text)), x: c.x }));
    if (
      candidate.some((c) => c.key === 'sku' || c.key === 'description') &&
      candidate.some((c) => c.key?.startsWith('quantity_'))
    ) {
      if (candidate.length > 128) throw new InputError('Too many table columns');
      anchors = candidate;
      loose = single;
      continue;
    }
    if (!anchors.length) {
      for (const c of row)
        for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
          if (out[key]) continue;
          const hit = fields[key].exec(c.text);
          if (!hit) continue;
          const inline = c.text.slice(hit[0].length).trim();
          const next = row[row.indexOf(c) + 1];
          const beside = next && !Object.values(fields).some((re) => re.test(next.text)) ? next.text : null;
          const below = rows[i + 1]?.find((n) => Math.abs(n.x - c.x) < (row[0].y <= 0 ? 0.5 : 12))?.text;
          out[key] = inline || beside || below || null;
        }
      continue;
    }
    if (
      /^(?:sub\s*total|total|notes?|received by|signature|terms|page|packing slip|delivery note)\b/i.test(
        row[0].text,
      )
    ) {
      anchors = [];
      continue;
    }
    let cells: Pick<Cell, 'x' | 'text'>[] = row;
    if (loose && single) {
      const words = row[0].text.split(/\s+/);
      const d = anchors.findIndex((a) => a.key === 'description');
      if (d >= 0 && words.length > anchors.length)
        words.splice(
          d,
          words.length - anchors.length + 1,
          words.slice(d, d + words.length - anchors.length + 1).join(' '),
        );
      cells = words.map((text, x) => ({ text, x }));
    }
    const values: Mapping = {};
    for (const c of cells) {
      const nearest = anchors.reduce((a, b) => (Math.abs(b.x - c.x) < Math.abs(a.x - c.x) ? b : a));
      if (nearest.key) values[nearest.key] = [values[nearest.key], c.text].filter(Boolean).join(' ');
    }
    if (!values.sku && !values.quantity_shipped && !values.quantity_ordered) {
      const prev = out.items.at(-1);
      if (prev?.source_page === page && values.description) prev.description += ' ' + values.description;
      continue;
    }
    if (cells.length === 1) continue;
    // Without separators a short row has no reliable quantity positions.
    if (loose && cells.length !== anchors.length) {
      delete values.quantity_ordered;
      delete values.quantity_shipped;
      delete values.backordered;
    }
    const raw: Mapping = {};
    for (const a of anchors)
      if (a.key && ['quantity_ordered', 'quantity_shipped', 'backordered'].includes(a.key))
        raw[a.key] = values[a.key] ?? '';
    out.items.push(
      assess({
        sku: values.sku ?? '',
        description: values.description ?? '',
        unit: values.unit ?? '',
        lot_number: values.lot_number ?? '',
        quantity_ordered: quantity(raw.quantity_ordered ?? ''),
        quantity_shipped: quantity(raw.quantity_shipped ?? ''),
        backordered: quantity(raw.backordered ?? ''),
        raw_quantities: raw,
        source_page: page,
        confidence: 0,
        warnings: [],
      }),
    );
    if (out.items.length > 10000) throw new InputError('Limit: 10,000 items');
  }
}
export function extract(input: Uint8Array | string, mapping: Mapping = {}): Slip {
  const bytes =
    typeof input === 'string'
      ? Buffer.from(input)
      : Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new InputError('Provide 1 byte to 10 MiB');
  const pdf = bytes.subarray(0, 5).toString() === '%PDF-';
  if (!pdf && (bytes.includes(0) || bytes.length > 1024 * 1024))
    throw new InputError('Expected PDF or UTF-8 text up to 1 MiB');
  const pages = pdf ? pdfPages(bytes) : bytes.toString().split('\f').map(textPage);
  if (pages.length > 100) throw new InputError('Limit: 100 pages');
  const out: Slip = {
    purchase_order: null,
    shipment_date: null,
    tracking_number: null,
    supplier_name: null,
    ship_to: null,
    pages: pages.length,
    items: [],
    warnings: [],
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
  pages.forEach((rows, i) => parsePage(rows, i + 1, out, mapping));
  if (pdf && pages.some((rows) => !rows.length)) out.warnings.push('scanned_pdf_no_text');
  if (!out.purchase_order) out.warnings.push('missing_po');
  if (!out.items.length) out.warnings.push('no_line_items');
  return out;
}
