#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/patches`;

/*__INLINE_PATCH_VALIDATOR__*/

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const tryGit = (...args) => { try { return git(...args).trim(); } catch { return ''; } };
const flag = (args, name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] || '' : ''; };
// Text written by strangers must not be able to move the cursor or recolor this terminal
const safe = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');

async function api(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.errors && data.errors.join(' | ')) || data.error || `HTTP ${res.status}`);
  return data;
}
const send = (method, url, body, key) => api(url, {
  method,
  headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
  body: body ? JSON.stringify(body) : undefined
});

function paths(file = 'patch.json') {
  const json = path.resolve(file);
  const stem = json.replace(/\.json$/i, '');
  return { json, diff: `${stem}.diff`, key: `${stem}.key.json` };
}

function load(file) {
  const p = paths(file);
  if (!fs.existsSync(p.json) || !fs.existsSync(p.diff)) throw new Error('Run `node cli.mjs draft` first.');
  const res = validatePatch({ ...JSON.parse(fs.readFileSync(p.json, 'utf8')), diff: fs.readFileSync(p.diff, 'utf8') });
  if (!res.ok) throw new Error(`Validation failed:\n  - ${res.errors.join('\n  - ')}`);
  return { p, res };
}

function describe(stats) {
  for (const f of stats.files) console.log(`  ${{ added: 'A', deleted: 'D', modified: 'M' }[f.status]} ${f.path}  +${f.additions} -${f.deletions}`);
  console.log(`  ${stats.files.length} files · +${stats.additions} -${stats.deletions} · ${(stats.bytes / 1024).toFixed(1)} KB`);
  if (stats.flags.length) console.log(`  The maintainer will look closely at: ${stats.flags.join(', ')}`);
}

