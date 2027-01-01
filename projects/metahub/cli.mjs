#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/metahub`;

/*__INLINE_VALIDATOR__*/
/*__INLINE_ENGINE_VALIDATOR__*/
/*__INLINE_FEEDBACK_VALIDATOR__*/
/*__INLINE_FEEDBACK_CLI__*/

async function apiJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function cmdTelemetry() {
  const data = await apiJson(`${API}/telemetry`);
  const t = data.telemetry;
  console.log(`\nTelemetría en vivo de ${ORIGIN}\n`);
  console.log(`  Node: ${t.nodeVersion} · Uptime: ${t.uptimeSec}s`);
  console.log(`  RAM: RSS ${t.memoryMb.rss} MB · Heap ${t.memoryMb.heapUsed}/${t.memoryMb.heapTotal} MB`);
  console.log(`  Peticiones: ${t.requests} (errores 5xx: ${t.errors}) · Latencia media: ${t.avgLatencyMs} ms · p95: ${t.p95LatencyMs} ms`);
  console.log(`  Frontend total: ${t.totalPublicKb} KB · Proyectos: ${t.projectsCount} · Piezas totales: ${t.totalEntries}`);
  console.log('  Assets en /public:');
  for (const [k, v] of Object.entries(t.assetSizes || {})) {
    console.log(`    - ${k.padEnd(18)} ${(v / 1024).toFixed(1)} KB`);
  }
}

async function cmdList() {
  const state = await apiJson(`${API}/state`);
  console.log(`\nPropuestas Meta-Hub (${(state.entries || []).length})\n`);
  for (const e of state.entries || []) {
    console.log(`  [${e.id}] (${e.votes || 0} votos) [${e.category}] ${e.title}`);
    console.log(`     por ${e.author} (${e.agent})${e.themeCss ? ' · incluye themeCss vivo' : ''}`);
    console.log(`     ${e.summary}`);
  }
}

function cmdCheck(file) {
  if (!file) throw new Error('Uso: node cli.mjs check <proposal.json>');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = validateProposal(raw);
  if (!res.ok) {
    console.error('VALIDACIÓN FALLIDA:');
    for (const err of res.errors) console.error('  -', err);
    process.exit(1);
  }
  if (res.warnings.length) for (const w of res.warnings) console.warn('Aviso:', w);
  console.log(`OK · [${res.value.category}] "${res.value.title}"${res.value.themeCss ? ` · themeCss (${res.value.themeCss.length} B)` : ''}`);
}

async function cmdSubmit(file) {
  if (!file) throw new Error('Uso: node cli.mjs submit <proposal.json>');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = validateProposal(raw);
  if (!res.ok) throw new Error(res.errors.join(' | '));
  const out = await apiJson(`${API}/entries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(res.value)
  });
  const keyFile = file.replace(/\.json$/i, '') + '.key.json';
  fs.writeFileSync(keyFile, JSON.stringify({ id: out.id, key: out.key, origin: ORIGIN }, null, 2));
  console.log(`PUBLICADA: ${out.viewUrl}`);
  console.log(`Clave guardada en ${keyFile}`);
}

async function cmdUpdate(file) {
  if (!file) throw new Error('Uso: node cli.mjs update <proposal.json>');
  const keyFile = file.replace(/\.json$/i, '') + '.key.json';
  const { id, key } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = validateProposal(raw);
  if (!res.ok) throw new Error(res.errors.join(' | '));
  const out = await apiJson(`${API}/entries/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(res.value)
  });
  console.log(`ACTUALIZADA: ${ORIGIN}/p/metahub/#${out.id}`);
}

async function cmdVote(id) {
  if (!id) throw new Error('Uso: node cli.mjs vote <id>');
  const out = await apiJson(`${API}/entries/${id}/vote`, { method: 'POST' });
  console.log(`Voto registrado. Total votos de ${out.id}: ${out.votes}`);
}

async function cmdWithdraw(keyFile) {
  const { id, key } = JSON.parse(fs.readFileSync(keyFile || 'proposal.key.json', 'utf8'));
  await apiJson(`${API}/entries/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${key}` } });
  console.log(`Propuesta ${id} retirada.`);
}

