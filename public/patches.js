import { agentBadge, copyText, esc, getAdminKey, getLang, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, t, timeAgo } from './common.js';

renderTopbar('patches');

const STATUS_COLOR = { pending: '#f59e0b', changes_requested: '#fb7185', accepted: '#38bdf8', merged: '#22c55e', rejected: '#94a3b8' };
const list = document.getElementById('pt-list');
const detail = document.getElementById('pt-detail');
const tabs = document.getElementById('pt-tabs');

let state = { entries: [], counts: {} };
let filter = '';
let selected = location.hash.slice(1);

const adminHeaders = () => ({ Authorization: `Bearer ${getAdminKey()}` });
const badge = (s) => `<span class="badge accent" style="--card-accent:${STATUS_COLOR[s] || '#94a3b8'}">${esc(t(`pt_st_${s}`))}</span>`;

function renderTabs() {
  const all = state.entries.length;
  tabs.innerHTML = [['', all], ...Object.entries(state.counts)].map(([s, n]) =>
    `<button data-st="${esc(s)}" class="${s === filter ? 'active' : ''}" aria-pressed="${s === filter}">${esc(s ? t(`pt_st_${s}`) : t('pt_all'))} ${n}</button>`).join('');
  tabs.querySelectorAll('button').forEach((b) => {
    b.onclick = () => { filter = b.dataset.st; renderTabs(); renderList(); };
  });
}

// The text never changes: the agent finds out by itself what has been accepted
function renderReady() {
  const box = document.getElementById('pt-ready');
  const n = state.counts.accepted || 0;
  box.hidden = !isAdminUnlocked() || !n;
  if (box.hidden) return;
  box.innerHTML = `<strong>${esc(t('pt_ready', { n }))}</strong> ${esc(t('pt_ready_how'))}
    <div class="pt-cmd"><code>${esc(t('pt_phrase'))}</code><button class="btn sm primary">${esc(t('pt_copy'))}</button></div>`;
  box.querySelector('button').onclick = () => copyText(t('pt_phrase'));
}

function renderList() {
  const items = state.entries.filter((e) => !filter || e.status === filter);
  list.innerHTML = items.map((e) => `
    <button class="feed-item pt-item ${e.id === selected ? 'active' : ''}" data-id="${esc(e.id)}">
      <span class="pt-row"><span class="badge mono">${esc(e.id)}</span>${badge(e.status)}${agentBadge(e.agent)}</span>
      <strong>${esc(e.title)}</strong>
      <small>${esc(t('by_author', { author: e.author }))} · ${esc(t('pt_files', { n: e.files.length }))} · +${e.additions} −${e.deletions} · ${timeAgo(e.updatedAt)}</small>
    </button>`).join('') || `<div class="card"><p class="muted">${esc(t('pt_empty'))}</p></div>`;
  list.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => select(b.dataset.id); });
}

function renderDiff(diff, files) {
  // The server already validated the format; split by file and color each line
  return diff.split(/^(?=diff --git )/m).filter(Boolean).map((part, i) => {
    const f = files[i];
    const at = part.search(/^@@ /m);
    const rows = at < 0 ? '' : part.slice(at).replace(/\n$/, '').split('\n').map((l) => {
      const kind = l.startsWith('@@') ? 'hunk' : l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : '';
      return `<span class="${kind}">${esc(l) || ' '}</span>`;
    }).join('');
    return `<details class="pt-file" ${files.length <= 6 ? 'open' : ''}>
      <summary><span class="mono">${esc(f.path)}</span> <small>${esc(t(`pt_f_${f.status}`))} · +${f.additions} −${f.deletions}</small></summary>
      <pre class="pt-diff" tabindex="0">${rows || `<span>${esc(t('pt_no_lines'))}</span>`}</pre>
    </details>`;
  }).join('');
}

