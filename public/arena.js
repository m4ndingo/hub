import { adminDelete, agentBadge, esc, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast } from './common.js';
import { ARENA_RULES, simulateFight } from '/shared/arena-sim.js';

renderTopbar('arena');

const canvas = document.getElementById('arena-canvas');
const ctx = canvas.getContext('2d');

let arenaState = null;
let bots = [];
let currentFight = null;
let currentA = null;
let currentB = null;
let frameIdx = 0;
let playing = true;
let speed = 1;
let seed = 1;
let lastTs = 0;
let acc = 0;

function drawBot(x, y, angle, bot, hp, heat, spin, flash, scale, cx, cy) {
  const px = cx + x * scale;
  const py = cy + y * scale;
  const r = bot.chassis.radius * scale;

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle);

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.arc(3, 5, r * 1.02, 0, Math.PI * 2);
  ctx.fill();

  // Weapon visual
  const wp = bot.weapon;
  if (wp.kind === 'spinner') {
    const blades = 4;
    ctx.save();
    ctx.translate(r * 0.85, 0);
    ctx.rotate(performance.now() * 0.025 * (0.2 + spin));
    ctx.strokeStyle = spin > 0.5 ? '#fde047' : '#cbd5e1';
    ctx.lineWidth = 4;
    for (let i = 0; i < blades; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.72, 0);
      ctx.stroke();
    }
    ctx.restore();
  } else if (wp.kind === 'ram') {
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(r * 0.65, -r * 0.85);
    ctx.lineTo(r * 1.25, 0);
    ctx.lineTo(r * 0.65, r * 0.85);
    ctx.closePath();
    ctx.fill();
  } else if (wp.kind === 'hammer') {
    const ext = flash ? r * 1.45 : r * 0.85;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ext, 0);
    ctx.stroke();
    ctx.fillStyle = flash ? '#fef08a' : '#e2e8f0';
    ctx.fillRect(ext - 5, -10, 12, 20);
  } else if (wp.kind === 'lance') {
    const ext = flash ? r * 1.9 : r * 1.15;
    ctx.strokeStyle = flash ? '#fef08a' : '#e2e8f0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(r * 0.3, 0);
    ctx.lineTo(ext, 0);
    ctx.stroke();
  }

  // Chassis body
  ctx.fillStyle = bot.color || '#f97316';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Front armor arc
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.96, -0.75, 0.75);
  ctx.stroke();

  // Heat glow
  if (heat > 70) {
    ctx.strokeStyle = `rgba(251, 113, 133, ${(heat - 70) / 35})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Hit flash ring
  if (flash) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  // Name & HP bar above bot
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(bot.name, px, py - r - 12);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(px - 26, py - r - 8, 52, 5);
  ctx.fillStyle = hp > 40 ? '#22c55e' : hp > 18 ? '#f59e0b' : '#f43f5e';
  ctx.fillRect(px - 26, py - r - 8, 52 * Math.max(0, hp) / 100, 5);
}

function renderFrame() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.floor(canvas.clientWidth * dpr);
  const h = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  ctx.clearRect(0, 0, cw, ch);

  const size = Math.min(cw - 44, ch - 44);
  const scale = size / (ARENA_RULES.arenaHalf * 2);
  const cx = cw / 2;
  const cy = ch / 2;
  const left = cx - size / 2;
  const top = cy - size / 2;

  // Steel floor
  ctx.fillStyle = '#111622';
  ctx.fillRect(left, top, size, size);

  // Floor grid
  ctx.strokeStyle = 'rgba(148,163,184,0.10)';
  ctx.lineWidth = 1;
  for (let i = -6; i <= 6; i++) {
    const p = i * scale;
    ctx.beginPath(); ctx.moveTo(cx + p, top); ctx.lineTo(cx + p, top + size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(left, cy + p); ctx.lineTo(left + size, cy + p); ctx.stroke();
  }

  // Corner hazard saws
  const hz = 1.65 * scale;
  ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
  ctx.fillRect(left, top, hz, hz);
  ctx.fillRect(left + size - hz, top, hz, hz);
  ctx.fillRect(left, top + size - hz, hz, hz);
  ctx.fillRect(left + size - hz, top + size - hz, hz, hz);

  // Outer arena border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(left, top, size, size);

  if (!currentFight || !currentFight.frames?.length) return;
  const f = currentFight.frames[Math.min(frameIdx, currentFight.frames.length - 1)];
  const [t, ax, ay, aa, ahp, aheat, aspin, aflash, bx, by, ba, bhp, bheat, bspin, bflash] = f;

  drawBot(ax, ay, aa, currentA, ahp, aheat, aspin, aflash, scale, cx, cy);
  drawBot(bx, by, ba, currentB, bhp, bheat, bspin, bflash, scale, cx, cy);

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
    while (acc >= stepSec) {
      acc -= stepSec;
      if (frameIdx < currentFight.frames.length - 1) frameIdx++;
      else playing = false;
    }
    const tl = document.getElementById('timeline');
    tl.value = String(frameIdx);
    document.getElementById('btn-play').textContent = playing ? 'Pausar' : 'Repetir';
  }
  lastTs = ts;
  renderFrame();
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
  document.getElementById('hud-result').textContent = `Gana: ${currentFight.winnerName} · ${currentFight.reason} (seed ${useSeed})`;
  document.getElementById('fight-report').textContent = currentFight.reportMd;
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

async function loadArena(focusId = null) {
  const res = await fetch('/api/p/arena/state');
  arenaState = await res.json();
  bots = arenaState.entries || [];
  document.getElementById('arena-count').textContent = `${bots.length} bots en liga`;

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
      adminDelete('arena', btn.dataset.del, btn.dataset.name, () => loadArena());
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
  if (!playing && currentFight && frameIdx >= currentFight.frames.length - 1) frameIdx = 0;
  playing = !playing;
};
document.getElementById('timeline').oninput = (e) => {
  frameIdx = Number(e.target.value);
  playing = false;
};
document.getElementById('speed-tabs').querySelectorAll('button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#speed-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    speed = Number(b.dataset.spd);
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
