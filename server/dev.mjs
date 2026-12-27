import '../scripts/sync-browser.mjs';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { createLocalHandler } from './handler.mjs';

process.umask(0o077);
const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
const port = Number(portArg >= 0 ? args[portArg + 1] : process.env.PORT || 3000);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid local preview port');
const siteOrigin = new URL(`http://127.0.0.1:${port}`).origin;
const {TAKT_AI_BASE_URL,TAKT_AI_MODEL,TAKT_AI_API_KEY,TAKT_AI_IMAGE_MODEL} = process.env;
const app = createLocalHandler({siteOrigin,allowLocalAliases:true,automationTokenHash:process.env.TAKT_AUTOMATION_TOKEN_SHA256,
  aiConfig:{TAKT_AI_BASE_URL,TAKT_AI_MODEL,TAKT_AI_API_KEY,TAKT_AI_IMAGE_MODEL}});
const allowedHosts = new Set([new URL(siteOrigin).host, new URL(siteOrigin).hostname + ':' + port, 'localhost:' + port]);
if (port === 80) allowedHosts.add('localhost');
const server = createServer(async (req, res) => {
  try {
    const host = req.headers.host?.toLowerCase();
    if (!allowedHosts.has(host) || req.headersDistinct.host?.length !== 1 || !req.url.startsWith('/')) {
      res.writeHead(421, { 'Cache-Control':'no-store' });
      res.end();
      return;
    }
    const request = new Request(`http://${host}${req.url}`, { method: req.method, headers: req.headers, ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Readable.toWeb(req), duplex: 'half' }) });
    const response = await app.fetch(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) {
      const stream = Readable.fromWeb(response.body);
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } else res.end();
  } catch { res.writeHead(500, { 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Lokaler Speicherfehler. Bitte neu laden und prüfen.'); }
});
server.listen(port, '127.0.0.1', () => console.log(`Takt local-only development preview: http://127.0.0.1:${port}. Shared demo owner; no production authentication or social publishing.`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { app.close(); process.exit(0); }));
