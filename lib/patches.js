import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATCH_EDITABLE, PATCH_LEDGER, PATCH_LIMITS, PATCH_STATUSES, validatePatch, validatePatchStatus } from '../shared/patch-validate.js';
import { DATA_DIR, createEntry, deleteEntry, findEntry, loadProjectStore, saveProjectStore, stripPrivate, updateEntry, verifyEntryKey } from './store.js';
import { getBearerToken, isAdminRequest } from './security.js';

// The Hub only stores and shows patches. Nothing here runs, applies or pushes them: a maintainer does
// that in their own clone, so contributors never need access to the repository.

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORE_SLUG = 'patches';
const DIFF_DIR = path.join(DATA_DIR, 'patches'); // diffs stay on disk, out of the in-memory store
const MAX_OPEN = 100;

const loadStore = () => loadProjectStore(STORE_SLUG, () => []);
const diffFile = (id) => path.join(DIFF_DIR, `${id}.diff`);
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const isOpen = (e) => e.status === 'pending' || e.status === 'changes_requested' || e.status === 'accepted';

export function initPatchStore() {
  fs.mkdirSync(DIFF_DIR, { recursive: true });
  // The deployed code lists the patches it contains, so nobody has to mark them by hand
  let applied = {};
  try { applied = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, PATCH_LEDGER), 'utf8')) || {}; } catch {}
  for (const { id, status, sha256: hash } of [...loadStore().entries]) {
    if (status !== 'accepted' || applied[id] !== hash) continue;
    updateEntry(STORE_SLUG, id, (prev) => ({
      status: 'merged', history: [...prev.history, historyItem('Hub', 'deployed', 'merged', '', hash)]
    }));
  }
}

function writeDiff(id, diff) {
  const tmp = `${diffFile(id)}.tmp`;
  fs.writeFileSync(tmp, diff, 'utf8');
  fs.renameSync(tmp, diffFile(id));
}

export function buildPatchPrompt(origin, lang = 'en') {
  return lang === 'es'
    ? [
        'Ayúdame a mejorar el código del Hub Colaborativo enviando un parche, sin necesitar acceso a su repositorio de GitHub.',
        '',
        `Lee primero ${origin}/patches/SKILL.md y sigue sus instrucciones paso a paso.`,
        'Clona el repositorio público, pregúntame qué quiero cambiar, haz el cambio, pasa `npm test`, valídalo con `check` y enséñame el resumen antes de enviarlo.'
      ].join('\n')
    : [
        'Help me improve the source code of Collaborative Hub by sending a patch, with no access to its GitHub repository.',
        '',
        `First read ${origin}/patches/SKILL.md and follow its instructions step by step.`,
        'Clone the public repository, ask me what I want to change, make the change, run `npm test`, validate it with `check`, and show me a summary before sending it.'
      ].join('\n');
}

export function readPatchSkill(origin) {
  return fs.readFileSync(path.join(ROOT_DIR, 'projects', 'patches', 'SKILL.md'), 'utf8').replaceAll('{{ORIGIN}}', origin);
}

export function readPatchCli(origin) {
  const shared = (name) => fs.readFileSync(path.join(ROOT_DIR, 'shared', name), 'utf8').replace(/^export\s+/gm, '');
  return fs.readFileSync(path.join(ROOT_DIR, 'projects', 'patches', 'cli.mjs'), 'utf8')
    .replaceAll('{{ORIGIN}}', origin)
    .replace('/*__INLINE_PATCH_VALIDATOR__*/', () => shared('patch-validate.js'));
}

// Everything except the diff itself, plus what a reviewer needs to know about it
function toRecord({ value, stats, warnings }) {
  const { diff, ...meta } = value;
  return { ...meta, ...stats, warnings, sha256: sha256(diff) };
}

function historyItem(actor, action, status, note, hash) {
  return { at: new Date().toISOString(), actor, action, status, note, sha256: hash };
}