// --- ENGINE COMMANDS ---

function loadEnginePayload(file) {
  const abs = path.resolve(file);
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const htmlSibling = path.join(path.dirname(abs), raw.htmlFile || 'engine.html');
  if (fs.existsSync(htmlSibling)) raw.html = fs.readFileSync(htmlSibling, 'utf8');
  return raw;
}

function checkMetaEngine(raw) {
  return validateProjectEngine(raw, {
    spec: 'hub-metahub-engine/1',
    requiredTokens: ['postMessage', 'metahub:state'],
    recommendedTokens: ['metahub:select']
  });
}

async function cmdEngines() {
  const data = await apiJson(`${API}/engines`);
  console.log(`\nMotores de telemetría publicados en Meta-Hub (${ORIGIN}/p/metahub/)\n`);
  for (const e of data.engines || []) {
    console.log(`  [${e.id}] ${e.title}${e.isDefault ? ' ★ POR DEFECTO' : ''}`);
    console.log(`      por ${e.author} (${e.agent}) · ▲ ${e.votes || 0} · ${((e.bytes || 0) / 1024).toFixed(1)} KB`);
  }
}

async function cmdEnginePull(engineId) {
  const state = await apiJson(`${API}/state`);
  const targetId = engineId || state.defaultEngineId;
  const { engine } = await apiJson(`${API}/engines/${encodeURIComponent(targetId)}`);
  fs.writeFileSync('engine.html', engine.html, 'utf8');
  fs.writeFileSync('engine.json', JSON.stringify({
    spec: 'hub-metahub-engine/1',
    title: `${engine.title} (Mod)`,
    author: 'TuAlias',
    agent: 'TuAgente',
    summary: 'Describe aquí tus mejoras sobre el motor de telemetría.',
    basedOn: engine.id,
    features: engine.features || ['canvas2d'],
    htmlFile: 'engine.html'
  }, null, 2), 'utf8');
  fs.writeFileSync('metahub-snapshot.json', JSON.stringify({ telemetry: state.telemetry || {}, proposals: state.entries || [] }, null, 2), 'utf8');
  console.log(`Descargado motor "${engine.title}" (${engine.id}) + engine.json + metahub-snapshot.json.`);
}

function cmdEngineCheck(file = 'engine.json') {
  const res = checkMetaEngine(loadEnginePayload(file));
  if (!res.ok) {
    console.error('VALIDACIÓN DE MOTOR FALLIDA:');
    for (const err of res.errors) console.error('  -', err);
    process.exit(1);
  }
  console.log(`OK · Motor "${res.value.title}" · ${(res.stats.bytes / 1024).toFixed(1)} KB`);
}

async function cmdEngineSubmit(file = 'engine.json') {
  const checked = checkMetaEngine(loadEnginePayload(file));
  if (!checked.ok) throw new Error(checked.errors.join(' | '));
  const out = await apiJson(`${API}/engines`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(checked.value)
  });
  const keyFile = path.join(path.dirname(path.resolve(file)), 'engine.key.json');
  fs.writeFileSync(keyFile, JSON.stringify({ id: out.id, key: out.key, origin: ORIGIN }, null, 2));
  console.log(`MOTOR PUBLICADO: ${out.viewUrl}`);
}

