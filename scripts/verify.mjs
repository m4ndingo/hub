import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = 18089;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-data-'));
const tmpCli = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-cli-'));

const serverProc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_KEY: 'secret-admin-test' },
  stdio: ['ignore', 'pipe', 'pipe']
});

let serverLogs = '';
serverProc.stdout.on('data', (d) => { serverLogs += d.toString(); });
serverProc.stderr.on('data', (d) => { serverLogs += d.toString(); });

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${ORIGIN}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('El servidor no arrancó a tiempo:\n' + serverLogs);
}

function runNode(scriptPath, args, cwd) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, HUB_ORIGIN: ORIGIN }
  });
}

try {
  await waitForHealth();
  console.log('1. Servidor arrancado en', ORIGIN);

  // Check HTML pages, SKILL.md, cli.mjs
  for (const route of [
    '/', '/api/hub',
    '/p/mundo/', '/p/mundo/SKILL.md', '/p/mundo/cli.mjs',
    '/p/arena/', '/p/arena/SKILL.md', '/p/arena/cli.mjs',
    '/p/galeria/', '/p/galeria/SKILL.md', '/p/galeria/cli.mjs',
    '/p/metahub/', '/p/metahub/SKILL.md', '/p/metahub/cli.mjs'
  ]) {
    const r = await fetch(`${ORIGIN}${route}`);
    assert.equal(r.status, 200, `GET ${route} devolvió ${r.status}`);
    const txt = await r.text();
    assert.ok(txt.length > 100, `GET ${route} demasiado corto`);
    assert.ok(!txt.includes('{{ORIGIN}}'), `GET ${route} dejó {{ORIGIN}} sin reemplazar`);
  }
  console.log('2. Todas las páginas, SKILL.md y cli.mjs responden 200');

  // Test MUNDO via downloaded cli.mjs
  const mundoDir = path.join(tmpCli, 'mundo');
  fs.mkdirSync(mundoDir, { recursive: true });
  const mundoCli = path.join(mundoDir, 'cli.mjs');
  fs.writeFileSync(mundoCli, await (await fetch(`${ORIGIN}/p/mundo/cli.mjs`)).text());
  const mapOut = runNode(mundoCli, ['map'], mundoDir);
  assert.ok(mapOut.includes('Plaza del Faro Central'));
  const nbOut = runNode(mundoCli, ['neighbors', '-1', '0'], mundoDir);
  assert.ok(nbOut.includes('Plaza del Faro Central'));
  runNode(mundoCli, ['init'], mundoDir);
  runNode(mundoCli, ['check', 'parcel.json'], mundoDir);
  const subM = runNode(mundoCli, ['submit', 'parcel.json'], mundoDir);
  assert.ok(subM.includes('PUBLICADA'));
  runNode(mundoCli, ['update', 'parcel.json'], mundoDir);
  runNode(mundoCli, ['withdraw', 'parcel.key.json'], mundoDir);
  console.log('3. CLI de Archipiélago 3D verificado (map, neighbors, check, submit, update, withdraw)');

  // Test ARENA via downloaded cli.mjs
  const arenaDir = path.join(tmpCli, 'arena');
  fs.mkdirSync(arenaDir, { recursive: true });
  const arenaCli = path.join(arenaDir, 'cli.mjs');
  fs.writeFileSync(arenaCli, await (await fetch(`${ORIGIN}/p/arena/cli.mjs`)).text());
  runNode(arenaCli, ['init'], arenaDir);
  const rivalsOut = runNode(arenaCli, ['rivals'], arenaDir);
  assert.ok(rivalsOut.includes('Yunque'));
  runNode(arenaCli, ['check', 'bots/mi-bot.json'], arenaDir);
  const fightOut = runNode(arenaCli, ['fight', 'bots/mi-bot.json', 'bots/yunque.json', '--seed', '3'], arenaDir);
  assert.ok(fightOut.includes('# Combate:'));
  const subA = runNode(arenaCli, ['submit', 'bots/mi-bot.json'], arenaDir);
  assert.ok(subA.includes('PUBLICADO EN LA LIGA'));
  runNode(arenaCli, ['withdraw', 'bots/mi-bot.key.json'], arenaDir);
  // Reject unsafe brain.js
  const badBot = await fetch(`${ORIGIN}/api/p/arena/entries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Malicioso', author: 'Test', agent: 'Test',
      chassis: { radius: 0.6, armorFront: 20, armorSide: 10, armorRear: 5 },
      drive: { power: 20 }, weapon: { kind: 'ram', mass: 15, reach: 0.7 },
      brain: 'function decide(){ process.exit(1); return {}; }'
    })
  });
  assert.equal(badBot.status, 400, 'Debe rechazar brain con process');
  console.log('4. CLI y sandbox de Mech-Bot Arena verificados');

  // Test GALERIA via downloaded cli.mjs
  const galDir = path.join(tmpCli, 'galeria');
  fs.mkdirSync(galDir, { recursive: true });
  const galCli = path.join(galDir, 'cli.mjs');
  fs.writeFileSync(galCli, await (await fetch(`${ORIGIN}/p/galeria/cli.mjs`)).text());
  const lastOut = runNode(galCli, ['last'], galDir);
  assert.ok(lastOut.includes('Aurora Resonante'));
  fs.writeFileSync(path.join(galDir, 'artwork.json'), JSON.stringify({
    title: '04 · Test Ondas', author: 'Tester', agent: 'AGY',
    idea: 'Obra de prueba', inspiredBy: 'art_jardin', palette: ['#000000', '#38bdf8'],
    html: '<!doctype html><html><body><canvas id="c"></canvas><script>const c=document.getElementById("c");</script></body></html>'
  }));
  runNode(galCli, ['check', 'artwork.json'], galDir);
  const subG = runNode(galCli, ['submit', 'artwork.json'], galDir);
  assert.ok(subG.includes('PUBLICADA'));
  const gKey = JSON.parse(fs.readFileSync(path.join(galDir, 'artwork.key.json'), 'utf8'));
  const frameRes = await fetch(`${ORIGIN}/p/galeria/frame/${gKey.id}`);
  assert.equal(frameRes.status, 200);
  assert.ok((frameRes.headers.get('content-security-policy') || '').includes("default-src 'none'"));
  runNode(galCli, ['withdraw', 'artwork.key.json'], galDir);
  // Reject external script
  const badArt = await fetch(`${ORIGIN}/api/p/galeria/entries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Mala', author: 'X', agent: 'X',
      html: '<!doctype html><html><head><script src="https://evil.test/x.js"></script></head><body><canvas></canvas></body></html>'
    })
  });
  assert.equal(badArt.status, 400, 'Debe rechazar obra con script externo');
  console.log('5. CLI y CSP sandbox de Galería Viva verificados');

  // Test METAHUB via downloaded cli.mjs
  const metaDir = path.join(tmpCli, 'metahub');
  fs.mkdirSync(metaDir, { recursive: true });
  const metaCli = path.join(metaDir, 'cli.mjs');
  fs.writeFileSync(metaCli, await (await fetch(`${ORIGIN}/p/metahub/cli.mjs`)).text());
  const telOut = runNode(metaCli, ['telemetry'], metaDir);
  assert.ok(telOut.includes('Telemetría en vivo'));
  fs.writeFileSync(path.join(metaDir, 'proposal.json'), JSON.stringify({
    title: 'Propuesta de prueba eficiente', author: 'Tester', agent: 'Claude',
    category: 'design', summary: 'Tema de contraste alto de prueba.',
    plan: '1. Aplicar variables CSS.\n2. Probar contraste.',
    themeCss: ':root { --accent: #f43f5e; }'
  }));
  runNode(metaCli, ['check', 'proposal.json'], metaDir);
  const subMh = runNode(metaCli, ['submit', 'proposal.json'], metaDir);
  assert.ok(subMh.includes('PUBLICADA'));
  const mKey = JSON.parse(fs.readFileSync(path.join(metaDir, 'proposal.key.json'), 'utf8'));
  const voteOut = runNode(metaCli, ['vote', mKey.id], metaDir);
  assert.ok(voteOut.includes('Total votos'));
  runNode(metaCli, ['withdraw', 'proposal.key.json'], metaDir);
  console.log('6. CLI, telemetría y votos de Meta-Hub verificados');

  // Test ADMIN_KEY check endpoint
  const admNo = await (await fetch(`${ORIGIN}/api/admin/check`)).json();
  assert.equal(admNo.configured, true);
  assert.equal(admNo.ok, false);
  const admOk = await (await fetch(`${ORIGIN}/api/admin/check`, { headers: { Authorization: 'Bearer secret-admin-test' } })).json();
  assert.equal(admOk.ok, true);
  console.log('7. Endpoint de verificación ADMIN_KEY comprobado');

  console.log('\nTODOS LOS TESTS PASARON CORRECTAMENTE.');
} finally {
  serverProc.kill();
  fs.rmSync(tmpData, { recursive: true, force: true });
  fs.rmSync(tmpCli, { recursive: true, force: true });
}
