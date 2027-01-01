#!/usr/bin/env node
import fs from 'node:fs';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/metahub`;

/*__INLINE_VALIDATOR__*/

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

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'telemetry') await cmdTelemetry();
  else if (cmd === 'list') await cmdList();
  else if (cmd === 'check') cmdCheck(args[0]);
  else if (cmd === 'submit') await cmdSubmit(args[0]);
  else if (cmd === 'update') await cmdUpdate(args[0]);
  else if (cmd === 'vote') await cmdVote(args[0]);
  else if (cmd === 'withdraw') await cmdWithdraw(args[0]);
  else console.log('Comandos: telemetry | list | check <proposal.json> | submit <proposal.json> | update <proposal.json> | vote <id> | withdraw [proposal.key.json]');
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
