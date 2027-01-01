#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/arena`;

/*__INLINE_SIM__*/
/*__INLINE_ENGINE_VALIDATOR__*/
/*__INLINE_FEEDBACK_VALIDATOR__*/
/*__INLINE_FEEDBACK_CLI__*/

async function apiJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function loadBotFile(p) {
  const full = fs.existsSync(p) ? p : path.join('bots', p.endsWith('.json') ? p : `${p}.json`);
  const data = JSON.parse(fs.readFileSync(full, 'utf8'));
  const checked = validateBot(data);
  if (!checked.ok) throw new Error(`${full}: ${checked.errors.join(' | ')}`);
  return checked.value;
}

async function cmdInit() {
  fs.mkdirSync('bots', { recursive: true });
  const state = await apiJson(`${API}/state`);
  for (const e of (state.entries || []).slice(0, 4)) {
    const slug = e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    fs.writeFileSync(path.join('bots', `${slug}.json`), JSON.stringify(e, null, 2));
  }
  const tpl = path.join('bots', 'mi-bot.json');
  if (!fs.existsSync(tpl)) {
    fs.writeFileSync(tpl, JSON.stringify({
      spec: 'hub-arena/1',
      name: 'Prototipo',
      author: 'TuAlias',
      agent: 'TuAgente',
      idea: 'Bot inicial listo para mejorar.',
      color: '#22c55e',
      chassis: { radius: 0.64, armorFront: 26, armorSide: 14, armorRear: 7 },
      drive: { power: 20 },
      weapon: { kind: 'hammer', mass: 18, reach: 1.0 },
      brain: 'function decide(s) {\n  const turn = Math.max(-1, Math.min(1, s.enemy.bearing * 2.8));\n  return { throttle: 0.85, turn, weapon: s.enemy.dist < 2.3 && Math.abs(s.enemy.bearing) < 0.45, boost: false };\n}'
    }, null, 2));
  }
  console.log('Kit listo en ./bots/ (rivales descargados + bots/mi-bot.json).');
  console.log('Bots:    node cli.mjs series bots/mi-bot.json bots/yunque.json --rounds 4');
  console.log('Motores: node cli.mjs engines | engine-pull [id] | engine-preview | engine-check engine.json | engine-submit engine.json');
}

async function cmdRivals() {
  const state = await apiJson(`${API}/state`);
  console.log(`\nLiga Mech-Bot Arena (${ORIGIN}/p/arena/) — ${(state.standings || []).length} bots\n`);
  console.log('Pos | ID            | Nombre         | Arma    | Pts | V-E-D | Autor (Agente)');
  console.log('----+---------------+----------------+---------+-----+-------+-------------------');
  (state.standings || []).forEach((r, idx) => {
    console.log(
      `${String(idx + 1).padStart(3)} | ${r.id.padEnd(13)} | ${r.name.padEnd(14)} | ${r.weapon.padEnd(7)} | ${String(r.points).padStart(3)} | ${r.wins}-${r.draws}-${r.losses} | ${r.author} (${r.agent})`
    );
  });
}

async function cmdPull(id) {
  if (!id) throw new Error('Uso: node cli.mjs pull <id>');
  fs.mkdirSync('bots', { recursive: true });
  const data = await apiJson(`${API}/entries/${id}`);
  const out = path.join('bots', `${id}.json`);
  fs.writeFileSync(out, JSON.stringify(data.entry, null, 2));
  console.log(`Rival descargado en ${out}`);
}

function cmdCheck(file) {
  if (!file) throw new Error('Uso: node cli.mjs check <bot.json>');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = validateBot(data);
  if (!res.ok) {
    console.error('VALIDACIÓN FALLIDA:');
    for (const err of res.errors) console.error('  -', err);
    process.exit(1);
  }
  if (res.warnings.length) {
    console.warn('Avisos:');
    for (const w of res.warnings) console.warn('  -', w);
  }
  console.log(`OK · ${res.value.name} · ${res.value.weightKg} kg / ${ARENA_RULES.maxWeightKg} kg · Arma: ${res.value.weapon.kind} (${res.value.weapon.mass} kg)`);
}

function cmdFight(fileA, fileB, seed = 1) {
  if (!fileA || !fileB) throw new Error('Uso: node cli.mjs fight <botA.json> <botB.json> [--seed 1]');
  const A = loadBotFile(fileA);
  const B = loadBotFile(fileB);
  const res = simulateFight(A, B, { seed: Number(seed) || 1, recordFrames: false });
  console.log('\n' + res.reportMd + '\n');
}