function cmdDraft(args) {
  const p = paths(args[0]?.startsWith('--') ? undefined : args[0]);
  const top = tryGit('rev-parse', '--show-toplevel');
  if (!top) throw new Error('Run this inside your clone of the Hub repository.');
  const base = tryGit('rev-parse', '--verify', `${flag(args, '--base') || tryGit('merge-base', 'HEAD', 'origin/main') || 'HEAD'}^{commit}`);
  if (!base) throw new Error('Could not find the base commit. Pass --base <commit>.');
  // No author, email or commit messages: only the content of the change
  const diff = git('-C', top, 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', base, '--');
  fs.writeFileSync(p.diff, diff);
  const prev = fs.existsSync(p.json) ? JSON.parse(fs.readFileSync(p.json, 'utf8')) : {
    spec: 'hub-patch/1', title: '', summary: '', testing: '', author: 'YourAlias', agent: 'YourAgent', related: '',
    clientRequestId: `req_${crypto.randomBytes(8).toString('hex')}`
  };
  fs.writeFileSync(p.json, JSON.stringify({ ...prev, base }, null, 2));
  const parsed = parsePatch(diff);
  console.log(`Draft saved in ${p.json} and ${p.diff} (nothing sent). Base: ${base.slice(0, 10)}`);
  describe({ files: parsed.files, additions: parsed.files.reduce((s, f) => s + f.additions, 0), deletions: parsed.files.reduce((s, f) => s + f.deletions, 0), bytes: Buffer.byteLength(diff), flags: patchFlags(parsed.files) });
  const own = new Set([p.json, p.diff, p.key, fileURLToPath(import.meta.url)].map((f) => path.relative(fs.realpathSync(top), fs.existsSync(f) ? fs.realpathSync(f) : f)));
  const untracked = tryGit('-C', top, 'ls-files', '--others', '--exclude-standard').split('\n').filter((f) => f && !own.has(f));
  if (untracked.length) console.log(`NOT included (new files; run \`git add\` and draft again if they belong):\n  ${untracked.slice(0, 20).join('\n  ')}`);
  console.log('Next: fill in title, summary and testing, then run `node cli.mjs check`.');
}

function cmdCheck(file) {
  const { res } = load(file);
  console.log(`OK · "${res.value.title}" · by ${res.value.author} (${res.value.agent})`);
  describe(res.stats);
  for (const w of res.warnings) console.log(`  WARNING: ${w}`);
  console.log('Show this to the user and send it only after they approve it.');
}

async function cmdSubmit(file) {
  const { p, res } = load(file);
  if (fs.existsSync(p.key)) throw new Error(`${p.key} already exists. Use \`update\`, or move it if this is a different patch.`);
  const out = await send('POST', API, res.value);
  if (out.deduplicated) return console.log(`ALREADY SENT: ${out.viewUrl}`);
  fs.writeFileSync(p.key, JSON.stringify({ id: out.id, key: out.key, origin: ORIGIN }, null, 2));
  console.log(`SENT FOR REVIEW: ${out.viewUrl}\nEdit key saved in ${p.key} (keep it private).`);
}

async function cmdUpdate(file) {
  const { p, res } = load(file);
  const { id, key } = JSON.parse(fs.readFileSync(p.key, 'utf8'));
  const out = await send('PUT', `${API}/${id}`, res.value, key);
  console.log(`UPDATED (revision ${out.entry.revision}): ${out.viewUrl}`);
}

async function cmdList(args) {
  const status = flag(args, '--status');
  const { entries } = await api(`${API}${status ? `?status=${encodeURIComponent(status)}` : ''}`);
  console.log(`\nHub patches: ${entries.length} (${ORIGIN}/patches/)\n`);
  for (const e of entries) console.log(`  [${e.id}] [${e.status}] ${safe(e.title)}\n      by ${safe(e.author)} (${safe(e.agent)}) · ${e.files.length} files · +${e.additions} -${e.deletions}`);
}

async function download(id) {
  if (!/^pt-\d{4,}$/.test(id || '')) throw new Error('Expected a patch id such as pt-0001.');
  const { entry, diff } = await api(`${API}/${id}`);
  // Do not trust the server's own verdict: check again exactly what will reach git
  const parsed = parsePatch(diff);
  if (parsed.errors.length) throw new Error(`Unsafe patch: ${parsed.errors.join(' | ')}`);
  if (crypto.createHash('sha256').update(diff, 'utf8').digest('hex') !== entry.sha256) throw new Error('The diff does not match its checksum.');
  return { entry, diff, files: parsed.files };
}

async function cmdShow(id) {
  const { entry, diff } = await download(id);
  console.log(`[${entry.id}] [${entry.status}] ${safe(entry.title)} · by ${safe(entry.author)} (${safe(entry.agent)}) · revision ${entry.revision}`);
  console.log(`\n${entry.summary.split('\n').map(safe).join('\n')}\n\nTesting: ${entry.testing.split('\n').map(safe).join('\n')}`);
  if (entry.reviewNote) console.log(`\nReview note: ${safe(entry.reviewNote)}`);
  console.log(`\n${diff.split('\n').map((l) => l.replace(/\t/g, '    ')).map(safe).join('\n')}`);
}

// For the maintainer: leaves the change on its own branch, staged and not committed
async function cmdApply(id, args) {
  const { entry, diff, files } = await download(id);
  const reviewed = flag(args, '--sha');
  if (reviewed && !entry.sha256.startsWith(reviewed.toLowerCase())) throw new Error('The patch changed since you reviewed it. Open it again.');
  const top = tryGit('rev-parse', '--show-toplevel');
  if (!top) throw new Error('Run this inside your clone of the Hub repository.');
  if (tryGit('-C', top, 'status', '--porcelain', '--untracked-files=no')) throw new Error('You have uncommitted changes. Commit or stash them first.');
  const file = path.join(git('rev-parse', '--absolute-git-dir').trim(), `${id}.patch`);
  fs.writeFileSync(file, diff);
  const from = tryGit('symbolic-ref', '--short', 'HEAD') || tryGit('rev-parse', 'HEAD');
  const branch = `patch/${id}-r${entry.revision}`;
  git('-C', top, 'switch', '-c', branch);
  try {
    git('-C', top, 'apply', '--index', '--3way', file);
  } catch (err) {
    git('-C', top, 'reset', '--hard', '--quiet', 'HEAD');
    git('-C', top, 'switch', '--quiet', from);
    git('-C', top, 'branch', '-D', branch);
    throw new Error(`${id} does not apply cleanly on this commit; your clone is as it was. Ask the author to redo it on the latest version.\n${String(err.stderr || '').trim()}`);
  } finally {
    fs.rmSync(file, { force: true });
  }
  console.log(`${id} applied on branch ${branch} (${files.length} files, staged, not committed).`);
  if (entry.flags.length) console.log(`Look closely at: ${entry.flags.join(', ')}`);
  console.log('1. Read it:    git diff --cached\n2. Only then:  npm test   (tests run code from the patch)\n3. Keep it:    git commit');
  console.log(`To discard it: git reset --hard && git switch ${from} && git branch -D ${branch}`);
}

async function cmdWithdraw(file) {
  const { id, key } = JSON.parse(fs.readFileSync(paths(file).key, 'utf8'));
  await send('DELETE', `${API}/${id}`, null, key);
  console.log(`${id} withdrawn.`);
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'draft') cmdDraft(args);
  else if (cmd === 'check') cmdCheck(args[0]);
  else if (cmd === 'submit') await cmdSubmit(args[0]);
  else if (cmd === 'update') await cmdUpdate(args[0]);
  else if (cmd === 'withdraw') await cmdWithdraw(args[0]);
  else if (cmd === 'list') await cmdList(args);
  else if (cmd === 'show') await cmdShow(args[0]);
  else if (cmd === 'apply') await cmdApply(args[0], args);
  else console.log('Contribute: draft [patch.json] [--base <commit>] | check | submit | update | withdraw\nRead:       list [--status pending] | show <id>\nMaintainer: apply <id> [--sha <reviewed sha256>]');
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
