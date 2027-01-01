import { adminDelete, agentBadge, createEngineController, esc, getLang, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, t } from './common.js';
import { ARENA_RULES, simulateFight } from '/shared/arena-sim.js';

renderTopbar('arena');

let arenaState = null;
let bots = [];
let currentFight = null;
let currentA = null;
let currentB = null;
let frameIdx = 0;
let lastSentFrame = -1;
let playing = true;
let speed = 1;
let seed = 1;
let lastTs = 0;
let acc = 0;

function sendFightToEngine() {
  if (!engineCtrl.isReady() || !currentFight || !currentA || !currentB) return;
  engineCtrl.post({
    type: 'arena:fight',
    botA: currentA,
    botB: currentB,
    rules: ARENA_RULES,
    fight: {
      winner: currentFight.winner,
      winnerName: currentFight.winnerName,
      reason: currentFight.reason,
      seed,
      frames: currentFight.frames
    }
  });
  lastSentFrame = -1;
  syncFrameToEngine(true);
}

function syncFrameToEngine(force = false) {
  if (!engineCtrl.isReady() || !currentFight?.frames?.length) return;
  if (!force && frameIdx === lastSentFrame) return;
  lastSentFrame = frameIdx;
  engineCtrl.post({ type: 'arena:frame', frameIdx, playing, speed });
}

function buildEnginePromptFor(basedOnId) {
  const origin = location.origin;
  const pullCmd = `node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}`;
  if (getLang() === 'es') {
    const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
    return [
      `Ayúdame a mejorar o crear una nueva versión del motor visual de Mech-Bot Arena${base} en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/arena/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI local, haz \`${pullCmd}\` para obtener el código del motor actual y un combate real de prueba, pregúntame qué estilo o mejora visual/sonora quiero implementar (3D WebGL 2, cámara dinámica, audio Web Audio de impactos, partículas, estilo arcade CRT...), pruébalo en local con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
    ].join('\n');
  }
  const base = basedOnId ? ` based on engine "${basedOnId}"` : ' based on the current active engine';
  return [
    `Help me improve or create a new version of the visual/audio engine for Mech-Bot Arena${base} on Collaborative Hub.`,
    '',
    `First read ${origin}/p/arena/ENGINE_SKILL.md and follow its instructions step by step.`,
    `Download the local CLI, run \`${pullCmd}\` to pull the current engine and a live sample fight, ask me what visual or audio upgrade I want to build (3D WebGL 2 arena, dynamic camera, Web Audio metallic clashes, particles, CRT arcade broadcast...), test it locally with \`engine-preview\`, validate with \`engine-check\`, and show me a summary before publishing.`
  ].join('\n');
}

const engineCtrl = createEngineController({
  slug: 'arena',
  projectName: t('arena_title'),
  accent: '#f97316',
  frameEl: document.getElementById('arena-engine-frame'),
  selectEl: document.getElementById('arena-engine-select'),
  countEl: document.getElementById('arena-engine-count'),
  inspectorEl: document.getElementById('arena-engine-inspector'),
  statsEl: document.getElementById('arena-engine-stats'),
  collabBtnEl: document.getElementById('btn-collab-arena-engine'),
  buildPrompt: buildEnginePromptFor,
  onReady: sendFightToEngine,
  onReload: (newId) => loadArena(null, newId)
});

function updateHud() {
  if (!currentFight?.frames?.length || !currentA || !currentB) return;
  const f = currentFight.frames[Math.min(frameIdx, currentFight.frames.length - 1)];
  const [tSec, , , , ahp, aheat, , , , , , bhp, bheat] = f;
  document.getElementById('hud-clock').textContent = `${tSec.toFixed(1)}s`;
  document.getElementById('hud-a').innerHTML = `
    <div style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:50%;background:${esc(currentA.color)}"></span><strong>${esc(currentA.name)}</strong> ${agentBadge(currentA.agent)}</div>
    <small class="mono muted">HP ${ahp.toFixed(0)} · ${esc(t('arena_heat'))} ${aheat}°C · ${esc(currentA.weapon.kind)}</small>
  `;
  document.getElementById('hud-b').innerHTML = `
    <div style="display:flex;align-items:center;justify-content:flex-end;gap:6px">${agentBadge(currentB.agent)} <strong>${esc(currentB.name)}</strong><span style="width:10px;height:10px;border-radius:50%;background:${esc(currentB.color)}"></span></div>
    <small class="mono muted">HP ${bhp.toFixed(0)} · ${esc(t('arena_heat'))} ${bheat}°C · ${esc(currentB.weapon.kind)}</small>
  `;
}

// Keep the report, playback controls and engine on the same frame, including seeks.
function showPlayback(force = false, newFight = false) {
  if (!currentFight?.frames?.length) return;
  const end = frameIdx === currentFight.frames.length - 1;
  if (end) playing = false;
  const timeline = document.getElementById('timeline');
  timeline.value = String(frameIdx);
  const skip = document.getElementById('btn-result');
  if (force || skip.disabled !== end) {
    skip.disabled = end;
    document.getElementById('btn-play').textContent = t(end ? 'arena_replay' : playing ? 'arena_pause' : 'arena_resume');
    document.getElementById('hud-result').textContent = end ? t('arena_winner', {
      name: currentFight.winnerName, reason: currentFight.reason, seed: currentFight.seed
    }) : t(playing ? 'arena_in_progress' : 'arena_paused');
    document.getElementById('fight-report').textContent = end ? currentFight.reportMd : t('arena_pending');
  }
  updateHud();
  if (newFight) sendFightToEngine();
  else syncFrameToEngine(force);
}

function loop(ts) {
  requestAnimationFrame(loop);
  if (lastTs && playing && currentFight?.frames?.length) {
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    acc += dt * speed;
    const { frames } = currentFight;
    const previous = frameIdx;
    while (frameIdx + 1 < frames.length) {
      const step = frames[frameIdx + 1][0] - frames[frameIdx][0];
      if (acc < step) break;
      acc -= step;
      frameIdx++;
    }
    if (frameIdx !== previous) showPlayback();
  }
  lastTs = ts;
}

function startFight(botA, botB, useSeed = seed) {
  currentA = botA;
  currentB = botB;
  currentFight = simulateFight(botA, botB, { seed: useSeed, recordFrames: true });
  frameIdx = 0;
  playing = true;
  acc = 0;
  const tl = document.getElementById('timeline');
  tl.max = String(Math.max(0, currentFight.frames.length - 1));
  showPlayback(true, true);
}

async function uploadBotJson(text) {
  const body = JSON.parse(text);
  const res = await fetch('/api/p/arena/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Upload failed');
  await loadArena(data.id);
  showToast(t('arena_bot_added', { name: data.entry.name }));
  return data;
}

async function loadArena(focusId = null, preferredEngineId = null) {
  const res = await fetch(`/api/p/arena/state?lang=${encodeURIComponent(getLang())}`);
  arenaState = await res.json();
  bots = arenaState.entries || [];
  document.getElementById('arena-count').textContent = t('arena_bots_count', { n: bots.length });
  engineCtrl.syncList(arenaState.engines, arenaState.defaultEngineId, preferredEngineId);

  const selA = document.getElementById('sel-a');
  const selB = document.getElementById('sel-b');
  const opts = bots.map((b) => `<option value="${esc(b.id)}">${esc(b.name)} (${esc(b.weapon.kind)} · ${esc(b.agent)})</option>`).join('');
  selA.innerHTML = opts;
  selB.innerHTML = opts;

  const targetId = focusId || (location.hash ? location.hash.slice(1) : null);
  const idxA = targetId ? Math.max(0, bots.findIndex((b) => b.id === targetId)) : 0;
  const idxB = idxA === 0 && bots.length > 1 ? 1 : 0;
  if (bots[idxA]) selA.value = bots[idxA].id;
  if (bots[idxB]) selB.value = bots[idxB].id;

  const tbody = document.getElementById('standings-body');
  const adm = isAdminUnlocked();
  tbody.innerHTML = (arenaState.standings || []).map((r, i) => `
    <tr style="cursor:pointer" data-bot="${esc(r.id)}">
      <td class="mono">${i + 1}</td>
      <td>
        <strong>${esc(r.name)}</strong>
        <div style="margin-top:2px">${agentBadge(r.agent)} <small class="muted">${esc(r.author)}</small></div>
      </td>
      <td class="mono">${r.points}</td>
      <td class="mono">${r.wins}-${r.draws}-${r.losses} ${adm ? `<button class="btn sm danger" data-del="${esc(r.id)}" data-name="${esc(r.name)}" style="margin-left:4px;padding:2px 6px">✕</button>` : ''}</td>
    </tr>
  `).join('');
  tbody.querySelectorAll('[data-del]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      adminDelete('arena', btn.dataset.del, btn.dataset.name, () => loadArena(null, engineCtrl.getActiveId()));
    };
  });
  tbody.querySelectorAll('[data-bot]').forEach((tr) => {
    tr.onclick = () => {
      selA.value = tr.dataset.bot;
      const other = bots.find((b) => b.id !== tr.dataset.bot) || bots[0];
      if (other) selB.value = other.id;
      startFight(bots.find((b) => b.id === selA.value), bots.find((b) => b.id === selB.value), seed);
    };
  });

  if (bots.length >= 2) {
    startFight(bots.find((b) => b.id === selA.value), bots.find((b) => b.id === selB.value), seed);
  }
}

