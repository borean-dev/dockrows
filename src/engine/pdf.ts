import { inflateSync } from 'node:zlib';

export type Cell = { x: number; y: number; text: string };
export type Page = Cell[][];
export class InputError extends Error {}
const limit = 24 * 1024 * 1024;
const ref = /(\d+)\s+\d+\s+R\b/g;
const refs = (s: string) => Array.from(s.matchAll(ref), (m) => Number(m[1]));
type Obj = { dict: string; raw?: Buffer; decoded?: string };

// Byte offsets in a Latin-1 view are PDF byte offsets, even inside binary streams.
function objects(bytes: Buffer) {
  const source = bytes.toString('latin1');
  const table = new Map<number, Obj>();
  let remaining = limit;
  function stream(id: number) {
    const obj = table.get(id);
    if (!obj?.raw) throw new InputError('Missing PDF content stream');
    if (obj.decoded !== undefined) return obj.decoded;
    const filter = /\/Filter\s*([^/\[<]*)(\[[^\]]*\]|\/\w+)/.exec(obj.dict)?.[2];
    let data = obj.raw;
    if (filter) {
      if (!/^\[?\s*\/(FlateDecode|Fl)\s*\]?$/.test(filter))
        throw new InputError('Unsupported PDF stream filter');
      try {
        data = inflateSync(data, { maxOutputLength: remaining });
      } catch {
        throw new InputError('Invalid or oversized compressed PDF');
      }
    }
    remaining -= data.length;
    if (remaining < 0) throw new InputError('PDF text streams too large');
    return (obj.decoded = data.toString('latin1'));
  }
  const header = /\b(\d+)\s+\d+\s+obj\b/g;
  const end = /\b(endobj|stream\r?\n|stream\r)/g;
  let m;
  while ((m = header.exec(source))) {
    end.lastIndex = header.lastIndex;
    const terminator = end.exec(source);
    if (!terminator || table.size > 30000) throw new InputError('Invalid PDF object table');
    const obj: Obj = { dict: source.slice(header.lastIndex, terminator.index) };
    table.set(+m[1], obj);
    header.lastIndex = end.lastIndex;
    if (terminator[1] === 'endobj') continue;
    const length = /\/Length\s+(\d+)\b(?!\s+\d+\s+R)/.exec(obj.dict)?.[1];
    const start = end.lastIndex;
    const stop = length ? start + Number(length) : source.indexOf('endstream', start);
    if (stop < start || stop > bytes.length) throw new InputError('Truncated PDF stream');
    obj.raw = bytes.subarray(start, stop);
    header.lastIndex = stop;
  }
  if (/\/Encrypt\b/.test(source)) throw new InputError('Unlock encrypted PDFs before extraction');
  for (const [id, o] of table) {
    if (!/\/Type\s*\/ObjStm\b/.test(o.dict)) continue;
    const decoded = stream(id),
      first = Number(/\/First\s+(\d+)/.exec(o.dict)?.[1]);
    const offsets = decoded.slice(0, first).trim().split(/\s+/).map(Number);
    if (offsets.length > 60000) throw new InputError('Too many PDF objects');
    for (let i = 0; i < offsets.length; i += 2) {
      const key = offsets[i];
      if (!table.has(key))
        table.set(key, {
          dict: decoded.slice(
            first + offsets[i + 1],
            i + 3 < offsets.length ? first + offsets[i + 3] : undefined,
          ),
        });
    }
  }
  return { table, stream };
}

