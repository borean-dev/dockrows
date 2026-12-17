import { test, expect } from 'bun:test';
import { samplePDF } from '../src/samples';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function cli(args: string[], input = '') {
  const child = Bun.spawn([process.execPath, 'src/cli.ts', ...args], {
    stdin: Buffer.from(input),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ err, code }).toEqual({ err: '', code: 0 });
  return out;
}
test('CLI extracts a real PDF as CSV and JSON', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dockrows-'));
  try {
    const path = join(dir, 'packing.pdf');
    await Bun.write(path, samplePDF(1));
    const args = ['extract', path, '--format'];
    expect(JSON.parse(await cli([...args, 'json'])).items[1].warnings).toContain('backorder_mismatch');
    expect(await cli([...args, 'csv'])).toContain('HX-880,Hex bolts M8,200,150,50');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('MCP negotiates, ignores notifications, lists and calls the tool without stdout noise', async () => {
  const req = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    {
      id: 3,
      method: 'tools/call',
      params: { name: 'extract_packing_slip', arguments: { pdf_base64: samplePDF(2).toString('base64') } },
    },
    { id: 4, method: 'unknown' },
  ];
  const lines = await cli(
    ['mcp'],
    req.map((msg) => JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n').join(''),
  );
  const replies = lines
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(replies.map((r) => r.id)).toEqual([1, 2, 3, 4]);
  expect(replies[0].result.protocolVersion).toBe('2025-06-18');
  expect(replies[1].result.tools[0].name).toBe('extract_packing_slip');
  expect(JSON.parse(replies[2].result.content[0].text).items[6].sku).toBe('FT-700');
  expect(replies[3].error.code).toBe(-32601);
});
