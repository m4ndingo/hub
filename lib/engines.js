import {
  createEntry, deleteEntry, findEntry, loadProjectStore,
  saveProjectStore, stripPrivate, updateEntry, verifyEntryKey
} from './store.js';
import { getBearerToken, isAdminRequest } from './security.js';

export function createEngineRegistry({ projectSlug, storeSlug, defaultEngineId, seedEngines, validateEngine }) {
  function loadEngineStore() {
    const store = loadProjectStore(storeSlug, seedEngines);
    if (!store.meta || !store.meta.defaultEngineId || !store.entries.some((e) => e.id === store.meta.defaultEngineId)) {
      store.meta = store.meta || {};
      store.meta.defaultEngineId = store.entries[0]?.id || defaultEngineId;
      saveProjectStore(storeSlug, store);
    }
    return store;
  }

  function summarizeEngine(entry, defaultId) {
    const pub = stripPrivate(entry);
    const { html, ...meta } = pub;
    return {
      ...meta,
      bytes: Buffer.byteLength(html || '', 'utf8'),
      votes: pub.votes || 0,
      isDefault: pub.id === defaultId
    };
  }

  function listEnginesSummary() {
    const store = loadEngineStore();
    const defaultId = store.meta?.defaultEngineId || store.entries[0]?.id || defaultEngineId;
    const engines = store.entries
      .map((e) => summarizeEngine(e, defaultId))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || (b.votes || 0) - (a.votes || 0) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return { defaultEngineId: defaultId, engines };
  }

  function getEngineHtml(id) {
    loadEngineStore();
    const eng = findEntry(storeSlug, id);
    return eng?.html || null;
  }

  async function handleEngineRoute({ req, method, rest, origin, sendJson, readJsonBody, ip, rateLimit }) {
    if (method === 'GET' && rest === 'engines') {
      sendJson(200, { ok: true, ...listEnginesSummary() });
      return true;
    }

    if (method === 'POST' && rest === 'engines') {
      const rl = rateLimit(ip, `post:${projectSlug}-engine`, 15, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: `Demasiadas peticiones. Reintenta en ${rl.retryAfterSec}s.` });
        return true;
      }
      loadEngineStore();
      const body = await readJsonBody(req, 260 * 1024);
      const checked = validateEngine(body);
      if (!checked.ok) {
        sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        return true;
      }
      checked.value.votes = 1;
      const { entry, key } = createEntry(storeSlug, checked.value);
      const store = loadEngineStore();
      sendJson(201, {
        ok: true,
        id: entry.id,
        key,
        entry: summarizeEngine(entry, store.meta?.defaultEngineId),
        viewUrl: `${origin}/p/${projectSlug}/?engine=${entry.id}`,
        warnings: checked.warnings || []
      });
      return true;
    }

    const engVoteMatch = /^engines\/([a-zA-Z0-9_-]+)\/vote$/.exec(rest);
    if (method === 'POST' && engVoteMatch) {
      const id = engVoteMatch[1];
      const rl = rateLimit(ip, `vote:${projectSlug}-eng:${id}`, 3, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: 'Ya has votado recientemente este motor.' });
        return true;
      }
      loadEngineStore();
      const existing = findEntry(storeSlug, id);
      if (!existing) {
        sendJson(404, { ok: false, error: 'Motor no encontrado.' });
        return true;
      }
      const updated = updateEntry(storeSlug, id, (prev) => ({ votes: (prev.votes || 0) + 1 }));
      sendJson(200, { ok: true, id: updated.id, votes: updated.votes });
      return true;
    }

    const engDefaultMatch = /^engines\/([a-zA-Z0-9_-]+)\/default$/.exec(rest);
    if (method === 'POST' && engDefaultMatch) {
      if (!isAdminRequest(req)) {
        sendJson(401, { ok: false, error: 'Solo el Admin puede cambiar el motor por defecto.' });
        return true;
      }
      const id = engDefaultMatch[1];
      const store = loadEngineStore();
      if (!store.entries.some((e) => e.id === id)) {
        sendJson(404, { ok: false, error: 'Motor no encontrado.' });
        return true;
      }
      store.meta = store.meta || {};
      store.meta.defaultEngineId = id;
      saveProjectStore(storeSlug, store);
      sendJson(200, { ok: true, defaultEngineId: id });
      return true;
    }

    const engIdMatch = /^engines\/([a-zA-Z0-9_-]+)$/.exec(rest);
    if (engIdMatch) {
      const id = engIdMatch[1];
      const store = loadEngineStore();
      const existing = findEntry(storeSlug, id);

      if (method === 'GET') {
        if (!existing) {
          sendJson(404, { ok: false, error: 'Motor no encontrado.' });
          return true;
        }
        const pub = stripPrivate(existing);
        sendJson(200, {
          ok: true,
          engine: { ...pub, isDefault: pub.id === store.meta?.defaultEngineId }
        });
        return true;
      }

      if (method === 'PUT') {
        const rl = rateLimit(ip, `put:${projectSlug}-engine`, 25, 60_000);
        if (!rl.ok) {
          sendJson(429, { ok: false, error: `Demasiadas peticiones. Reintenta en ${rl.retryAfterSec}s.` });
          return true;
        }
        if (!existing) {
          sendJson(404, { ok: false, error: 'Motor no encontrado.' });
          return true;
        }
        if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
          sendJson(401, { ok: false, error: 'Clave inválida. Usa Authorization: Bearer <key>.' });
          return true;
        }
        const body = await readJsonBody(req, 260 * 1024);
        const checked = validateEngine(body);
        if (!checked.ok) {
          sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
          return true;
        }
        checked.value.votes = existing.votes || 1;
        const updated = updateEntry(storeSlug, id, () => checked.value);
        sendJson(200, {
          ok: true,
          id: updated.id,
          entry: summarizeEngine(updated, store.meta?.defaultEngineId),
          warnings: checked.warnings || []
        });
        return true;
      }

      if (method === 'DELETE') {
        if (!existing) {
          sendJson(404, { ok: false, error: 'Motor no encontrado.' });
          return true;
        }
        if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
          sendJson(401, { ok: false, error: 'Clave inválida o permisos insuficientes.' });
          return true;
        }
        if (store.entries.length <= 1) {
          sendJson(400, { ok: false, error: 'No se puede eliminar el único motor disponible.' });
          return true;
        }
        deleteEntry(storeSlug, id);
        const after = loadEngineStore();
        if (after.meta?.defaultEngineId === id) {
          after.meta.defaultEngineId = after.entries[0]?.id || defaultEngineId;
          saveProjectStore(storeSlug, after);
        }
        sendJson(200, { ok: true, deleted: id, defaultEngineId: after.meta?.defaultEngineId });
        return true;
      }
    }

    return false;
  }

  return {
    init: loadEngineStore,
    listEnginesSummary,
    getEngineHtml,
    handleEngineRoute
  };
}
