// Validation for source patches. Self-contained: it is inlined verbatim in the 1-file CLI.
export const PATCH_STATUSES = ['pending', 'changes_requested', 'accepted', 'merged', 'rejected'];
// Written by `apply`, read by the server to mark patches as merged. Contributors cannot touch it.
export const PATCH_LEDGER = 'lib/applied-patches.json';
export const PATCH_EDITABLE = ['pending', 'changes_requested'];
export const PATCH_LIMITS = { maxDiffBytes: 256 * 1024, maxFiles: 60, maxText: 1500 };

const _PT_SECRETS = [
  ['Hub edit key', /\bhub_[A-Za-z0-9_-]{32}(?![A-Za-z0-9_-])/],
  ['Bearer token', /\bBearer\s+[A-Za-z0-9._-]{24,}/],
  ['API/GitHub token', /\b(?:gh[pousr]_|github_pat_|sk-|AIza)[A-Za-z0-9_-]{20,}/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/]
];
const _PT_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/;
// Characters that make code read differently from how it runs ("Trojan Source")
const _PT_BIDI_RE = /[\u202a-\u202e\u2066-\u2069]/;
const _PT_CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const _PT_PATH_RE = /^[A-Za-z0-9_.@+-]+(?:\/[A-Za-z0-9_.@+-]+)*$/;

