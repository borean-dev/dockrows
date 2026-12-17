import { test, expect } from 'bun:test';
import { extract } from '../src/engine';
import { serialize } from '../src/engine/export';

test('spreadsheet exports neutralize formulas and preserve literal description, PO and line breaks', () => {
  const d = extract('PO: =3+4\nSKU|Description|Qty\n@SUM|washer|5');
  d.items[0].description = ' -1,"2"\n<3 & 4';
  const csv = serialize(d, 'csv');
  expect(csv).toContain("'=3+4");
  expect(csv).toContain(`"' -1,""2""\n<3 & 4"`);
  expect(serialize(d, 'tsv')).toContain("'@SUM");
  expect(serialize(d, 'xml')).toContain('&lt;3 &amp; 4');
  expect(JSON.parse(serialize(d, 'json')).items[0].sku).toBe('@SUM');
});
