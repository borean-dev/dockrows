import { test, expect } from 'bun:test';
import { extract } from '../src/engine';

function pdf(content: string) {
  return `%PDF-1.4\n1 0 obj << /Type /Page /Contents 2 0 R >> endobj\n2 0 obj << /Length ${content.length} >> stream\n${content}\nendstream\nendobj\n%%EOF`;
}
test('uncompressed TJ kerning, escaped strings, TD and out-of-order X runs on a noisy baseline', () => {
  const d = extract(
    pdf(String.raw`BT /F1 10 Tf 50 710 Td [(P) 15 (O: 3821)] TJ
    0 -30 TD (SKU) Tj 70 0 Td (Description) Tj 210 0 Td (Shipped) Tj
    1 0 0 1 330 660 Tm <3132> Tj 1 0 0 1 50 659 Tm (A-12) Tj 70 2 Td (Nut \(steel\)) Tj ET`),
  );
  expect(d.purchase_order).toBe('3821');
  expect(d.items[0]).toMatchObject({ sku: 'A-12', description: 'Nut (steel)', quantity_shipped: 12 });
});
test('image-only page requires OCR rather than inventing rows', () => {
  const d = extract(pdf('q /Im0 Do Q'));
  expect(d.items).toEqual([]);
  expect(d.warnings).toContain('scanned_pdf_no_text');
});
