// API local para asistentes de IA. Escucha solo en 127.0.0.1, está desactivada por defecto y
// exige un token. Las peticiones se reenvían a la ventana, que valida y aplica los cambios
// sobre el proyecto abierto (ver src/renderer/apiHandler.ts y docs/API.md).
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./fileio');

const DEFAULT_PORT = 47821;
const MAX_BODY = 5 * 1024 * 1024;
const API_VERSION = 1;

class ApiServer {
  /**
   * @param {object} o
   * @param {string} o.configPath  Ruta de api.json (ajustes + datos de conexión para el adaptador MCP)
   * @param {(method: string, params: any, timeoutMs: number) => Promise<{status: number, body: any}>} o.forward
   * @param {string} o.appVersion
   * @param {(status: object) => void} o.onStatus
   */
  constructor({ configPath, forward, appVersion, onStatus }) {
    this.configPath = configPath;
    this.forward = forward;
    this.appVersion = appVersion;
    this.onStatus = onStatus || (() => {});
    this.server = null;
    this.error = null;
    this.settings = this.load();
  }

  load() {
    let s = {};
    try {
      s = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
    } catch {}
    return {
      enabled: s.enabled === true,
      port: Number.isInteger(s.port) && s.port > 1023 && s.port < 65536 ? s.port : DEFAULT_PORT,
      token: typeof s.token === 'string' && s.token.length >= 32 ? s.token : crypto.randomBytes(32).toString('hex'),
    };
  }

  async save() {
    await fs.promises.mkdir(path.dirname(this.configPath), { recursive: true });
    const data = {
      _info: 'Configuración de la API local de HitoNexo. El adaptador MCP lee este archivo para conectarse. No compartas el token.',
      enabled: this.settings.enabled,
      host: '127.0.0.1',
      port: this.settings.port,
      url: `http://127.0.0.1:${this.settings.port}`,
      token: this.settings.token,
    };
    await writeFileAtomic(this.configPath, JSON.stringify(data, null, 2) + '\n');
    if (process.platform !== 'win32') await fs.promises.chmod(this.configPath, 0o600).catch(() => {});
  }

  status() {
    return {
      enabled: this.settings.enabled,
      running: !!this.server && !this.error,
      port: this.settings.port,
      url: `http://127.0.0.1:${this.settings.port}`,
      token: this.settings.token,
      configPath: this.configPath,
      error: this.error,
    };
  }

  async start() {
    await this.save();
    if (!this.settings.enabled) return this.stop();
    if (this.server) return;
    this.error = null;
    const server = http.createServer((req, res) => this.handle(req, res).catch((e) => send(res, 500, { error: { code: 'INTERNAL', message: String(e && e.message) } })));
    server.headersTimeout = 10000;
    server.requestTimeout = 6 * 60 * 1000;
    await new Promise((resolve) => {
      server.once('error', (e) => {
        this.error = e.code === 'EADDRINUSE' ? `El puerto ${this.settings.port} ya está en uso. Elige otro en los ajustes.` : String(e.message);
        this.server = null;
        resolve();
      });
      server.listen(this.settings.port, '127.0.0.1', () => {
        this.server = server;
        resolve();
      });
    });
    this.onStatus(this.status());
  }

  async stop() {
    const s = this.server;
    this.server = null;
    if (s) await new Promise((r) => s.close(() => r()));
    if (s) s.closeAllConnections?.();
    this.onStatus(this.status());
  }

  async update(patch) {
    if (typeof patch.enabled === 'boolean') this.settings.enabled = patch.enabled;
    if (Number.isInteger(patch.port) && patch.port > 1023 && patch.port < 65536 && patch.port !== this.settings.port) {
      this.settings.port = patch.port;
      await this.stop();
    }
    if (patch.regenerateToken) this.settings.token = crypto.randomBytes(32).toString('hex');
    this.error = null;
    if (!this.settings.enabled) await this.stop();
    await this.start();
    return this.status();
  }