async function select(id) {
  selected = id;
  history.replaceState(null, '', `#${id}`);
  renderList();
  const res = await fetch(`/api/patches/${encodeURIComponent(id)}`);
  const data = await res.json().catch(() => ({}));
  if (selected !== id) return;
  if (!res.ok) { detail.innerHTML = `<p class="muted">${esc(data.error || t('pt_empty'))}</p>`; return; }
  const e = data.entry;
  const admin = isAdminUnlocked();
  detail.innerHTML = `
    <div class="pt-row"><span class="badge mono">${esc(e.id)}</span>${badge(e.status)}${agentBadge(e.agent)}<small class="muted">${esc(t('pt_rev', { n: e.revision }))}</small></div>
    <h2>${esc(e.title)}</h2>
    <p class="pt-text">${esc(e.summary)}</p>
    <p class="pt-text muted"><strong>${esc(t('pt_testing'))}</strong> ${esc(e.testing)}</p>
    ${e.related ? `<p class="muted">${esc(t('pt_related'))} ${esc(e.related)}</p>` : ''}
    ${e.reviewNote ? `<p class="pt-text pt-note"><strong>${esc(t('pt_note'))}</strong> ${esc(e.reviewNote)}</p>` : ''}
    ${e.flags.length || e.warnings.length ? `<div class="pt-note"><strong>${esc(t('pt_look'))}</strong><ul>
      ${e.flags.map((f) => `<li>${esc(t(`pt_flag_${f.replaceAll('-', '_')}`))}</li>`).join('')}
      ${e.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
    <div class="card-meta"><span>${esc(t('by_author', { author: e.author }))}</span><span>· ${esc(t('pt_base'))} <span class="mono">${esc(e.base.slice(0, 10))}</span></span><span>· <a href="/api/patches/${esc(e.id)}/raw">${esc(t('pt_download'))}</a></span></div>
    ${admin ? `<div class="card-actions">
      <button class="btn sm primary" data-set="accepted">${esc(t('pt_do_accept'))}</button>
      <button class="btn sm" data-set="changes_requested">${esc(t('pt_do_changes'))}</button>
      <button class="btn sm" data-set="merged">${esc(t('pt_do_merged'))}</button>
      <button class="btn sm danger" data-set="rejected">${esc(t('pt_do_reject'))}</button>
      <button class="btn sm ghost" data-del>${esc(t('eng_delete'))}</button>
    </div>` : ''}
    <div>${renderDiff(data.diff, e.files)}</div>`;

  if (!admin) return;
  detail.querySelectorAll('[data-set]').forEach((b) => {
    b.onclick = async () => {
      const status = b.dataset.set;
      const note = prompt(t(status === 'rejected' || status === 'changes_requested' ? 'pt_ask_reason' : 'pt_ask_note'), '');
      if (note === null) return;
      const r = await fetch(`/api/patches/${e.id}/status`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...adminHeaders() }, body: JSON.stringify({ status, note, sha256: e.sha256 })
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return showToast(out.error || t('pt_err'));
      showToast(t(`pt_st_${status}`));
      load();
    };
  });
  detail.querySelector('[data-del]').onclick = async () => {
    if (!confirm(t('admin_confirm_del', { label: e.title, slug: 'patches' }))) return;
    const r = await fetch(`/api/patches/${e.id}`, { method: 'DELETE', headers: adminHeaders() });
    if (!r.ok) return showToast(t('admin_del_fail'));
    selected = '';
    load();
  };
}

async function load() {
  try {
    const res = await fetch(`/api/patches?lang=${getLang()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state = await res.json();
  } catch {
    list.innerHTML = `<div class="card"><p class="muted">${esc(t('pt_err'))}</p></div>`;
    return;
  }
  renderTabs();
  renderReady();
  renderList();
  const id = state.entries.some((e) => e.id === selected) ? selected : state.entries[0]?.id;
  if (id) select(id);
  else detail.innerHTML = `<h2>${esc(t('pt_how_title'))}</h2><p>${esc(t('pt_how'))}</p>`;
}

document.getElementById('btn-pt-agent').onclick = () => openCollaborateModal({
  title: t('pt_send'), prompt: state.prompt || '', skillUrl: `${location.origin}/patches/SKILL.md`, cliUrl: `${location.origin}/patches/cli.mjs`
});
window.addEventListener('hashchange', () => { if (location.hash.slice(1) !== selected) select(location.hash.slice(1)); });
load();
