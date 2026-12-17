import { test, expect } from 'bun:test';
import { extract } from '../src/engine';
import { samplePDF } from '../src/samples';

test('a blurred count stays unknown, not a numeric prefix or an inferred balance', () => {
  const d = extract(samplePDF(0));
  expect(d).toMatchObject({
    purchase_order: 'PO-48291',
    shipment_date: '2026-09-14',
    supplier_name: 'Summit Supply Co.',
    ship_to: 'Westbridge Logistics',
    tracking_number: '1Z84R72E0394829031',
  });
  expect(d.items[2]).toMatchObject({ quantity_shipped: null, warnings: ['low_confidence_qty'] });
  expect(d.items[2].confidence).toBeLessThan(0.6);
});
test('PO absence, contradictory and consistent backorders are distinguishable', () => {
  const d = extract(
    'Delivery note\nSKU | Description | Qty Ordered | Qty Shipped | B/O\nX1 | Nuts | 20 | 12 | 5\nX2 | Bolts | 20 | 0 | 20',
  );
  expect(d.warnings).toContain('missing_po');
  expect(d.items[0].warnings).toContain('backorder_mismatch');
  expect(d.items[1].warnings).toEqual([]);
  expect(extract(samplePDF(1)).items[1].warnings).toContain('backorder_mismatch');
});
