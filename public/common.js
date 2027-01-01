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