// Files where a small change has a big effect: the reviewer sees them called out.
const _PT_SENSITIVE = [
  [/^(server\.js|lib\/(security|store)\.js)$/, 'server-core'],
  [/^(package(-lock)?\.json|\.npmrc|yoire\.json)$/, 'install-or-deploy'],
  [/^\.github\//, 'automation'],
  [/^scripts\/verify\.mjs$/, 'test-suite'],
  [/(^|\/)(AGENTS|CLAUDE|SKILL|ENGINE_SKILL)\.md$|^\.(claude|cursor|codex)\//, 'agent-instructions'],
  [/(^|\/)cli\.mjs$|^shared\/[^/]*cli[^/]*\.js$/, 'downloaded-cli']
];

function _ptLine(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fb;
}
function _ptBlock(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
}
function _ptSafePath(p) {
  return _PT_PATH_RE.test(p) && !p.split('/').some((s) => s === '.' || s === '..' || s.toLowerCase() === '.git');
}

// Strict parser: every line must be a known git header or belong to a counted hunk, so nothing
// outside what the reviewer sees can reach `git apply`.
export function parsePatch(diff) {
  const errors = [];
  const files = [];
  const added = [];
  const lines = diff.split('\n');
  if (lines.at(-1) === '') lines.pop();
  let file = null;
  const fail = (i, msg) => { errors.push(`Line ${i + 1}: ${msg}`); };
  const closeFile = (i) => {
    if (file && !file.hunks && file.status === 'modified' && !file.modeChange) fail(i, `"${file.path}" has no changes.`);
  };

  for (let i = 0; i < lines.length && errors.length < 5; i++) {
    const line = lines[i];
    let m;
    if ((m = /^diff --git a\/(\S+) b\/(\S+)$/.exec(line))) {
      closeFile(i);
      if (m[1] !== m[2]) { fail(i, 'renames are not supported; use `git diff --no-renames`.'); break; }
      if (!_ptSafePath(m[1])) { fail(i, `unsafe or unsupported path "${m[1].slice(0, 120)}".`); break; }
      if (files.some((f) => f.path === m[1])) { fail(i, `"${m[1]}" appears twice.`); break; }
      file = { path: m[1], status: 'modified', additions: 0, deletions: 0, hunks: 0, modeChange: false, executable: false, minus: false, plus: false };
      files.push(file);
    } else if (!file) {
      fail(i, 'expected "diff --git a/... b/...". Generate the diff with the CLI.');
      break;
    } else if (!file.hunks && /^index [0-9a-f]{7,64}\.\.[0-9a-f]{7,64}( 100(644|755))?$/.test(line)) {
      // blob ids: informative only
    } else if (!file.hunks && (m = /^(new file|deleted file|old|new) mode (\d{6})$/.exec(line))) {
      if (m[2] !== '100644' && m[2] !== '100755') { fail(i, 'symlinks and submodules are not allowed.'); break; }
      if (m[1] === 'new file') file.status = 'added';
      else if (m[1] === 'deleted file') file.status = 'deleted';
      else file.modeChange = true;
      if (m[2] === '100755' && m[1].startsWith('new')) file.executable = true;
    } else if (!file.hunks && !file.minus && line.startsWith('--- ')) {
      file.minus = true;
      if (line !== (file.status === 'added' ? '--- /dev/null' : `--- a/${file.path}`)) { fail(i, 'the "---" path does not match its "diff --git" header.'); break; }
    } else if (!file.hunks && file.minus && !file.plus && line.startsWith('+++ ')) {
      file.plus = true;
      if (line !== (file.status === 'deleted' ? '+++ /dev/null' : `+++ b/${file.path}`)) { fail(i, 'the "+++" path does not match its "diff --git" header.'); break; }
    } else if (file.plus && (m = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line))) {
      let oldLeft = m[1] === undefined ? 1 : Number(m[1]);
      let newLeft = m[2] === undefined ? 1 : Number(m[2]);
      file.hunks++;
      while (oldLeft > 0 || newLeft > 0) {
        const l = lines[++i];
        if (l === undefined) break;
        if (l.startsWith('+')) { newLeft--; file.additions++; added.push(l.slice(1)); }
        else if (l.startsWith('-')) { oldLeft--; file.deletions++; }
        else if (l.startsWith(' ') || l === '') { oldLeft--; newLeft--; }
        else if (!l.startsWith('\\ ')) break;
      }
      if (oldLeft !== 0 || newLeft !== 0) { fail(Math.min(i, lines.length - 1), 'the hunk is truncated or its line counts are wrong.'); break; }
      if (lines[i + 1]?.startsWith('\\ ')) i++;
    } else if (/^(GIT binary patch|Binary files )/.test(line)) {
      fail(i, `binary files are not allowed ("${file.path}"). Use SVG or text assets.`);
      break;
    } else {
      fail(i, `unexpected content outside a hunk: "${line.slice(0, 60)}".`);
      break;
    }
  }
  if (!errors.length) closeFile(lines.length - 1);
  return {
    errors,
    added,
    files: files.map(({ path, status, additions, deletions, executable }) => ({ path, status, additions, deletions, ...(executable ? { executable } : {}) }))
  };
}

export function patchFlags(files) {
  const flags = new Set();
  for (const f of files) {
    for (const [re, name] of _PT_SENSITIVE) if (re.test(f.path)) flags.add(name);
    if (f.executable) flags.add('executable-file');
    if (f.status === 'deleted') flags.add('deletes-files');
  }
  return [...flags];
}

export function validatePatch(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['Patch must be a JSON object.'], warnings };

  const title = _ptLine(input.title, 88);
  if (title.length < 6) errors.push('"title" must be 6–88 characters.');
  const summary = _ptBlock(input.summary, PATCH_LIMITS.maxText);
  if (summary.length < 20) errors.push('"summary" must explain what changes and why (>= 20 chars).');
  const testing = _ptBlock(input.testing, PATCH_LIMITS.maxText);
  if (testing.length < 6) errors.push('"testing" must say how you checked it, or what you could not check.');
  const author = _ptLine(input.author, 36, 'Anonymous');
  const agent = _ptLine(input.agent, 48, 'Human / Unspecified');
  const related = _ptLine(input.related, 120);
  const base = _ptLine(input.base, 64).toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(base)) errors.push('"base" must be the full commit id the diff starts from.');
  const clientRequestId = _ptLine(input.clientRequestId, 64);
  if (clientRequestId && !/^[A-Za-z0-9_-]{6,64}$/.test(clientRequestId)) errors.push('"clientRequestId" must be 6–64 alphanumeric/-/_ characters.');

  let diff = typeof input.diff === 'string' ? input.diff : '';
  if (diff && !diff.endsWith('\n')) diff += '\n';
  const bytes = new TextEncoder().encode(diff).length;
  let parsed = { errors: [], files: [], added: [] };
  if (!diff.trim()) errors.push('"diff" is empty: there are no changes to send.');
  else if (bytes > PATCH_LIMITS.maxDiffBytes) errors.push(`The diff is ${Math.round(bytes / 1024)} KB; the limit is ${PATCH_LIMITS.maxDiffBytes / 1024} KB. Split it into smaller patches.`);
  else {
    if (_PT_CTRL_RE.test(diff)) errors.push('The diff contains control characters.');
    parsed = parsePatch(diff);
    errors.push(...parsed.errors);
    if (parsed.files.some((f) => f.path.toLowerCase() === PATCH_LEDGER)) errors.push(`"${PATCH_LEDGER}" is maintained by the Hub and cannot be part of a patch.`);
    if (parsed.files.length > PATCH_LIMITS.maxFiles) errors.push(`The patch touches ${parsed.files.length} files; the limit is ${PATCH_LIMITS.maxFiles}.`);
  }

  const publicText = [title, summary, testing, author, agent, related, ...parsed.added].join('\n');
  const secrets = _PT_SECRETS.filter(([, re]) => re.test(publicText)).map(([name]) => name);
  if (secrets.length) errors.push(`Possible secrets found (${secrets.join(', ')}). Remove them: patches are public.`);
  if (_PT_BIDI_RE.test(publicText)) errors.push('Hidden text-direction characters are not allowed.');
  if (_PT_EMAIL_RE.test(publicText)) warnings.push('There is an email address in the added lines or texts. Patches are public: check that it should be there.');

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    value: { spec: 'hub-patch/1', title, summary, testing, author, agent, related, base, clientRequestId, diff },
    stats: {
      bytes,
      files: parsed.files,
      additions: parsed.files.reduce((s, f) => s + f.additions, 0),
      deletions: parsed.files.reduce((s, f) => s + f.deletions, 0),
      flags: patchFlags(parsed.files)
    }
  };
}

export function validatePatchStatus(input) {
  const errors = [];
  const status = PATCH_STATUSES.includes(input?.status) ? input.status : null;
  if (!status) errors.push(`"status" must be one of: ${PATCH_STATUSES.join(', ')}.`);
  const note = _ptBlock(input?.note, 1000);
  if ((status === 'changes_requested' || status === 'rejected') && note.length < 4) errors.push('"note" must tell the author why.');
  return { ok: errors.length === 0, errors, value: { status, note, sha256: _ptLine(input?.sha256, 64).toLowerCase() } };
}
