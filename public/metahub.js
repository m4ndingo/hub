import { adminDelete, agentBadge, applySavedMetaTheme, createEngineController, esc, getAdminKey, getLang, getThemePreference, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, t, timeAgo } from './common.js';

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

function buildEnginePromptFor(basedOnId) {
  const origin = location.origin;
  const pullCmd = `node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}`;
  if (getLang() === 'es') {
    const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor de telemetría actual';
    return [
      `Ayúdame a mejorar o crear una nueva versión del motor visual de telemetría de Meta-Hub${base} en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/metahub/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI local, haz \`${pullCmd}\` para obtener el código actual y la telemetría real, pregúntame qué visualización quiero construir (monitor 3D WebGL, radar retro, grafo de propuestas...), pruébalo con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
    ].join('\n');
  }
  const base = basedOnId ? ` based on engine "${basedOnId}"` : ' based on the current telemetry engine';
  return [
    `Help me improve or create a new version of the live telemetry visualizer engine for Meta-Hub${base} on Collaborative Hub.`,
    '',
    `First read ${origin}/p/metahub/ENGINE_SKILL.md and follow its instructions step by step.`,
    `Download the local CLI, run \`${pullCmd}\` to pull the current engine and real server telemetry, ask me what visualization I want to build (3D WebGL server monitor, retro radar, proposal graph...), preview with \`engine-preview\`, validate with \`engine-check\`, and show me a summary before publishing.`
  ].join('\n');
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
  buildPrompt: buildEnginePromptFor,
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

function getEffectiveThemeId() {
  const mode = getThemePreference();
  if (mode === 'custom') return localStorage.getItem('hub_live_theme_id') || '';
  if (mode === 'original') return '';
  return metaState?.defaultThemeId || '';
}

function updateResetBtn() {
  const mode = getThemePreference();
  const btn = document.getElementById('btn-reset-theme');
  btn.hidden = mode === 'default';
  btn.textContent = t('meta_theme_reset_pref');
}

function renderProposals() {
  const list = document.getElementById('proposals-list');
  const items = (metaState?.entries || []).filter((e) => filterCat === 'all' || e.category === filterCat);
  const activeId = getEffectiveThemeId();
  const defaultThemeId = metaState?.defaultThemeId || '';
  const adm = isAdminUnlocked();

  list.innerHTML = items.map((e) => {
    const isDefaultTheme = Boolean(e.themeCss && e.id === defaultThemeId);
    const isActiveForMe = Boolean(e.themeCss && e.id === activeId);
    return `
    <article class="card" id="${esc(e.id)}">
      <div class="card-head">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="badge accent" style="--card-accent:#38bdf8">${esc(e.category)}</span>
          ${isDefaultTheme ? `<span class="badge accent" style="--card-accent:#22c55e">${esc(t('meta_theme_default_badge'))}</span>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          ${agentBadge(e.agent)}
          <button class="btn sm" data-vote="${esc(e.id)}">▲ ${e.votes || 0}</button>
        </div>
      </div>
      <div>
        <h3>${esc(e.title)}</h3>
        <p style="margin-top:6px">${esc(e.summary)}</p>
      </div>
      ${e.diagnosis ? `<div class="muted" style="font-size:0.83rem"><strong>${esc(t('meta_diagnosis'))}</strong> ${esc(e.diagnosis)}</div>` : ''}
      <pre class="prompt-box" style="max-height:160px;font-size:0.78rem">${esc(e.plan)}</pre>
      <div class="card-meta">
        <span>${esc(t('by_author', { author: e.author }))}</span>
        <span>·</span>
        <span>${timeAgo(e.updatedAt)}</span>
        ${e.impact ? `<span>· ${esc(e.impact)}</span>` : ''}
      </div>
      <div class="card-actions">
        ${e.themeCss ? `<button class="btn sm primary" style="--btn-accent:#38bdf8" data-theme="${esc(e.id)}">${esc(isActiveForMe ? t('meta_theme_active') : t('meta_theme_try'))}</button>` : ''}
        ${adm && e.themeCss && !isDefaultTheme ? `<button class="btn sm" data-set-default-theme="${esc(e.id)}">${esc(t('meta_theme_set_default'))}</button>` : ''}
        ${adm && isDefaultTheme ? `<button class="btn sm ghost" data-unset-default-theme>${esc(t('meta_theme_unset_default'))}</button>` : ''}
        ${e.prUrl ? `<a class="btn sm" href="${esc(e.prUrl)}" target="_blank" rel="noopener">${esc(t('meta_view_pr'))}</a>` : ''}
        ${adm ? `<button class="btn sm danger" data-del="${esc(e.id)}" data-title="${esc(e.title)}">${esc(t('eng_delete'))}</button>` : ''}
      </div>
    </article>
  `;
  }).join('') || `<div class="card"><p class="muted">${esc(t('meta_empty'))}</p></div>`;

  list.querySelectorAll('[data-del]').forEach((btn) => {
    btn.onclick = () => adminDelete('metahub', btn.dataset.del, btn.dataset.title, () => loadMeta());
  });

  list.querySelectorAll('[data-set-default-theme]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.setDefaultTheme;
      const item = metaState.entries.find((x) => x.id === id);
      const res = await fetch(`/api/p/metahub/entries/${encodeURIComponent(id)}/default-theme`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAdminKey()}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || t('meta_theme_default_err'));
      showToast(t('meta_theme_set_default_ok', { title: item?.title || id }));
      await loadMeta();
      applySavedMetaTheme();
    };
  });

  list.querySelectorAll('[data-unset-default-theme]').forEach((btn) => {
    btn.onclick = async () => {
      const res = await fetch('/api/p/metahub/default-theme', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getAdminKey()}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || t('meta_theme_default_err'));
      showToast(t('meta_theme_unset_default_ok'));
      await loadMeta();
      applySavedMetaTheme();
    };
  });

  list.querySelectorAll('[data-vote]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.vote;
      const res = await fetch(`/api/p/metahub/entries/${encodeURIComponent(id)}/vote`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) return showToast(data.error || t('eng_vote_err'));
      const item = metaState.entries.find((x) => x.id === id);
      if (item) item.votes = data.votes;
      renderProposals();
      sendMetaEngineState();
      showToast(t('meta_vote_added'));
    };
  });

  list.querySelectorAll('[data-theme]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.theme;
      const item = metaState.entries.find((x) => x.id === id);
      if (!item?.themeCss) return;
      if (getEffectiveThemeId() === id) {
        // User explicitly opts into the built-in original theme (respected even if a global default is set)
        localStorage.setItem('hub_live_theme_mode', 'original');
        localStorage.removeItem('hub_live_theme_css');
        localStorage.removeItem('hub_live_theme_id');
        showToast(t('meta_theme_restored'));
      } else {
        localStorage.setItem('hub_live_theme_mode', 'custom');
        localStorage.setItem('hub_live_theme_css', item.themeCss);
        localStorage.setItem('hub_live_theme_id', id);
        showToast(t('meta_theme_applied', { title: item.title }));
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
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Upload failed');
  await loadMeta();
  showToast(t('meta_published'));
  return data;
}

function renderTelemetry() {
  const tel = metaState?.telemetry || {};
  document.getElementById('telemetry-grid').innerHTML = `
    <div class="stat-tile"><small>${esc(t('meta_stat_rss'))}</small><strong>${tel.memoryMb?.rss ?? '—'} MB</strong></div>
    <div class="stat-tile"><small>${esc(t('meta_stat_lat'))}</small><strong>${tel.avgLatencyMs ?? '—'} / ${tel.p95LatencyMs ?? '—'} ms</strong></div>
    <div class="stat-tile"><small>${esc(t('meta_stat_pub'))}</small><strong>${tel.totalPublicKb ?? '—'} KB</strong></div>
    <div class="stat-tile"><small>${esc(t('meta_stat_req'))}</small><strong>${tel.requests ?? 0}</strong></div>
    <div class="stat-tile"><small>${esc(t('meta_stat_entries'))}</small><strong>${tel.totalEntries ?? 0}</strong></div>
    <div class="stat-tile"><small>${esc(t('meta_stat_runtime'))}</small><strong>${esc(tel.nodeVersion || 'Node')}</strong></div>
  `;
  document.getElementById('assets-summary').textContent = t('meta_assets_summary', { n: Object.keys(tel.assetSizes || {}).length });
}

// Keep the "live" figures live, without downloading every proposal and only while someone is looking.
const TELEMETRY_MS = 15_000;
let telemetryAt = 0;
let telemetryBusy = false;
async function refreshTelemetry() {
  if (document.hidden || telemetryBusy || !metaState || Date.now() - telemetryAt < TELEMETRY_MS / 2) return;
  telemetryBusy = true;
  try {
    const res = await fetch('/api/p/metahub/telemetry');
    const data = await res.json();
    if (res.ok && data.telemetry) {
      metaState.telemetry = data.telemetry;
      renderTelemetry();
      sendMetaEngineState();
    }
  } catch {
    // Offline or restarting: keep the last figures and try again on the next tick.
  } finally {
    telemetryAt = Date.now();
    telemetryBusy = false;
  }
}
setInterval(refreshTelemetry, TELEMETRY_MS);
document.addEventListener('visibilitychange', refreshTelemetry);

async function loadMeta(preferredEngineId = null) {
  const res = await fetch(`/api/p/metahub/state?lang=${encodeURIComponent(getLang())}`);
  metaState = await res.json();
  telemetryAt = Date.now();
  document.getElementById('meta-count').textContent = t('meta_count', { n: (metaState.entries || []).length });
  engineCtrl.syncList(metaState.engines, metaState.defaultEngineId, preferredEngineId);
  renderTelemetry();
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
  localStorage.removeItem('hub_live_theme_mode');
  localStorage.removeItem('hub_live_theme_css');
  localStorage.removeItem('hub_live_theme_id');
  applySavedMetaTheme();
  updateResetBtn();
  renderProposals();
  showToast(t('meta_theme_pref_cleared'));
};

document.getElementById('btn-collab-meta').onclick = () => {
  openCollaborateModal({
    title: t('meta_modal_title'),
    prompt: metaState?.prompt || '',
    skillUrl: `${location.origin}/p/metahub/SKILL.md`,
    cliUrl: `${location.origin}/p/metahub/cli.mjs`,
    uploadHint: t('meta_drop_hint'),
    onUploadJson: uploadProposalJson
  });
};

loadMeta();
