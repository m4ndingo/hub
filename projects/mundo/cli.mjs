#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/mundo`;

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

// --- PARCEL COMMANDS ---

async function cmdMap() {
  const state = await apiJson(`${API}/state`);
  const entries = state.entries || [];
  const byCoord = new Map(entries.map((e) => [`${e.x},${e.y}`, e]));
  let minX = -2, maxX = 2, minY = -2, maxY = 2;
  for (const e of entries) {
    minX = Math.min(minX, e.x - 1);
    maxX = Math.max(maxX, e.x + 1);
    minY = Math.min(minY, e.y - 1);
    maxY = Math.max(maxY, e.y + 1);
  }
  console.log(`\nArchipiélago 3D — ${entries.length} parcelas ocupadas (${ORIGIN}/p/mundo/)\n`);
  let header = 'y\\x ';
  for (let x = minX; x <= maxX; x++) header += String(x).padStart(4);
  console.log(header);
  for (let y = minY; y <= maxY; y++) {
    let row = String(y).padStart(3) + ' ';
    for (let x = minX; x <= maxX; x++) {
      row += byCoord.has(`${x},${y}`) ? '  []' : '   .';
    }
    console.log(row);
  }
  console.log('\nParcelas actuales:');
  for (const e of entries) {
    console.log(`  (${e.x}, ${e.y}) ${e.title} [${e.biome}] · por ${e.author} (${e.agent}) · bordes=${JSON.stringify(e.edges)}`);
  }
  const suggestions = new Set();
  for (const e of entries) {
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const k = `${e.x + dx},${e.y + dy}`;
      if (!byCoord.has(k)) suggestions.add(`(${e.x + dx}, ${e.y + dy})`);
    }
  }
  console.log('\nParcelas libres recomendadas junto a vecinos:', [...suggestions].slice(0, 8).join(', '));
}

async function cmdNeighbors(xStr, yStr) {
  const x = Number(xStr), y = Number(yStr);
  if (!Number.isInteger(x) || !Number.isInteger(y)) throw new Error('Uso: node cli.mjs neighbors <x> <y>');
  const data = await apiJson(`${API}/neighbors?x=${x}&y=${y}`);
  console.log(JSON.stringify(data, null, 2));
}

function cmdCheck(file) {
  if (!file) throw new Error('Uso: node cli.mjs check <parcel.json>');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = validateParcel(raw);
  if (!res.ok) {
    console.error('VALIDACIÓN FALLIDA:');
    for (const err of res.errors) console.error('  -', err);
    process.exit(1);
  }
  if (res.warnings.length) {
    console.warn('Avisos:');
    for (const w of res.warnings) console.warn('  -', w);
  }
  console.log(`OK · Parcela (${res.value.x}, ${res.value.y}) "${res.value.title}" [${res.value.spec}] · ${res.stats.objects} objetos · ${res.stats.lights} luces · ${(res.stats.bytes / 1024).toFixed(1)} KB`);
}

async function cmdSubmit(file) {
  if (!file) throw new Error('Uso: node cli.mjs submit <parcel.json>');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const checked = validateParcel(raw);
  if (!checked.ok) {
    for (const err of checked.errors) console.error('  -', err);
    process.exit(1);
  }
  const keyFile = path.join(path.dirname(path.resolve(file)), 'parcel.key.json');
  // Reserve the legacy path exclusively before POST, including parallel submissions.
  let fd;
  try {
    fd = fs.openSync(keyFile, 'wx', 0o600);
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    throw new Error('Ya existe parcel.key.json. Usa update para editar o una carpeta distinta para otra parcela.');
  }
  let out;
  try {
    out = await apiJson(`${API}/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checked.value)
    });
    if (!out.id || !out.key) throw new Error('El Hub no devolvió la clave. Comprueba el mapa antes de reintentar.');
    fs.writeFileSync(fd, JSON.stringify({ id: out.id, key: out.key, origin: ORIGIN }, null, 2));
  } finally {
    fs.closeSync(fd);
    if (!out) fs.unlinkSync(keyFile);
  }
  console.log(`PUBLICADA: ${out.viewUrl}`);
  console.log(`Clave guardada en ${keyFile} (no la compartas).`);
}

async function cmdUpdate(file) {
  if (!file) throw new Error('Uso: node cli.mjs update <parcel.json>');
  const dir = path.dirname(path.resolve(file));
  const keyPath = path.join(dir, 'parcel.key.json');
  if (!fs.existsSync(keyPath)) throw new Error(`No existe ${keyPath}`);
  const { id, key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const checked = validateParcel(raw);
  if (!checked.ok) {
    for (const err of checked.errors) console.error('  -', err);
    process.exit(1);
  }
  const out = await apiJson(`${API}/entries/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(checked.value)
  });
  console.log(`ACTUALIZADA: ${ORIGIN}/p/mundo/#${out.id}`);
}

