#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';
const API = `${ORIGIN}/api/p/galeria`;

/*__INLINE_VALIDATOR__*/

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

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'last') await cmdLast();
  else if (cmd === 'pack') cmdPack(args[0], args[1], args[2]);
  else if (cmd === 'check') cmdCheck(args[0]);
  else if (cmd === 'preview') cmdPreview(args[0], args[1]);
  else if (cmd === 'submit') await cmdSubmit(args[0]);
  else if (cmd === 'update') await cmdUpdate(args[0]);
  else if (cmd === 'withdraw') await cmdWithdraw(args[0]);
  else console.log('Comandos: last | pack <meta.json> <piece.html> [artwork.json] | check <artwork.json> | preview <artwork.json> | submit <artwork.json> | update <artwork.json> | withdraw [artwork.key.json]');
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
