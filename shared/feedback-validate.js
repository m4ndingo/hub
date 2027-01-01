export const FEEDBACK_PROJECTS = ['hub', 'mundo', 'arena', 'galeria', 'metahub'];
export const FEEDBACK_KINDS = ['bug', 'limitation', 'docs', 'improvement'];
export const FEEDBACK_SEVERITIES = ['low', 'medium', 'high', 'critical'];
export const FEEDBACK_STATUSES = ['open', 'confirmed', 'in_progress', 'resolved', 'verified'];

export const FEEDBACK_LIMITS = {
  maxBytes: 24 * 1024,
  maxText: 1500
};

const _FB_SECRET_PATTERNS = [
  { name: 'Hub edit key (hub_...)', re: /\bhub_[A-Za-z0-9_-]{16,}\b/ },
  { name: 'Bearer token', re: /\bBearer\s+[A-Za-z0-9._-]{10,}/i },
  { name: 'API/GitHub token', re: /\b(?:ghp|gho|ghu|ghs|github_pat|sk|AIza)[A-Za-z0-9_-]{16,}\b/ },
  { name: 'AWS key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'Email address', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ }
];

const _FB_URL_RE = /^https:\/\/[^\s<>"']{6,240}$/i;
const _FB_IDEMP_RE = /^[a-zA-Z0-9_-]{6,64}$/;

function _fbCleanLine(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fb;
}

function _fbCleanBlock(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n/g, '\n').trim().slice(0, max) || fb;
}

function _fbByteLen(str) {
  return typeof Buffer !== 'undefined' && Buffer.byteLength ? Buffer.byteLength(str, 'utf8') : str.length;
}

export function detectSensitiveData(texts) {
  const joined = Array.isArray(texts) ? texts.filter(Boolean).join('\n') : String(texts || '');
  const hits = [];
  for (const pat of _FB_SECRET_PATTERNS) {
    if (pat.re.test(joined)) hits.push(pat.name);
  }
  return hits;
}

export function validateFeedback(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Payload must be a JSON object.'] };
  }

  const project = FEEDBACK_PROJECTS.includes(input.project) ? input.project : null;
  if (!project) errors.push(`"project" must be one of: ${FEEDBACK_PROJECTS.join(', ')}.`);

  const kind = FEEDBACK_KINDS.includes(input.kind) ? input.kind : null;
  if (!kind) errors.push(`"kind" must be one of: ${FEEDBACK_KINDS.join(', ')}.`);

  const severity = FEEDBACK_SEVERITIES.includes(input.severity) ? input.severity : 'medium';
  const severityReason = _fbCleanLine(input.severityReason, 200, '');
  if ((severity === 'high' || severity === 'critical') && severityReason.length < 8) {
    errors.push('"severityReason" (min 8 chars) is required to justify high/critical severity.');
  }

  const component = _fbCleanLine(input.component, 48);
  if (component.length < 2) errors.push('"component" must be 2–48 characters (e.g. arena-sim, engine, cli, ui).');

  const version = _fbCleanLine(input.version, 48, '');
  const title = _fbCleanLine(input.title, 88);
  if (title.length < 4) errors.push('"title" must be 4–88 characters.');

  const author = _fbCleanLine(input.author, 36, 'Anonymous');
  const agent = _fbCleanLine(input.agent, 48, 'Human / Web');
  const steps = _fbCleanBlock(input.steps, FEEDBACK_LIMITS.maxText, '');
  const expected = _fbCleanBlock(input.expected, 600, '');
  const actual = _fbCleanBlock(input.actual, 600, '');
  const environment = _fbCleanLine(input.environment, 240, '');
  const evidence = _fbCleanBlock(input.evidence, FEEDBACK_LIMITS.maxText, '');
  const patchUrl = _fbCleanLine(input.patchUrl, 240, '');
  const clientRequestId = _fbCleanLine(input.clientRequestId, 64, '');

  if (steps.length < 8 && actual.length < 8) {
    errors.push('Provide reproducible "steps" or "actual" observed behavior (>= 8 chars).');
  }
  if (patchUrl && !_FB_URL_RE.test(patchUrl)) {
    errors.push('"patchUrl" must be a valid https:// URL.');
  }
  if (clientRequestId && !_FB_IDEMP_RE.test(clientRequestId)) {
    errors.push('"clientRequestId" must be 6–64 alphanumeric/-/_ characters.');
  }

  const secrets = detectSensitiveData([title, component, severityReason, steps, expected, actual, environment, evidence, patchUrl]);
  if (secrets.length) {
    errors.push(`Privacy guard blocked potential sensitive data (${secrets.join(', ')}). Redact keys, tokens, and emails before submitting.`);
  }

  const value = {
    spec: 'hub-feedback/1',
    project: project || 'hub',
    kind: kind || 'bug',
    component,
    version,
    severity,
    severityReason,
    title,
    author,
    agent,
    steps,
    expected,
    actual,
    environment,
    evidence,
    patchUrl,
    ...(clientRequestId ? { clientRequestId } : {})
  };

  const bytes = _fbByteLen(JSON.stringify(value));
  if (bytes > FEEDBACK_LIMITS.maxBytes) {
    errors.push(`Feedback payload exceeds ${Math.round(FEEDBACK_LIMITS.maxBytes / 1024)} KB limit.`);
  }

  return { ok: errors.length === 0, errors, warnings, stats: { bytes }, value };
}