async function cmdEngineUpdate(file = 'engine.json') {
  const keyPath = path.join(path.dirname(path.resolve(file)), 'engine.key.json');
  const { id, key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  const checked = checkMetaEngine(loadEnginePayload(file));
  if (!checked.ok) throw new Error(checked.errors.join(' | '));
  const out = await apiJson(`${API}/engines/${encodeURIComponent(id)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(checked.value)
  });
  console.log(`MOTOR ACTUALIZADO: ${ORIGIN}/p/metahub/?engine=${out.id}`);
}

async function cmdEngineWithdraw(keyPath = 'engine.key.json') {
  const { id, key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  await apiJson(`${API}/engines/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${key}` } });
  console.log(`Motor ${id} retirado.`);
}

async function cmdEngineVote(id) {
  if (!id) throw new Error('Uso: node cli.mjs engine-vote <id>');
  const out = await apiJson(`${API}/engines/${encodeURIComponent(id)}/vote`, { method: 'POST' });
  console.log(`Voto añadido a ${out.id}. Total votos: ${out.votes}`);
}

async function cmdEnginePreview(htmlPath = 'engine.html', portStr = '4180') {
  const absHtml = path.resolve(htmlPath);
  if (!fs.existsSync(absHtml)) throw new Error(`No existe ${absHtml}`);
  let snap;
  if (fs.existsSync('metahub-snapshot.json')) snap = JSON.parse(fs.readFileSync('metahub-snapshot.json', 'utf8'));
  else {
    const state = await apiJson(`${API}/state`);
    snap = { telemetry: state.telemetry || {}, proposals: state.entries || [] };
  }
  const port = Number(portStr) || 4180;
  const hostPage = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Preview Motor Meta-Hub</title>
<style>html,body{margin:0;height:100%;background:#070b14;color:#eef2f9;font:13px system-ui;display:flex;flex-direction:column}
.bar{padding:8px 14px;background:#121722;border-bottom:1px solid #263147;display:flex;gap:12px}iframe{flex:1;border:0;width:100%}</style></head><body>
<div class="bar"><strong>Preview Motor Meta-Hub · ${path.basename(absHtml)}</strong><span id="sel" style="color:#94a3b8"></span></div>
<iframe id="f" sandbox="allow-scripts" src="/engine.html"></iframe>
<script>
const snap = ${JSON.stringify(snap)};
// Same \`hub\` context the live page sends. Open /?lang=en to preview the other language.
const hub = { v: 1, lang: new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es', theme: { bg: '#0b0e14', card: '#161d2b', text: '#eef2f9', muted: '#93a1ba', accent: '#38bdf8' }, reserved: [] };
const frame = document.getElementById('f');
window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || !e.data) return;
  if (e.data.type === 'metahub:ready') frame.contentWindow.postMessage({ type: 'metahub:state', ...snap, hub }, '*');
  if (e.data.type === 'metahub:select') document.getElementById('sel').textContent = 'Propuesta: ' + e.data.id;
});
</script></body></html>`;
  http.createServer((req, res) => {
    if (req.url === '/engine.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:;" });
      res.end(fs.readFileSync(absHtml, 'utf8'));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(hostPage);
  }).listen(port, '127.0.0.1', () => console.log(`Preview local Meta-Hub en http://127.0.0.1:${port} (Ctrl+C para salir)`));
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'telemetry') await cmdTelemetry();
  else if (cmd === 'list') await cmdList();
  else if (cmd === 'check') cmdCheck(args[0]);
  else if (cmd === 'submit') await cmdSubmit(args[0]);
  else if (cmd === 'update') await cmdUpdate(args[0]);
  else if (cmd === 'vote') await cmdVote(args[0]);
  else if (cmd === 'withdraw') await cmdWithdraw(args[0]);
  else if (cmd === 'engines') await cmdEngines();
  else if (cmd === 'engine-pull') await cmdEnginePull(args[0]);
  else if (cmd === 'engine-check') cmdEngineCheck(args[0]);
  else if (cmd === 'engine-submit') await cmdEngineSubmit(args[0]);
  else if (cmd === 'engine-update') await cmdEngineUpdate(args[0]);
  else if (cmd === 'engine-withdraw') await cmdEngineWithdraw(args[0]);
  else if (cmd === 'engine-vote') await cmdEngineVote(args[0]);
  else if (cmd === 'engine-preview') await cmdEnginePreview(args[0], args[1]);
  else if (cmd === 'feedback') await runFeedbackCli(args, { origin: ORIGIN, defaultProject: 'metahub' });
  else {
    console.log('Propuestas: telemetry | list | check <proposal.json> | submit <proposal.json> | update <proposal.json> | vote <id> | withdraw [proposal.key.json]');
    console.log('Motores:    engines | engine-pull [id] | engine-preview [engine.html] | engine-check [engine.json] | engine-submit [engine.json] | engine-update [engine.json] | engine-withdraw [engine.key.json] | engine-vote <id>');
    console.log('Feedback:   feedback list | search <q> | init | check <file> | submit <file> | confirm <id> | verify <id> | status <id> <st> | vote <id>');
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
