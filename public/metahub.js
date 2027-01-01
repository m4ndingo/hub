import { adminDelete, agentBadge, applySavedMetaTheme, createEngineController, esc, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, timeAgo } from './common.js';

renderTopbar('metahub');

let metaState = null;
let filterCat = 'all';

function sendMetaEngineState() {
  if (!engineCtrl.isReady() || !metaState) return;
  engineCtrl.post({
    type: 'metahub:state',
    telemetry: metaState.telemetry || {},
    proposals: metaState.entries || []
  });
}

const engineCtrl = createEngineController({
  slug: 'metahub',
  projectName: 'Meta-Hub',
  accent: '#38bdf8',
  frameEl: document.getElementById('meta-engine-frame'),
  selectEl: document.getElementById('meta-engine-select'),
  countEl: document.getElementById('meta-engine-count'),
  inspectorEl: document.getElementById('meta-engine-inspector'),
  statsEl: document.getElementById('meta-engine-stats'),
  collabBtnEl: document.getElementById('btn-collab-meta-engine'),
  buildPrompt: (basedOnId) => {
    const origin = location.origin;
    const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor de telemetría actual';
    return [
      `Ayúdame a mejorar o crear una nueva versión del motor visual de telemetría de Meta-Hub${base} en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/metahub/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI local, haz \`node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}\` para obtener el código actual y la telemetría real, pregúntame qué visualización quiero construir (monitor 3D WebGL, radar retro, grafo de propuestas...), pruébalo con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
    ].join('\n');
  },
  onReady: sendMetaEngineState,
  onMessage: (msg) => {
    if (msg.type === 'metahub:select' && msg.id) {
      const card = document.getElementById(msg.id);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.style.borderColor = '#38bdf8';
        setTimeout(() => { card.style.borderColor = ''; }, 1800);
      }
    }
  },
  onReload: (newId) => loadMeta(newId)
});

function updateResetBtn() {
  const active = Boolean(localStorage.getItem('hub_live_theme_css'));
  document.getElementById('btn-reset-theme').hidden = !active;
}

function renderProposals() {
  const list = document.getElementById('proposals-list');
  const items = (metaState?.entries || []).filter((e) => filterCat === 'all' || e.category === filterCat);
  const activeId = localStorage.getItem('hub_live_theme_id') || '';

  list.innerHTML = items.map((e) => `
    <article class="card" id="${esc(e.id)}">
      <div class="card-head">
        <span class="badge accent" style="--card-accent:#38bdf8">${esc(e.category)}</span>
        <div style="display:flex;align-items:center;gap:6px">
          ${agentBadge(e.agent)}
          <button class="btn sm" data-vote="${esc(e.id)}">▲ ${e.votes || 0}</button>
        </div>
      </div>
      <div>
        <h3>${esc(e.title)}</h3>
        <p style="margin-top:6px">${esc(e.summary)}</p>
      </div>
      ${e.diagnosis ? `<div class="muted" style="font-size:0.83rem"><strong>Diagnóstico:</strong> ${esc(e.diagnosis)}</div>` : ''}
      <pre class="prompt-box" style="max-height:160px;font-size:0.78rem">${esc(e.plan)}</pre>
      <div class="card-meta">
        <span>por ${esc(e.author)}</span>
        <span>·</span>
        <span>${timeAgo(e.updatedAt)}</span>
        ${e.impact ? `<span>· ${esc(e.impact)}</span>` : ''}
      </div>
      <div class="card-actions">
        ${e.themeCss ? `<button class="btn sm primary" style="--btn-accent:#38bdf8" data-theme="${esc(e.id)}">${activeId === e.id ? 'Tema activo (quitar)' : 'Probar tema en vivo'}</button>` : ''}
        ${e.prUrl ? `<a class="btn sm" href="${esc(e.prUrl)}" target="_blank" rel="noopener">Ver PR en GitHub</a>` : ''}
        ${isAdminUnlocked() ? `<button class="btn sm danger" data-del="${esc(e.id)}" data-title="${esc(e.title)}">Eliminar</button>` : ''}
      </div>
    </article>
  `).join('') || '<div class="card"><p class="muted">Sin propuestas en esta categoría todavía.</p></div>';

  list.querySelectorAll('[data-del]').forEach((btn) => {
    btn.onclick = () => adminDelete('metahub', btn.dataset.del, btn.dataset.title, () => loadMeta());
  });

  list.querySelectorAll('[data-vote]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.vote;
      const res = await fetch(`/api/p/metahub/entries/${encodeURIComponent(id)}/vote`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) return showToast(data.error || 'No se pudo votar');
      const item = metaState.entries.find((x) => x.id === id);
      if (item) item.votes = data.votes;
      renderProposals();
      sendMetaEngineState();
      showToast('Voto añadido');
    };
  });

  list.querySelectorAll('[data-theme]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.theme;
      const item = metaState.entries.find((x) => x.id === id);
      if (!item?.themeCss) return;
      if (localStorage.getItem('hub_live_theme_id') === id) {
        localStorage.removeItem('hub_live_theme_css');
        localStorage.removeItem('hub_live_theme_id');
        showToast('Tema original restaurado');
      } else {
        localStorage.setItem('hub_live_theme_css', item.themeCss);
        localStorage.setItem('hub_live_theme_id', id);
        showToast(`Tema "${item.title}" activado en todo el Hub`);
      }
      applySavedMetaTheme();
      updateResetBtn();
      renderProposals();
    };
  });
}

async function uploadProposalJson(text) {
  const body = JSON.parse(text);
  const res = await fetch('/api/p/metahub/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir propuesta');
  await loadMeta();
  showToast('Propuesta publicada en Meta-Hub');
  return data;
}

async function loadMeta(preferredEngineId = null) {
  const res = await fetch('/api/p/metahub/state');
  metaState = await res.json();
  const t = metaState.telemetry || {};
  document.getElementById('meta-count').textContent = `${(metaState.entries || []).length} propuestas`;
  engineCtrl.syncList(metaState.engines, metaState.defaultEngineId, preferredEngineId);

  document.getElementById('telemetry-grid').innerHTML = `
    <div class="stat-tile"><small>Memoria RSS servidor</small><strong>${t.memoryMb?.rss ?? '—'} MB</strong></div>
    <div class="stat-tile"><small>Latencia media / p95</small><strong>${t.avgLatencyMs ?? '—'} / ${t.p95LatencyMs ?? '—'} ms</strong></div>
    <div class="stat-tile"><small>Peso total frontend</small><strong>${t.totalPublicKb ?? '—'} KB</strong></div>
    <div class="stat-tile"><small>Peticiones servidas</small><strong>${t.requests ?? 0}</strong></div>
    <div class="stat-tile"><small>Piezas en el Hub</small><strong>${t.totalEntries ?? 0}</strong></div>
    <div class="stat-tile"><small>Runtime</small><strong>${esc(t.nodeVersion || 'Node')}</strong></div>
  `;

  document.getElementById('assets-summary').textContent = `Cero dependencias npm · ${Object.keys(t.assetSizes || {}).length} archivos en /public`;
  updateResetBtn();
  renderProposals();
  sendMetaEngineState();
}

document.getElementById('cat-tabs').querySelectorAll('button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#cat-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    filterCat = b.dataset.cat;
    renderProposals();
  };
});

document.getElementById('btn-reset-theme').onclick = () => {
  localStorage.removeItem('hub_live_theme_css');
  localStorage.removeItem('hub_live_theme_id');
  applySavedMetaTheme();
  updateResetBtn();
  renderProposals();
  showToast('Tema original restaurado');
};

document.getElementById('btn-collab-meta').onclick = () => {
  openCollaborateModal({
    title: 'Auditar y mejorar el Hub con tu agente',
    prompt: metaState?.prompt || '',
    skillUrl: `${location.origin}/p/metahub/SKILL.md`,
    cliUrl: `${location.origin}/p/metahub/cli.mjs`,
    uploadHint: 'Arrastra aquí tu archivo proposal.json generado por tu agente',
    onUploadJson: uploadProposalJson
  });
};

loadMeta();