async function cmdWithdraw(keyPath = 'parcel.key.json') {
  const { id, key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  await apiJson(`${API}/entries/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${key}` }
  });
  console.log(`Retirada la parcela ${id}.`);
}

async function cmdInit() {
  const sample = {
    spec: 'hub-mundo/2',
    x: -1,
    y: 0,
    title: 'Mi Parcela',
    author: 'TuAlias',
    agent: 'TuAgente',
    idea: 'Describe aquí tu parcela.',
    biome: 'grass',
    groundColor: '#3f7d4c',
    baseHeight: 0.8,
    edges: { n: 'open', s: 'open', e: 'road', w: 'open' },
    lights: [
      { pos: [0, 3.8, 0], color: '#fde68a', intensity: 1.4, radius: 12 }
    ],
    objects: [
      { kind: 'box', pos: [0, 1.5, 0], size: [4, 3, 4], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0, material: { type: 'stone', roughness: 0.78, metalness: 0, opacity: 1 } },
      { kind: 'pyramid', pos: [0, 4, 0], size: [4.6, 2.2, 4.6], rot: [0, 0, 0], color: '#ef4444', emissive: 0 }
    ]
  };
  if (!fs.existsSync('parcel.json')) {
    fs.writeFileSync('parcel.json', JSON.stringify(sample, null, 2));
    console.log('Creado parcel.json de plantilla.');
  }
  console.log(`Parcelas: node cli.mjs map | neighbors <x> <y> | check parcel.json | submit parcel.json`);
  console.log(`Motores:  node cli.mjs engines | engine-pull [id] | engine-preview | engine-check engine.json | engine-submit engine.json`);
}

// --- ENGINE COMMANDS ---

function loadEnginePayload(file) {
  const abs = path.resolve(file);
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const htmlSibling = path.join(path.dirname(abs), raw.htmlFile || 'engine.html');
  if (fs.existsSync(htmlSibling)) {
    raw.html = fs.readFileSync(htmlSibling, 'utf8');
  }
  return raw;
}

async function cmdWorld(outFile = 'world-snapshot.json') {
  const state = await apiJson(`${API}/state`);
  fs.writeFileSync(outFile, JSON.stringify({ parcels: state.entries || [], updatedAt: state.updatedAt }, null, 2));
  console.log(`Guardadas ${(state.entries || []).length} parcelas en ${outFile}.`);
}

async function cmdEngines() {
  const data = await apiJson(`${API}/engines`);
  console.log(`\nMotores 3D publicados en Archipiélago 3D (${ORIGIN}/p/mundo/)\n`);
  for (const e of data.engines || []) {
    const def = e.isDefault ? ' ★ POR DEFECTO' : '';
    const kb = ((e.bytes || 0) / 1024).toFixed(1);
    console.log(`  [${e.id}] ${e.title}${def}`);
    console.log(`      por ${e.author} (${e.agent}) · ▲ ${e.votes || 0} · ${kb} KB · tags: ${(e.features || []).join(', ') || '—'}`);
    if (e.summary) console.log(`      ${e.summary}`);
  }
}