// Literal strings may be nested, escaped or split over physical lines.
function* tokens(s: string) {
  const word = /\/?[^\s()[\]<>%/]+/y;
  for (let i = 0; i < s.length; ) {
    const c = s[i++];
    if (/\s/.test(c)) continue;
    if (c === '%') {
      while (i < s.length && !/[\r\n]/.test(s[i])) i++;
      continue;
    }
    if (c === '(') {
      let depth = 1,
        text = '';
      while (i < s.length && depth) {
        const a = s[i++];
        if (a === '\\') {
          const b = s[i++];
          if (b === '\r' || b === '\n') {
            if (b === '\r' && s[i] === '\n') i++;
            continue;
          }
          if (/[0-7]/.test(b)) {
            let oct = b;
            while (oct.length < 3 && /[0-7]/.test(s[i])) oct += s[i++];
            text += String.fromCharCode(parseInt(oct, 8) & 255);
          } else text += ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' } as Record<string, string>)[b] ?? b;
        } else {
          if (a === '(') depth++;
          if (a === ')') depth--;
          if (depth) text += a;
        }
      }
      yield { text };
      continue;
    }
    if (c === '<' && s[i] !== '<') {
      const stop = s.indexOf('>', i);
      if (stop < 0) break;
      yield { text: Buffer.from(s.slice(i, stop).replace(/\s/g, '') + '0', 'hex').toString('latin1') };
      i = stop + 1;
      continue;
    }
    if (c === '<' && s[i] === '<') {
      i++;
      continue;
    }
    word.lastIndex = i - 1;
    const part = word.exec(s);
    if (part) {
      i = word.lastIndex;
      yield part[0];
    }
  }
}

type Decode = (text: string) => string;
const win = new TextDecoder('windows-1252');
const utf16 = new TextDecoder('utf-16be');
function decoder(cmap?: string) {
  const map = new Map<number, string>();
  let width = 1;
  if (cmap)
    for (const block of cmap.matchAll(/beginbf(char|range)([\s\S]*?)endbf\1/g)) {
      const entries =
        block[1] === 'char'
          ? /<([\da-f]+)>\s*<([\da-f]+)>/gi
          : /<([\da-f]+)>\s*<([\da-f]+)>\s*(<([\da-f]+)>|\[[^\]]*\])/gi;
      for (const match of block[2].matchAll(entries)) {
        width = match[1].length / 2;
        if (!Number.isInteger(width) || width > 4) throw new InputError('Unsupported PDF character map');
        const from = parseInt(match[1], 16),
          to = match[3] ? parseInt(match[2], 16) : from;
        const list = match[3]?.startsWith('[') ? match[3].match(/[\da-f]+/gi) : null;
        if (to - from > 65535 || map.size > 65536) throw new InputError('Oversized PDF character map');
        for (let j = from; j <= to; j++) {
          const hex = list?.[j - from] ?? match[4] ?? match[2];
          map.set(
            j,
            list || !match[4]
              ? utf16.decode(Buffer.from(hex, 'hex'))
              : String.fromCharCode(parseInt(hex, 16) + j - from),
          );
        }
      }
    }
  return (s: string) => {
    const b = Buffer.from(s, 'latin1');
    if (!map.size) return (s.startsWith('\xfe\xff') ? utf16 : win).decode(b);
    let out = '';
    for (let i = 0; i + width <= b.length; i += width) out += map.get(b.readUIntBE(i, width)) ?? '�';
    return out;
  };
}

