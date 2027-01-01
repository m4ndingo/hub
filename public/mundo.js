import { adminDelete, agentBadge, copyText, esc, getAdminKey, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, timeAgo } from './common.js';

renderTopbar('mundo');

const frame = document.getElementById('world-engine-frame');
const engineSelect = document.getElementById('engine-select');
const hoverBadge = document.getElementById('hover-coord');
const statsBadge = document.getElementById('engine-stats');

let worldState = null;
let parcels = [];
let parcelMap = new Map();
let engines = [];
let defaultEngineId = '';
let activeEngineId = '';
let engineReady = false;
let selectedCoord = { x: 0, y: 0 };
let timeMode = 'day';

function postToEngine(msg) {
  if (!frame.contentWindow) return;
  frame.contentWindow.postMessage(msg, '*');
}

function syncEngineState() {
  if (!engineReady) return;
  postToEngine({
    type: 'mundo:state',
    parcels,
    selectedCoord,
    timeMode
  });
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
    frame.src = `/p/mundo/engine-frame/${encodeURIComponent(nextId)}`;
  }
  renderEngineInspector();
}

window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || !e.data || typeof e.data !== 'object') return;
  const msg = e.data;
  if (msg.type === 'mundo:ready') {
    engineReady = true;
    syncEngineState();
    postToEngine({ type: 'mundo:focus', x: selectedCoord.x, y: selectedCoord.y });
  } else if (msg.type === 'mundo:hover') {
    if (Number.isInteger(msg.x) && Number.isInteger(msg.y)) {
      hoverBadge.textContent = `Parcela: (${msg.x}, ${msg.y})`;
    }
  } else if (msg.type === 'mundo:select') {
    if (Number.isInteger(msg.x) && Number.isInteger(msg.y)) {
      selectParcel(msg.x, msg.y, false);
    }
  } else if (msg.type === 'mundo:stats') {
    if (Number.isFinite(msg.fps)) {
      const dc = Number.isFinite(msg.drawCalls) ? ` · ${msg.drawCalls} draws` : '';
      statsBadge.textContent = `${Math.round(msg.fps)} FPS${dc}`;
      statsBadge.hidden = false;
    }
  }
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