  authorized(req) {
    const h = req.headers.authorization || '';
    const m = /^Bearer\s+(.+)$/i.exec(h);
    if (!m) return false;
    const a = Buffer.from(m[1].trim());
    const b = Buffer.from(this.settings.token);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async handle(req, res) {
    // Solo clientes locales (no navegadores): se rechazan Host ajenos (DNS rebinding) y peticiones con Origin.
    const host = (req.headers.host || '').toLowerCase();
    const okHosts = [`127.0.0.1:${this.settings.port}`, `localhost:${this.settings.port}`];
    if (!okHosts.includes(host)) return send(res, 403, { error: { code: 'FORBIDDEN_HOST', message: 'Cabecera Host no permitida.' } });
    if (req.headers.origin) return send(res, 403, { error: { code: 'FORBIDDEN_ORIGIN', message: 'La API local no acepta peticiones desde navegadores.' } });

    const url = new URL(req.url, `http://${host}`);
    const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    if (req.method === 'GET' && url.pathname === '/v1/health') return send(res, 200, { app: 'HitoNexo', version: this.appVersion, apiVersion: API_VERSION, ok: true });
    if (!this.authorized(req)) return send(res, 401, { error: { code: 'UNAUTHORIZED', message: 'Falta el token o no es válido. Envía "Authorization: Bearer <token>" (lo encontrarás en HitoNexo › Asistentes de IA).' } });

    let body;
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') {
      try {
        body = await readJson(req);
      } catch (e) {
        return send(res, e.status || 400, { error: { code: e.code || 'INVALID_JSON', message: e.message } });
      }
    }

    if (parts[0] !== 'v1') return notFound(res);
    const [, resource, boardId, action] = parts;
    let method, params, timeout = 30000;
    if (req.method === 'GET' && resource === 'project' && !boardId) (method = 'getProject'), (params = {});
    else if (req.method === 'GET' && resource === 'schema') (method = 'getSchema'), (params = {});
    else if (resource === 'boards' && !boardId && req.method === 'POST') (method = 'createBoard'), (params = { input: body });
    else if (resource === 'boards' && boardId && !action && req.method === 'GET') (method = 'getBoard'), (params = { boardId });
    else if (resource === 'boards' && boardId && action === 'batch' && req.method === 'POST') (method = 'applyBatch'), (params = { boardId, body });
    else if (resource === 'boards' && boardId && action === 'layout' && req.method === 'POST') (method = 'layout'), (params = { boardId, body });
    else if (resource === 'boards' && boardId && !action && req.method === 'PUT') (method = 'replaceBoard'), (params = { boardId, body }), (timeout = 5 * 60 * 1000);
    else if (resource === 'boards' && boardId && !action && req.method === 'DELETE') (method = 'deleteBoard'), (params = { boardId, body: body || {} }), (timeout = 5 * 60 * 1000);
    else return notFound(res);

    try {
      const r = await this.forward(method, params, timeout);
      return send(res, r.status, r.body);
    } catch (e) {
      return send(res, 503, { error: { code: 'APP_UNAVAILABLE', message: String(e.message || e) } });
    }
  }
}

function notFound(res) {
  send(res, 404, { error: { code: 'NOT_FOUND', message: 'Ruta desconocida. Consulta docs/API.md.' } });
}

function send(res, status, body) {
  if (res.headersSent) return;
  const data = JSON.stringify(body, null, 2);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('El cuerpo supera 5 MB.'), { status: 413, code: 'BODY_TOO_LARGE' }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) return resolve(undefined);
      try {
        resolve(JSON.parse(text));
      } catch (e) {
        reject(Object.assign(new Error(`JSON no válido: ${e.message}`), { status: 400, code: 'INVALID_JSON' }));
      }
    });
    req.on('error', reject);
  });
}

module.exports = { ApiServer, DEFAULT_PORT };
