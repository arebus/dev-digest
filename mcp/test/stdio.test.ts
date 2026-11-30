import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { describe, expect, it } from 'vitest';

const mcpDir = path.resolve(__dirname, '..');

/** Spawns the real entry point the way an MCP client does, from the repo root. */
function start() {
  const child = spawn(
    path.join(mcpDir, 'node_modules/.bin/tsx'),
    [path.join(mcpDir, 'src/index.ts')],
    {
      cwd: path.dirname(mcpDir),
      // Port 1 has no listener: the API is down.
      env: { ...process.env, DEVDIGEST_API_URL: 'http://127.0.0.1:1' },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  const lines: string[] = [];
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const waiting = new Map<number, (message: any) => void>();
  createInterface({ input: child.stdout }).on('line', (line) => {
    lines.push(line);
    try {
      const message = JSON.parse(line);
      waiting.get(message.id)?.(message);
    } catch {
      // Asserted below: every line must parse.
    }
  });

  const send = (message: object) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  let nextId = 0;
  const request = (method: string, params: object = {}) => {
    const id = ++nextId;
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`no reply to ${method}; stderr: ${stderr}`)),
        15_000,
      );
      waiting.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      send({ id, method, params });
    });
  };
  const exited = new Promise<number | null>((resolve) => child.on('close', resolve));
  return { child, lines, send, request, exited };
}

describe('stdio entry point', () => {
  it('writes only JSON-RPC to stdout and exits when stdin closes', async () => {
    const server = start();
    try {
      const init = await server.request('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '0' },
      });
      expect(init.result.serverInfo.name).toBe('devdigest');
      expect(init.result.instructions).toBeUndefined();
      server.send({ method: 'notifications/initialized' });

      const list = await server.request('tools/list');
      expect(list.result.tools).toHaveLength(5);

      const down = await server.request('tools/call', { name: 'list_agents', arguments: {} });
      expect(down.result.isError).toBe(true);
      expect(down.result.content[0].text).toBe(
        'DevDigest API is not reachable at http://127.0.0.1:1. Start it with ./scripts/dev.sh.',
      );

      server.child.stdin.end();
      expect(await server.exited).toBe(0);
      expect(server.lines.length).toBeGreaterThanOrEqual(3);
      for (const line of server.lines) expect(JSON.parse(line).jsonrpc).toBe('2.0');
    } finally {
      server.child.kill();
    }
  }, 30_000);
});
