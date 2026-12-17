import { expect, test } from 'bun:test';
import { extract } from '../src/engine';
import { samplePDF } from '../src/samples';

test('Flate distributor pages keep page order and separate shipped quantities from lot codes', () => {
  const pdf = samplePDF(2);
  expect(pdf.includes('/FlateDecode')).toBe(true);
  const doc = extract(pdf);
  expect(doc.pages).toBe(2);
  expect(doc.items).toHaveLength(12);
  expect(doc.items[6]).toMatchObject({
    source_page: 2,
    sku: 'FT-700',
    quantity_shipped: 24,
    lot_number: 'L-4307',
  });
  expect(doc.warnings).toEqual([]);
});
