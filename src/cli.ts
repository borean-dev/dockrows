#!/usr/bin/env bun
import { createInterface } from 'node:readline';
import { extract } from './engine';
import { serialize } from './engine/export';
import { version } from '../package.json';

const tool = {
  name: 'extract_packing_slip',
  description:
    'Extract a packing slip from base64 PDF or pasted text. Review warnings before receiving stock.',
  inputSchema: {
    type: 'object',
    properties: { text: { type: 'string' }, pdf_base64: { type: 'string' } },
    oneOf: [{ required: ['text'] }, { required: ['pdf_base64'] }],
    additionalProperties: false,
  },
};
function respond(line: string) {
  let msg;
  const error = (code: number, message: string, id: unknown = null) => ({
    jsonrpc: '2.0',
    id,
    error: { code, message },
  });
  try {
    msg = JSON.parse(line);
  } catch {
    return error(-32700, 'Parse error');
  }
  if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') return error(-32600, 'Invalid request');
  const { id, method, params } = msg;
  if (id === undefined) return;
  let result;
  switch (method) {
    case 'initialize':
      result = {
        protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'].includes(
          params?.protocolVersion,
        )
          ? params.protocolVersion
          : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'dockrows', version },
      };
      break;
    case 'ping':
      result = {};
      break;
    case 'tools/list':
      result = { tools: [tool] };
      break;
    case 'tools/call': {
      const args = params?.arguments;
      if (
        params?.name !== tool.name ||
        !args ||
        Object.keys(args).length !== 1 ||
        typeof (args.text ?? args.pdf_base64) !== 'string'
      )
        return error(-32602, 'Supply text or pdf_base64', id);
      try {
        const input = args.text ?? Buffer.from(args.pdf_base64, 'base64');
        if (!args.text && !input.toString('ascii', 0, 5).startsWith('%PDF-'))
          throw new Error('Expected PDF bytes');
        result = { content: [{ type: 'text', text: JSON.stringify(extract(input)) }] };
      } catch (e) {
        result = { isError: true, content: [{ type: 'text', text: (e as Error).message }] };
      }
      break;
    }
    default:
      return error(-32601, 'Method not found', id);
  }
  return { jsonrpc: '2.0', id, result };
}
const [cmd, path, flag, format = 'json'] = Bun.argv.slice(2);
try {
  if (cmd === 'mcp') {
    for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
      const reply = respond(line);
      if (reply) console.log(JSON.stringify(reply));
    }
  } else if (
    cmd === 'extract' &&
    path &&
    (!flag || flag === '--format') &&
    (format === 'json' || format === 'csv')
  ) {
    const f = Bun.file(path);
    if (f.size > 10 * 1024 * 1024) throw new Error('File exceeds 10 MiB');
    process.stdout.write(serialize(extract(await f.bytes()), format) + '\n');
  } else throw new Error('Usage: dockrows extract <file.pdf> [--format json|csv] | dockrows mcp');
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
