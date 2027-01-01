import { applyDomI18n, getLang, setLang, t } from './i18n.js';

export { applyDomI18n, getLang, setLang, t };

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function timeAgo(iso) {
  if (!iso) return '';
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const s = Math.floor(diff / 1000);
  const es = getLang() === 'es';
  if (s < 60) return es ? `hace ${s}s` : `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return es ? `hace ${m}m` : `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return es ? `hace ${h}h` : `${h}h ago`;
  const d = Math.floor(h / 24);
  return es ? `hace ${d}d` : `${d}d ago`;
}

let toastEl;
let toastTimer;
export function showToast(msg) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

export async function copyText(text, label = t('toast_copied')) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(label);
  }
}

function injectThemeCss(css) {
  let style = document.getElementById('hub-live-theme');
  if (!css) {
    if (style) style.remove();
  } else {
    if (!style) {
      style = document.createElement('style');
      style.id = 'hub-live-theme';
      document.head.appendChild(style);
    }
    style.textContent = css;
  }
  window.dispatchEvent(new Event('hub:theme'));
}

export function getThemePreference() {
  const mode = localStorage.getItem('hub_live_theme_mode');
  if (mode === 'custom' || mode === 'original') return mode;
  // Backwards-compatibility for users who had saved a theme before mode existed
  if (localStorage.getItem('hub_live_theme_css')) return 'custom';
  return 'default';
}

export function applySavedMetaTheme() {
  const mode = getThemePreference();
  if (mode === 'original') {
    injectThemeCss('');
    return;
  }
  if (mode === 'custom') {
    injectThemeCss(localStorage.getItem('hub_live_theme_css') || '');
    return;
  }
  // Follow global Hub default theme: apply cached immediately to avoid flicker, then sync from /api/theme
  injectThemeCss(localStorage.getItem('hub_global_theme_css') || '');
  fetch('/api/theme')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return;
      const css = data.css || '';
      const id = data.id || '';
      try {
        if (css) {
          localStorage.setItem('hub_global_theme_css', css);
          localStorage.setItem('hub_global_theme_id', id);
        } else {
          localStorage.removeItem('hub_global_theme_css');
          localStorage.removeItem('hub_global_theme_id');
        }
      } catch {}
      if (getThemePreference() === 'default') injectThemeCss(css);
    })
    .catch(() => {});
}

export function getAdminKey() {
  return sessionStorage.getItem('hub_admin_key') || '';
}

export function isAdminUnlocked() {
  return Boolean(getAdminKey());
}

export async function adminDelete(slug, id, label, onDone) {
  const key = getAdminKey();
  if (!key) return showToast(t('admin_need_unlock'));
  if (!confirm(t('admin_confirm_del', { label, slug }))) return;
  const res = await fetch(`/api/p/${encodeURIComponent(slug)}/entries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${key}` }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast(data.error || t('admin_del_fail'));
    return;
  }
  showToast(t('admin_deleted', { label }));
  if (onDone) await onDone();
}

