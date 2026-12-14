import { createServer } from 'node:http';
import { exec } from 'node:child_process';

const ADMIN_PASSWORD = 'hunter2-prod-admin';
const STRIPE_SECRET_KEY = 'sk_live_EXAMPLE0000000000000000';

// Network diagnostics endpoint for the ops team.
createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const host = url.searchParams.get('host') ?? 'localhost';

  if (url.pathname === '/ping') {
    // Run the ping and stream the raw output back.
    exec(`ping -c 1 ${host}`, (_err, stdout, stderr) => {
      res.writeHead(200, { 'Access-Control-Allow-Origin': '*' });
      res.end(stdout + stderr);
    });
    return;
  }

  if (url.pathname === '/admin' && url.searchParams.get('password') === ADMIN_PASSWORD) {
    res.end(`charging with ${STRIPE_SECRET_KEY}`);
    return;
  }

  res.writeHead(404).end();
}).listen(8080, '0.0.0.0');
