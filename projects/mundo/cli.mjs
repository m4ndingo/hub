#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/mundo`;

/*__INLINE_VALIDATOR__*/

async function apiJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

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
  // Suggest adjacent empty coords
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
  console.log(`OK · Parcela (${res.value.x}, ${res.value.y}) "${res.value.title}" · ${res.stats.objects} objetos · ${(res.stats.bytes / 1024).toFixed(1)} KB`);
}

async function cmdSubmit(file) {
  if (!file) throw new Error('Uso: node cli.mjs submit <parcel.json>');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const checked = validateParcel(raw);
  if (!checked.ok) {
    for (const err of checked.errors) console.error('  -', err);
    process.exit(1);
  }
  const out = await apiJson(`${API}/entries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(checked.value)
  });
  const keyFile = path.join(path.dirname(path.resolve(file)), 'parcel.key.json');
  fs.writeFileSync(keyFile, JSON.stringify({ id: out.id, key: out.key, origin: ORIGIN }, null, 2));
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
    spec: 'hub-mundo/1',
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
    objects: [
      { kind: 'box', pos: [0, 1.5, 0], size: [4, 3, 4], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0 },
      { kind: 'pyramid', pos: [0, 4, 0], size: [4.6, 2.2, 4.6], rot: [0, 0, 0], color: '#ef4444', emissive: 0 }
    ]
  };
  if (!fs.existsSync('parcel.json')) {
    fs.writeFileSync('parcel.json', JSON.stringify(sample, null, 2));
    console.log('Creado parcel.json de plantilla.');
  }
  console.log(`Usa: node cli.mjs map | neighbors <x> <y> | check parcel.json | submit parcel.json`);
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
  else {
    console.log('Comandos: init | map | neighbors <x> <y> | check <parcel.json> | submit <parcel.json> | update <parcel.json> | withdraw [parcel.key.json]');
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