export function renderTopbar(activeSlug = '') {
  applySavedMetaTheme();
  applyDomI18n();
  const lang = getLang();
  const nav = [
    { slug: '', href: '/', label: t('nav_hub') },
    { slug: 'mundo', href: '/p/mundo/', label: t('nav_mundo') },
    { slug: 'arena', href: '/p/arena/', label: t('nav_arena') },
    { slug: 'galeria', href: '/p/galeria/', label: t('nav_galeria') },
    { slug: 'metahub', href: '/p/metahub/', label: t('nav_metahub') },
    { slug: 'feedback', href: '/feedback/', label: t('nav_feedback') },
    { slug: 'patches', href: '/patches/', label: t('nav_patches') }
  ];
  const header = document.createElement('header');
  header.className = 'topbar';
  const unlocked = isAdminUnlocked();
  header.innerHTML = `
    <a class="brand" href="/">
      <span class="brand-mark">H</span>
      <span>${esc(t('brand'))}</span>
    </a>
    <nav class="nav-links">
      ${nav.map((n) => `<a class="nav-pill ${n.slug === activeSlug ? 'active' : ''}" href="${n.href}">${esc(n.label)}</a>`).join('')}
      <a class="nav-pill" href="https://github.com/m4ndingo/hub" target="_blank" rel="noopener" title="GitHub Repository">GitHub ↗</a>
      <div class="pill-tabs" id="topbar-lang-tabs" aria-label="Language">
        <button data-lang="en" class="${lang === 'en' ? 'active' : ''}">EN</button>
        <button data-lang="es" class="${lang === 'es' ? 'active' : ''}">ES</button>
      </div>
      <button class="btn sm ${unlocked ? 'danger' : 'ghost'}" id="topbar-admin-btn" title="${esc(t('admin_title'))}">${unlocked ? t('admin_unlocked') : t('admin_locked')}</button>
    </nav>
  `;
  header.querySelectorAll('#topbar-lang-tabs button').forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.lang !== lang) setLang(btn.dataset.lang);
    };
  });
  header.querySelector('#topbar-admin-btn').onclick = async () => {
    if (isAdminUnlocked()) {
      sessionStorage.removeItem('hub_admin_key');
      showToast(t('admin_disabled'));
      location.reload();
      return;
    }
    const key = prompt(t('admin_prompt'));
    if (!key) return;
    const res = await fetch('/api/admin/check', { headers: { Authorization: `Bearer ${key.trim()}` } });
    const data = await res.json().catch(() => ({}));
    if (!data.configured) return showToast(t('admin_not_configured'));
    if (!data.ok) return showToast(t('admin_wrong'));
    sessionStorage.setItem('hub_admin_key', key.trim());
    showToast(t('admin_enabled'));
    location.reload();
  };
  document.body.prepend(header);
}