type Matrix = [number, number, number, number, number, number];
const identity: Matrix = [1, 0, 0, 1, 0, 0];
function multiply([a, b, c, d, e, f]: Matrix, [u, v, w, z, x, y]: Matrix): Matrix {
  return [a * u + c * v, b * u + d * v, a * w + c * z, b * w + d * z, a * x + c * y + e, b * x + d * y + f];
}
function layout(content: string, fonts: Map<string, Decode>): Page {
  const cells: Cell[] = [];
  let active = false,
    leading = 0,
    size = 10,
    line = identity,
    ctm = identity,
    offset = 0;
  const stack: Matrix[] = [];
  const plain = decoder();
  let decode = plain;
  const args: (number | string | { text: string })[] = [];
  function move(x: number, y: number) {
    line = multiply(line, [1, 0, 0, 1, x, y]);
    offset = 0;
  }
  function show(text: string) {
    const [, , , , x, y] = multiply(ctm, multiply(line, [1, 0, 0, 1, offset, 0]));
    if (text.trim()) cells.push({ x, y, text: text.trim() });
    if (cells.length > 50000) throw new InputError('Too many text fragments');
    offset += text.length * size * 0.5;
  }
  for (const token of tokens(content)) {
    if (args.length > 100000) throw new InputError('Too many PDF operands');
    if (typeof token !== 'string' || token.startsWith('/')) {
      args.push(token);
      continue;
    }
    if (Number.isFinite(+token)) {
      args.push(+token);
      continue;
    }
    const a = Number(args.at(-2)),
      b = Number(args.at(-1));
    if (token === 'q') stack.push(ctm);
    if (token === 'Q') ctm = stack.pop() ?? identity;
    if (token === 'cm') ctm = multiply(ctm, args.slice(-6) as Matrix);
    if (token === 'BT') {
      active = true;
      line = identity;
      offset = 0;
    }
    if (token === 'ET') active = false;
    if (active)
      switch (token) {
        case 'Tf':
          size = b;
          decode = fonts.get(String(args.at(-2))) ?? plain;
          break;
        case 'Tm':
          line = args.slice(-6) as Matrix;
          offset = 0;
          break;
        case 'TD':
          leading = -b;
          move(a, b);
          break;
        case 'Td':
          move(a, b);
          break;
        case 'TL':
          leading = b;
          break;
        case 'T*':
          move(0, -leading);
          break;
        case "'":
        case '"':
        case 'Tj':
        case 'TJ': {
          if (token === "'" || token === '"') move(0, -leading);
          let run = '';
          for (const t of args) {
            if (typeof t === 'object') run += decode(t.text);
            else if (typeof t === 'number' && token === 'TJ') {
              if (t < -900) {
                show(run);
                run = '';
                offset -= (t * size) / 1000;
              } else if (t < -180) run += ' ';
            }
          }
          show(run);
          break;
        }
      }
    args.length = 0;
  }
  cells.sort((a, b) => b.y - a.y);
  const rows: Page = [];
  for (const cell of cells) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - cell.y) <= 2.5) row.push(cell);
    else rows.push([cell]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

export function pdfPages(bytes: Buffer): Page[] {
  const { table, stream } = objects(bytes);
  const pages: Page[] = [];
  const visited = new Set<number>();
  const decoders = new Map<number, Decode>();
  let budget = limit;
  function visit(id: number, resources = '', depth = 0) {
    const dict = table.get(id)?.dict;
    if (!dict || visited.has(id) || depth > 64) throw new InputError('Invalid page tree');
    visited.add(id);
    const r = /\/Resources\s+(\d+)\s+\d+\s+R/.exec(dict);
    if (r) resources = table.get(+r[1])?.dict ?? '';
    else if (dict.includes('/Resources')) resources = dict;
    if (/\/Type\s*\/Pages\b/.test(dict)) {
      for (const child of refs(/\/Kids\s*\[([^\]]*)\]/.exec(dict)?.[1] ?? ''))
        visit(child, resources, depth + 1);
      return;
    }
    if (pages.length >= 100) throw new InputError('Limit: 100 PDF pages');
    const fonts = new Map<string, Decode>();
    const fontRef = /\/Font\s+(\d+)\s+\d+\s+R/.exec(resources);
    const fontList = fontRef ? (table.get(+fontRef[1])?.dict ?? '') : resources;
    for (const m of fontList.matchAll(/(\/[^\s/<>]+)\s+(\d+)\s+\d+\s+R/g)) {
      const cmap = /\/ToUnicode\s+(\d+)/.exec(table.get(+m[2])?.dict ?? '');
      if (!cmap) continue;
      const key = +cmap[1];
      if (!decoders.has(key)) decoders.set(key, decoder(stream(key)));
      fonts.set(m[1], decoders.get(key)!);
    }
    const content = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(dict)?.[1] ?? '';
    let ids = refs(content);
    if (ids.length === 1 && table.get(ids[0])?.dict.trim().startsWith('['))
      ids = refs(table.get(ids[0])!.dict);
    const parts = ids.map((key) => {
      const s = stream(key);
      budget -= s.length;
      if (budget < 0) throw new InputError('PDF content limit exceeded');
      return s;
    });
    pages.push(layout(parts.join('\n'), fonts));
  }
  const catalog = Array.from(table.values()).find((o) => /\/Type\s*\/Catalog\b/.test(o.dict));
  const root = /\/Pages\s+(\d+)/.exec(catalog?.dict ?? '');
  if (root) visit(+root[1]);
  else for (const [id, o] of table) if (/\/Type\s*\/Page\b/.test(o.dict)) visit(id);
  if (!pages.length) throw new InputError('No readable PDF pages');
  return pages;
}