export async function handlePatchApi({ req, method, rest, parsed, origin, sendJson, sendText, readJsonBody, ip, rateLimit }) {
  const fail = (status, error, errors) => { sendJson(status, { ok: false, error, ...(errors ? { errors } : {}) }); return true; };
  const store = loadStore();

  if (rest === '' && method === 'GET') {
    const status = parsed.searchParams.get('status') || '';
    const counts = Object.fromEntries(PATCH_STATUSES.map((s) => [s, 0]));
    for (const e of store.entries) counts[e.status]++;
    const entries = store.entries
      .filter((e) => !status || e.status === status)
      .map(stripPrivate)
      .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.updatedAt.localeCompare(a.updatedAt));
    sendJson(200, {
      ok: true, counts, entries,
      prompt: buildPatchPrompt(origin, parsed.searchParams.get('lang') === 'es' ? 'es' : 'en'),
      skillUrl: `${origin}/patches/SKILL.md`,
      cliUrl: `${origin}/patches/cli.mjs`
    });
    return true;
  }

  // JSON escaping can make the body larger than the diff it carries
  const readPatch = async () => validatePatch(await readJsonBody(req, PATCH_LIMITS.maxDiffBytes * 2));

  if (rest === '' && method === 'POST') {
    const rl = rateLimit(ip, 'post:patches', 10, 60 * 60_000);
    if (!rl.ok) return fail(429, `Too many patches. Retry in ${Math.ceil(rl.retryAfterSec / 60)} min.`);
    const checked = await readPatch();
    if (!checked.ok) return fail(400, checked.errors[0], checked.errors);
    const record = toRecord(checked);
    const same = store.entries.find((e) => isOpen(e) && (e.sha256 === record.sha256 || (record.clientRequestId && e.clientRequestId === record.clientRequestId)));
    if (same) {
      sendJson(200, { ok: true, deduplicated: true, id: same.id, viewUrl: `${origin}/patches/#${same.id}` });
      return true;
    }
    if (store.entries.filter(isOpen).length >= MAX_OPEN) return fail(503, 'The review queue is full. Try again later.');
    store.meta = store.meta || {};
    const seq = store.meta.nextSeq || 1;
    store.meta.nextSeq = seq + 1;
    saveProjectStore(STORE_SLUG, store);
    const id = `pt-${String(seq).padStart(4, '0')}`;
    writeDiff(id, checked.value.diff);
    const { entry, key } = createEntry(STORE_SLUG, {
      ...record,
      status: 'pending',
      revision: 1,
      history: [historyItem(record.author, 'sent', 'pending', '', record.sha256)]
    }, id);
    sendJson(201, { ok: true, id, key, entry, viewUrl: `${origin}/patches/#${id}` });
    return true;
  }

  const m = /^(pt-\d{4,})(?:\/(raw|status))?$/.exec(rest);
  if (!m) return false;
  const [, id, action] = m;
  const existing = findEntry(STORE_SLUG, id);
  if (!existing) return fail(404, `Patch ${id} not found.`);
  const admin = isAdminRequest(req);

  if (method === 'GET' && action !== 'status') {
    const diff = fs.readFileSync(diffFile(id), 'utf8');
    if (action === 'raw') sendText(diff, { 'Content-Disposition': `attachment; filename="${id}.patch"`, 'Cache-Control': 'no-store' });
    else sendJson(200, { ok: true, entry: stripPrivate(existing), diff });
    return true;
  }

  if (method === 'POST' && action === 'status') {
    if (!admin) return fail(401, 'Only the maintainer (ADMIN_KEY) can review patches.');
    const checked = validatePatchStatus(await readJsonBody(req, 16 * 1024));
    if (!checked.ok) return fail(400, checked.errors[0], checked.errors);
    const { status, note, sha256: seen } = checked.value;
    // The decision is about the exact diff the maintainer read, not about whatever is there now
    if (seen !== findEntry(STORE_SLUG, id)?.sha256) return fail(409, 'The patch changed since you opened it. Reload and review it again.');
    const updated = updateEntry(STORE_SLUG, id, (prev) => ({
      status, reviewNote: note, history: [...prev.history, historyItem('Admin', 'reviewed', status, note, prev.sha256)]
    }));
    sendJson(200, { ok: true, id, status: updated.status, entry: updated });
    return true;
  }

  if (action) return false;

  if (method === 'PUT') {
    if (!verifyEntryKey(existing, getBearerToken(req), admin)) return fail(401, 'Invalid key. Use Authorization: Bearer <key>.');
    const rl = rateLimit(ip, 'put:patches', 20, 60 * 60_000);
    if (!rl.ok) return fail(429, `Too many updates. Retry in ${Math.ceil(rl.retryAfterSec / 60)} min.`);
    const checked = await readPatch();
    if (!checked.ok) return fail(400, checked.errors[0], checked.errors);
    // Checked after reading the body, so an approval that arrived meanwhile still freezes the patch
    const now = findEntry(STORE_SLUG, id);
    if (!now || !PATCH_EDITABLE.includes(now.status)) return fail(409, `${id} was already reviewed and can no longer be edited. Send a new patch.`);
    const record = toRecord(checked);
    writeDiff(id, checked.value.diff);
    const updated = updateEntry(STORE_SLUG, id, (prev) => ({
      ...record, status: 'pending', revision: prev.revision + 1,
      history: [...prev.history, historyItem(record.author, 'updated', 'pending', '', record.sha256)]
    }));
    sendJson(200, { ok: true, id, entry: updated, viewUrl: `${origin}/patches/#${id}` });
    return true;
  }

  if (method === 'DELETE') {
    if (!verifyEntryKey(existing, getBearerToken(req), admin)) return fail(401, 'Invalid key or insufficient permissions.');
    deleteEntry(STORE_SLUG, id);
    fs.rmSync(diffFile(id), { force: true });
    sendJson(200, { ok: true, deleted: id });
    return true;
  }
  return false;
}