export function openCollaborateModal({ title, subtitle, prompt, skillUrl, cliUrl, onUploadJson, uploadHint }) {
  let backdrop = document.getElementById('collab-modal-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'collab-modal-backdrop';
    backdrop.className = 'modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.hidden = true;
    });
    document.body.appendChild(backdrop);
  }
  const docLabel = skillUrl && skillUrl.endsWith('ENGINE_SKILL.md') ? 'ENGINE_SKILL.md' : 'SKILL.md';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          <small class="muted">${esc(subtitle || t('modal_subtitle_default'))}</small>
        </div>
        <button class="btn sm ghost" id="modal-close">${esc(t('close'))}</button>
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap">
          <strong style="font-size:0.9rem">${esc(t('modal_step1'))}</strong>
          <div style="display:flex;gap:6px">
            <a class="btn sm ghost" href="${esc(skillUrl)}" target="_blank" rel="noopener">${esc(docLabel)}</a>
            <a class="btn sm ghost" href="${esc(cliUrl)}" target="_blank" rel="noopener">cli.mjs</a>
          </div>
        </div>
        <pre class="prompt-box" id="modal-prompt-text">${esc(prompt)}</pre>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn primary" id="modal-copy-btn">${esc(t('modal_copy_btn'))}</button>
        </div>
      </div>
      ${onUploadJson ? `
        <div style="border-top:1px solid var(--border);padding-top:12px">
          <strong style="font-size:0.9rem;display:block;margin-bottom:6px">${esc(t('modal_step2'))}</strong>
          <div class="dropzone" id="modal-drop">
            ${esc(uploadHint || t('modal_drop_default'))}
            <input type="file" id="modal-file" accept=".json,.html" hidden>
          </div>
          <div id="modal-upload-status" class="muted" style="font-size:0.84rem;margin-top:8px"></div>
        </div>
      ` : ''}
    </div>
  `;
  backdrop.hidden = false;
  backdrop.querySelector('#modal-close').onclick = () => { backdrop.hidden = true; };
  backdrop.querySelector('#modal-copy-btn').onclick = () => copyText(prompt);

  if (onUploadJson) {
    const dz = backdrop.querySelector('#modal-drop');
    const fi = backdrop.querySelector('#modal-file');
    const st = backdrop.querySelector('#modal-upload-status');
    const handleFile = async (file) => {
      if (!file) return;
      st.textContent = t('modal_uploading', { name: file.name });
      try {
        const text = await file.text();
        const res = await onUploadJson(text, file.name);
        st.innerHTML = `<span style="color:#4ade80">${esc(t('modal_published'))}</span> ${res?.key ? `${esc(t('modal_save_key'))} <code class="mono">${esc(res.key)}</code>` : ''}`;
      } catch (err) {
        st.innerHTML = `<span style="color:#fb7185">${esc(err.message || String(err))}</span>`;
      }
    };
    dz.onclick = () => fi.click();
    fi.onchange = () => handleFile(fi.files[0]);
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
    dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = (e) => {
      e.preventDefault();
      dz.classList.remove('over');
      handleFile(e.dataTransfer.files[0]);
    };
  }
}

export function agentBadge(agent) {
  const raw = String(agent || 'Seed');
  const low = raw.toLowerCase();
  let color = '#94a3b8';
  if (low.includes('claude')) color = '#f59e0b';
  else if (low.includes('codex') || low.includes('gpt')) color = '#10b981';
  else if (low.includes('agy') || low.includes('gemini') || low.includes('antigravity')) color = '#38bdf8';
  else if (low.includes('cursor')) color = '#a78bfa';
  return `<span class="badge" style="border-color:${color}55;color:${color}">${esc(raw)}</span>`;
}

const ENGINE_THEME_VARS = { bg: '--bg', card: '--bg-card', text: '--text', muted: '--muted', accent: '--accent' };
let colorCtx = null;

// Resolve any CSS color to what canvas reports ("#rrggbb" when opaque) so WebGL engines can parse it.
function normalizeColor(value, fallback) {
  colorCtx ||= document.createElement('canvas').getContext('2d');
  colorCtx.fillStyle = fallback;
  colorCtx.fillStyle = value;
  return colorCtx.fillStyle;
}

// What a sandboxed engine cannot find out by itself: language, active theme and the
// areas of its iframe (CSS px) that the Hub covers with its own controls.
function buildEngineContext(frameEl) {
  const css = getComputedStyle(document.documentElement);
  const theme = {};
  for (const [name, cssVar] of Object.entries(ENGINE_THEME_VARS)) {
    theme[name] = normalizeColor(css.getPropertyValue(cssVar).trim(), '#000000');
  }
  const reserved = [];
  const overlay = frameEl.parentElement?.querySelector('.stage-overlay');
  const f = frameEl.getBoundingClientRect();
  const o = overlay?.getBoundingClientRect();
  if (o && o.width && o.height && f.width && f.height) {
    const x = Math.max(0, Math.floor(o.left - f.left));
    const y = Math.max(0, Math.floor(o.top - f.top));
    const w = Math.min(Math.ceil(f.width), Math.ceil(o.right - f.left)) - x;
    const h = Math.min(Math.ceil(f.height), Math.ceil(o.bottom - f.top)) - y;
    if (w > 0 && h > 0) reserved.push({ x, y, w, h });
  }
  return { v: 1, lang: getLang(), theme, reserved };
}

export function createEngineController({
  slug,
  projectName,
  accent = '#38bdf8',
  frameEl,
  selectEl,
  countEl,
  inspectorEl,
  statsEl,
  collabBtnEl,
  buildPrompt,
  onReady,
  onMessage,
  onReload
}) {
  let engines = [];
  let defaultEngineId = '';
  let activeEngineId = '';
  let ready = false;
  let lastContext = '';
  let contextQueued = false;

  function post(msg) {
    if (!frameEl?.contentWindow) return;
    // Every full-state message carries the Hub context; engines that do not know it just ignore it.
    if (/:(state|fight)$/.test(msg.type)) {
      const hub = buildEngineContext(frameEl);
      lastContext = JSON.stringify(hub);
      msg = { ...msg, hub };
    }
    frameEl.contentWindow.postMessage(msg, '*');
  }

  // Theme or layout changes go in their own message: resending the state would restart arena replays.
  function queueContext() {
    if (contextQueued) return;
    contextQueued = true;
    requestAnimationFrame(() => {
      contextQueued = false;
      if (!ready || !frameEl?.contentWindow) return;
      const hub = buildEngineContext(frameEl);
      const key = JSON.stringify(hub);
      if (key === lastContext) return;
      lastContext = key;
      frameEl.contentWindow.postMessage({ type: 'hub:context', hub }, '*');
    });
  }

  function renderSelect() {
    if (!selectEl) return;
    selectEl.innerHTML = engines.map((e) => {
      const star = e.isDefault ? '★ ' : '';
      return `<option value="${esc(e.id)}">${star}${esc(e.title)} (▲ ${e.votes || 0})</option>`;
    }).join('');
    if (activeEngineId) selectEl.value = activeEngineId;
  }

  function openCollab(basedOnId = null) {
    const refId = basedOnId || activeEngineId || defaultEngineId;
    openCollaborateModal({
      title: t('eng_modal_title', { project: projectName }),
      subtitle: t('eng_modal_sub'),
      prompt: buildPrompt(refId),
      skillUrl: `${location.origin}/p/${slug}/ENGINE_SKILL.md`,
      cliUrl: `${location.origin}/p/${slug}/cli.mjs`,
      uploadHint: t('eng_modal_hint'),
      onUploadJson: async (text, fileName = '') => {
        let body;
        if (fileName.toLowerCase().endsWith('.html') || text.trim().startsWith('<')) {
          const title = prompt(t('eng_title_prompt', { project: projectName }), fileName.replace(/\.html$/i, '') || `${projectName} Engine`);
          if (!title) throw new Error(t('eng_upload_cancel'));
          const author = prompt(t('eng_author_prompt'), 'Anonymous') || 'Anonymous';
          body = {
            title,
            author,
            agent: 'Direct upload',
            summary: t('eng_upload_summary', { project: projectName }),
            basedOn: activeEngineId,
            features: [slug],
            html: text
          };
        } else {
          body = JSON.parse(text);
        }
        const res = await fetch(`/api/p/${encodeURIComponent(slug)}/engines`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || t('eng_upload_err'));
        showToast(t('eng_published', { title: data.entry?.title || data.id }));
        if (onReload) await onReload(data.id);
        return data;
      }
    });
  }

  function renderInspector() {
    if (!inspectorEl) return;
    const eng = engines.find((e) => e.id === activeEngineId);
    if (!eng) {
      inspectorEl.innerHTML = '';
      return;
    }
    const kb = ((eng.bytes || 0) / 1024).toFixed(1);
    const canDelete = isAdminUnlocked() && engines.length > 1;
    inspectorEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div>
          <span class="badge ${eng.isDefault ? 'accent' : ''}" style="--card-accent:${esc(accent)}">
            ${esc(eng.isDefault ? t('eng_default_badge') : t('eng_community_badge'))}
          </span>
          <h3 style="margin:6px 0 2px;font-size:1rem">${esc(eng.title)}</h3>
        </div>
        ${agentBadge(eng.agent)}
      </div>
      <p class="muted" style="font-size:0.83rem;margin:4px 0 8px">${esc(eng.summary || t('eng_sandbox_fallback'))}</p>
      <div class="card-meta" style="margin-bottom:8px">
        <span>${esc(t('eng_by', { author: eng.author }))}</span>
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
        <button class="btn sm" data-eng-vote>▲ ${eng.votes || 0}</button>
        <button class="btn sm" data-eng-fork>${esc(t('eng_fork'))}</button>
        ${isAdminUnlocked() && !eng.isDefault ? `<button class="btn sm primary" style="--btn-accent:${esc(accent)}" data-eng-default>${esc(t('eng_set_default'))}</button>` : ''}
        ${canDelete ? `<button class="btn sm danger" data-eng-del>${esc(t('eng_delete'))}</button>` : ''}
      </div>
    `;

    inspectorEl.querySelector('[data-eng-vote]').onclick = async () => {
      const res = await fetch(`/api/p/${encodeURIComponent(slug)}/engines/${encodeURIComponent(eng.id)}/vote`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || t('eng_vote_err'));
      eng.votes = data.votes;
      renderSelect();
      renderInspector();
      showToast(t('eng_voted'));
    };

    inspectorEl.querySelector('[data-eng-fork]').onclick = () => openCollab(eng.id);

    const defBtn = inspectorEl.querySelector('[data-eng-default]');
    if (defBtn) {
      defBtn.onclick = async () => {
        const res = await fetch(`/api/p/${encodeURIComponent(slug)}/engines/${encodeURIComponent(eng.id)}/default`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${getAdminKey()}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showToast(data.error || t('eng_default_err'));
        showToast(t('eng_default_ok', { title: eng.title }));
        if (onReload) await onReload(eng.id);
      };
    }

    const delBtn = inspectorEl.querySelector('[data-eng-del]');
    if (delBtn) {
      delBtn.onclick = async () => {
        if (!confirm(t('eng_del_confirm', { title: eng.title }))) return;
        const res = await fetch(`/api/p/${encodeURIComponent(slug)}/engines/${encodeURIComponent(eng.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${getAdminKey()}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showToast(data.error || t('eng_del_err'));
        showToast(t('eng_del_ok', { title: eng.title }));
        if (onReload) await onReload(data.defaultEngineId);
      };
    }
  }

  function mount(engineId, updateUrl = true) {
    if (!engineId) return;
    const exists = engines.some((e) => e.id === engineId);
    const nextId = exists ? engineId : (defaultEngineId || engines[0]?.id || '');
    if (!nextId) return;

    const changed = nextId !== activeEngineId;
    activeEngineId = nextId;
    if (selectEl) selectEl.value = nextId;

    if (updateUrl) {
      const url = new URL(location.href);
      if (nextId === defaultEngineId) url.searchParams.delete('engine');
      else url.searchParams.set('engine', nextId);
      history.replaceState(null, '', url);
    }

    if (frameEl && (changed || !frameEl.getAttribute('src'))) {
      ready = false;
      if (statsEl) statsEl.hidden = true;
      frameEl.src = `/p/${encodeURIComponent(slug)}/engine-frame/${encodeURIComponent(nextId)}`;
    }
    renderInspector();
  }

  function syncList(nextEngines, nextDefaultId, preferredId = null) {
    engines = nextEngines || [];
    defaultEngineId = nextDefaultId || engines[0]?.id || '';
    if (countEl) {
      countEl.textContent = engines.length === 1 ? t('eng_count_one') : t('eng_count_many', { n: engines.length });
    }
    renderSelect();
    const urlEngine = new URLSearchParams(location.search).get('engine');
    const desired = preferredId || activeEngineId || urlEngine || defaultEngineId;
    mount(desired, Boolean(preferredId));
  }

  window.addEventListener('message', (e) => {
    if (!frameEl || e.source !== frameEl.contentWindow || !e.data || typeof e.data !== 'object') return;
    const msg = e.data;
    if (msg.type === `${slug}:ready`) {
      ready = true;
      if (onReady) onReady();
      return;
    }
    if (msg.type === `${slug}:stats` && statsEl && Number.isFinite(msg.fps)) {
      const dc = Number.isFinite(msg.drawCalls) ? ` · ${msg.drawCalls} draws` : '';
      statsEl.textContent = `${Math.round(msg.fps)} FPS${dc}`;
      statsEl.hidden = false;
      return;
    }
    if (onMessage) onMessage(msg);
  });

  if (frameEl) {
    window.addEventListener('hub:theme', queueContext);
    const observer = new ResizeObserver(queueContext);
    observer.observe(frameEl);
    const overlay = frameEl.parentElement?.querySelector('.stage-overlay');
    if (overlay) observer.observe(overlay);
  }

  if (selectEl) selectEl.onchange = () => mount(selectEl.value, true);
  if (collabBtnEl) collabBtnEl.onclick = () => openCollab(activeEngineId);

  return {
    syncList,
    mount,
    post,
    openCollab,
    isReady: () => ready,
    getActiveId: () => activeEngineId
  };
}
