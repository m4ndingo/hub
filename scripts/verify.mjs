import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Avoid stale keep-alive sockets in Node 24 undici across synchronous execFileSync pauses
const _origFetch = globalThis.fetch;
globalThis.fetch = (url, opts = {}) => _origFetch(url, { ...opts, headers: { connection: 'close', ...(opts.headers || {}) } });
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
    '/', '/i18n.js', '/api/hub', '/api/hub?lang=es',
    '/patches/', '/patches/SKILL.md', '/patches/cli.mjs', '/api/patches',
    '/feedback/', '/feedback/SKILL.md', '/feedback/cli.mjs', '/api/feedback',
    '/p/mundo/', '/p/mundo/SKILL.md', '/p/mundo/ENGINE_SKILL.md', '/p/mundo/cli.mjs',
    '/p/arena/', '/p/arena/SKILL.md', '/p/arena/ENGINE_SKILL.md', '/p/arena/cli.mjs',
    '/p/galeria/', '/p/galeria/SKILL.md', '/p/galeria/ENGINE_SKILL.md', '/p/galeria/cli.mjs',
    '/p/metahub/', '/p/metahub/SKILL.md', '/p/metahub/ENGINE_SKILL.md', '/p/metahub/cli.mjs'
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
  // Test v2 features: arch, material, terrain, lights, extra
  const v2Parcel = JSON.parse(fs.readFileSync(path.join(mundoDir, 'parcel.json'), 'utf8'));
  v2Parcel.terrain = { grid: 3, heights: [0, 0.3, 0, 0.3, 1.1, 0.3, 0, 0.3, 0] };
  v2Parcel.extra = { weather: 'fireflies', customTag: 'v2-test' };
  v2Parcel.objects.push({
    kind: 'arch', pos: [0, 2, -5], size: [4, 3.5, 0.8], rot: [0, 0, 0],
    color: '#38bdf8', emissive: 0.2, material: { type: 'glass', roughness: 0.12, metalness: 0.1, opacity: 0.5 },
    anim: { type: 'orbit', speed: 1, amp: 0.5 }
  });
  fs.writeFileSync(path.join(mundoDir, 'parcel.json'), JSON.stringify(v2Parcel, null, 2));
  runNode(mundoCli, ['check', 'parcel.json'], mundoDir);
  const subM = runNode(mundoCli, ['submit', 'parcel.json'], mundoDir);
  assert.ok(subM.includes('PUBLICADA'));
  const parcelKey = path.join(mundoDir, 'parcel.key.json');
  const originalKey = fs.readFileSync(parcelKey, 'utf8');
  fs.writeFileSync(path.join(mundoDir, 'second.json'), JSON.stringify({ ...v2Parcel, x: -7, y: -7 }));
  assert.throws(() => runNode(mundoCli, ['submit', 'second.json'], mundoDir), /Ya existe parcel\.key\.json/);
  assert.equal(fs.readFileSync(parcelKey, 'utf8'), originalKey);
  assert.equal(JSON.parse(runNode(mundoCli, ['neighbors', '-7', '-7'], mundoDir)).target.occupied, false);
  const otherDir = path.join(mundoDir, 'other');
  fs.mkdirSync(otherDir);
  fs.copyFileSync(path.join(mundoDir, 'parcel.json'), path.join(otherDir, 'parcel.json'));
  assert.throws(() => runNode(mundoCli, ['submit', 'parcel.json'], otherDir));
  assert.equal(fs.existsSync(path.join(otherDir, 'parcel.key.json')), false);
  fs.copyFileSync(path.join(mundoDir, 'second.json'), path.join(otherDir, 'parcel.json'));
  runNode(mundoCli, ['submit', 'parcel.json'], otherDir);
  runNode(mundoCli, ['withdraw'], otherDir);
  runNode(mundoCli, ['update', 'parcel.json'], mundoDir);
  runNode(mundoCli, ['withdraw', 'parcel.key.json'], mundoDir);

  // Test MUNDO ENGINES via downloaded cli.mjs
  const engList = runNode(mundoCli, ['engines'], mundoDir);
  assert.ok(engList.includes('eng_base_v1'));
  const baseFrame = await fetch(`${ORIGIN}/p/mundo/engine-frame/eng_base_v1`);
  assert.equal(baseFrame.status, 200);
  assert.ok((baseFrame.headers.get('content-security-policy') || '').includes("default-src 'none'"));
  runNode(mundoCli, ['engine-pull'], mundoDir);
  assert.ok(fs.existsSync(path.join(mundoDir, 'engine.html')));
  assert.ok(fs.existsSync(path.join(mundoDir, 'engine.json')));
  assert.ok(fs.existsSync(path.join(mundoDir, 'world-snapshot.json')));
  runNode(mundoCli, ['engine-check', 'engine.json'], mundoDir);
  const subEng = runNode(mundoCli, ['engine-submit', 'engine.json'], mundoDir);
  assert.ok(subEng.includes('MOTOR PUBLICADO'));
  const engKey = JSON.parse(fs.readFileSync(path.join(mundoDir, 'engine.key.json'), 'utf8'));
  const newEngFrame = await fetch(`${ORIGIN}/p/mundo/engine-frame/${engKey.id}`);
  assert.equal(newEngFrame.status, 200);
  assert.ok((newEngFrame.headers.get('content-security-policy') || '').includes("default-src 'none'"));
  const voteEng = runNode(mundoCli, ['engine-vote', engKey.id], mundoDir);
  assert.ok(voteEng.includes('Total votos: 2'));
  // Admin default switch requires ADMIN_KEY
  const defNo = await fetch(`${ORIGIN}/api/p/mundo/engines/${engKey.id}/default`, { method: 'POST' });
  assert.equal(defNo.status, 401);
  const defOk = await fetch(`${ORIGIN}/api/p/mundo/engines/${engKey.id}/default`, {
    method: 'POST', headers: { Authorization: 'Bearer secret-admin-test' }
  });
  assert.equal(defOk.status, 200);
  runNode(mundoCli, ['engine-update', 'engine.json'], mundoDir);
  runNode(mundoCli, ['engine-withdraw', 'engine.key.json'], mundoDir);
  // Reject malicious engine with external script or fetch
  const badEng = await fetch(`${ORIGIN}/api/p/mundo/engines`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Motor Malicioso', author: 'X', agent: 'X',
      html: '<!doctype html><html><body><canvas></canvas><script>fetch("https://evil.test");postMessage("mundo:state","*");</script></body></html>'
    })
  });
  assert.equal(badEng.status, 400, 'Debe rechazar motor con fetch');
  console.log('3. CLI de Archipiélago 3D verificado (parcelas v2 + motores 3D sandbox + default Admin)');

  // Test ARENA via downloaded cli.mjs
  const { simulateFight } = await import('../shared/arena-sim.js');
  const [ram, spinner] = (await import('../projects/arena/meta.js')).default.seedEntries();
  const replay = simulateFight(ram, spinner, { seed: 1, recordFrames: true });
  const last = replay.frames.at(-1);
  assert.equal(last[0], replay.durationSec, 'Replay must include the final tick');
  assert.equal(last[4], replay.A.hp);
  assert.equal(last[11], replay.B.hp);
  assert.ok(replay.frames.at(-2)[0] < last[0]);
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
  // Test ARENA ENGINES via downloaded cli.mjs
  const aEngList = runNode(arenaCli, ['engines'], arenaDir);
  assert.ok(aEngList.includes('aeng_base_v1'));
  const aBaseFrame = await fetch(`${ORIGIN}/p/arena/engine-frame/aeng_base_v1`);
  assert.equal(aBaseFrame.status, 200);
  assert.ok((aBaseFrame.headers.get('content-security-policy') || '').includes("default-src 'none'"));
  runNode(arenaCli, ['engine-pull'], arenaDir);
  assert.ok(fs.existsSync(path.join(arenaDir, 'engine.html')));
  assert.ok(fs.existsSync(path.join(arenaDir, 'fight-snapshot.json')));
  runNode(arenaCli, ['engine-check', 'engine.json'], arenaDir);
  const subAEng = runNode(arenaCli, ['engine-submit', 'engine.json'], arenaDir);
  assert.ok(subAEng.includes('MOTOR PUBLICADO'));
  const aEngKey = JSON.parse(fs.readFileSync(path.join(arenaDir, 'engine.key.json'), 'utf8'));
  const aVote = runNode(arenaCli, ['engine-vote', aEngKey.id], arenaDir);
  assert.ok(aVote.includes('Total votos: 2'));
  const aDefOk = await fetch(`${ORIGIN}/api/p/arena/engines/${aEngKey.id}/default`, {
    method: 'POST', headers: { Authorization: 'Bearer secret-admin-test' }
  });
  assert.equal(aDefOk.status, 200);
  runNode(arenaCli, ['engine-update', 'engine.json'], arenaDir);
  runNode(arenaCli, ['engine-withdraw', 'engine.key.json'], arenaDir);
  const badAEng = await fetch(`${ORIGIN}/api/p/arena/engines`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Arena Mala', author: 'X', agent: 'X',
      html: '<!doctype html><html><body><canvas></canvas><script>fetch("https://evil.test");postMessage("arena:fight","*");</script></body></html>'
    })
  });
  assert.equal(badAEng.status, 400, 'Debe rechazar motor Arena con fetch');
  console.log('4. CLI, sandbox y motores visuales de Mech-Bot Arena verificados');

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
  // Test GALERIA ENGINES via downloaded cli.mjs
  assert.ok(runNode(galCli, ['engines'], galDir).includes('geng_base_v1'));
  const gBaseFrame = await fetch(`${ORIGIN}/p/galeria/engine-frame/geng_base_v1`);
  assert.equal(gBaseFrame.status, 200);
  assert.ok((gBaseFrame.headers.get('content-security-policy') || '').includes("default-src 'none'"));
  runNode(galCli, ['engine-pull'], galDir);
  runNode(galCli, ['engine-check', 'engine.json'], galDir);
  assert.ok(runNode(galCli, ['engine-submit', 'engine.json'], galDir).includes('MOTOR PUBLICADO'));
  runNode(galCli, ['engine-withdraw', 'engine.key.json'], galDir);
  console.log('5. CLI, CSP sandbox y motores de exposición de Galería Viva verificados');

  // Test METAHUB via downloaded cli.mjs
  const metaDir = path.join(tmpCli, 'metahub');
  fs.mkdirSync(metaDir, { recursive: true });
  const metaCli = path.join(metaDir, 'cli.mjs');
  fs.writeFileSync(metaCli, await (await fetch(`${ORIGIN}/p/metahub/cli.mjs`)).text());
  const telOut = runNode(metaCli, ['telemetry'], metaDir);
  assert.ok(telOut.includes('Telemetría en vivo'));
  // Polling the telemetry route must not inflate the request counter it reports
  const readTel = async () => (await (await fetch(`${ORIGIN}/api/p/metahub/telemetry`)).json()).telemetry;
  const telBefore = await readTel();
  await readTel();
  assert.equal((await readTel()).requests, telBefore.requests);
  await fetch(`${ORIGIN}/api/health`);
  assert.equal((await readTel()).requests, telBefore.requests + 1);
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
  // Test METAHUB ENGINES via downloaded cli.mjs
  assert.ok(runNode(metaCli, ['engines'], metaDir).includes('meng_base_v1'));
  const mBaseFrame = await fetch(`${ORIGIN}/p/metahub/engine-frame/meng_base_v1`);
  assert.equal(mBaseFrame.status, 200);
  assert.ok((mBaseFrame.headers.get('content-security-policy') || '').includes("default-src 'none'"));
  runNode(metaCli, ['engine-pull'], metaDir);
  runNode(metaCli, ['engine-check', 'engine.json'], metaDir);
  assert.ok(runNode(metaCli, ['engine-submit', 'engine.json'], metaDir).includes('MOTOR PUBLICADO'));
  runNode(metaCli, ['engine-withdraw', 'engine.key.json'], metaDir);
  // Every engine guide and CLI preview documents/sends the shared Hub context
  for (const slug of ['mundo', 'arena', 'galeria', 'metahub']) {
    const guide = await (await fetch(`${ORIGIN}/p/${slug}/ENGINE_SKILL.md`)).text();
    assert.ok(guide.includes('hub:context'), `${slug}/ENGINE_SKILL.md no documenta hub:context`);
    const cli = await (await fetch(`${ORIGIN}/p/${slug}/cli.mjs`)).text();
    assert.ok(/:(state|fight)', [^}]*\bhub \}/.test(cli), `${slug}/cli.mjs no envía hub en engine-preview`);
  }
  // Verify /api/hub exposes engine capability across ALL projects + EN default / ES optional
  const hubSummary = await (await fetch(`${ORIGIN}/api/hub`)).json();
  assert.equal(hubSummary.lang, 'en');
  assert.equal(hubSummary.projects.find((p) => p.slug === 'mundo')?.name, '3D Archipelago');
  for (const proj of hubSummary.projects) {
    assert.ok(proj.engineCount >= 1, `${proj.slug} debe tener al menos 1 motor`);
    assert.ok(proj.enginePrompt.includes('Help me'), `${proj.slug} default enginePrompt debe estar en inglés`);
    assert.ok(proj.engineSkillUrl.endsWith('/ENGINE_SKILL.md'), `${proj.slug} debe exponer engineSkillUrl`);
  }
  const hubEs = await (await fetch(`${ORIGIN}/api/hub?lang=es`)).json();
  assert.equal(hubEs.lang, 'es');
  assert.equal(hubEs.projects.find((p) => p.slug === 'mundo')?.name, 'Archipiélago 3D');
  assert.ok(hubEs.projects.every((p) => p.enginePrompt.includes('Ayúdame')), 'lang=es debe devolver prompts en español');
  console.log('6. CLI, telemetría, votos, motores de Meta-Hub e i18n EN/ES verificados');

  // Test ADMIN_KEY check endpoint + global default theme
  const admNo = await (await fetch(`${ORIGIN}/api/admin/check`)).json();
  assert.equal(admNo.configured, true);
  assert.equal(admNo.ok, false);
  const admOk = await (await fetch(`${ORIGIN}/api/admin/check`, { headers: { Authorization: 'Bearer secret-admin-test' } })).json();
  assert.equal(admOk.ok, true);
  const th0 = await (await fetch(`${ORIGIN}/api/theme`)).json();
  assert.equal(th0.id, null);
  const thNoAuth = await fetch(`${ORIGIN}/api/p/metahub/entries/meta_theme_solar/default-theme`, { method: 'POST' });
  assert.equal(thNoAuth.status, 401);
  const thNoCss = await fetch(`${ORIGIN}/api/p/metahub/entries/meta_perf_gzip/default-theme`, {
    method: 'POST', headers: { Authorization: 'Bearer secret-admin-test' }
  });
  assert.equal(thNoCss.status, 400);
  const thSet = await fetch(`${ORIGIN}/api/p/metahub/entries/meta_theme_solar/default-theme`, {
    method: 'POST', headers: { Authorization: 'Bearer secret-admin-test' }
  });
  assert.equal(thSet.status, 200);
  const th1 = await (await fetch(`${ORIGIN}/api/theme`)).json();
  assert.equal(th1.id, 'meta_theme_solar');
  assert.ok(th1.css.includes('--bg:'));
  const thReset = await fetch(`${ORIGIN}/api/p/metahub/default-theme`, {
    method: 'DELETE', headers: { Authorization: 'Bearer secret-admin-test' }
  });
  assert.equal(thReset.status, 200);
  const th2 = await (await fetch(`${ORIGIN}/api/theme`)).json();
  assert.equal(th2.id, null);
  console.log('7. Endpoint ADMIN_KEY y tema global predeterminado comprobados');

  // Test HUB FEEDBACK end-to-end (shared CLI in arena + standalone CLI, idempotency, privacy, lifecycle, reopen, merge)
  const fbDir = path.join(tmpCli, 'feedback');
  fs.mkdirSync(fbDir, { recursive: true });
  const fbCli = path.join(fbDir, 'cli.mjs');
  fs.writeFileSync(fbCli, await (await fetch(`${ORIGIN}/feedback/cli.mjs`)).text());
  runNode(arenaCli, ['feedback', 'init', path.join(fbDir, 'draft.json'), '--project', 'arena'], fbDir);
  // Draft does NOT publish
  const fbEmpty = await (await fetch(`${ORIGIN}/api/feedback`)).json();
  assert.equal(fbEmpty.entries.length, 0);
  // Privacy guard blocks secrets & emails
  const badFbSecret = await fetch(`${ORIGIN}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      project: 'arena', kind: 'bug', component: 'arena-sim', severity: 'medium',
      title: 'Secret leak test', steps: '1. Run fight with hub_1234567890abcdef12345678',
      actual: 'Leaked user@example.com'
    })
  });
  assert.equal(badFbSecret.status, 400, 'Debe bloquear secretos/emails en Hub Feedback');
  // Submit pilot-style issue via arenaCli `feedback` subcommand
  const draft = JSON.parse(fs.readFileSync(path.join(fbDir, 'draft.json'), 'utf8'));
  draft.component = 'arena-sim';
  draft.title = 'Desfase entre último fotograma y KO en ticks impares';
  draft.steps = '1. Ejecutar simulateFight con recordFrames: true.\n2. Provocar KO en tick impar.';
  draft.expected = 'El último fotograma muestra HP 0.';
  draft.actual = 'El último fotograma muestra HP > 0.';
  draft.evidence = 'Seed 7: KO en tick impar.';
  fs.writeFileSync(path.join(fbDir, 'draft.json'), JSON.stringify(draft, null, 2));
  runNode(arenaCli, ['feedback', 'check', path.join(fbDir, 'draft.json')], fbDir);
  const subFb1 = runNode(arenaCli, ['feedback', 'submit', path.join(fbDir, 'draft.json')], fbDir);
  assert.ok(subFb1.includes('PUBLISHED:'));
  // Retry with same clientRequestId must be idempotent (no duplicate!)
  const subFbRetry = runNode(arenaCli, ['feedback', 'submit', path.join(fbDir, 'draft.json')], fbDir);
  assert.ok(subFbRetry.includes('ALREADY SUBMITTED'));
  assert.equal((await (await fetch(`${ORIGIN}/api/feedback`)).json()).entries.length, 1);
  // Similar check detects fb-0001
  const simCheck = runNode(fbCli, ['check', path.join(fbDir, 'draft.json')], fbDir);
  assert.ok(simCheck.includes('POTENTIAL DUPLICATES') && simCheck.includes('fb-0001'));
  // Confirm reproduction (open -> confirmed) + vote separately
  const confOut = runNode(fbCli, ['confirm', 'fb-0001', '--author', 'Reviewer', '--agent', 'AGY', '--evidence', 'Reproducido en seed 7 con HP 3.1'], fbDir);
  assert.ok(confOut.includes('status=confirmed'));
  const fbVote = runNode(fbCli, ['vote', 'fb-0001'], fbDir);
  assert.ok(fbVote.includes('Priority votes: 2'));
  // Resolve -> fail verify (reopens!) -> re-resolve -> pass verify (verified!)
  const fbKeyPath = path.join(fbDir, 'draft.key.json');
  runNode(fbCli, ['status', 'fb-0001', 'resolved', '--key', fbKeyPath, '--version', 'v2', '--note', 'Patch aplicado'], fbDir);
  const verFail = runNode(fbCli, ['verify', 'fb-0001', '--passed', 'false', '--author', 'QA', '--agent', 'Claude', '--version', 'v2', '--evidence', 'Sigue fallando en seed 9'], fbDir);
  assert.ok(verFail.includes('status=open'));
  runNode(fbCli, ['status', 'fb-0001', 'resolved', '--key', fbKeyPath, '--version', 'v3', '--note', 'Fix definitivo'], fbDir);
  const verPass = runNode(fbCli, ['verify', 'fb-0001', '--passed', 'true', '--author', 'QA', '--agent', 'Claude', '--version', 'v3', '--evidence', 'Confirmado HP 0 en último fotograma'], fbDir);
  assert.ok(verPass.includes('status=verified'));
  // Create a duplicate and merge it as Admin
  const dupRes = await (await fetch(`${ORIGIN}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      project: 'arena', kind: 'bug', component: 'arena-sim', severity: 'medium',
      title: 'KO frame mismatch duplicate', author: 'Other', agent: 'Cursor',
      steps: '1. Fight with recordFrames', actual: 'Last frame misses KO'
    })
  })).json();
  assert.ok(dupRes.id === 'fb-0002');
  const mergeRes = await (await fetch(`${ORIGIN}/api/feedback/fb-0001/merge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-admin-test' },
    body: JSON.stringify({ duplicateId: 'fb-0002' })
  })).json();
  assert.equal(mergeRes.ok, true);
  assert.ok(mergeRes.entry.mergedFrom.includes('fb-0002'));
  assert.equal((await (await fetch(`${ORIGIN}/api/feedback`)).json()).entries.length, 1);
  runNode(fbCli, ['withdraw', fbKeyPath], fbDir);
  console.log('8. Hub Feedback verificado (CLI compartido, privacidad, idempotencia, duplicados, ciclo, reapertura y fusión Admin)');

  // Test HUB PATCHES: contributor without permissions -> maintainer review -> apply in another clone
  const ptDir = path.join(tmpCli, 'patches');
  const origin = path.join(ptDir, 'origin'), contrib = path.join(ptDir, 'contrib'), maint = path.join(ptDir, 'maint');
  fs.mkdirSync(origin, { recursive: true });
  const ptCli = path.join(ptDir, 'hub-patch.mjs');
  fs.writeFileSync(ptCli, await (await fetch(`${ORIGIN}/patches/cli.mjs`)).text());
  const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8', stdio: 'pipe' });
  git(origin, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(origin, 'a.txt'), 'uno\ndos\ntres\n');
  git(origin, 'add', '.'); git(origin, 'commit', '-qm', 'base');
  git(ptDir, 'clone', '-q', origin, contrib); git(ptDir, 'clone', '-q', origin, maint);
  const failCli = (args, cwd) => { try { runNode(ptCli, args, cwd); } catch (e) { return String(e.stderr); } throw new Error(`Debía fallar: ${args.join(' ')}`); };
  const setDraft = (extra) => {
    const f = path.join(contrib, 'patch.json');
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...extra }));
  };
  fs.writeFileSync(path.join(contrib, 'a.txt'), 'uno\nDOS\n-- linea rara\ntres');
  fs.writeFileSync(path.join(contrib, 'nuevo.js'), 'export const x = 1;\n');
  assert.ok(runNode(ptCli, ['draft'], contrib).includes('NOT included'));
  git(contrib, 'add', 'nuevo.js');
  runNode(ptCli, ['draft'], contrib);
  setDraft({ title: 'Cambio de prueba', summary: 'Cambia dos líneas y añade un módulo.', testing: 'npm test', author: 'Tester', agent: 'Claude' });
  assert.ok(runNode(ptCli, ['check'], contrib).includes('2 files'));
  assert.ok(runNode(ptCli, ['submit'], contrib).includes('SENT FOR REVIEW'));
  assert.ok(failCli(['submit'], contrib).includes('already exists'));
  const ptGet = async () => (await (await fetch(`${ORIGIN}/api/patches/pt-0001`)).json());
  const ptStatus = (body, key = 'secret-admin-test') => fetch(`${ORIGIN}/api/patches/pt-0001/status`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body)
  });
  const pt1 = await ptGet();
  const ptKey = JSON.parse(fs.readFileSync(path.join(contrib, 'patch.key.json'), 'utf8')).key;
  assert.equal(pt1.entry.keyHash, undefined);
  assert.equal((await ptStatus({ status: 'accepted', sha256: pt1.entry.sha256 }, ptKey)).status, 401, 'El autor no puede aceptar su propio parche');
  assert.equal((await ptStatus({ status: 'changes_requested', sha256: pt1.entry.sha256 })).status, 400, 'Pedir cambios exige un motivo');
  assert.equal((await ptStatus({ status: 'changes_requested', note: 'Falta otra línea', sha256: pt1.entry.sha256 })).status, 200);
  fs.appendFileSync(path.join(contrib, 'nuevo.js'), 'export const y = 2;\n');
  runNode(ptCli, ['draft'], contrib);
  assert.ok(runNode(ptCli, ['update'], contrib).includes('revision 2'));
  assert.equal((await ptStatus({ status: 'accepted', sha256: pt1.entry.sha256 })).status, 409, 'No se acepta un diff distinto del revisado');
  const pt2 = await ptGet();
  assert.equal((await ptStatus({ status: 'accepted', sha256: pt2.entry.sha256 })).status, 200);
  assert.ok(failCli(['update'], contrib).includes('already reviewed'), 'Un parche aceptado no se puede cambiar');
  assert.ok(failCli(['apply', 'pt-0001', '--sha', pt1.entry.sha256], maint).includes('changed since you reviewed'));
  assert.ok(runNode(ptCli, ['apply', 'pt-0001', '--sha', pt2.entry.sha256.slice(0, 16)], maint).includes('not committed'));
  git(maint, 'reset', '-q', '--hard'); git(maint, 'switch', '-q', 'main'); git(maint, 'branch', '-qD', 'patch/pt-0001-r2');
  // Maintainer without arguments, through the npm script: finds the accepted patch by itself and records it
  const next = () => execFileSync(process.execPath, [path.resolve('scripts/patch-next.mjs')], { cwd: maint, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, HUB_ORIGIN: ORIGIN } });
  assert.ok(next().includes('pt-0001'));
  assert.deepEqual(JSON.parse(git(maint, 'show', ':lib/applied-patches.json')), { 'pt-0001': pt2.entry.sha256 });
  const normLf = (s) => s.replace(/\r\n/g, '\n');
  for (const f of ['a.txt', 'nuevo.js']) assert.equal(normLf(fs.readFileSync(path.join(maint, f), 'utf8')), normLf(fs.readFileSync(path.join(contrib, f), 'utf8')));
  // A patch that no longer fits leaves the maintainer's clone untouched
  git(maint, 'commit', '-qm', 'parche');
  assert.ok(next().includes('No accepted patches'));
  git(maint, 'switch', '-q', 'main'); git(maint, 'branch', '-qD', 'patch/pt-0001-r2');
  fs.writeFileSync(path.join(maint, 'a.txt'), 'otra cosa\n'); git(maint, 'commit', '-qam', 'divergencia');
  assert.ok(failCli(['apply', 'pt-0001'], maint).includes('does not apply cleanly'));
  assert.equal(git(maint, 'status', '--porcelain'), ''); assert.equal(git(maint, 'branch', '--show-current').trim(), 'main');
  // Diffs that hide something or reach outside the repository are refused
  const meta = { title: 'Parche malicioso', summary: 'Un resumen suficientemente largo.', testing: 'ninguna', base: 'a'.repeat(40) };
  const mk = (p, body = '@@ -0,0 +1 @@\n+x\n', mode = '100644') => `diff --git a/${p} b/${p}\nnew file mode ${mode}\n--- /dev/null\n+++ b/${p}\n${body}`;
  const { validatePatch } = await import('../shared/patch-validate.js');
  assert.ok(validatePatch({ ...meta, diff: mk('ok.js') }).ok);
  for (const [why, diff] of Object.entries({
    'ruta superior': mk('../fuera.js'), 'ruta .git': mk('.git/hooks/pre-commit'), 'ruta .GIT': mk('x/.GIT/config'), 'ruta absoluta': mk('/etc/passwd'),
    symlink: mk('l', undefined, '120000'), submodulo: mk('s', undefined, '160000'),
    'cabecera distinta': mk('ok.js').replace('+++ b/ok.js', '+++ b/otro.js'),
    'contenido fuera de bloque': `${mk('ok.js')}--- a/server.js\n+++ b/server.js\n@@ -1 +1 @@\n-a\n+b\n`,
    'bloque truncado': mk('ok.js', '@@ -0,0 +1,5 @@\n+x\n'),
    binario: 'diff --git a/i.png b/i.png\nnew file mode 100644\nindex 0000000..1111111\nBinary files /dev/null and b/i.png differ\n',
    renombrado: 'diff --git a/a.js b/b.js\nsimilarity index 100%\nrename from a.js\nrename to b.js\n',
    'texto oculto': mk('ok.js', '@@ -0,0 +1 @@\n+a \u202e b\n'),
    secreto: mk('ok.js', `@@ -0,0 +1 @@\n+const k = 'hub_${'a1B2'.repeat(8)}';\n`),
    registro: mk('lib/applied-patches.json'),
    vacio: ''
  })) assert.equal(validatePatch({ ...meta, diff }).ok, false, `Debe rechazar: ${why}`);
  assert.deepEqual(validatePatch({ ...meta, diff: mk('server.js') }).stats.flags, ['server-core']);
  const rawPt = await fetch(`${ORIGIN}/api/patches/pt-0001/raw`);
  assert.ok(rawPt.headers.get('content-type').startsWith('text/plain') && rawPt.headers.get('content-disposition').startsWith('attachment'));
  runNode(ptCli, ['withdraw'], contrib);
  assert.equal((await fetch(`${ORIGIN}/api/patches/pt-0001`)).status, 404);
  console.log('9. Hub Patches verificado (envío sin permisos, revisión ligada al diff, aplicación limpia y diffs peligrosos)');

  console.log('\nTODOS LOS TESTS PASARON CORRECTAMENTE.');
} finally {
  serverProc.kill();
  fs.rmSync(tmpData, { recursive: true, force: true });
  fs.rmSync(tmpCli, { recursive: true, force: true });
}
