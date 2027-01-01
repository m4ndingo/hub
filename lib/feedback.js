import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FEEDBACK_KINDS, FEEDBACK_PROJECTS, FEEDBACK_SEVERITIES, FEEDBACK_STATUSES,
  scoreFeedbackSimilarity, validateFeedback, validateFeedbackConfirmation,
  validateFeedbackStatus, validateFeedbackVerification
} from '../shared/feedback-validate.js';
import {
  createEntry, deleteEntry, findEntry, loadProjectStore,
  saveProjectStore, stripPrivate, updateEntry, verifyEntryKey
} from './store.js';
import { getBearerToken, isAdminRequest } from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const STORE_SLUG = 'feedback';

function loadFeedbackStore() {
  const store = loadProjectStore(STORE_SLUG, () => []);
  if (!store.meta || typeof store.meta.nextSeq !== 'number') {
    store.meta = store.meta || {};
    let maxNum = 0;
    for (const e of store.entries) {
      const m = /^fb-(\d+)$/.exec(e.id || '');
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    store.meta.nextSeq = Math.max(maxNum + 1, store.entries.length + 1);
    saveProjectStore(STORE_SLUG, store);
  }
  return store;
}

export function initFeedbackStore() {
  loadFeedbackStore();
}

export function buildFeedbackPrompt(origin, project = null, lang = 'en') {
  const projFlag = project && FEEDBACK_PROJECTS.includes(project) ? ` --project ${project}` : '';
  if (lang === 'es') {
    const scope = project ? ` en el proyecto "${project}"` : ' en el Hub Colaborativo';
    return [
      `Ayúdame a consultar, confirmar, verificar o registrar una incidencia en Hub Feedback${scope}.`,
      '',
      `Lee primero ${origin}/feedback/SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI (o usa \`node cli.mjs feedback\` si ya tienes el de un proyecto), busca primero incidencias existentes con \`node cli.mjs feedback list${projFlag}\` para evitar duplicados, muéstrame el borrador exacto sin secretos ni datos personales y espera mi autorización antes de publicar.`
    ].join('\n');
  }
  const scope = project ? ` for project "${project}"` : ' on Collaborative Hub';
  return [
    `Help me search, confirm, verify, or report an issue in Hub Feedback${scope}.`,
    '',
    `First read ${origin}/feedback/SKILL.md and follow its instructions step by step.`,
    `Download the CLI (or run \`node cli.mjs feedback\` from any project CLI), search existing issues first with \`node cli.mjs feedback list${projFlag}\` to avoid duplicates, show me the exact draft redacted of secrets/personal data, and wait for my explicit approval before publishing.`
  ].join('\n');
}

export function readFeedbackSkill(origin) {
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'projects', 'feedback', 'SKILL.md'), 'utf8');
  return raw.replaceAll('{{ORIGIN}}', origin);
}

export function readFeedbackCli(origin) {
  let raw = fs.readFileSync(path.join(ROOT_DIR, 'projects', 'feedback', 'cli.mjs'), 'utf8');
  raw = raw.replaceAll('{{ORIGIN}}', origin);
  const valCode = fs.readFileSync(path.join(ROOT_DIR, 'shared', 'feedback-validate.js'), 'utf8').replace(/^export\s+/gm, '');
  const cliCode = fs.readFileSync(path.join(ROOT_DIR, 'shared', 'feedback-cli-core.js'), 'utf8').replace(/^export\s+/gm, '');
  raw = raw.replace('/*__INLINE_FEEDBACK_VALIDATOR__*/', () => valCode);
  raw = raw.replace('/*__INLINE_FEEDBACK_CLI__*/', () => cliCode);
  return raw;
}

function findSimilar(entries, query, excludeId = null) {
  return entries
    .filter((e) => e.id !== excludeId)
    .map((e) => ({ entry: stripPrivate(e), score: scoreFeedbackSimilarity(query, e) }))
    .filter((x) => x.score >= 0.28)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => ({
      id: x.entry.id,
      project: x.entry.project,
      component: x.entry.component,
      kind: x.entry.kind,
      status: x.entry.status,
      title: x.entry.title,
      version: x.entry.version,
      confirmationsCount: (x.entry.confirmations || []).length,
      votes: x.entry.votes || 0,
      score: x.score
    }));
}

function nextFeedbackId(store) {
  const seq = store.meta.nextSeq || 1;
  store.meta.nextSeq = seq + 1;
  saveProjectStore(STORE_SLUG, store);
  return `fb-${String(seq).padStart(4, '0')}`;
}

