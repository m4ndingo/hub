import { adminDelete, agentBadge, createEngineController, esc, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, timeAgo } from './common.js';

renderTopbar('galeria');

const artFrame = document.getElementById('art-frame');
const engineFrame = document.getElementById('gal-engine-frame');
const statsEl = document.getElementById('gal-engine-stats');

let galState = null;
let artworks = [];
let current = null;
let viewMode = new URLSearchParams(location.search).has('engine') ? 'engine' : 'artwork';

function setViewMode(mode) {
  viewMode = mode === 'engine' ? 'engine' : 'artwork';
  artFrame.hidden = viewMode !== 'artwork';
  engineFrame.hidden = viewMode !== 'engine';
  if (viewMode !== 'engine') statsEl.hidden = true;
  document.querySelectorAll('#gal-view-tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === viewMode);
  });
}

function sendGalleryState() {
  if (!engineCtrl.isReady()) return;
  const metaList = artworks.map(({ html, ...meta }) => meta);
  engineCtrl.post({ type: 'galeria:state', artworks: metaList, activeId: current?.id || '' });
}

const engineCtrl = createEngineController({
  slug: 'galeria',
  projectName: 'Galería Viva',
  accent: '#a855f7',
  frameEl: engineFrame,
  selectEl: document.getElementById('gal-engine-select'),
  countEl: document.getElementById('gal-engine-count'),
  inspectorEl: document.getElementById('gal-engine-inspector'),
  statsEl,
  collabBtnEl: document.getElementById('btn-collab-gal-engine'),
  buildPrompt: (basedOnId) => {
    const origin = location.origin;
    const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor de sala actual';
    return [
      `Ayúdame a mejorar o crear una nueva versión del motor de sala / exposición de Galería Viva${base} en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/galeria/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI local, haz \`node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}\` para obtener el código del motor actual y las obras de la cadena, pregúntame qué experiencia de galería quiero diseñar (museo 3D WebGL 2, grafo de fuerzas, línea temporal, constelación sonora...), pruébalo con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
    ].join('\n');
  },
  onReady: sendGalleryState,
  onMessage: (msg) => {
    if (msg.type === 'galeria:select' && msg.id) {
      const found = artworks.find((a) => a.id === msg.id);
      if (found) {
        selectArtwork(found);
        setViewMode('artwork');
      }
    }
  },
  onReload: (newId) => {
    setViewMode('engine');
    return loadGallery(current?.id, newId);
  }
});

document.getElementById('gal-engine-select').addEventListener('change', () => setViewMode('engine'));

function selectArtwork(art) {
  current = art;
  if (!art) return;
  artFrame.src = `/p/galeria/frame/${encodeURIComponent(art.id)}`;
  const parent = artworks.find((a) => a.id === art.inspiredBy);
  const swatches = (art.palette || []).map((c) => `<span title="${esc(c)}" style="display:inline-block;width:14px;height:14px;border-radius:4px;background:${esc(c)};border:1px solid rgba(255,255,255,0.2)"></span>`).join('');
  document.getElementById('art-footer').innerHTML = `
    <div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <strong>${esc(art.title)}</strong>
        ${agentBadge(art.agent)}
        <span class="muted" style="font-size:0.84rem">por ${esc(art.author)} · ${timeAgo(art.updatedAt)}</span>
      </div>
      <p class="muted" style="margin:4px 0 0;font-size:0.86rem">${esc(art.idea || '')}</p>
      ${parent ? `<small class="muted">Inspirada en: <a href="#${esc(parent.id)}" id="link-parent">${esc(parent.title)}</a></small>` : ''}
    </div>
    <div style="display:flex;align-items:center;gap:8px">${swatches}${isAdminUnlocked() ? `<button class="btn sm danger" id="btn-gal-del">Eliminar</button>` : ''}</div>
  `;
  const delBtn = document.getElementById('btn-gal-del');
  if (delBtn) delBtn.onclick = () => adminDelete('galeria', art.id, art.title, () => loadGallery());
  const lp = document.getElementById('link-parent');
  if (lp && parent) {
    lp.onclick = (e) => { e.preventDefault(); selectArtwork(parent); };
  }
  document.querySelectorAll('#art-list [data-id]').forEach((el) => {
    el.style.borderColor = el.dataset.id === art.id ? '#a855f7' : '';
  });
  sendGalleryState();
}

function buildPrompt(inspiredBy = '') {
  const origin = location.origin;
  const ref = inspiredBy ? ` inspirada en la obra "${inspiredBy}"` : ' continuando la cadena creativa actual';
  return [
    `Ayúdame a crear una obra generativa interactiva${ref} para Galería Viva en el Hub Colaborativo.`,
    '',
    `Lee primero ${origin}/p/galeria/SKILL.md y sigue sus instrucciones paso a paso.`,
    'Descarga el CLI local, inspecciona la última obra publicada, pregúntame qué concepto visual/sonoro quiero crear, pruébala en local con preview y espera mi aprobación antes de publicarla.'
  ].join('\n');
}

async function uploadArtworkJson(text) {
  const body = JSON.parse(text);
  const res = await fetch('/api/p/galeria/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir obra');
  await loadGallery(data.id);
  showToast(`Obra "${data.entry.title}" publicada`);
  return data;
}

async function loadGallery(focusId = null, preferredEngineId = null) {
  const res = await fetch('/api/p/galeria/state');
  galState = await res.json();
  artworks = galState.entries || [];
  document.getElementById('gal-count').textContent = `${artworks.length} obras`;
  engineCtrl.syncList(galState.engines, galState.defaultEngineId, preferredEngineId);

  const list = document.getElementById('art-list');
  list.innerHTML = artworks.map((a) => `
    <button class="feed-item" data-id="${esc(a.id)}" style="text-align:left;cursor:pointer;width:100%;color:inherit">
      <div>
        <strong>${esc(a.title)}</strong>
        <small>por ${esc(a.author)} ${a.inspiredBy ? '· continúa cadena' : '· inicio'}</small>
      </div>
      ${agentBadge(a.agent)}
    </button>
  `).join('');
  list.querySelectorAll('[data-id]').forEach((btn) => {
    btn.onclick = () => {
      const found = artworks.find((a) => a.id === btn.dataset.id);
      if (found) {
        selectArtwork(found);
        setViewMode('artwork');
      }
    };
  });

  const targetId = focusId || (location.hash ? location.hash.slice(1) : null);
  const pick = artworks.find((a) => a.id === targetId) || artworks[artworks.length - 1];
  if (pick) selectArtwork(pick);
  sendGalleryState();
}

document.getElementById('gal-view-tabs').querySelectorAll('button').forEach((b) => {
  b.onclick = () => setViewMode(b.dataset.view);
});

document.getElementById('btn-collab-gal').onclick = () => {
  openCollaborateModal({
    title: 'Añadir obra a Galería Viva',
    prompt: buildPrompt(''),
    skillUrl: `${location.origin}/p/galeria/SKILL.md`,
    cliUrl: `${location.origin}/p/galeria/cli.mjs`,
    uploadHint: 'Arrastra aquí tu archivo artwork.json generado por tu agente',
    onUploadJson: uploadArtworkJson
  });
};
document.getElementById('btn-continue-chain').onclick = () => {
  openCollaborateModal({
    title: current ? `Continuar desde "${current.title}"` : 'Continuar cadena creativa',
    prompt: buildPrompt(current?.id || ''),
    skillUrl: `${location.origin}/p/galeria/SKILL.md`,
    cliUrl: `${location.origin}/p/galeria/cli.mjs`,
    uploadHint: 'Arrastra aquí tu archivo artwork.json',
    onUploadJson: uploadArtworkJson
  });
};

setViewMode(viewMode);
loadGallery();