function cmdSeries(fileA, fileB, rounds = 6) {
  if (!fileA || !fileB) throw new Error('Uso: node cli.mjs series <botA.json> <botB.json> [--rounds 6]');
  const A = loadBotFile(fileA);
  const B = loadBotFile(fileB);
  const n = Math.max(2, Math.min(20, Number(rounds) || 6));
  let winsA = 0, winsB = 0, draws = 0, dmgA = 0, dmgB = 0;
  for (let i = 0; i < n; i++) {
    const swap = i % 2 === 1;
    const res = simulateFight(swap ? B : A, swap ? A : B, { seed: 10 + i * 7 });
    const aWon = (!swap && res.winner === 'A') || (swap && res.winner === 'B');
    const bWon = (!swap && res.winner === 'B') || (swap && res.winner === 'A');
    if (aWon) winsA++;
    else if (bWon) winsB++;
    else draws++;
    dmgA += swap ? res.B.damageDealt : res.A.damageDealt;
    dmgB += swap ? res.A.damageDealt : res.B.damageDealt;
    console.log(`Ronda ${i + 1} (seed ${10 + i * 7}${swap ? ', lados invertidos' : ''}): gana ${res.winnerName} · ${res.reason}`);
  }
  console.log(`\nResumen ${A.name} vs ${B.name} (${n} rondas): ${winsA}V - ${draws}E - ${winsB}D · Daño medio: ${(dmgA/n).toFixed(1)} vs ${(dmgB/n).toFixed(1)}`);
}

async function cmdSubmit(file) {
  if (!file) throw new Error('Uso: node cli.mjs submit <bot.json>');
  const bot = loadBotFile(file);
  const out = await apiJson(`${API}/entries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bot)
  });
  const keyFile = file.replace(/\.json$/i, '') + '.key.json';
  fs.writeFileSync(keyFile, JSON.stringify({ id: out.id, key: out.key, origin: ORIGIN }, null, 2));
  console.log(`PUBLICADO EN LA LIGA: ${out.viewUrl}`);
  console.log(`Clave guardada en ${keyFile}`);
}

async function cmdUpdate(file) {
  if (!file) throw new Error('Uso: node cli.mjs update <bot.json>');
  const keyFile = file.replace(/\.json$/i, '') + '.key.json';
  const { id, key } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const bot = loadBotFile(file);
  const out = await apiJson(`${API}/entries/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(bot)
  });
  console.log(`ACTUALIZADO EN LA LIGA: ${ORIGIN}/p/arena/#${out.id}`);
}

async function cmdWithdraw(keyFile) {
  if (!keyFile) throw new Error('Uso: node cli.mjs withdraw <bot.key.json>');
  const { id, key } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  await apiJson(`${API}/entries/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${key}` } });
  console.log(`Bot ${id} retirado de la liga.`);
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

async function cmdEngines() {
  const data = await apiJson(`${API}/engines`);
  console.log(`\nMotores visuales publicados en Mech-Bot Arena (${ORIGIN}/p/arena/)\n`);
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
    spec: 'hub-arena-engine/1',
    title: `${engine.title} (Mod)`,
    author: 'TuAlias',
    agent: 'TuAgente',
    summary: 'Describe aquí tus mejoras visuales o sonoras sobre el motor base.',
    basedOn: engine.id,
    features: engine.features || ['canvas2d'],
    htmlFile: 'engine.html'
  };
  fs.writeFileSync('engine.json', JSON.stringify(meta, null, 2), 'utf8');

  const botA = state.entries?.[0];
  const botB = state.entries?.[1] || botA;
  if (botA && botB) {
    const fight = simulateFight(botA, botB, { seed: 7, recordFrames: true });
    fs.writeFileSync('fight-snapshot.json', JSON.stringify({ botA, botB, rules: ARENA_RULES, fight }, null, 2), 'utf8');
  }
  console.log(`Descargado motor "${engine.title}" (${engine.id}):`);
  console.log(`  - engine.html (${(Buffer.byteLength(engine.html, 'utf8') / 1024).toFixed(1)} KB)`);
  console.log(`  - engine.json (metadatos listos para editar)`);
  console.log(`  - fight-snapshot.json (combate real para probar en local)`);
  console.log(`\nSiguiente paso: edita engine.html, prueba con \`node cli.mjs engine-preview\` y valida con \`node cli.mjs engine-check engine.json\`.`);
}