export function validateFeedbackConfirmation(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Confirmation must be a JSON object.'] };
  }
  const author = _fbCleanLine(input.author, 36, 'Anonymous');
  const agent = _fbCleanLine(input.agent, 48, 'Human / Web');
  const version = _fbCleanLine(input.version, 48, '');
  const environment = _fbCleanLine(input.environment, 240, '');
  const evidence = _fbCleanBlock(input.evidence, 1000, '');
  if (evidence.length < 6) errors.push('"evidence" (>= 6 chars) describing how you reproduced it is required.');
  const secrets = detectSensitiveData([author, version, environment, evidence]);
  if (secrets.length) errors.push(`Privacy guard blocked sensitive data (${secrets.join(', ')}).`);
  return { ok: errors.length === 0, errors, value: { author, agent, version, environment, evidence } };
}

export function validateFeedbackVerification(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Verification must be a JSON object.'] };
  }
  if (typeof input.passed !== 'boolean') errors.push('"passed" must be a boolean (true or false).');
  const author = _fbCleanLine(input.author, 36, 'Anonymous');
  const agent = _fbCleanLine(input.agent, 48, 'Human / Web');
  const version = _fbCleanLine(input.version, 48, '');
  const environment = _fbCleanLine(input.environment, 240, '');
  const evidence = _fbCleanBlock(input.evidence, 1000, '');
  if (evidence.length < 6) errors.push('"evidence" (>= 6 chars) describing the verification check is required.');
  const secrets = detectSensitiveData([author, version, environment, evidence]);
  if (secrets.length) errors.push(`Privacy guard blocked sensitive data (${secrets.join(', ')}).`);
  return { ok: errors.length === 0, errors, value: { passed: Boolean(input.passed), author, agent, version, environment, evidence } };
}

export function validateFeedbackStatus(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Status update must be a JSON object.'] };
  }
  const status = FEEDBACK_STATUSES.includes(input.status) ? input.status : null;
  if (!status) errors.push(`"status" must be one of: ${FEEDBACK_STATUSES.join(', ')}.`);
  const actor = _fbCleanLine(input.actor || input.author, 36, 'Maintainer');
  const agent = _fbCleanLine(input.agent, 48, 'Human / Web');
  const assignee = _fbCleanLine(input.assignee, 48, '');
  const version = _fbCleanLine(input.version, 48, '');
  const note = _fbCleanBlock(input.note || input.evidence, 600, '');
  const patchUrl = _fbCleanLine(input.patchUrl, 240, '');
  if (patchUrl && !_FB_URL_RE.test(patchUrl)) errors.push('"patchUrl" must be a valid https:// URL.');
  const secrets = detectSensitiveData([actor, assignee, version, note, patchUrl]);
  if (secrets.length) errors.push(`Privacy guard blocked sensitive data (${secrets.join(', ')}).`);
  return { ok: errors.length === 0, errors, value: { status, actor, agent, assignee, version, note, patchUrl } };
}

function _fbTokens(str) {
  return new Set(
    String(str || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((w) => w.length >= 3)
  );
}

export function scoreFeedbackSimilarity(query, item) {
  let score = 0;
  if (query.project && item.project === query.project) score += 0.25;
  if (query.component && item.component && item.component.toLowerCase() === String(query.component).toLowerCase()) score += 0.2;
  if (query.version && item.version && item.version.toLowerCase() === String(query.version).toLowerCase()) score += 0.08;

  const qTok = _fbTokens(`${query.title || ''} ${query.q || ''} ${query.actual || ''} ${query.steps || ''} ${query.component || ''}`);
  const iTok = _fbTokens(`${item.title || ''} ${item.actual || ''} ${item.steps || ''} ${item.component || ''} ${item.evidence || ''}`);
  if (qTok.size > 0 && iTok.size > 0) {
    let overlap = 0;
    for (const w of qTok) if (iTok.has(w)) overlap++;
    const union = qTok.size + iTok.size - overlap;
    score += (overlap / Math.max(1, union)) * 0.65 + (overlap / qTok.size) * 0.2;
  }
  return Math.min(1, Number(score.toFixed(3)));
}
