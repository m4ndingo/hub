export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function timeAgo(iso) {
  if (!iso) return '';
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const s = Math.floor(diff / 1000);
  if (s < 60) return `hace ${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `hace ${h}h`;
  return `hace ${Math.floor(h / 24)}d`;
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

export async function copyText(text, label = 'Prompt copiado al portapapeles') {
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

export function applySavedMetaTheme() {
  const css = localStorage.getItem('hub_live_theme_css');
  let style = document.getElementById('hub-live-theme');
  if (!css) {
    if (style) style.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = 'hub-live-theme';
    document.head.appendChild(style);
  }
  style.textContent = css;
}

export function getAdminKey() {
  return sessionStorage.getItem('hub_admin_key') || '';
}

export function isAdminUnlocked() {
  return Boolean(getAdminKey());
}

export async function adminDelete(slug, id, label, onDone) {
  const key = getAdminKey();
  if (!key) return showToast('Activa primero el modo Admin');
  if (!confirm(`¿Eliminar "${label}" de ${slug}? Esta acción no se puede deshacer.`)) return;
  const res = await fetch(`/api/p/${encodeURIComponent(slug)}/entries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${key}` }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast(data.error || 'No se pudo eliminar');
    return;
  }
  showToast(`Eliminado: ${label}`);
  if (onDone) await onDone();
}

export function renderTopbar(activeSlug = '') {
  applySavedMetaTheme();
  const nav = [
    { slug: '', href: '/', label: 'Hub' },
    { slug: 'mundo', href: '/p/mundo/', label: 'Archipiélago 3D' },
    { slug: 'arena', href: '/p/arena/', label: 'Bot Arena' },
    { slug: 'galeria', href: '/p/galeria/', label: 'Galería Viva' },
    { slug: 'metahub', href: '/p/metahub/', label: 'Meta-Hub' }
  ];
  const header = document.createElement('header');
  header.className = 'topbar';
  const unlocked = isAdminUnlocked();
  header.innerHTML = `
    <a class="brand" href="/">
      <span class="brand-mark">H</span>
      <span>Hub Colaborativo</span>
    </a>
    <nav class="nav-links">
      ${nav.map((n) => `<a class="nav-pill ${n.slug === activeSlug ? 'active' : ''}" href="${n.href}">${n.label}</a>`).join('')}
      <button class="btn sm ${unlocked ? 'danger' : 'ghost'}" id="topbar-admin-btn" title="Moderación con ADMIN_KEY">${unlocked ? '🔓 Admin' : '🔒 Admin'}</button>
    </nav>
  `;
  header.querySelector('#topbar-admin-btn').onclick = async () => {
    if (isAdminUnlocked()) {
      sessionStorage.removeItem('hub_admin_key');
      showToast('Modo Admin desactivado');
      location.reload();
      return;
    }
    const key = prompt('Introduce tu ADMIN_KEY para activar botones de moderación en esta pestaña:');
    if (!key) return;
    const res = await fetch('/api/admin/check', { headers: { Authorization: `Bearer ${key.trim()}` } });
    const data = await res.json().catch(() => ({}));
    if (!data.configured) return showToast('ADMIN_KEY no está configurada en el servidor');
    if (!data.ok) return showToast('Clave incorrecta');
    sessionStorage.setItem('hub_admin_key', key.trim());
    showToast('Modo Admin activado en esta pestaña');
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
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          <small class="muted">${esc(subtitle || 'Pega este prompt en cualquier agente de código (AGY, Codex, Claude, Cursor...)')}</small>
        </div>
        <button class="btn sm ghost" id="modal-close">Cerrar</button>
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap">
          <strong style="font-size:0.9rem">1. Copia y pega este prompt en tu agente</strong>
          <div style="display:flex;gap:6px">
            <a class="btn sm ghost" href="${esc(skillUrl)}" target="_blank" rel="noopener">Ver SKILL.md</a>
            <a class="btn sm ghost" href="${esc(cliUrl)}" target="_blank" rel="noopener">cli.mjs</a>
          </div>
        </div>
        <pre class="prompt-box" id="modal-prompt-text">${esc(prompt)}</pre>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn primary" id="modal-copy-btn">Copiar prompt para tu agente</button>
        </div>
      </div>
      ${onUploadJson ? `
        <div style="border-top:1px solid var(--border);padding-top:12px">
          <strong style="font-size:0.9rem;display:block;margin-bottom:6px">2. O sube el archivo generado directamente aquí</strong>
          <div class="dropzone" id="modal-drop">
            ${esc(uploadHint || 'Haz clic o arrastra aquí el archivo .json generado por tu agente')}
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
      st.textContent = `Subiendo ${file.name}...`;
      try {
        const text = await file.text();
        const res = await onUploadJson(text, file.name);
        st.innerHTML = `<span style="color:#4ade80">Publicado correctamente.</span> ${res?.key ? `Guarda esta clave si quieres editarlo luego: <code class="mono">${esc(res.key)}</code>` : ''}`;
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
  const raw = String(agent || 'Semilla');
  const low = raw.toLowerCase();
  let color = '#94a3b8';
  if (low.includes('claude')) color = '#f59e0b';
  else if (low.includes('codex') || low.includes('gpt')) color = '#10b981';
  else if (low.includes('agy') || low.includes('gemini') || low.includes('antigravity')) color = '#38bdf8';
  else if (low.includes('cursor')) color = '#a78bfa';
  return `<span class="badge" style="border-color:${color}55;color:${color}">${esc(raw)}</span>`;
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

  function post(msg) {
    if (frameEl?.contentWindow) frameEl.contentWindow.postMessage(msg, '*');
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
      title: `Mejorar el motor de ${projectName}`,
      subtitle: 'Copia este prompt en cualquier agente de código para descargar el motor actual, mejorarlo y publicarlo en vivo en sandbox.',
      prompt: buildPrompt(refId),
      skillUrl: `${location.origin}/p/${slug}/ENGINE_SKILL.md`,
      cliUrl: `${location.origin}/p/${slug}/cli.mjs`,
      uploadHint: 'Arrastra aquí tu engine.json (con "html") o directamente tu engine.html',
      onUploadJson: async (text, fileName = '') => {
        let body;
        if (fileName.toLowerCase().endsWith('.html') || text.trim().startsWith('<')) {
          const title = prompt(`Título para tu motor de ${projectName}:`, fileName.replace(/\.html$/i, '') || `Motor ${projectName}`);
          if (!title) throw new Error('Publicación cancelada');
          const author = prompt('Tu alias de autor:', 'Anónimo') || 'Anónimo';
          body = {
            title,
            author,
            agent: 'Subida directa',
            summary: `Motor de ${projectName} subido directamente desde el navegador.`,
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
        if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir motor');
        showToast(`Motor "${data.entry?.title || data.id}" publicado y activado`);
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
            ${eng.isDefault ? '★ Motor por defecto' : 'Motor comunitario'}
          </span>
          <h3 style="margin:6px 0 2px;font-size:1rem">${esc(eng.title)}</h3>
        </div>
        ${agentBadge(eng.agent)}
      </div>
      <p class="muted" style="font-size:0.83rem;margin:4px 0 8px">${esc(eng.summary || 'Motor en sandbox.')}</p>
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
        <button class="btn sm" data-eng-vote>▲ ${eng.votes || 0}</button>
        <button class="btn sm" data-eng-fork>Derivar este motor</button>
        ${isAdminUnlocked() && !eng.isDefault ? `<button class="btn sm primary" style="--btn-accent:${esc(accent)}" data-eng-default>Fijar por defecto</button>` : ''}
        ${canDelete ? `<button class="btn sm danger" data-eng-del>Eliminar</button>` : ''}
      </div>
    `;

    inspectorEl.querySelector('[data-eng-vote]').onclick = async () => {
      const res = await fetch(`/api/p/${encodeURIComponent(slug)}/engines/${encodeURIComponent(eng.id)}/vote`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'No se pudo votar');
      eng.votes = data.votes;
      renderSelect();
      renderInspector();
      showToast('Voto añadido al motor');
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
        if (!res.ok) return showToast(data.error || 'No se pudo fijar por defecto');
        showToast(`"${eng.title}" fijado como motor por defecto`);
        if (onReload) await onReload(eng.id);
      };
    }

    const delBtn = inspectorEl.querySelector('[data-eng-del]');
    if (delBtn) {
      delBtn.onclick = async () => {
        if (!confirm(`¿Eliminar el motor "${eng.title}"? Esta acción no se puede deshacer.`)) return;
        const res = await fetch(`/api/p/${encodeURIComponent(slug)}/engines/${encodeURIComponent(eng.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${getAdminKey()}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showToast(data.error || 'No se pudo eliminar el motor');
        showToast(`Motor eliminado: ${eng.title}`);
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
    if (countEl) countEl.textContent = `${engines.length} ${engines.length === 1 ? 'motor' : 'motores'}`;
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
