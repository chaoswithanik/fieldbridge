import { readFile } from 'node:fs/promises';

const directory = new URL('../uploads/demo-accounts.json', import.meta.url);
const passwordFile = new URL('../uploads/demo-login.txt', import.meta.url);
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// Only serve the local seed's credentials to a same-origin, loopback dev session.
export function demoLoginPlugin() {
  return {
    name: 'local-demo-login',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__fieldbridge-demo', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const host = req.headers.host || '';
        const protocol = req.socket.encrypted ? 'https' : 'http';
        if (req.method !== 'POST' || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) ||
            req.headers.origin !== protocol + '://' + host ||
            !loopback.has(server.httpServer?.address()?.address) || !loopback.has(req.socket.remoteAddress) ||
            Object.keys(req.headers).some(name => name === 'forwarded' || name.startsWith('x-forwarded-'))) {
          res.writeHead(403).end('{}');
          return;
        }
        try {
          const accounts = JSON.parse(await readFile(directory, 'utf8'));
          if (req.url === '/accounts') {
            res.end(JSON.stringify(accounts.map(({ key, role, name, detail }) => ({ key, role, name, detail }))));
            return;
          }
          const selected = accounts.find(account => req.url === '/accounts/' + account.key);
          if (!selected) {
            res.writeHead(404).end('{}');
            return;
          }
          const password = (await readFile(passwordFile, 'utf8')).trim();
          if (!password) throw new Error('Empty seed password');
          res.end(JSON.stringify({ identifier: selected.identifier, password }));
        } catch {
          res.writeHead(503).end('{}');
        }
      });
    },
  };
}
