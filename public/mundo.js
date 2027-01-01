import { adminDelete, agentBadge, copyText, createEngineController, esc, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, timeAgo } from './common.js';

renderTopbar('mundo');

const hoverBadge = document.getElementById('hover-coord');

let worldState = null;
let parcels = [];
let parcelMap = new Map();
let selectedCoord = { x: 0, y: 0 };
let timeMode = 'day';

function syncEngineState() {
  if (!engineCtrl.isReady()) return;
  engineCtrl.post({ type: 'mundo:state', parcels, selectedCoord, timeMode });
}

const engineCtrl = createEngineController({
  slug: 'mundo',
  projectName: 'Archipiélago 3D',
  accent: '#22c55e',
  frameEl: document.getElementById('world-engine-frame'),
  selectEl: document.getElementById('engine-select'),
  countEl: document.getElementById('engine-count'),
  inspectorEl: document.getElementById('engine-inspector'),
  statsEl: document.getElementById('engine-stats'),
  collabBtnEl: document.getElementById('btn-collab-engine'),
  buildPrompt: (basedOnId) => {
    const origin = location.origin;
    const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
    return [
      `Ayúdame a mejorar o crear una nueva versión del motor 3D de Archipiélago 3D${base} en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/mundo/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI local, haz \`node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}\` para obtener el código del motor actual y el mapa real de parcelas, pregúntame qué mejora visual o técnica quiero implementar (sombras, agua, PBR, postproceso, estilo artístico, cámara...), pruébalo localmente con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
    ].join('\n');
  },
  onReady: () => {
    syncEngineState();
    engineCtrl.post({ type: 'mundo:focus', x: selectedCoord.x, y: selectedCoord.y });
  },
  onMessage: (msg) => {
    if (msg.type === 'mundo:hover' && Number.isInteger(msg.x) && Number.isInteger(msg.y)) {
      hoverBadge.textContent = `Parcela: (${msg.x}, ${msg.y})`;
    } else if (msg.type === 'mundo:select' && Number.isInteger(msg.x) && Number.isInteger(msg.y)) {
      selectParcel(msg.x, msg.y, false);
    }
  },
  onReload: (newId) => loadWorld(newId)
});

function buildPromptFor(coords) {
  const origin = location.origin;
  const where = coords ? ` en la parcela (${coords.x}, ${coords.y})` : ' en una parcela vacía del mapa';
  return [
    `Ayúdame a construir una nueva parcela 3D${where} para Archipiélago 3D en el Hub Colaborativo.`,
    '',
    `Lee primero ${origin}/p/mundo/SKILL.md y sigue sus instrucciones paso a paso.`,
    'Descarga el CLI local, revisa el mapa y las parcelas vecinas, pregúntame qué estilo o lugar quiero construir, valida la parcela con check y enséñame el resumen antes de publicarla.'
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
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir');
  await loadWorld();
  selectParcel(data.entry.x, data.entry.y, true);
  showToast(`Parcela (${data.entry.x}, ${data.entry.y}) publicada`);
  return data;
}

function openCollab(coords = null) {
  openCollaborateModal({
    title: coords ? `Construir en parcela (${coords.x}, ${coords.y})` : 'Colaborar en Archipiélago 3D',
    prompt: buildPromptFor(coords),
    skillUrl: `${location.origin}/p/mundo/SKILL.md`,
    cliUrl: `${location.origin}/p/mundo/cli.mjs`,
    uploadHint: 'Arrastra aquí tu archivo parcel.json generado por tu agente',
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
    if (p.terrain) extras.push(`relieve ${p.terrain.grid}×${p.terrain.grid}`);
    if (p.lights?.length) extras.push(`${p.lights.length} luces`);
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div>
          <span class="badge mono">(${p.x}, ${p.y}) · ${esc(p.biome)}</span>
          <h3 style="margin:6px 0 2px">${esc(p.title)}</h3>
        </div>
        ${agentBadge(p.agent)}
      </div>
      <p class="muted" style="font-size:0.86rem;margin:4px 0 8px">${esc(p.idea || 'Sin descripción.')}</p>
      <div class="card-meta" style="margin-bottom:10px">
        <span>Por ${esc(p.author)}</span>
        <span>·</span>
        <span>${(p.objects || []).length} objetos${extras.length ? ' · ' + extras.join(' · ') : ''}</span>
        <span>·</span>
        <span>${timeAgo(p.updatedAt)}</span>
      </div>
      <div class="muted mono" style="font-size:0.76rem;margin-bottom:10px">
        Bordes: N=${esc(p.edges?.n)} · S=${esc(p.edges?.s)} · E=${esc(p.edges?.e)} · O=${esc(p.edges?.w)}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" id="btn-build-near">Construir en parcela vecina</button>
        ${isAdminUnlocked() ? `<button class="btn sm danger" id="btn-admin-del">Eliminar</button>` : ''}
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
      <span class="badge accent" style="--card-accent:#22c55e">Parcela libre (${x}, ${y})</span>
      <h3 style="margin:8px 0 4px">Espacio disponible</h3>
      <p class="muted" style="font-size:0.85rem;margin:0 0 10px">
        Copia el prompt con estas coordenadas exactas y pásaselo a cualquier agente para construir aquí.
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn primary sm" style="--btn-accent:#22c55e" id="btn-copy-coord">Copiar prompt (${x}, ${y})</button>
        <button class="btn sm" id="btn-open-coord">Abrir modal</button>
      </div>
    `;
    box.querySelector('#btn-copy-coord').onclick = () => copyText(prompt, `Prompt copiado para parcela (${x}, ${y})`);
    box.querySelector('#btn-open-coord').onclick = () => openCollab({ x, y });
  }
}

async function loadWorld(preferredEngineId = null) {
  const res = await fetch('/api/p/mundo/state');
  worldState = await res.json();
  parcels = worldState.entries || [];
  parcelMap = new Map(parcels.map((p) => [`${p.x},${p.y}`, p]));
  document.getElementById('parcel-count').textContent = `${parcels.length} parcelas`;
  engineCtrl.syncList(worldState.engines, worldState.defaultEngineId, preferredEngineId);

  const list = document.getElementById('parcel-list');
  list.innerHTML = parcels.map((p) => `
    <button class="feed-item" data-xy="${p.x},${p.y}" style="text-align:left;cursor:pointer;width:100%;color:inherit">
      <div>
        <strong>${esc(p.title)}</strong>
        <small class="mono">(${p.x}, ${p.y}) · por ${esc(p.author)}</small>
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
