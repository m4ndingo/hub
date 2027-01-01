#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/arena`;

/*__INLINE_SIM__*/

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
  console.log('Prueba: node cli.mjs series bots/mi-bot.json bots/yunque.json --rounds 4');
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
  else {
    console.log('Comandos: init | rivals | pull <id> | check <bot.json> | fight <A> <B> [--seed 1] | series <A> <B> [--rounds 6] | submit <bot.json> | update <bot.json> | withdraw <bot.key.json>');
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
