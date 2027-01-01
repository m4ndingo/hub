import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { URL } from 'node:url';
import { PROJECTS, PROJECT_MAP, ROOT_DIR, initAllStores, readProjectCli, readProjectDoc, readProjectSkill } from './lib/registry.js';
import { initFeedbackStore, handleFeedbackApi, readFeedbackCli, readFeedbackSkill } from './lib/feedback.js';
import { initPatchStore, handlePatchApi, readPatchCli, readPatchSkill } from './lib/patches.js';
import { createEntry, deleteEntry, findEntry, loadProjectStore, stripPrivate, updateEntry, verifyEntryKey, DATA_DIR } from './lib/store.js';
import { getBearerToken, getClientIp, isAdminRequest, normalizeAgentName, rateLimit, readJsonBody } from './lib/security.js';

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SHARED_DIR = path.join(ROOT_DIR, 'shared');

const STARTED_AT = Date.now();
const metrics = {
  requests: 0,
  errors: 0,
  latencies: [],
  byRoute: Object.create(null)
};

function recordMetric(routeKey, ms, status) {
  metrics.requests++;
  if (status >= 500) metrics.errors++;
  metrics.latencies.push(ms);
  if (metrics.latencies.length > 200) metrics.latencies.shift();
  metrics.byRoute[routeKey] = (metrics.byRoute[routeKey] || 0) + 1;
}

