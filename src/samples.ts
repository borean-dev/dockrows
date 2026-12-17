import { deflateSync } from 'node:zlib';

export const samples = [
  {
    name: 'Standard warehouse slip',
    supplier: 'Summit Supply Co.',
    po: 'PO-48291',
    file: 'Summit-PS-10482.pdf',
  },
  {
    name: 'Backordered shipment',
    supplier: 'Pacific Fasteners',
    po: 'PO-73902',
    file: 'Pacific-PS-30742.pdf',
  },
  {
    name: 'Multi-page distributor',
    supplier: 'Keystone Industrial',
    po: 'PO-18310',
    file: 'Keystone-DN-28513.pdf',
  },
];
const goods = [
  ['BX-4020', 'Corrugated boxes  24 x 18', 48, 48, 0, 'EA'],
  ['TP-1102', 'Packing tape - clear', 120, 120, 0, 'RL'],
  ['WR-3050', 'Stretch wrap  18 in', 36, '3?', 0, 'RL'],
  ['LB-2210', 'Thermal labels  4 x 6', 24, 24, 0, 'PK'],
  ['PF-8040', 'Protective foam sheets', 60, 60, 0, 'EA'],
  ['ST-6001', 'Steel strapping kit', 8, 8, 0, 'KT'],
  ['FT-700', 'Brass compression fitting', 24, 24, 0, 'EA'],
  ['CP-321', 'Copper tube', 15, 15, 0, 'EA'],
  ['SS-892', 'Steel sleeve', 48, 48, 0, 'BX'],
  ['VA-401', 'Ball valve', 8, 8, 0, 'EA'],
  ['EL-809', 'Elbow connector', 20, 20, 0, 'EA'],
  ['FL-444', 'Pipe flange', 32, 32, 0, 'EA'],
];
const fasteners = [
  ['HX-880', 'Hex bolts M8', 200, 150, 50, 'EA'],
  ['WS-480', 'Lock washers', 500, 400, 80, 'EA'],
  ['NT-311', 'Flange nuts', 300, 300, 0, 'EA'],
  ['AN-109', 'Anchors', 70, 0, 70, 'EA'],
  ['SC-111', 'Wood screws', 8, 8, 0, 'BX'],
];

// Both the browser proof and the PDF use this one set of physical page coordinates.
function draw(index: number, page: number, svg: boolean) {
  const spec = samples[index],
    number = spec.file.slice(-12, -4);
  const out: string[] = [];
  function text(x: number, y: number, value: string | number, size = 11, bold = false, gray = 0.1) {
    const str = String(value);
    out.push(
      svg
        ? `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold ? 700 : 400}" fill="hsl(0,0%,${gray * 100}%)">${str.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</text>`
        : `BT ${gray} g /F${bold ? 2 : 1} ${size} Tf 1 0 0 1 ${x} ${792 - y} Tm (${str.replace(/[()\\]/g, '\\$&')}) Tj ET`,
    );
  }
  function rect(x: number, y: number, w: number, h: number, gray = 0.12) {
    out.push(
      svg
        ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="hsl(0,0%,${gray * 100}%)"/>`
        : `${gray} g ${x} ${792 - y - h} ${w} ${h} re f`,
    );
  }
  out.push(
    svg
      ? '<path d="M38 72L58 36L78 72H66L58 57L50 72ZM72 41L90 72H82L68 48Z"/>'
      : '0 g 38 720 m 58 756 l 78 720 l 66 720 l 58 735 l 50 720 l f 72 751 m 90 720 l 82 720 l 68 744 l f',
  );
  text(98, 59, spec.supplier, 21, true);
  text(99, 74, 'INDUSTRIAL DISTRIBUTION', 9, true, 0.36);
  text(384, 57, index === 2 ? 'DELIVERY NOTE' : 'PACKING SLIP', 24, true);
  text(385, 76, `No. ${number}    /    Page ${page + 1} of ${index === 2 ? 2 : 1}`, 11, false, 0.36);
  rect(38, 96, 536, 2);
  text(38, 125, 'SHIP FROM', 10, true, 0.4);
  text(318, 125, 'SHIP TO', 10, true, 0.4);
  text(38, 146, spec.supplier, 13, true);
  text(318, 146, 'Westbridge Logistics', 13, true);
  text(38, 164, '1420 Harbor Industrial Pkwy', 12);
  text(318, 164, '800 NW Front Ave, Dock 4', 12);
  text(38, 181, 'Tacoma, WA 98421', 12);
  text(318, 181, 'Portland, OR 97209', 12);
  rect(38, 205, 536, 1, 0.75);
  rect(38, 267, 536, 1, 0.75);
  text(38, 227, 'PURCHASE ORDER', 10, true, 0.4);
  text(221, 227, 'SHIP DATE', 10, true, 0.4);
  text(385, 227, 'TRACKING NUMBER', 10, true, 0.4);
  text(38, 250, spec.po, 13, true);
  text(221, 250, '2026-09-14', 13, true);
  text(385, 250, `1Z84R72E039${4829031 + index}`, 12, true);
  const cols = [44, 120, 307, 365, 419, 458, 502];
  rect(38, 295, 536, 29, 0.91);
  ['SKU', 'Description', 'Ordered', 'Shipped', 'B/O', 'Unit', 'Lot No.'].forEach((v, i) =>
    text(cols[i], 314, v, 10, true),
  );
  const rows = index === 1 ? fasteners : goods.slice(page * 6, page * 6 + 6);
  rows.forEach((row, r) => {
    const values = [...row, `L-${4301 + r + 6 * page}`];
    if (index === 2 && r === 2 && page === 0) values[3] = 36;
    values.forEach((v, c) => text(cols[c], 348 + r * 37, v, 11, c === 0));
    rect(38, 361 + r * 37, 536, 0.8, 0.8);
  });
  text(38, 584, `Total lines: ${rows.length}`, 12, true);
  text(38, 625, 'NOTES', 10, true, 0.4);
  text(38, 645, 'Please report shortages within 48 hours of delivery.', 11);
  text(38, 695, 'Received by:', 11);
  rect(112, 696, 170, 0.8, 0.45);
  text(350, 695, 'Date:', 11);
  rect(387, 696, 123, 0.8, 0.45);
  rect(38, 730, 536, 1, 0.75);
  text(38, 755, 'Thank you for your business.', 11, false, 0.4);
  for (let x = 414; x < 569; ) {
    const width = ((x * 17) % 5) + 1;
    rect(x, 741, width, 24);
    x += width + (x % 3) + 1;
  }
  return out.join('\n');
}
export function sampleSVG(index: number, page: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" font-family="Arial,sans-serif" xml:space="preserve"><rect width="612" height="792" fill="white"/>${draw(index, page, true)}</svg>`;
}
export function samplePDF(index: number) {
  const count = index === 2 ? 2 : 1;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${count} /Kids [5 0 R ${count === 2 ? '7 0 R' : ''}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  for (let p = 0; p < count; p++) {
    const compressed = deflateSync(draw(index, p, false)).toString('latin1');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * p} 0 R >>`,
      `<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n${compressed}\nendstream`,
    );
  }
  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = ['0000000000 65535 f '];
  objects.forEach((s, i) => {
    offsets.push(`${String(pdf.length).padStart(10, '0')} 00000 n `);
    pdf += `${i + 1} 0 obj\n${s}\nendobj\n`;
  });
  return Buffer.from(
    `${pdf}xref\n0 ${offsets.length}\n${offsets.join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`,
    'latin1',
  );
}