function buildEnginePromptFor(basedOnId = null) {
  const origin = location.origin;
  const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
  return [
    `Ayúdame a mejorar o crear una nueva versión del motor 3D de Archipiélago 3D${base} en el Hub Colaborativo.`,
    '',
    `Lee primero ${origin}/p/mundo/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
    `Descarga el CLI local, haz \`node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}\` para obtener el código del motor actual y el mapa real de parcelas, pregúntame qué mejora visual o técnica quiero implementar (sombras, agua, PBR, postproceso, estilo artístico, cámara...), pruébalo localmente con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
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

async function uploadEngineFile(text, fileName = '') {
  let body;
  if (fileName.toLowerCase().endsWith('.html') || text.trim().startsWith('<')) {
    const title = prompt('Título para tu motor 3D:', fileName.replace(/\.html$/i, '') || 'Motor 3D Personalizado');
    if (!title) throw new Error('Publicación cancelada');
    const author = prompt('Tu alias de autor:', 'Anónimo') || 'Anónimo';
    body = {
      title,
      author,
      agent: 'Subida directa',
      summary: 'Motor 3D subido directamente desde el navegador.',
      basedOn: activeEngineId,
      features: ['webgl2'],
      html: text
    };
  } else {
    body = JSON.parse(text);
  }
  const res = await fetch('/api/p/mundo/engines', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir motor');
  await loadWorld(data.id);
  showToast(`Motor "${data.entry?.title || data.id}" publicado y activado`);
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

function openEngineCollab(basedOnId = null) {
  const refId = basedOnId || activeEngineId || defaultEngineId;
  openCollaborateModal({
    title: 'Mejorar el motor 3D de Archipiélago',
    subtitle: 'Copia este prompt en tu agente para descargar el motor actual, mejorar sus shaders/gráficos y publicarlo en vivo.',
    prompt: buildEnginePromptFor(refId),
    skillUrl: `${location.origin}/p/mundo/ENGINE_SKILL.md`,
    cliUrl: `${location.origin}/p/mundo/cli.mjs`,
    uploadHint: 'Arrastra aquí tu engine.json (con "html") o directamente tu engine.html',
    onUploadJson: uploadEngineFile
  });
}

function renderEngineInspector() {
  const box = document.getElementById('engine-inspector');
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
        <span class="badge ${eng.isDefault ? 'accent' : ''}" style="--card-accent:#38bdf8">
          ${eng.isDefault ? '★ Motor por defecto' : 'Motor comunitario'}
        </span>
        <h3 style="margin:6px 0 2px;font-size:1rem">${esc(eng.title)}</h3>
      </div>
      ${agentBadge(eng.agent)}
    </div>
    <p class="muted" style="font-size:0.83rem;margin:4px 0 8px">${esc(eng.summary || 'Motor 3D en sandbox.')}</p>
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
      <button class="btn sm" id="btn-eng-vote">▲ ${eng.votes || 0}</button>
      <button class="btn sm" id="btn-eng-fork">Derivar este motor</button>
      ${isAdminUnlocked() && !eng.isDefault ? `<button class="btn sm primary" style="--btn-accent:#38bdf8" id="btn-eng-default">Fijar por defecto</button>` : ''}
      ${canDelete ? `<button class="btn sm danger" id="btn-eng-del">Eliminar</button>` : ''}
    </div>
  `;

  box.querySelector('#btn-eng-vote').onclick = async () => {
    const res = await fetch(`/api/p/mundo/engines/${encodeURIComponent(eng.id)}/vote`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return showToast(data.error || 'No se pudo votar');
    eng.votes = data.votes;
    renderEngineSelect();
    renderEngineInspector();
    showToast('Voto añadido al motor');
  };

  box.querySelector('#btn-eng-fork').onclick = () => openEngineCollab(eng.id);

  const defBtn = box.querySelector('#btn-eng-default');
  if (defBtn) {
    defBtn.onclick = async () => {
      const res = await fetch(`/api/p/mundo/engines/${encodeURIComponent(eng.id)}/default`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAdminKey()}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'No se pudo fijar por defecto');
      showToast(`"${eng.title}" fijado como motor por defecto`);
      await loadWorld(eng.id);
    };
  }

  const delBtn = box.querySelector('#btn-eng-del');
  if (delBtn) {
    delBtn.onclick = async () => {
      if (!confirm(`¿Eliminar el motor "${eng.title}"? Esta acción no se puede deshacer.`)) return;
      const res = await fetch(`/api/p/mundo/engines/${encodeURIComponent(eng.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getAdminKey()}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'No se pudo eliminar el motor');
      showToast(`Motor eliminado: ${eng.title}`);
      await loadWorld(data.defaultEngineId);
    };
  }
}

function renderEngineSelect() {
  engineSelect.innerHTML = engines.map((e) => {
    const star = e.isDefault ? '★ ' : '';
    return `<option value="${esc(e.id)}">${star}${esc(e.title)} (▲ ${e.votes || 0})</option>`;
  }).join('');
  if (activeEngineId) engineSelect.value = activeEngineId;
}

function selectParcel(x, y, fly = false) {
  selectedCoord = { x, y };
  syncEngineState();
  if (fly) postToEngine({ type: 'mundo:focus', x, y });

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
    if (delBtn) delBtn.onclick = () => adminDelete('mundo', p.id, p.title, () => loadWorld(activeEngineId));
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
  engines = worldState.engines || [];
  defaultEngineId = worldState.defaultEngineId || engines[0]?.id || '';

  document.getElementById('parcel-count').textContent = `${parcels.length} parcelas`;
  document.getElementById('engine-count').textContent = `${engines.length} ${engines.length === 1 ? 'motor' : 'motores'}`;

  renderEngineSelect();
  const urlEngine = new URLSearchParams(location.search).get('engine');
  const desiredEngine = preferredEngineId || activeEngineId || urlEngine || defaultEngineId;
  mountEngine(desiredEngine, Boolean(preferredEngineId));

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

engineSelect.onchange = () => mountEngine(engineSelect.value, true);
document.getElementById('btn-collab-main').onclick = () => openCollab(parcelMap.has(`${selectedCoord.x},${selectedCoord.y}`) ? null : selectedCoord);
document.getElementById('btn-collab-engine').onclick = () => openEngineCollab(activeEngineId);
document.getElementById('btn-reset-cam').onclick = () => postToEngine({ type: 'mundo:reset-camera' });
document.getElementById('time-tabs').querySelectorAll('button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#time-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    timeMode = b.dataset.time;
    syncEngineState();
  };
});

loadWorld();
