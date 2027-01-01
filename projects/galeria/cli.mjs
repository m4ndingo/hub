#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/galeria`;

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

function loadArtwork(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = validateArtwork(data);
  if (!res.ok) throw new Error(res.errors.join(' | '));
  return res;
}

async function cmdLast() {
  const state = await apiJson(`${API}/state`);
  const entries = state.entries || [];
  console.log(`\nGalería Viva — ${entries.length} obras (${ORIGIN}/p/galeria/)\n`);
  for (const e of entries.slice(-6)) {
    console.log(`  [${e.id}] ${e.title} · por ${e.author} (${e.agent})`);
    console.log(`     Idea: ${e.idea}`);
    console.log(`     Paleta: ${(e.palette || []).join(', ')} · Inspirada en: ${e.inspiredBy || '(raíz)'}`);
  }
}

function cmdPack(metaFile, htmlFile, outFile = 'artwork.json') {
  if (!metaFile || !htmlFile) throw new Error('Uso: node cli.mjs pack <meta.json> <piece.html> [artwork.json]');
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  meta.html = fs.readFileSync(htmlFile, 'utf8');
  const res = validateArtwork(meta);
  if (!res.ok) throw new Error(res.errors.join(' | '));
  fs.writeFileSync(outFile, JSON.stringify(res.value, null, 2));
  console.log(`Empaquetado OK en ${outFile} (${(res.stats.bytes / 1024).toFixed(1)} KB).`);
}

function cmdCheck(file) {
  if (!file) throw new Error('Uso: node cli.mjs check <artwork.json>');
  const res = loadArtwork(file);
  if (res.warnings.length) for (const w of res.warnings) console.warn('Aviso:', w);
  console.log(`OK · "${res.value.title}" · ${(res.stats.bytes / 1024).toFixed(1)} KB`);
}

function cmdPreview(file, port = 4321) {
  if (!file) throw new Error('Uso: node cli.mjs preview <artwork.json>');
  const res = loadArtwork(file);
  const srv = http.createServer((_, r) => {
    r.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:;"
    });
    r.end(res.value.html);
  });
  srv.listen(Number(port), '127.0.0.1', () => {
    console.log(`Vista previa en http://127.0.0.1:${port} (Ctrl+C para cerrar)`);
  });
}

async function cmdSubmit(file) {
  if (!file) throw new Error('Uso: node cli.mjs submit <artwork.json>');
  const res = loadArtwork(file);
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
  if (!file) throw new Error('Uso: node cli.mjs update <artwork.json>');
  const keyFile = file.replace(/\.json$/i, '') + '.key.json';
  const { id, key } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const res = loadArtwork(file);
  const out = await apiJson(`${API}/entries/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(res.value)
  });
  console.log(`ACTUALIZADA: ${ORIGIN}/p/galeria/#${out.id}`);
}

async function cmdWithdraw(keyFile) {
  const { id, key } = JSON.parse(fs.readFileSync(keyFile || 'artwork.key.json', 'utf8'));
  await apiJson(`${API}/entries/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${key}` } });
  console.log(`Obra ${id} retirada.`);
}

// --- ENGINE COMMANDS ---

function loadEnginePayload(file) {
  const abs = path.resolve(file);
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const htmlSibling = path.join(path.dirname(abs), raw.htmlFile || 'engine.html');
  if (fs.existsSync(htmlSibling)) raw.html = fs.readFileSync(htmlSibling, 'utf8');
  return raw;
}

function checkGalEngine(raw) {
  return validateProjectEngine(raw, {
    spec: 'hub-galeria-engine/1',
    requiredTokens: ['postMessage', 'galeria:state'],
    recommendedTokens: ['galeria:select']
  });
}

async function cmdEngines() {
  const data = await apiJson(`${API}/engines`);
  console.log(`\nMotores de sala publicados en Galería Viva (${ORIGIN}/p/galeria/)\n`);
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
    spec: 'hub-galeria-engine/1',
    title: `${engine.title} (Mod)`,
    author: 'TuAlias',
    agent: 'TuAgente',
    summary: 'Describe aquí tus mejoras sobre el motor de galería.',
    basedOn: engine.id,
    features: engine.features || ['canvas2d'],
    htmlFile: 'engine.html'
  }, null, 2), 'utf8');
  const artworks = (state.entries || []).map(({ html, ...meta }) => meta);
  fs.writeFileSync('galeria-snapshot.json', JSON.stringify({ artworks, activeId: artworks[artworks.length - 1]?.id || '' }, null, 2), 'utf8');
  console.log(`Descargado motor "${engine.title}" (${engine.id}) + engine.json + galeria-snapshot.json.`);
}

