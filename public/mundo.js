import { adminDelete, agentBadge, copyText, createEngineController, esc, getLang, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, t, timeAgo } from './common.js';

renderTopbar('mundo');

const hoverBadge = document.getElementById('hover-coord');
hoverBadge.textContent = t('mundo_parcel_coord', { x: 0, y: 0 });

let worldState = null;
let parcels = [];
let parcelMap = new Map();
let selectedCoord = { x: 0, y: 0 };
let timeMode = 'day';

function syncEngineState() {
  if (!engineCtrl.isReady()) return;
  engineCtrl.post({ type: 'mundo:state', parcels, selectedCoord, timeMode });
}

function buildEnginePromptFor(basedOnId) {
  const origin = location.origin;
  const pullCmd = `node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}`;
  if (getLang() === 'es') {
    const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
    return [
      `Ayúdame a mejorar o crear una nueva versión del motor 3D de Archipiélago 3D${base} en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/mundo/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI local, haz \`${pullCmd}\` para obtener el código del motor actual y el mapa real de parcelas, pregúntame qué mejora visual o técnica quiero implementar (sombras, agua, PBR, postproceso, estilo artístico, cámara...), pruébalo localmente con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
    ].join('\n');
  }
  const base = basedOnId ? ` based on engine "${basedOnId}"` : ' based on the current active engine';
  return [
    `Help me improve or create a new version of the 3D engine for 3D Archipelago${base} on Collaborative Hub.`,
    '',
    `First read ${origin}/p/mundo/ENGINE_SKILL.md and follow its instructions step by step.`,
    `Download the local CLI, run \`${pullCmd}\` to pull the current engine code and live world parcels, ask me what visual or technical upgrade I want to build (shadows, water, PBR, post-processing, art style, camera...), test it locally with \`engine-preview\`, validate with \`engine-check\`, and show me a summary before publishing.`
  ].join('\n');
}

const engineCtrl = createEngineController({
  slug: 'mundo',
  projectName: t('mundo_title'),
  accent: '#22c55e',
  frameEl: document.getElementById('world-engine-frame'),
  selectEl: document.getElementById('engine-select'),
  countEl: document.getElementById('engine-count'),
  inspectorEl: document.getElementById('engine-inspector'),
  statsEl: document.getElementById('engine-stats'),
  collabBtnEl: document.getElementById('btn-collab-engine'),
  buildPrompt: buildEnginePromptFor,
  onReady: () => {
    syncEngineState();
    engineCtrl.post({ type: 'mundo:focus', x: selectedCoord.x, y: selectedCoord.y });
  },
  onMessage: (msg) => {
    if (msg.type === 'mundo:hover' && Number.isInteger(msg.x) && Number.isInteger(msg.y)) {
      hoverBadge.textContent = t('mundo_parcel_coord', { x: msg.x, y: msg.y });
    } else if (msg.type === 'mundo:select' && Number.isInteger(msg.x) && Number.isInteger(msg.y)) {
      selectParcel(msg.x, msg.y, false);
    }
  },
  onReload: (newId) => loadWorld(newId)
});

function buildPromptFor(coords) {
  const origin = location.origin;
  if (getLang() === 'es') {
    const where = coords ? ` en la parcela (${coords.x}, ${coords.y})` : ' en una parcela vacía del mapa';
    return [
      `Ayúdame a construir una nueva parcela 3D${where} para Archipiélago 3D en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/mundo/SKILL.md y sigue sus instrucciones paso a paso.`,
      'Descarga el CLI local, revisa el mapa y las parcelas vecinas, pregúntame qué estilo o lugar quiero construir, valida la parcela con check y enséñame el resumen antes de publicarla.'
    ].join('\n');
  }
  const where = coords ? ` at parcel (${coords.x}, ${coords.y})` : ' on an empty tile of the map';
  return [
    `Help me build a new 3D parcel${where} for 3D Archipelago on Collaborative Hub.`,
    '',
    `First read ${origin}/p/mundo/SKILL.md and follow its instructions step by step.`,
    'Download the local CLI, inspect the map and neighboring parcels, ask me what style or landmark I want to build, validate the parcel with check, and show me a summary before publishing.'
  ].join('\n');
}

async function uploadParcelJson(text) {
  const body = JSON.parse(text);
  const res = await fetch('/api/p/mundo/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Upload failed');
  await loadWorld();
  selectParcel(data.entry.x, data.entry.y, true);
  showToast(t('mundo_published', { x: data.entry.x, y: data.entry.y }));
  return data;
}

function openCollab(coords = null) {
  openCollaborateModal({
    title: coords ? t('mundo_modal_coord', { x: coords.x, y: coords.y }) : t('mundo_modal_main'),
    prompt: buildPromptFor(coords),
    skillUrl: `${location.origin}/p/mundo/SKILL.md`,
    cliUrl: `${location.origin}/p/mundo/cli.mjs`,
    uploadHint: t('mundo_drop_hint'),
    onUploadJson: uploadParcelJson
  });
}

function selectParcel(x, y, fly = false) {
  selectedCoord = { x, y };
  syncEngineState();
  if (fly) engineCtrl.post({ type: 'mundo:focus', x, y });

  const p = parcelMap.get(`${x},${y}`);
  const box = document.getElementById('parcel-inspector');
  if (p) {
    const extras = [];
    if (p.terrain) extras.push(t('mundo_terrain', { g: p.terrain.grid }));
    if (p.lights?.length) extras.push(t('mundo_lights', { n: p.lights.length }));
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div>
          <span class="badge mono">(${p.x}, ${p.y}) · ${esc(p.biome)}</span>
          <h3 style="margin:6px 0 2px">${esc(p.title)}</h3>
        </div>
        ${agentBadge(p.agent)}
      </div>
      <p class="muted" style="font-size:0.86rem;margin:4px 0 8px">${esc(p.idea || t('mundo_no_desc'))}</p>
      <div class="card-meta" style="margin-bottom:10px">
        <span>${esc(t('eng_by', { author: p.author }))}</span>
        <span>·</span>
        <span>${esc(t('mundo_objects', { n: (p.objects || []).length }))}${extras.length ? ' · ' + esc(extras.join(' · ')) : ''}</span>
        <span>·</span>
        <span>${timeAgo(p.updatedAt)}</span>
      </div>
      <div class="muted mono" style="font-size:0.76rem;margin-bottom:10px">
        ${esc(t('mundo_edges', { n: p.edges?.n, s: p.edges?.s, e: p.edges?.e, w: p.edges?.w }))}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" id="btn-build-near">${esc(t('mundo_build_near'))}</button>
        ${isAdminUnlocked() ? `<button class="btn sm danger" id="btn-admin-del">${esc(t('eng_delete'))}</button>` : ''}
      </div>
    `;
    box.querySelector('#btn-build-near').onclick = () => {
      const free = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy]) => ({ x: p.x+dx, y: p.y+dy })).find((c) => !parcelMap.has(`${c.x},${c.y}`));
      openCollab(free || null);
    };
    const delBtn = box.querySelector('#btn-admin-del');
    if (delBtn) delBtn.onclick = () => adminDelete('mundo', p.id, p.title, () => loadWorld(engineCtrl.getActiveId()));
  } else {
    const prompt = buildPromptFor({ x, y });
    box.innerHTML = `
      <span class="badge accent" style="--card-accent:#22c55e">${esc(t('mundo_free_tile', { x, y }))}</span>
      <h3 style="margin:8px 0 4px">${esc(t('mundo_free_h3'))}</h3>
      <p class="muted" style="font-size:0.85rem;margin:0 0 10px">${esc(t('mundo_free_p'))}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn primary sm" style="--btn-accent:#22c55e" id="btn-copy-coord">${esc(t('mundo_copy_coord', { x, y }))}</button>
        <button class="btn sm" id="btn-open-coord">${esc(t('mundo_open_modal'))}</button>
      </div>
    `;
    box.querySelector('#btn-copy-coord').onclick = () => copyText(prompt, t('mundo_copied_coord', { x, y }));
    box.querySelector('#btn-open-coord').onclick = () => openCollab({ x, y });
  }
}

async function loadWorld(preferredEngineId = null) {
  const res = await fetch(`/api/p/mundo/state?lang=${encodeURIComponent(getLang())}`);
  worldState = await res.json();
  parcels = worldState.entries || [];
  parcelMap = new Map(parcels.map((p) => [`${p.x},${p.y}`, p]));
  document.getElementById('parcel-count').textContent = t('mundo_parcels_count', { n: parcels.length });
  engineCtrl.syncList(worldState.engines, worldState.defaultEngineId, preferredEngineId);

  const list = document.getElementById('parcel-list');
  list.innerHTML = parcels.map((p) => `
    <button class="feed-item" data-xy="${p.x},${p.y}" style="text-align:left;cursor:pointer;width:100%;color:inherit">
      <div>
        <strong>${esc(p.title)}</strong>
        <small class="mono">(${p.x}, ${p.y}) · ${esc(t('by_author', { author: p.author }))}</small>
      </div>
      ${agentBadge(p.agent)}
    </button>
  `).join('');
  list.querySelectorAll('[data-xy]').forEach((btn) => {
    btn.onclick = () => {
      const [x, y] = btn.dataset.xy.split(',').map(Number);
      selectParcel(x, y, true);
    };
  });

  if (location.hash) {
    const target = parcels.find((p) => p.id === location.hash.slice(1));
    if (target) {
      selectParcel(target.x, target.y, true);
      return;
    }
  }
  selectParcel(selectedCoord.x, selectedCoord.y, false);
}

document.getElementById('btn-collab-main').onclick = () => openCollab(parcelMap.has(`${selectedCoord.x},${selectedCoord.y}`) ? null : selectedCoord);
document.getElementById('btn-reset-cam').onclick = () => engineCtrl.post({ type: 'mundo:reset-camera' });
document.getElementById('time-tabs').querySelectorAll('button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#time-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    timeMode = b.dataset.time;
    syncEngineState();
  };
});

loadWorld();