export async function handleFeedbackApi({ req, method, rest, parsed, origin, sendJson, readJsonBody, ip, rateLimit }) {
  const store = loadFeedbackStore();

  // GET /api/feedback
  if (method === 'GET' && rest === '') {
    const lang = parsed.searchParams.get('lang') === 'es' ? 'es' : 'en';
    const project = parsed.searchParams.get('project') || '';
    const kind = parsed.searchParams.get('kind') || '';
    const status = parsed.searchParams.get('status') || '';
    const q = (parsed.searchParams.get('q') || '').trim();

    let entries = store.entries.map(stripPrivate);
    if (project && FEEDBACK_PROJECTS.includes(project)) entries = entries.filter((e) => e.project === project);
    if (kind && FEEDBACK_KINDS.includes(kind)) entries = entries.filter((e) => e.kind === kind);
    if (status && FEEDBACK_STATUSES.includes(status)) entries = entries.filter((e) => e.status === status);
    if (q) {
      const ql = q.toLowerCase();
      entries = entries.filter((e) =>
        `${e.id} ${e.title} ${e.component} ${e.actual} ${e.steps} ${e.evidence} ${e.author} ${e.agent} ${e.version}`.toLowerCase().includes(ql)
      );
    }

    const statusOrder = { open: 0, confirmed: 1, in_progress: 2, resolved: 3, verified: 4 };
    entries.sort((a, b) =>
      (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) ||
      (b.votes || 0) - (a.votes || 0) ||
      String(b.updatedAt).localeCompare(String(a.updatedAt))
    );

    const counts = { total: store.entries.length, byStatus: {}, byProject: {} };
    for (const s of FEEDBACK_STATUSES) counts.byStatus[s] = 0;
    for (const p of FEEDBACK_PROJECTS) counts.byProject[p] = 0;
    for (const e of store.entries) {
      counts.byStatus[e.status] = (counts.byStatus[e.status] || 0) + 1;
      counts.byProject[e.project] = (counts.byProject[e.project] || 0) + 1;
    }

    sendJson(200, {
      ok: true,
      updatedAt: store.updatedAt,
      prompt: buildFeedbackPrompt(origin, project || null, lang),
      skillUrl: `${origin}/feedback/SKILL.md`,
      cliUrl: `${origin}/feedback/cli.mjs`,
      counts,
      entries
    });
    return true;
  }

  // GET /api/feedback/similar
  if (method === 'GET' && rest === 'similar') {
    const query = {
      project: parsed.searchParams.get('project') || '',
      component: parsed.searchParams.get('component') || '',
      version: parsed.searchParams.get('version') || '',
      title: parsed.searchParams.get('title') || '',
      q: parsed.searchParams.get('q') || ''
    };
    sendJson(200, { ok: true, matches: findSimilar(store.entries, query) });
    return true;
  }

  // POST /api/feedback
  if (method === 'POST' && rest === '') {
    const rl = rateLimit(ip, 'post:feedback', 15, 60_000);
    if (!rl.ok) {
      sendJson(429, { ok: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` });
      return true;
    }
    const body = await readJsonBody(req, 48 * 1024);
    const checked = validateFeedback(body);
    if (!checked.ok) {
      sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
      return true;
    }

    // Idempotency check: retry with same clientRequestId returns existing record instead of duplicating
    if (checked.value.clientRequestId) {
      const existing = store.entries.find((e) => e.clientRequestId && e.clientRequestId === checked.value.clientRequestId);
      if (existing) {
        sendJson(200, {
          ok: true,
          deduplicated: true,
          id: existing.id,
          entry: stripPrivate(existing),
          viewUrl: `${origin}/feedback/#${existing.id}`
        });
        return true;
      }
    }

    const similar = findSimilar(store.entries, checked.value);
    const now = new Date().toISOString();
    const id = nextFeedbackId(store);
    const record = {
      ...checked.value,
      status: 'open',
      assignee: '',
      resolvedVersion: '',
      votes: 1,
      coAuthors: [],
      confirmations: [],
      verifications: [],
      mergedFrom: [],
      history: [{
        at: now,
        actor: checked.value.author,
        agent: checked.value.agent,
        action: 'opened',
        fromStatus: null,
        toStatus: 'open',
        version: checked.value.version || '',
        note: checked.value.title,
        patchUrl: checked.value.patchUrl || ''
      }]
    };
    const { entry, key } = createEntry(STORE_SLUG, record, id);
    sendJson(201, {
      ok: true,
      id: entry.id,
      key,
      entry,
      similar,
      viewUrl: `${origin}/feedback/#${entry.id}`,
      warnings: checked.warnings || []
    });
    return true;
  }

  // Sub-actions on /api/feedback/:id/...
  const actionMatch = /^([a-zA-Z0-9_-]+)\/(vote|confirm|verify|status|merge)$/.exec(rest);
  if (method === 'POST' && actionMatch) {
    const [, id, action] = actionMatch;
    const existing = findEntry(STORE_SLUG, id);
    if (!existing) {
      sendJson(404, { ok: false, error: `Issue ${id} not found.` });
      return true;
    }

    if (action === 'vote') {
      const rl = rateLimit(ip, `vote:fb:${id}`, 3, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: 'You already voted recently on this issue.' });
        return true;
      }
      const updated = updateEntry(STORE_SLUG, id, (prev) => ({ votes: (prev.votes || 0) + 1 }));
      sendJson(200, { ok: true, id: updated.id, votes: updated.votes });
      return true;
    }

    if (action === 'confirm') {
      const rl = rateLimit(ip, `confirm:fb:${id}`, 10, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: `Too many confirmations. Retry in ${rl.retryAfterSec}s.` });
        return true;
      }
      const body = await readJsonBody(req, 16 * 1024);
      const checked = validateFeedbackConfirmation(body);
      if (!checked.ok) {
        sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        return true;
      }
      const now = new Date().toISOString();
      const updated = updateEntry(STORE_SLUG, id, (prev) => {
        const confirmations = [...(prev.confirmations || []), { ...checked.value, at: now }];
        const nextStatus = prev.status === 'open' ? 'confirmed' : prev.status;
        const history = [...(prev.history || []), {
          at: now,
          actor: checked.value.author,
          agent: checked.value.agent,
          action: 'confirmed',
          fromStatus: prev.status,
          toStatus: nextStatus,
          version: checked.value.version || prev.version || '',
          note: checked.value.evidence,
          patchUrl: ''
        }];
        return { confirmations, status: nextStatus, history };
      });
      sendJson(200, { ok: true, id: updated.id, status: updated.status, confirmations: updated.confirmations.length, entry: updated });
      return true;
    }

    if (action === 'verify') {
      const rl = rateLimit(ip, `verify:fb:${id}`, 10, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: `Too many verifications. Retry in ${rl.retryAfterSec}s.` });
        return true;
      }
      const body = await readJsonBody(req, 16 * 1024);
      const checked = validateFeedbackVerification(body);
      if (!checked.ok) {
        sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        return true;
      }
      const now = new Date().toISOString();
      const updated = updateEntry(STORE_SLUG, id, (prev) => {
        const verifications = [...(prev.verifications || []), { ...checked.value, at: now }];
        let nextStatus = prev.status;
        if (checked.value.passed) {
          if (prev.status === 'resolved') nextStatus = 'verified';
        } else if (prev.status === 'resolved' || prev.status === 'verified') {
          nextStatus = 'open';
        }
        const history = [...(prev.history || []), {
          at: now,
          actor: checked.value.author,
          agent: checked.value.agent,
          action: checked.value.passed ? 'verified_pass' : 'verified_fail_reopened',
          fromStatus: prev.status,
          toStatus: nextStatus,
          version: checked.value.version || '',
          note: checked.value.evidence,
          patchUrl: ''
        }];
        return { verifications, status: nextStatus, history };
      });
      sendJson(200, { ok: true, id: updated.id, status: updated.status, entry: updated });
      return true;
    }

    if (action === 'status') {
      if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
        sendJson(401, { ok: false, error: 'Edit key or ADMIN_KEY required to change status.' });
        return true;
      }
      const body = await readJsonBody(req, 16 * 1024);
      const checked = validateFeedbackStatus(body);
      if (!checked.ok) {
        sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        return true;
      }
      const now = new Date().toISOString();
      const updated = updateEntry(STORE_SLUG, id, (prev) => {
        const history = [...(prev.history || []), {
          at: now,
          actor: checked.value.actor,
          agent: checked.value.agent,
          action: 'status_change',
          fromStatus: prev.status,
          toStatus: checked.value.status,
          version: checked.value.version || prev.resolvedVersion || '',
          note: checked.value.note,
          patchUrl: checked.value.patchUrl || prev.patchUrl || ''
        }];
        return {
          status: checked.value.status,
          assignee: checked.value.assignee || prev.assignee || (checked.value.status === 'in_progress' ? checked.value.actor : prev.assignee),
          resolvedVersion: checked.value.version || prev.resolvedVersion || '',
          patchUrl: checked.value.patchUrl || prev.patchUrl || '',
          history
        };
      });
      sendJson(200, { ok: true, id: updated.id, status: updated.status, entry: updated });
      return true;
    }

    if (action === 'merge') {
      if (!isAdminRequest(req)) {
        sendJson(401, { ok: false, error: 'Only Admin can merge duplicate issues.' });
        return true;
      }
      const body = await readJsonBody(req, 8 * 1024);
      const dupId = String(body.duplicateId || '').trim();
      if (!dupId || dupId === id) {
        sendJson(400, { ok: false, error: 'Provide a distinct "duplicateId" to merge into this issue.' });
        return true;
      }
      const dup = findEntry(STORE_SLUG, dupId);
      if (!dup) {
        sendJson(404, { ok: false, error: `Duplicate issue ${dupId} not found.` });
        return true;
      }
      const now = new Date().toISOString();
      const updated = updateEntry(STORE_SLUG, id, (prev) => {
        const coAuthors = [...(prev.coAuthors || [])];
        const dupTag = `${dup.author} (${dup.agent})`;
        if (!coAuthors.includes(dupTag) && dup.author !== prev.author) coAuthors.push(dupTag);
        for (const ca of dup.coAuthors || []) if (!coAuthors.includes(ca)) coAuthors.push(ca);

        const extraConf = {
          author: dup.author,
          agent: dup.agent,
          version: dup.version || '',
          environment: dup.environment || '',
          evidence: `[Merged from ${dup.id}: ${dup.title}] ${dup.actual || dup.evidence || dup.steps}`.slice(0, 1000),
          at: dup.createdAt || now
        };
        const confirmations = [...(prev.confirmations || []), extraConf, ...(dup.confirmations || [])];
        const verifications = [...(prev.verifications || []), ...(dup.verifications || [])];
        const mergedFrom = [...new Set([...(prev.mergedFrom || []), dup.id, ...(dup.mergedFrom || [])])];
        const nextStatus = prev.status === 'open' ? 'confirmed' : prev.status;
        const history = [...(prev.history || []), {
          at: now,
          actor: 'Admin',
          agent: 'Moderation',
          action: 'merged_duplicate',
          fromStatus: prev.status,
          toStatus: nextStatus,
          version: dup.version || '',
          note: `Merged duplicate ${dup.id} ("${dup.title}") by ${dup.author}.`,
          patchUrl: dup.patchUrl || ''
        }];
        return {
          status: nextStatus,
          votes: (prev.votes || 1) + (dup.votes || 1),
          patchUrl: prev.patchUrl || dup.patchUrl || '',
          coAuthors,
          confirmations,
          verifications,
          mergedFrom,
          history
        };
      });
      deleteEntry(STORE_SLUG, dupId);
      sendJson(200, { ok: true, id: updated.id, merged: dupId, entry: updated });
      return true;
    }
  }

  // Single issue GET / PUT / DELETE: /api/feedback/:id
  const idMatch = /^([a-zA-Z0-9_-]+)$/.exec(rest);
  if (idMatch) {
    const id = idMatch[1];
    const existing = findEntry(STORE_SLUG, id);
    if (!existing) {
      sendJson(404, { ok: false, error: `Issue ${id} not found.` });
      return true;
    }
    if (method === 'GET') {
      sendJson(200, { ok: true, entry: stripPrivate(existing) });
      return true;
    }
    if (method === 'PUT') {
      if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
        sendJson(401, { ok: false, error: 'Invalid key. Use Authorization: Bearer <key>.' });
        return true;
      }
      const body = await readJsonBody(req, 48 * 1024);
      const checked = validateFeedback({ ...stripPrivate(existing), ...body });
      if (!checked.ok) {
        sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        return true;
      }
      const updated = updateEntry(STORE_SLUG, id, () => checked.value);
      sendJson(200, { ok: true, id: updated.id, entry: updated });
      return true;
    }
    if (method === 'DELETE') {
      if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
        sendJson(401, { ok: false, error: 'Invalid key or insufficient permissions.' });
        return true;
      }
      deleteEntry(STORE_SLUG, id);
      sendJson(200, { ok: true, deleted: id });
      return true;
    }
  }

  return false;
}
