/** stdio entry point. stdout carries JSON-RPC only; everything else goes to stderr. */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { HttpDevDigestApi } from './api.js';
import { createServer } from './server.js';

// A stray log from any dependency would corrupt the protocol stream.
console.log = console.info = console.debug = (...args: unknown[]) => console.error(...args);

const baseUrl = process.env.DEVDIGEST_API_URL;
const api = new HttpDevDigestApi(baseUrl ? { baseUrl } : {});

serveStdio(() => createServer({ api }), {
  onerror: (err) => console.error('[devdigest-mcp]', err.message),
});