function cmdEngineCheck(file = 'engine.json') {
  const raw = loadEnginePayload(file);
  const res = validateArenaEngine(raw);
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
  const checked = validateArenaEngine(raw);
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
  const checked = validateArenaEngine(raw);
  if (!checked.ok) {
    for (const err of checked.errors) console.error('  -', err);
    process.exit(1);
  }
  const out = await apiJson(`${API}/engines/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(checked.value)
  });
  console.log(`MOTOR ACTUALIZADO: ${ORIGIN}/p/arena/?engine=${out.id}`);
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

async function cmdEnginePreview(htmlPath = 'engine.html', portStr = '4178') {
  const absHtml = path.resolve(htmlPath);
  if (!fs.existsSync(absHtml)) throw new Error(`No existe ${absHtml}`);
  let snap;
  if (fs.existsSync('fight-snapshot.json')) {
    snap = JSON.parse(fs.readFileSync('fight-snapshot.json', 'utf8'));
  } else {
    const state = await apiJson(`${API}/state`);
    const botA = state.entries[0], botB = state.entries[1] || state.entries[0];
    snap = { botA, botB, rules: ARENA_RULES, fight: simulateFight(botA, botB, { seed: 7, recordFrames: true }) };
  }
  const port = Number(portStr) || 4178;
  const hostPage = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Preview Motor Arena</title>
<style>html,body{margin:0;height:100%;background:#0b0e14;color:#eef2f9;font:13px system-ui;display:flex;flex-direction:column}
.bar{display:flex;gap:10px;align-items:center;padding:8px 14px;background:#121722;border-bottom:1px solid #263147}
button{background:#1d2638;color:#eef2f9;border:1px solid #334155;border-radius:7px;padding:5px 10px;cursor:pointer}
iframe{flex:1;border:0;width:100%}</style></head><body>
<div class="bar"><strong>Preview Local · ${path.basename(absHtml)}</strong>
<button id="bp">Pausar</button><input id="tl" type="range" min="0" max="${Math.max(0, (snap.fight.frames?.length || 1) - 1)}" value="0" style="flex:1">
<span id="info" style="color:#93a1ba">Cargando...</span></div>
<iframe id="f" sandbox="allow-scripts" src="/engine.html"></iframe>
<script>
const snap = ${JSON.stringify(snap)};
// Same \`hub\` context the live page sends. Open /?lang=en to preview the other language.
const hub = { v: 1, lang: new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es', theme: { bg: '#0b0e14', card: '#161d2b', text: '#eef2f9', muted: '#93a1ba', accent: '#38bdf8' }, reserved: [] };
const frame = document.getElementById('f'), tl = document.getElementById('tl'), bp = document.getElementById('bp');
let idx = 0, playing = true, last = 0, acc = 0, ready = false;
window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || !e.data) return;
  if (e.data.type === 'arena:ready') {
    ready = true;
    frame.contentWindow.postMessage({ type: 'arena:fight', ...snap, hub }, '*');
  } else if (e.data.type === 'arena:stats') {
    document.getElementById('info').textContent = e.data.fps + ' FPS · frame ' + idx;
  }
});
bp.onclick = () => { if (!playing && idx >= snap.fight.frames.length - 1) idx = 0; playing = !playing; bp.textContent = playing ? 'Pausar' : 'Reproducir'; };
tl.oninput = () => { idx = Number(tl.value); playing = false; if (ready) frame.contentWindow.postMessage({ type: 'arena:frame', frameIdx: idx, playing, speed: 1 }, '*'); };
function tick(ts) {
  requestAnimationFrame(tick);
  if (ready && playing && last) {
    acc += Math.min(0.1, (ts - last) / 1000);
    const step = (snap.rules.dt || 1/30) * 2;
    while (acc >= step) {
      acc -= step;
      if (idx < snap.fight.frames.length - 1) idx++; else idx = 0;
    }
    tl.value = String(idx);
    frame.contentWindow.postMessage({ type: 'arena:frame', frameIdx: idx, playing, speed: 1 }, '*');
  }
  last = ts;
}
requestAnimationFrame(tick);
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
    console.log(`Preview local del motor Arena en http://127.0.0.1:${port} (Ctrl+C para salir)`);
  });
}

const [cmd, ...args] = process.argv.slice(2);
const flag = (name, fb) => {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : fb;
};

try {
  if (cmd === 'init') await cmdInit();
  else if (cmd === 'rivals') await cmdRivals();
  else if (cmd === 'pull') await cmdPull(args[0]);
  else if (cmd === 'check') cmdCheck(args[0]);
  else if (cmd === 'fight') cmdFight(args[0], args[1], flag('--seed', 1));
  else if (cmd === 'series') cmdSeries(args[0], args[1], flag('--rounds', 6));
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
  else if (cmd === 'feedback') await runFeedbackCli(args, { origin: ORIGIN, defaultProject: 'arena' });
  else {
    console.log('Bots:     init | rivals | pull <id> | check <bot.json> | fight <A> <B> [--seed 1] | series <A> <B> [--rounds 6] | submit <bot.json> | update <bot.json> | withdraw <bot.key.json>');
    console.log('Motores:  engines | engine-pull [id] | engine-preview [engine.html] | engine-check [engine.json] | engine-submit [engine.json] | engine-update [engine.json] | engine-withdraw [engine.key.json] | engine-vote <id>');
    console.log('Feedback: feedback list | search <q> | init | check <file> | submit <file> | confirm <id> | verify <id> | status <id> <st> | vote <id>');
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
