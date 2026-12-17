export const columns = [
  'sku',
  'description',
  'quantity_ordered',
  'quantity_shipped',
  'backordered',
  'unit',
  'lot_number',
] as const;
export type Column = (typeof columns)[number];
export type Mapping = Partial<Record<Column, string>>;
export const metadata = [
  'purchase_order',
  'shipment_date',
  'tracking_number',
  'supplier_name',
  'ship_to',
] as const;
export type Item = {
  sku: string;
  description: string;
  quantity_ordered: number | null;
  quantity_shipped: number | null;
  backordered: number | null;
  unit: string;
  lot_number: string;
  source_page: number;
  confidence: number;
  warnings: string[];
  raw_quantities: Mapping;
  reviewed?: boolean;
};
export type Slip = Record<(typeof metadata)[number], string | null> & {
  items: Item[];
  warnings: string[];
  pages: number;
  sha256: string;
};
export function quantity(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,6})?$/.test(value)) return null;
  const n = Number(value.replaceAll(',', ''));
  return Number.isSafeInteger(Math.round(n * 1e6)) ? n : null;
}
export function assess(item: Item) {
  const { quantity_ordered: o, quantity_shipped: s, backordered: b, raw_quantities: raw } = item;
  const warnings: string[] = [];
  if (
    s === null ||
    (o === null && raw.quantity_ordered !== undefined) ||
    (b === null && raw.backordered !== undefined)
  )
    warnings.push('low_confidence_qty');
  if (o !== null && s !== null && (s > o || (b !== null && Math.abs(s + b - o) > 0.0000001)))
    warnings.push('backorder_mismatch');
  if (!item.sku) warnings.push('missing_sku');
  item.warnings = warnings;
  item.confidence = warnings.includes('low_confidence_qty')
    ? 0.35
    : warnings.length
      ? 0.62
      : o === null
        ? 0.86
        : 0.98;
  return item;
}
