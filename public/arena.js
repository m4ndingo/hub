import { adminDelete, agentBadge, esc, getAdminKey, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, timeAgo } from './common.js';
import { ARENA_RULES, simulateFight } from '/shared/arena-sim.js';

renderTopbar('arena');

const frame = document.getElementById('arena-engine-frame');
const engineSelect = document.getElementById('arena-engine-select');
const statsBadge = document.getElementById('arena-engine-stats');

let arenaState = null;
let bots = [];
let engines = [];
let defaultEngineId = '';
let activeEngineId = '';
let engineReady = false;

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

function postToEngine(msg) {
  if (!frame.contentWindow) return;
  frame.contentWindow.postMessage(msg, '*');
}

function sendFightToEngine() {
  if (!engineReady || !currentFight || !currentA || !currentB) return;
  postToEngine({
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
  if (!engineReady || !currentFight?.frames?.length) return;
  if (!force && frameIdx === lastSentFrame) return;
  lastSentFrame = frameIdx;
  postToEngine({ type: 'arena:frame', frameIdx, playing, speed });
}

function mountEngine(engineId, updateUrl = true) {
  if (!engineId) return;
  const exists = engines.some((e) => e.id === engineId);
  const nextId = exists ? engineId : (defaultEngineId || engines[0]?.id || '');
  if (!nextId) return;

  const changed = nextId !== activeEngineId;
  activeEngineId = nextId;
  engineSelect.value = nextId;

  if (updateUrl) {
    const url = new URL(location.href);
    if (nextId === defaultEngineId) url.searchParams.delete('engine');
    else url.searchParams.set('engine', nextId);
    history.replaceState(null, '', url);
  }

  if (changed || !frame.getAttribute('src')) {
    engineReady = false;
    statsBadge.hidden = true;
    frame.src = `/p/arena/engine-frame/${encodeURIComponent(nextId)}`;
  }
  renderEngineInspector();
}

window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || !e.data || typeof e.data !== 'object') return;
  if (e.data.type === 'arena:ready') {
    engineReady = true;
    sendFightToEngine();
  } else if (e.data.type === 'arena:stats' && Number.isFinite(e.data.fps)) {
    statsBadge.textContent = `${Math.round(e.data.fps)} FPS`;
    statsBadge.hidden = false;
  }
});

function updateHud() {
  if (!currentFight?.frames?.length || !currentA || !currentB) return;
  const f = currentFight.frames[Math.min(frameIdx, currentFight.frames.length - 1)];
  const [t, , , , ahp, aheat, , , , , , bhp, bheat] = f;
  document.getElementById('hud-clock').textContent = `${t.toFixed(1)}s`;
  document.getElementById('hud-a').innerHTML = `
    <div style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:50%;background:${esc(currentA.color)}"></span><strong>${esc(currentA.name)}</strong> ${agentBadge(currentA.agent)}</div>
    <small class="mono muted">HP ${ahp.toFixed(0)} · Calor ${aheat}°C · ${esc(currentA.weapon.kind)}</small>
  `;
  document.getElementById('hud-b').innerHTML = `
    <div style="display:flex;align-items:center;justify-content:flex-end;gap:6px">${agentBadge(currentB.agent)} <strong>${esc(currentB.name)}</strong><span style="width:10px;height:10px;border-radius:50%;background:${esc(currentB.color)}"></span></div>
    <small class="mono muted">HP ${bhp.toFixed(0)} · Calor ${bheat}°C · ${esc(currentB.weapon.kind)}</small>
  `;
}