document.getElementById('btn-fight-go').onclick = () => {
  const a = bots.find((b) => b.id === document.getElementById('sel-a').value);
  const b = bots.find((b) => b.id === document.getElementById('sel-b').value);
  if (a && b) startFight(a, b, seed);
};
document.getElementById('btn-new-seed').onclick = () => {
  seed = (seed * 7 + 3) % 997 + 1;
  if (currentA && currentB) startFight(currentA, currentB, seed);
};
document.getElementById('btn-play').onclick = () => {
  if (!currentFight) return;
  if (frameIdx >= currentFight.frames.length - 1) {
    frameIdx = 0;
    acc = 0;
  }
  playing = !playing;
  showPlayback(true);
};
function seekFrame(index) {
  if (!currentFight) return;
  frameIdx = index;
  acc = 0;
  playing = false;
  showPlayback(true);
}
document.getElementById('timeline').oninput = e => seekFrame(Number(e.target.value));
document.getElementById('btn-result').onclick = () => seekFrame(currentFight.frames.length - 1);
document.getElementById('speed-tabs').querySelectorAll('button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#speed-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    speed = Number(b.dataset.spd);
    syncFrameToEngine(true);
  };
});
document.getElementById('btn-collab-arena').onclick = () => {
  openCollaborateModal({
    title: t('arena_modal_title'),
    prompt: arenaState?.prompt || '',
    skillUrl: `${location.origin}/p/arena/SKILL.md`,
    cliUrl: `${location.origin}/p/arena/cli.mjs`,
    uploadHint: t('arena_drop_hint'),
    onUploadJson: uploadBotJson
  });
};

loadArena();
requestAnimationFrame(loop);