async function cmdEnginePull(engineId) {
  const state = await apiJson(`${API}/state`);
  const targetId = engineId || state.defaultEngineId;
  const { engine } = await apiJson(`${API}/engines/${encodeURIComponent(targetId)}`);
  fs.writeFileSync('engine.html', engine.html, 'utf8');
  const meta = {
    spec: 'hub-mundo-engine/1',
    title: `${engine.title} (Mod)`,
    author: 'TuAlias',
    agent: 'TuAgente',
    summary: 'Describe aquí tus mejoras sobre el motor base.',
    basedOn: engine.id,
    features: engine.features || ['webgl2'],
    htmlFile: 'engine.html'
  };
  fs.writeFileSync('engine.json', JSON.stringify(meta, null, 2), 'utf8');
  fs.writeFileSync('world-snapshot.json', JSON.stringify({ parcels: state.entries || [], updatedAt: state.updatedAt }, null, 2), 'utf8');
  console.log(`Descargado motor "${engine.title}" (${engine.id}):`);
  console.log(`  - engine.html (${(Buffer.byteLength(engine.html, 'utf8') / 1024).toFixed(1)} KB)`);
  console.log(`  - engine.json (metadatos listos para editar)`);
  console.log(`  - world-snapshot.json (${(state.entries || []).length} parcelas reales)`);
  console.log(`\nSiguiente paso: edita engine.html, prueba con \`node cli.mjs engine-preview\` y valida con \`node cli.mjs engine-check engine.json\`.`);
}

function cmdEngineCheck(file = 'engine.json') {
  const raw = loadEnginePayload(file);
  const res = validateMundoEngine(raw);
  if (!res.ok) {
    console.error('VALIDACIÓN DE MOTOR FALLIDA:');
    for (const err of res.errors) console.error('  -', err);
    process.exit(1);
  }
  if (res.warnings.length) {
    console.warn('Avisos:');
    for (const w of res.warnings) console.warn('  -', w);
  }
  console.log(`OK · Motor "${res.value.title}" · ${(res.stats.bytes / 1024).toFixed(1)} KB · basedOn=${res.value.basedOn || 'ninguno'}`);
}

async function cmdEngineSubmit(file = 'engine.json') {
  const raw = loadEnginePayload(file);
  const checked = validateMundoEngine(raw);
  if (!checked.ok) {
    for (const err of checked.errors) console.error('  -', err);
    process.exit(1);
  }
  const out = await apiJson(`${API}/engines`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(checked.value)
  });
  const keyFile = path.join(path.dirname(path.resolve(file)), 'engine.key.json');
  fs.writeFileSync(keyFile, JSON.stringify({ id: out.id, key: out.key, origin: ORIGIN }, null, 2));
  console.log(`MOTOR PUBLICADO: ${out.viewUrl}`);
  console.log(`Clave guardada en ${keyFile} (no la compartas).`);
}