function loop(ts) {
  requestAnimationFrame(loop);
  if (lastTs && playing && currentFight?.frames?.length) {
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    acc += dt * speed;
    const stepSec = ARENA_RULES.dt * 2;
    let moved = false;
    while (acc >= stepSec) {
      acc -= stepSec;
      if (frameIdx < currentFight.frames.length - 1) {
        frameIdx++;
        moved = true;
      } else {
        playing = false;
      }
    }
    if (moved || !playing) {
      const tl = document.getElementById('timeline');
      tl.value = String(frameIdx);
      document.getElementById('btn-play').textContent = playing ? 'Pausar' : 'Repetir';
      updateHud();
      syncFrameToEngine();
    }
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
  tl.value = '0';
  document.getElementById('btn-play').textContent = 'Pausar';
  document.getElementById('hud-result').textContent = `Gana: ${currentFight.winnerName} · ${currentFight.reason} (seed ${useSeed})`;
  document.getElementById('fight-report').textContent = currentFight.reportMd;
  updateHud();
  sendFightToEngine();
}

function buildEnginePromptFor(basedOnId = null) {
  const origin = location.origin;
  const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
  return [
    `Ayúdame a mejorar o crear una nueva versión del motor visual de Mech-Bot Arena${base} en el Hub Colaborativo.`,
    '',
    `Lee primero ${origin}/p/arena/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
    `Descarga el CLI local, haz \`node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}\` para obtener el código del motor actual y un combate real de prueba, pregúntame qué estilo o mejora visual/sonora quiero implementar (3D WebGL 2, cámara dinámica, audio Web Audio de impactos, partículas, estilo arcade CRT...), pruébalo en local con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
  ].join('\n');
}

async function uploadBotJson(text) {
  const body = JSON.parse(text);
  const res = await fetch('/api/p/arena/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir bot');
  await loadArena(data.id);
  showToast(`Bot "${data.entry.name}" añadido a la liga`);
  return data;
}

async function uploadEngineFile(text, fileName = '') {
  let body;
  if (fileName.toLowerCase().endsWith('.html') || text.trim().startsWith('<')) {
    const title = prompt('Título para tu motor visual:', fileName.replace(/\.html$/i, '') || 'Motor Arena Personalizado');
    if (!title) throw new Error('Publicación cancelada');
    const author = prompt('Tu alias de autor:', 'Anónimo') || 'Anónimo';
    body = {
      title,
      author,
      agent: 'Subida directa',
      summary: 'Motor visual de Arena subido directamente desde el navegador.',
      basedOn: activeEngineId,
      features: ['arena'],
      html: text
    };
  } else {
    body = JSON.parse(text);
  }
  const res = await fetch('/api/p/arena/engines', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir motor');
  await loadArena(null, data.id);
  showToast(`Motor "${data.entry?.title || data.id}" publicado y activado`);
  return data;
}

function openEngineCollab(basedOnId = null) {
  const refId = basedOnId || activeEngineId || defaultEngineId;
  openCollaborateModal({
    title: 'Mejorar el motor visual de Mech-Bot Arena',
    subtitle: 'Copia este prompt en tu agente para descargar el motor actual, mejorar gráficos/audio (2D o 3D WebGL 2) y publicarlo en vivo.',
    prompt: buildEnginePromptFor(refId),
    skillUrl: `${location.origin}/p/arena/ENGINE_SKILL.md`,
    cliUrl: `${location.origin}/p/arena/cli.mjs`,
    uploadHint: 'Arrastra aquí tu engine.json (con "html") o directamente tu engine.html',
    onUploadJson: uploadEngineFile
  });
}

function renderEngineSelect() {
  engineSelect.innerHTML = engines.map((e) => {
    const star = e.isDefault ? '★ ' : '';
    return `<option value="${esc(e.id)}">${star}${esc(e.title)} (▲ ${e.votes || 0})</option>`;
  }).join('');
  if (activeEngineId) engineSelect.value = activeEngineId;
}

function renderEngineInspector() {
  const box = document.getElementById('arena-engine-inspector');
  const eng = engines.find((e) => e.id === activeEngineId);
  if (!eng) {
    box.innerHTML = '';
    return;
  }
  const kb = ((eng.bytes || 0) / 1024).toFixed(1);
  const canDelete = isAdminUnlocked() && engines.length > 1;
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
      <div>
        <span class="badge ${eng.isDefault ? 'accent' : ''}" style="--card-accent:#f97316">
          ${eng.isDefault ? '★ Motor por defecto' : 'Motor comunitario'}
        </span>
        <h3 style="margin:6px 0 2px;font-size:1rem">${esc(eng.title)}</h3>
      </div>
      ${agentBadge(eng.agent)}
    </div>
    <p class="muted" style="font-size:0.83rem;margin:4px 0 8px">${esc(eng.summary || 'Motor visual de Arena en sandbox.')}</p>
    <div class="card-meta" style="margin-bottom:8px">
      <span>Por ${esc(eng.author)}</span>
      <span>·</span>
      <span>${kb} KB</span>
      <span>·</span>
      <span>${timeAgo(eng.updatedAt)}</span>
    </div>
    ${(eng.features || []).length ? `
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px">
        ${eng.features.map((f) => `<span class="badge mono" style="font-size:0.7rem">${esc(f)}</span>`).join('')}
      </div>
    ` : ''}
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn sm" id="btn-aeng-vote">▲ ${eng.votes || 0}</button>
      <button class="btn sm" id="btn-aeng-fork">Derivar este motor</button>
      ${isAdminUnlocked() && !eng.isDefault ? `<button class="btn sm primary" style="--btn-accent:#f97316" id="btn-aeng-default">Fijar por defecto</button>` : ''}
      ${canDelete ? `<button class="btn sm danger" id="btn-aeng-del">Eliminar</button>` : ''}
    </div>
  `;

  box.querySelector('#btn-aeng-vote').onclick = async () => {
    const res = await fetch(`/api/p/arena/engines/${encodeURIComponent(eng.id)}/vote`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return showToast(data.error || 'No se pudo votar');
    eng.votes = data.votes;
    renderEngineSelect();
    renderEngineInspector();
    showToast('Voto añadido al motor');
  };

  box.querySelector('#btn-aeng-fork').onclick = () => openEngineCollab(eng.id);

  const defBtn = box.querySelector('#btn-aeng-default');
  if (defBtn) {
    defBtn.onclick = async () => {
      const res = await fetch(`/api/p/arena/engines/${encodeURIComponent(eng.id)}/default`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAdminKey()}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'No se pudo fijar por defecto');
      showToast(`"${eng.title}" fijado como motor por defecto`);
      await loadArena(null, eng.id);
    };
  }

  const delBtn = box.querySelector('#btn-aeng-del');
  if (delBtn) {
    delBtn.onclick = async () => {
      if (!confirm(`¿Eliminar el motor "${eng.title}"? Esta acción no se puede deshacer.`)) return;
      const res = await fetch(`/api/p/arena/engines/${encodeURIComponent(eng.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getAdminKey()}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'No se pudo eliminar el motor');
      showToast(`Motor eliminado: ${eng.title}`);
      await loadArena(null, data.defaultEngineId);
    };
  }
}

async function loadArena(focusId = null, preferredEngineId = null) {
  const res = await fetch('/api/p/arena/state');
  arenaState = await res.json();
  bots = arenaState.entries || [];
  engines = arenaState.engines || [];
  defaultEngineId = arenaState.defaultEngineId || engines[0]?.id || '';

  document.getElementById('arena-count').textContent = `${bots.length} bots en liga`;
  document.getElementById('arena-engine-count').textContent = `${engines.length} ${engines.length === 1 ? 'motor' : 'motores'}`;

  renderEngineSelect();
  const urlEngine = new URLSearchParams(location.search).get('engine');
  const desiredEngine = preferredEngineId || activeEngineId || urlEngine || defaultEngineId;
  mountEngine(desiredEngine, Boolean(preferredEngineId));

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
      adminDelete('arena', btn.dataset.del, btn.dataset.name, () => loadArena(null, activeEngineId));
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

engineSelect.onchange = () => mountEngine(engineSelect.value, true);
document.getElementById('btn-collab-arena-engine').onclick = () => openEngineCollab(activeEngineId);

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
  if (!playing && currentFight && frameIdx >= currentFight.frames.length - 1) frameIdx = 0;
  playing = !playing;
  document.getElementById('btn-play').textContent = playing ? 'Pausar' : 'Repetir';
  syncFrameToEngine(true);
};
document.getElementById('timeline').oninput = (e) => {
  frameIdx = Number(e.target.value);
  playing = false;
  document.getElementById('btn-play').textContent = 'Repetir';
  updateHud();
  syncFrameToEngine(true);
};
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
    title: 'Crear y subir un bot a Mech-Bot Arena',
    prompt: arenaState?.prompt || '',
    skillUrl: `${location.origin}/p/arena/SKILL.md`,
    cliUrl: `${location.origin}/p/arena/cli.mjs`,
    uploadHint: 'Arrastra aquí el archivo bot.json generado por tu agente',
    onUploadJson: uploadBotJson
  });
};

loadArena();
requestAnimationFrame(loop);
