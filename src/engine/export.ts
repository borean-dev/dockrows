import { columns, metadata, type Slip } from './model';
export const formats = {
  json: 'application/json',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  xml: 'application/vnd.ms-excel',
};
export type Format = keyof typeof formats;
export function serialize(doc: Slip, format: Format) {
  if (format === 'json') return JSON.stringify(doc, null, 2);
  const header = [
    ...metadata,
    ...columns,
    'source_page',
    'confidence',
    'warnings',
    'document_warnings',
    'reviewed',
    'sha256',
  ];
  const values = metadata.map((k) => doc[k]);
  const rows = [
    header,
    ...doc.items.map((item) => [
      ...values,
      ...columns.map((k) => item[k]),
      item.source_page,
      item.confidence,
      item.warnings.join(';'),
      doc.warnings.join(';'),
      item.reviewed ? 'yes' : 'no',
      doc.sha256,
    ]),
  ];
  if (format === 'xml') {
    const body = rows
      .map(
        (row) =>
          '<Row>' +
          row
            .map((v) => {
              const value = String(v ?? '')
                .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
                .replaceAll('&', '&amp;')
                .replaceAll('<', '&lt;')
                .replaceAll('>', '&gt;');
              return `<Cell><Data ss:Type="${typeof v === 'number' ? 'Number' : 'String'}">${value}</Data></Cell>`;
            })
            .join('') +
          '</Row>',
      )
      .join('');
    return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Packing slip"><Table>${body}</Table></Worksheet></Workbook>`;
  }
  const sep = format === 'csv' ? ',' : '\t';
  return (
    rows
      .map((row) =>
        row
          .map((v) => {
            let text = String(v ?? '');
            if (/^[\s\p{Cc}]*[=+@\-＝＋＠－]|^[\t\n\r]/u.test(text)) text = "'" + text;
            if (format === 'tsv') text = text.replace(/[\r\n\t]/g, ' ');
            return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
          })
          .join(sep),
      )
      .join('\r\n') + '\r\n'
  );
}