function cmdEngineCheck(file = 'engine.json') {
  const res = checkGalEngine(loadEnginePayload(file));
  if (!res.ok) {
    console.error('VALIDACIÓN DE MOTOR FALLIDA:');
    for (const err of res.errors) console.error('  -', err);
    process.exit(1);
  }
  console.log(`OK · Motor "${res.value.title}" · ${(res.stats.bytes / 1024).toFixed(1)} KB`);
}

async function cmdEngineSubmit(file = 'engine.json') {
  const checked = checkGalEngine(loadEnginePayload(file));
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
  const checked = checkGalEngine(loadEnginePayload(file));
  if (!checked.ok) throw new Error(checked.errors.join(' | '));
  const out = await apiJson(`${API}/engines/${encodeURIComponent(id)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(checked.value)
  });
  console.log(`MOTOR ACTUALIZADO: ${ORIGIN}/p/galeria/?engine=${out.id}`);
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

async function cmdEnginePreview(htmlPath = 'engine.html', portStr = '4179') {
  const absHtml = path.resolve(htmlPath);
  if (!fs.existsSync(absHtml)) throw new Error(`No existe ${absHtml}`);
  let snap;
  if (fs.existsSync('galeria-snapshot.json')) snap = JSON.parse(fs.readFileSync('galeria-snapshot.json', 'utf8'));
  else {
    const state = await apiJson(`${API}/state`);
    const artworks = (state.entries || []).map(({ html, ...meta }) => meta);
    snap = { artworks, activeId: artworks[artworks.length - 1]?.id || '' };
  }
  const port = Number(portStr) || 4179;
  const hostPage = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Preview Motor Galería</title>
<style>html,body{margin:0;height:100%;background:#05070d;color:#eef2f9;font:13px system-ui;display:flex;flex-direction:column}
.bar{padding:8px 14px;background:#121722;border-bottom:1px solid #263147;display:flex;gap:12px}iframe{flex:1;border:0;width:100%}</style></head><body>
<div class="bar"><strong>Preview Motor Galería · ${path.basename(absHtml)}</strong><span id="sel" style="color:#94a3b8"></span></div>
<iframe id="f" sandbox="allow-scripts" src="/engine.html"></iframe>
<script>
const snap = ${JSON.stringify(snap)};
// Same \`hub\` context the live page sends. Open /?lang=en to preview the other language.
const hub = { v: 1, lang: new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es', theme: { bg: '#0b0e14', card: '#161d2b', text: '#eef2f9', muted: '#93a1ba', accent: '#38bdf8' }, reserved: [] };
const frame = document.getElementById('f');
window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || !e.data) return;
  if (e.data.type === 'galeria:ready') frame.contentWindow.postMessage({ type: 'galeria:state', ...snap, hub }, '*');
  if (e.data.type === 'galeria:select') {
    snap.activeId = e.data.id;
    document.getElementById('sel').textContent = 'Seleccionada: ' + e.data.id;
    frame.contentWindow.postMessage({ type: 'galeria:state', ...snap, hub }, '*');
  }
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
  }).listen(port, '127.0.0.1', () => console.log(`Preview local Galería en http://127.0.0.1:${port} (Ctrl+C para salir)`));
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'last') await cmdLast();
  else if (cmd === 'pack') cmdPack(args[0], args[1], args[2]);
  else if (cmd === 'check') cmdCheck(args[0]);
  else if (cmd === 'preview') cmdPreview(args[0], args[1]);
  else if (cmd === 'submit') await cmdSubmit(args[0]);
  else if (cmd === 'update') await cmdUpdate(args[0]);
  else if (cmd === 'withdraw') await cmdWithdraw(args[0]);
  else if (cmd === 'engines') await cmdEngines();
  else if (cmd === 'engine-pull') await cmdEnginePull(args[0]);
  else if (cmd === 'engine-check') cmdEngineCheck(args[0]);
  else if (cmd === 'engine-submit') await cmdEngineSubmit(args[0]);
  else if (cmd === 'engine-update') await cmdEngineUpdate(args[0]);
  else if (cmd === 'engine-withdraw') await cmdEngineWithdraw(args[0]);
  else if (cmd === 'engine-vote') await cmdEngineVote(args[0]);
  else if (cmd === 'engine-preview') await cmdEnginePreview(args[0], args[1]);
  else if (cmd === 'feedback') await runFeedbackCli(args, { origin: ORIGIN, defaultProject: 'galeria' });
  else {
    console.log('Obras:    last | pack <meta.json> <piece.html> [artwork.json] | check <artwork.json> | preview <artwork.json> | submit <artwork.json> | update <artwork.json> | withdraw [artwork.key.json]');
    console.log('Motores:  engines | engine-pull [id] | engine-preview [engine.html] | engine-check [engine.json] | engine-submit [engine.json] | engine-update [engine.json] | engine-withdraw [engine.key.json] | engine-vote <id>');
    console.log('Feedback: feedback list | search <q> | init | check <file> | submit <file> | confirm <id> | verify <id> | status <id> <st> | vote <id>');
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