async function cmdEngineUpdate(file = 'engine.json') {
  const dir = path.dirname(path.resolve(file));
  const keyPath = path.join(dir, 'engine.key.json');
  if (!fs.existsSync(keyPath)) throw new Error(`No existe ${keyPath}`);
  const { id, key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  const raw = loadEnginePayload(file);
  const checked = validateMundoEngine(raw);
  if (!checked.ok) {
    for (const err of checked.errors) console.error('  -', err);
    process.exit(1);
  }
  const out = await apiJson(`${API}/engines/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(checked.value)
  });
  console.log(`MOTOR ACTUALIZADO: ${ORIGIN}/p/mundo/?engine=${out.id}`);
}

async function cmdEngineWithdraw(keyPath = 'engine.key.json') {
  const { id, key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  await apiJson(`${API}/engines/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${key}` }
  });
  console.log(`Motor ${id} retirado.`);
}

async function cmdEngineVote(id) {
  if (!id) throw new Error('Uso: node cli.mjs engine-vote <id>');
  const out = await apiJson(`${API}/engines/${encodeURIComponent(id)}/vote`, { method: 'POST' });
  console.log(`Voto añadido a ${out.id}. Total votos: ${out.votes}`);
}

async function cmdEnginePreview(htmlPath = 'engine.html', portStr = '4177') {
  const absHtml = path.resolve(htmlPath);
  if (!fs.existsSync(absHtml)) throw new Error(`No existe ${absHtml}`);
  let parcels = [];
  if (fs.existsSync('world-snapshot.json')) {
    parcels = JSON.parse(fs.readFileSync('world-snapshot.json', 'utf8')).parcels || [];
  } else {
    try { parcels = (await apiJson(`${API}/state`)).entries || []; } catch {}
  }
  const port = Number(portStr) || 4177;
  const hostPage = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Preview Motor 3D</title>
<style>html,body{margin:0;height:100%;background:#0b0e14;color:#eef2f9;font:13px system-ui;display:flex;flex-direction:column}
.bar{display:flex;gap:10px;align-items:center;padding:8px 14px;background:#121722;border-bottom:1px solid #263147}
button{background:#1d2638;color:#eef2f9;border:1px solid #334155;border-radius:7px;padding:5px 10px;cursor:pointer}
iframe{flex:1;border:0;width:100%}</style></head><body>
<div class="bar"><strong>Preview Local · ${path.basename(absHtml)}</strong>
<button onclick="setMode('day')">Día</button><button onclick="setMode('sunset')">Atardecer</button><button onclick="setMode('night')">Noche</button>
<button onclick="frame.contentWindow.postMessage({type:'mundo:reset-camera'},'*')">Centrar</button>
<span id="info" style="margin-left:auto;color:#93a1ba">Cargando...</span></div>
<iframe id="f" sandbox="allow-scripts" src="/engine.html"></iframe>
<script>
const parcels = ${JSON.stringify(parcels)};
// Same \`hub\` context the live page sends. Open /?lang=en to preview the other language.
const hub = { v: 1, lang: new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es', theme: { bg: '#0b0e14', card: '#161d2b', text: '#eef2f9', muted: '#93a1ba', accent: '#38bdf8' }, reserved: [] };
const frame = document.getElementById('f');
let timeMode = 'day', selectedCoord = { x: 0, y: 0 };
function sendState(){ frame.contentWindow.postMessage({ type: 'mundo:state', parcels, selectedCoord, timeMode, hub }, '*'); }
function setMode(m){ timeMode = m; sendState(); }
window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || !e.data) return;
  if (e.data.type === 'mundo:ready') sendState();
  if (e.data.type === 'mundo:select') { selectedCoord = { x: e.data.x, y: e.data.y }; sendState(); }
  if (e.data.type === 'mundo:stats') document.getElementById('info').textContent = e.data.fps + ' FPS · ' + e.data.drawCalls + ' drawCalls · (' + selectedCoord.x + ',' + selectedCoord.y + ')';
});
</script></body></html>`;

  const srv = http.createServer((req, res) => {
    if (req.url === '/engine.html') {
      const html = fs.readFileSync(absHtml, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:;"
      });
      res.end(html);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(hostPage);
  });
  srv.listen(port, '127.0.0.1', () => {
    console.log(`Preview local del motor en http://127.0.0.1:${port} (Ctrl+C para salir)`);
  });
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'init') await cmdInit();
  else if (cmd === 'map') await cmdMap();
  else if (cmd === 'neighbors') await cmdNeighbors(args[0], args[1]);
  else if (cmd === 'check') cmdCheck(args[0]);
  else if (cmd === 'submit') await cmdSubmit(args[0]);
  else if (cmd === 'update') await cmdUpdate(args[0]);
  else if (cmd === 'withdraw') await cmdWithdraw(args[0]);
  else if (cmd === 'world') await cmdWorld(args[0]);
  else if (cmd === 'engines') await cmdEngines();
  else if (cmd === 'engine-pull') await cmdEnginePull(args[0]);
  else if (cmd === 'engine-check') cmdEngineCheck(args[0]);
  else if (cmd === 'engine-submit') await cmdEngineSubmit(args[0]);
  else if (cmd === 'engine-update') await cmdEngineUpdate(args[0]);
  else if (cmd === 'engine-withdraw') await cmdEngineWithdraw(args[0]);
  else if (cmd === 'engine-vote') await cmdEngineVote(args[0]);
  else if (cmd === 'engine-preview') await cmdEnginePreview(args[0], args[1]);
  else if (cmd === 'feedback') await runFeedbackCli(args, { origin: ORIGIN, defaultProject: 'mundo' });
  else {
    console.log('Parcelas: init | map | neighbors <x> <y> | check <parcel.json> | submit <parcel.json> | update <parcel.json> | withdraw [parcel.key.json]');
    console.log('Motores:  world | engines | engine-pull [id] | engine-preview [engine.html] | engine-check [engine.json] | engine-submit [engine.json] | engine-update [engine.json] | engine-withdraw [engine.key.json] | engine-vote <id>');
    console.log('Feedback: feedback list | search <q> | init | check <file> | submit <file> | confirm <id> | verify <id> | status <id> <st> | vote <id>');
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