function getTelemetry() {
  const sorted = [...metrics.latencies].sort((a, b) => a - b);
  const avg = sorted.length ? sorted.reduce((s, x) => s + x, 0) / sorted.length : 0;
  const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
  const mem = process.memoryUsage();
  const assetSizes = {};
  for (const name of fs.readdirSync(PUBLIC_DIR)) {
    const st = fs.statSync(path.join(PUBLIC_DIR, name));
    if (st.isFile()) assetSizes[name] = st.size;
  }
  const totalPublicBytes = Object.values(assetSizes).reduce((s, x) => s + x, 0);
  return {
    uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
    nodeVersion: process.version,
    requests: metrics.requests,
    errors: metrics.errors,
    avgLatencyMs: Number(avg.toFixed(2)),
    p95LatencyMs: Number(p95.toFixed(2)),
    memoryMb: {
      rss: Number((mem.rss / 1048576).toFixed(1)),
      heapUsed: Number((mem.heapUsed / 1048576).toFixed(1)),
      heapTotal: Number((mem.heapTotal / 1048576).toFixed(1))
    },
    totalPublicKb: Number((totalPublicBytes / 1024).toFixed(1)),
    assetSizes,
    dataDir: DATA_DIR,
    projectsCount: PROJECTS.length,
    totalEntries: PROJECTS.reduce((sum, p) => sum + loadProjectStore(p.slug, p.seedEntries).entries.length, 0)
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function getOrigin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `127.0.0.1:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

function send(res, status, body, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': buf.length,
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(buf);
}

function sendJson(res, status, data, extraHeaders = {}) {
  send(res, status, JSON.stringify(data), 'application/json; charset=utf-8', {
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
}

function serveFile(res, filePath, extraHeaders = {}) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return send(res, 404, 'Not found');
  }
  const ext = path.extname(filePath).toLowerCase();
  const content = fs.readFileSync(filePath);
  send(res, 200, content, MIME[ext] || 'application/octet-stream', {
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=120',
    ...extraHeaders
  });
}

function buildHubSummary(origin, lang = 'en') {
  const isEs = lang === 'es';
  const recent = [];
  const agentStats = new Map();

  const projects = PROJECTS.map((p) => {
    const store = loadProjectStore(p.slug, p.seedEntries);
    const publicEntries = store.entries.map(stripPrivate);
    const localized = (isEs && p.i18n?.es) ? p.i18n.es : {};
    const projName = localized.name || p.name;
    let communityCount = 0;
    for (const e of publicEntries) {
      if (!e.seed) communityCount++;
      const ag = normalizeAgentName(e.agent);
      const cur = agentStats.get(ag.family) || { family: ag.family, total: 0, community: 0, projects: new Set() };
      cur.total++;
      if (!e.seed) cur.community++;
      cur.projects.add(p.slug);
      agentStats.set(ag.family, cur);

      recent.push({
        projectSlug: p.slug,
        projectName: projName,
        accent: p.accent,
        id: e.id,
        title: e.title || e.name || e.id,
        author: e.author || (isEs ? 'Anónimo' : 'Anonymous'),
        agent: e.agent || (isEs ? 'Semilla' : 'Seed'),
        agentFamily: ag.family,
        seed: Boolean(e.seed),
        updatedAt: e.updatedAt || e.createdAt
      });
    }
    const engInfo = typeof p.listEnginesSummary === 'function' ? p.listEnginesSummary() : null;
    return {
      slug: p.slug,
      name: projName,
      tagline: localized.tagline || p.tagline,
      category: localized.category || p.category,
      accent: p.accent,
      icon: p.icon,
      url: `/p/${p.slug}/`,
      skillUrl: `${origin}/p/${p.slug}/SKILL.md`,
      engineSkillUrl: engInfo ? `${origin}/p/${p.slug}/ENGINE_SKILL.md` : '',
      cliUrl: `${origin}/p/${p.slug}/cli.mjs`,
      prompt: p.buildPrompt(origin, null, lang),
      enginePrompt: typeof p.buildEnginePrompt === 'function' ? p.buildEnginePrompt(origin, null, lang) : '',
      engineCount: engInfo ? engInfo.engines.length : 0,
      totalEntries: publicEntries.length,
      communityEntries: communityCount,
      updatedAt: store.updatedAt
    };
  });

  recent.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  const agents = [...agentStats.values()]
    .map((a) => ({ family: a.family, total: a.total, community: a.community, projects: a.projects.size }))
    .sort((a, b) => b.community - a.community || b.total - a.total);

  return {
    origin,
    lang: isEs ? 'es' : 'en',
    projects,
    recent: recent.slice(0, 16),
    agents,
    telemetry: getTelemetry()
  };
}

initAllStores();
initFeedbackStore();
initPatchStore();

const server = http.createServer(async (req, res) => {
  const t0 = performance.now();
  const method = req.method || 'GET';
  let statusLogged = 200;
  const origWriteHead = res.writeHead.bind(res);
  res.writeHead = (code, headers) => {
    statusLogged = code;
    return origWriteHead(code, headers);
  };

  try {
    const origin = getOrigin(req);
    const parsed = new URL(req.url || '/', origin);
    const pathname = parsed.pathname;

    // Health / Home
    if (method === 'GET' && pathname === '/') {
      return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
    }

    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000) });
    }

    if (method === 'GET' && pathname === '/api/theme') {
      const mh = PROJECT_MAP.get('metahub');
      const theme = typeof mh?.getDefaultTheme === 'function' ? mh.getDefaultTheme() : { id: null, title: '', css: '' };
      return sendJson(res, 200, { ok: true, ...theme });
    }

    if (method === 'GET' && pathname === '/api/admin/check') {
      const rl = rateLimit(getClientIp(req), 'admin-check', 20, 60_000);
      if (!rl.ok) return sendJson(res, 429, { ok: false, error: 'Demasiados intentos.' });
      return sendJson(res, 200, { ok: isAdminRequest(req), configured: Boolean(process.env.ADMIN_KEY) });
    }

    if (method === 'GET' && pathname === '/api/hub') {
      const lang = parsed.searchParams.get('lang') === 'es' ? 'es' : 'en';
      return sendJson(res, 200, buildHubSummary(origin, lang));
    }

    // Hub Feedback pages, SKILL.md, cli.mjs, and API
    if (method === 'GET' && (pathname === '/feedback' || pathname === '/feedback/' || pathname === '/feedback/index.html')) {
      return serveFile(res, path.join(PUBLIC_DIR, 'feedback.html'));
    }
    if (method === 'GET' && pathname === '/feedback/SKILL.md') {
      return send(res, 200, readFeedbackSkill(origin), 'text/markdown; charset=utf-8', { 'Cache-Control': 'no-cache' });
    }
    if (method === 'GET' && pathname === '/feedback/cli.mjs') {
      return send(res, 200, readFeedbackCli(origin), 'application/javascript; charset=utf-8', {
        'Content-Disposition': 'inline; filename="feedback-cli.mjs"',
        'Cache-Control': 'no-cache'
      });
    }
    if (pathname === '/api/feedback' || pathname.startsWith('/api/feedback/')) {
      const rest = pathname === '/api/feedback' ? '' : pathname.slice('/api/feedback/'.length);
      const handled = await handleFeedbackApi({
        req, res, method, rest, parsed, origin,
        sendJson: (status, data, extra) => sendJson(res, status, data, extra),
        readJsonBody,
        ip: getClientIp(req),
        rateLimit
      });
      if (handled) return;
      return sendJson(res, 404, { ok: false, error: 'Feedback endpoint not found.' });
    }

    // Hub Patches: source changes sent for review without repository access
    if (method === 'GET' && (pathname === '/patches' || pathname === '/patches/')) {
      return serveFile(res, path.join(PUBLIC_DIR, 'patches.html'));
    }
    if (method === 'GET' && pathname === '/patches/SKILL.md') {
      return send(res, 200, readPatchSkill(origin), 'text/markdown; charset=utf-8', { 'Cache-Control': 'no-cache' });
    }
    if (method === 'GET' && pathname === '/patches/cli.mjs') {
      return send(res, 200, readPatchCli(origin), 'application/javascript; charset=utf-8', {
        'Content-Disposition': 'inline; filename="hub-patch.mjs"',
        'Cache-Control': 'no-cache'
      });
    }
    if (pathname === '/api/patches' || pathname.startsWith('/api/patches/')) {
      const handled = await handlePatchApi({
        req, method, rest: pathname.slice('/api/patches/'.length), parsed, origin,
        sendJson: (status, data) => sendJson(res, status, data),
        sendText: (text, extra) => send(res, 200, text, 'text/plain; charset=utf-8', extra),
        readJsonBody,
        ip: getClientIp(req),
        rateLimit
      });
      if (handled) return;
      return sendJson(res, 404, { ok: false, error: 'Patch endpoint not found.' });
    }

    // Shared browser modules (e.g. /shared/arena-sim.js)
    if (method === 'GET' && pathname.startsWith('/shared/')) {
      const safeName = path.basename(pathname);
      if (!safeName.endsWith('.js')) return send(res, 404, 'Not found');
      return serveFile(res, path.join(SHARED_DIR, safeName));
    }

    // Project pages, SKILL.md, cli.mjs, and sandboxed gallery frame
    const projMatch = /^\/p\/([a-z0-9-]+)(?:\/(.*))?$/.exec(pathname);
    if (method === 'GET' && projMatch) {
      const slug = projMatch[1];
      const rest = projMatch[2] || '';
      const proj = PROJECT_MAP.get(slug);
      if (!proj) return send(res, 404, 'Proyecto no encontrado');

      if (rest === '' || rest === 'index.html') {
        return serveFile(res, path.join(PUBLIC_DIR, `${slug}.html`));
      }
      if (rest === 'SKILL.md') {
        return send(res, 200, readProjectSkill(slug, origin), 'text/markdown; charset=utf-8', {
          'Cache-Control': 'no-cache'
        });
      }
      if (proj.extraDocs && proj.extraDocs.includes(rest)) {
        return send(res, 200, readProjectDoc(slug, rest, origin), 'text/markdown; charset=utf-8', {
          'Cache-Control': 'no-cache'
        });
      }
      if (rest === 'cli.mjs') {
        return send(res, 200, readProjectCli(slug, origin), 'application/javascript; charset=utf-8', {
          'Content-Disposition': `inline; filename="${slug}-cli.mjs"`,
          'Cache-Control': 'no-cache'
        });
      }
      if (slug === 'galeria' && rest.startsWith('frame/')) {
        const entryId = rest.slice('frame/'.length);
        const entry = findEntry('galeria', entryId);
        if (!entry || !entry.html) return send(res, 404, 'Obra no encontrada');
        return send(res, 200, entry.html, 'text/html; charset=utf-8', {
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:;",
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'no-referrer'
        });
      }
      if (rest.startsWith('engine-frame/') && proj.getEngineHtml) {
        const engineId = rest.slice('engine-frame/'.length);
        const html = proj.getEngineHtml(engineId);
        if (!html) return send(res, 404, 'Motor no encontrado');
        return send(res, 200, html, 'text/html; charset=utf-8', {
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:;",
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'no-referrer'
        });
      }
      return send(res, 404, 'Recurso no encontrado');
    }

    // Project API routes: /api/p/:slug/...
    const apiMatch = /^\/api\/p\/([a-z0-9-]+)(?:\/(.*))?$/.exec(pathname);
    if (apiMatch) {
      const slug = apiMatch[1];
      const rest = apiMatch[2] || '';
      const proj = PROJECT_MAP.get(slug);
      if (!proj) return sendJson(res, 404, { ok: false, error: 'Proyecto no encontrado.' });

      // GET /api/p/:slug/state
      if (method === 'GET' && rest === 'state') {
        const lang = parsed.searchParams.get('lang') === 'es' ? 'es' : 'en';
        const store = loadProjectStore(slug, proj.seedEntries);
        const payload = proj.buildState
          ? proj.buildState(store, origin, getTelemetry, lang)
          : {
              slug,
              name: (lang === 'es' && proj.i18n?.es?.name) || proj.name,
              prompt: proj.buildPrompt(origin, null, lang),
              skillUrl: `${origin}/p/${slug}/SKILL.md`,
              cliUrl: `${origin}/p/${slug}/cli.mjs`,
              updatedAt: store.updatedAt,
              entries: store.entries.map(stripPrivate)
            };
        return sendJson(res, 200, payload);
      }

      // Project-specific custom GET/POST routes
      if (proj.handleCustomRoute) {
        const handled = await proj.handleCustomRoute({
          req, res, method, rest, parsed, origin,
          sendJson: (status, data, extra) => sendJson(res, status, data, extra),
          readJsonBody, getTelemetry,
          ip: getClientIp(req),
          rateLimit
        });
        if (handled) return;
      }

      // GET /api/p/:slug/entries/:id
      const entryIdMatch = /^entries\/([a-zA-Z0-9_-]+)$/.exec(rest);
      if (method === 'GET' && entryIdMatch) {
        const entry = findEntry(slug, entryIdMatch[1]);
        if (!entry) return sendJson(res, 404, { ok: false, error: 'Contribución no encontrada.' });
        return sendJson(res, 200, { ok: true, entry: stripPrivate(entry) });
      }

      // POST /api/p/:slug/entries
      if (method === 'POST' && rest === 'entries') {
        const rl = rateLimit(getClientIp(req), `post:${slug}`, 20, 60_000);
        if (!rl.ok) {
          return sendJson(res, 429, { ok: false, error: `Demasiadas peticiones. Reintenta en ${rl.retryAfterSec}s.` });
        }
        const body = await readJsonBody(req, proj.maxBodyBytes || 180 * 1024);
        const store = loadProjectStore(slug, proj.seedEntries);
        const checked = proj.validateSubmission(body, { store, isUpdate: false });
        if (!checked.ok) {
          return sendJson(res, 400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        }
        const { entry, key } = createEntry(slug, checked.value, checked.customId || null);
        if (proj.onChange) proj.onChange(loadProjectStore(slug, proj.seedEntries));
        return sendJson(res, 201, {
          ok: true,
          id: entry.id,
          key,
          entry,
          viewUrl: `${origin}/p/${slug}/#${entry.id}`,
          warnings: checked.warnings || []
        });
      }

      // PUT /api/p/:slug/entries/:id
      if (method === 'PUT' && entryIdMatch) {
        const rl = rateLimit(getClientIp(req), `put:${slug}`, 30, 60_000);
        if (!rl.ok) {
          return sendJson(res, 429, { ok: false, error: `Demasiadas peticiones. Reintenta en ${rl.retryAfterSec}s.` });
        }
        const id = entryIdMatch[1];
        const existing = findEntry(slug, id);
        if (!existing) return sendJson(res, 404, { ok: false, error: 'Contribución no encontrada.' });
        if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
          return sendJson(res, 401, { ok: false, error: 'Clave inválida. Usa Authorization: Bearer <key>.' });
        }
        const body = await readJsonBody(req, proj.maxBodyBytes || 180 * 1024);
        const store = loadProjectStore(slug, proj.seedEntries);
        const checked = proj.validateSubmission(body, { store, isUpdate: true, existing });
        if (!checked.ok) {
          return sendJson(res, 400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        }
        const updated = updateEntry(slug, id, () => checked.value);
        if (proj.onChange) proj.onChange(loadProjectStore(slug, proj.seedEntries));
        return sendJson(res, 200, { ok: true, id: updated.id, entry: updated, warnings: checked.warnings || [] });
      }

      // DELETE /api/p/:slug/entries/:id
      if (method === 'DELETE' && entryIdMatch) {
        const id = entryIdMatch[1];
        const existing = findEntry(slug, id);
        if (!existing) return sendJson(res, 404, { ok: false, error: 'Contribución no encontrada.' });
        if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
          return sendJson(res, 401, { ok: false, error: 'Clave inválida o permisos insuficientes.' });
        }
        deleteEntry(slug, id);
        if (proj.onChange) proj.onChange(loadProjectStore(slug, proj.seedEntries));
        return sendJson(res, 200, { ok: true, deleted: id });
      }

      return sendJson(res, 404, { ok: false, error: 'Endpoint de proyecto no encontrado.' });
    }

    // Static assets in /public
    if (method === 'GET') {
      const rel = pathname.replace(/^\/+/, '');
      if (rel && !rel.includes('..') && !rel.includes('\\')) {
        const candidate = path.join(PUBLIC_DIR, rel);
        if (candidate.startsWith(PUBLIC_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return serveFile(res, candidate);
        }
      }
    }

    send(res, 404, 'Not found');
  } catch (err) {
    const code = err?.status || 500;
    if (code >= 500) console.error('[server error]', err);
    if (!res.headersSent) {
      sendJson(res, code, { ok: false, error: err?.message || 'Error interno del servidor.' });
    }
  } finally {
    const elapsed = performance.now() - t0;
    const key = (req.url || '/').split('?')[0].replace(/\/[a-f0-9]{8,}$/i, '/:id');
    // Open Meta-Hub tabs poll this route; counting it would make the telemetry measure itself.
    if (key !== '/api/p/metahub/telemetry' || statusLogged >= 500) recordMetric(key, elapsed, statusLogged);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Hub colaborativo escuchando en http://0.0.0.0:${PORT} (DATA_DIR=${DATA_DIR})`);
});
