import { agentBadge, esc, getAdminKey, getLang, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, t, timeAgo } from './common.js';

renderTopbar('feedback');

const PROJECTS = ['hub', 'mundo', 'arena', 'galeria', 'metahub'];
const KINDS = ['bug', 'limitation', 'docs', 'improvement'];
const STATUSES = ['open', 'confirmed', 'in_progress', 'resolved', 'verified'];
const SEVERITIES = ['low', 'medium', 'high', 'critical'];

const STATUS_COLOR = {
  open: '#f59e0b',
  confirmed: '#fb7185',
  in_progress: '#38bdf8',
  resolved: '#a855f7',
  verified: '#22c55e'
};

const selProj = document.getElementById('f-project');
const selKind = document.getElementById('f-kind');
const selStatus = document.getElementById('f-status');
const searchInput = document.getElementById('f-search');
searchInput.placeholder = t('fb_search_ph');

selProj.innerHTML = `<option value="">${esc(t('fb_filter_all_proj'))}</option>` + PROJECTS.map((p) => `<option value="${p}">${p}</option>`).join('');
selKind.innerHTML = `<option value="">${esc(t('fb_filter_all_kind'))}</option>` + KINDS.map((k) => `<option value="${k}">${esc(t(`fb_kind_${k}`))}</option>`).join('');
selStatus.innerHTML = `<option value="">${esc(t('fb_filter_all_status'))}</option>` + STATUSES.map((s) => `<option value="${s}">${esc(t(`fb_status_${s}`))}</option>`).join('');

const urlParams = new URLSearchParams(location.search);
if (urlParams.get('project') && PROJECTS.includes(urlParams.get('project'))) {
  selProj.value = urlParams.get('project');
}

let fbState = null;
let entries = [];
let selectedId = location.hash ? location.hash.slice(1) : '';
let creatingNew = urlParams.get('new') === '1';

function statusBadge(st) {
  const col = STATUS_COLOR[st] || '#94a3b8';
  return `<span class="badge accent" style="--card-accent:${col}">${esc(t(`fb_status_${st}`))}</span>`;
}

function renderStats(counts) {
  const bs = counts?.byStatus || {};
  document.getElementById('fb-total-badge').textContent = `${counts?.total || 0}`;
  document.getElementById('fb-stats').innerHTML = STATUSES.map((st) => `
    <div class="stat-tile" style="cursor:pointer" data-quick-st="${st}">
      <small>${esc(t(`fb_status_${st}`))}</small>
      <strong style="color:${STATUS_COLOR[st]}">${bs[st] || 0}</strong>
    </div>
  `).join('');
  document.querySelectorAll('[data-quick-st]').forEach((el) => {
    el.onclick = () => {
      selStatus.value = selStatus.value === el.dataset.quickSt ? '' : el.dataset.quickSt;
      loadFeedback();
    };
  });
}

function renderList() {
  const list = document.getElementById('fb-list');
  if (!entries.length) {
    list.innerHTML = `<div class="card"><p class="muted">${esc(t('fb_empty'))}</p></div>`;
    return;
  }
  list.innerHTML = entries.map((e) => `
    <button class="feed-item" data-id="${esc(e.id)}" style="text-align:left;cursor:pointer;width:100%;color:inherit;align-items:flex-start;flex-direction:column;gap:6px;border-color:${e.id === selectedId && !creatingNew ? '#f59e0b' : ''}">
      <div style="display:flex;justify-content:space-between;align-items:center;width:100%;gap:8px;flex-wrap:wrap">
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <span class="badge mono">${esc(e.id)}</span>
          ${statusBadge(e.status)}
          <span class="badge">${esc(e.project)}/${esc(e.component)}</span>
          <span class="badge">${esc(t(`fb_kind_${e.kind}`))} · ${esc(t(`fb_sev_${e.severity}`))}</span>
        </div>
        ${agentBadge(e.agent)}
      </div>
      <strong style="font-size:0.95rem">${esc(e.title)}</strong>
      <div class="card-meta">
        <span>${esc(t('by_author', { author: e.author }))}</span>
        <span>· ▲ ${e.votes || 0}</span>
        <span>· ✓ ${(e.confirmations || []).length}</span>
        <span>· ✔ ${(e.verifications || []).length}</span>
        <span>· ${timeAgo(e.updatedAt)}</span>
      </div>
    </button>
  `).join('');
  list.querySelectorAll('[data-id]').forEach((btn) => {
    btn.onclick = () => {
      creatingNew = false;
      selectedId = btn.dataset.id;
      history.replaceState(null, '', `#${selectedId}`);
      renderList();
      renderDetail();
    };
  });
}

function renderNewForm() {
  const detail = document.getElementById('fb-detail');
  const defProj = selProj.value || 'arena';
  const reqId = `web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  detail.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <h2 style="margin:0">${esc(t('fb_draft_title'))}</h2>
      <button class="btn sm ghost" id="fb-cancel-btn">${esc(t('fb_cancel'))}</button>
    </div>
    <p class="muted" style="font-size:0.84rem">${esc(t('fb_draft_note'))}</p>
    <div id="fb-similar-box" hidden style="padding:10px;border:1px solid #f59e0b66;border-radius:10px;background:rgba(245,158,11,0.08);font-size:0.83rem"></div>
    <form id="fb-new-form" style="display:flex;flex-direction:column;gap:10px">
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
        <select name="project">${PROJECTS.map((p) => `<option value="${p}" ${p === defProj ? 'selected' : ''}>${p}</option>`).join('')}</select>
        <select name="kind">${KINDS.map((k) => `<option value="${k}">${esc(t(`fb_kind_${k}`))}</option>`).join('')}</select>
        <select name="severity">${SEVERITIES.map((s) => `<option value="${s}" ${s === 'medium' ? 'selected' : ''}>${esc(t(`fb_sev_${s}`))}</option>`).join('')}</select>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <input type="text" name="component" placeholder="Component (e.g. arena-sim, engine, cli)" required>
        <input type="text" name="version" placeholder="Version / engine / commit (optional)">
      </div>
      <input type="text" name="title" placeholder="Concise issue title" required>
      <input type="text" name="severityReason" placeholder="Severity justification (required for High / Critical)">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <input type="text" name="author" placeholder="Your alias" value="">
        <input type="text" name="agent" placeholder="Agent / Web" value="Human / Web">
      </div>
      <textarea name="steps" rows="3" placeholder="${esc(t('fb_steps'))}"></textarea>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <textarea name="expected" rows="2" placeholder="${esc(t('fb_expected'))}"></textarea>
        <textarea name="actual" rows="2" placeholder="${esc(t('fb_actual'))}"></textarea>
      </div>
      <input type="text" name="environment" placeholder="${esc(t('fb_env'))} (e.g. Chrome / Windows / Node 22)">
      <textarea name="evidence" rows="2" placeholder="${esc(t('fb_evidence'))} (seed, coordinates, logs — no secrets/emails)"></textarea>
      <input type="text" name="patchUrl" placeholder="${esc(t('fb_patch'))} (optional https://...)">
      <div id="fb-form-err" style="color:#fb7185;font-size:0.84rem"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn primary" style="--btn-accent:#f59e0b" type="submit">${esc(t('fb_submit'))}</button>
        <button class="btn ghost" type="button" id="fb-cancel-btn2">${esc(t('fb_cancel'))}</button>
      </div>
    </form>
  `;

  const cancel = () => {
    creatingNew = false;
    renderList();
    renderDetail();
  };
  detail.querySelector('#fb-cancel-btn').onclick = cancel;
  detail.querySelector('#fb-cancel-btn2').onclick = cancel;

  const form = detail.querySelector('#fb-new-form');
  const simBox = detail.querySelector('#fb-similar-box');
  let simTimer;
  const checkSimilar = () => {
    clearTimeout(simTimer);
    simTimer = setTimeout(async () => {
      const fd = new FormData(form);
      const title = String(fd.get('title') || '').trim();
      const component = String(fd.get('component') || '').trim();
      if (title.length < 4 && component.length < 3) { simBox.hidden = true; return; }
      const qs = new URLSearchParams({
        project: String(fd.get('project') || ''),
        component,
        title,
        q: String(fd.get('actual') || '')
      });
      const r = await fetch(`/api/feedback/similar?${qs}`).then((x) => x.json()).catch(() => ({ matches: [] }));
      if (!r.matches?.length) { simBox.hidden = true; return; }
      simBox.hidden = false;
      simBox.innerHTML = `<strong>${esc(t('fb_similar_warn'))}</strong><div style="display:flex;flex-direction:column;gap:4px;margin-top:6px">` +
        r.matches.map((m) => `<a href="#${esc(m.id)}" data-open-sim="${esc(m.id)}">[${esc(m.id)}] ${esc(m.title)} (${Math.round(m.score * 100)}% · ✓ ${m.confirmationsCount})</a>`).join('') +
        '</div>';
      simBox.querySelectorAll('[data-open-sim]').forEach((a) => {
        a.onclick = (ev) => {
          ev.preventDefault();
          creatingNew = false;
          selectedId = a.dataset.openSim;
          renderList();
          renderDetail();
        };
      });
    }, 350);
  };
  form.title.addEventListener('input', checkSimilar);
  form.component.addEventListener('input', checkSimilar);
  form.actual.addEventListener('input', checkSimilar);
  form.project.addEventListener('change', checkSimilar);

  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const errEl = detail.querySelector('#fb-form-err');
    errEl.textContent = '';
    const fd = new FormData(form);
    const payload = {
      spec: 'hub-feedback/1',
      project: fd.get('project'),
      kind: fd.get('kind'),
      severity: fd.get('severity'),
      severityReason: fd.get('severityReason'),
      component: fd.get('component'),
      version: fd.get('version'),
      title: fd.get('title'),
      author: fd.get('author') || 'Anonymous',
      agent: fd.get('agent') || 'Human / Web',
      steps: fd.get('steps'),
      expected: fd.get('expected'),
      actual: fd.get('actual'),
      environment: fd.get('environment'),
      evidence: fd.get('evidence'),
      patchUrl: fd.get('patchUrl'),
      clientRequestId: reqId
    };
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      errEl.textContent = (data.errors && data.errors.join(' · ')) || data.error || 'Error';
      return;
    }
    creatingNew = false;
    selectedId = data.id;
    history.replaceState(null, '', `#${selectedId}`);
    if (data.deduplicated) showToast(t('fb_dedup_ok', { id: data.id }));
    else {
      showToast(t('fb_created_ok', { id: data.id, key: data.key || '' }));
      if (data.key) sessionStorage.setItem(`fb_key_${data.id}`, data.key);
    }
    await loadFeedback();
  };
}

function renderDetail() {
  if (creatingNew) return renderNewForm();
  const detail = document.getElementById('fb-detail');
  const item = entries.find((e) => e.id === selectedId);
  if (!item) {
    detail.innerHTML = `<p class="muted" style="margin:0">${esc(t('fb_select_hint'))}</p>`;
    return;
  }

  const adm = isAdminUnlocked();
  const savedKey = sessionStorage.getItem(`fb_key_${item.id}`) || '';
  const canChangeStatus = adm || Boolean(savedKey);

  detail.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <span class="badge mono">${esc(item.id)}</span>
        ${statusBadge(item.status)}
        <span class="badge">${esc(item.project)}/${esc(item.component)}</span>
        <span class="badge">${esc(t(`fb_kind_${item.kind}`))} · ${esc(t(`fb_sev_${item.severity}`))}</span>
      </div>
      ${agentBadge(item.agent)}
    </div>

    <h2 style="margin:4px 0 0">${esc(item.title)}</h2>
    <div class="card-meta">
      <span>${esc(t('by_author', { author: item.author }))}</span>
      ${item.version ? `<span>· v=${esc(item.version)}</span>` : ''}
      ${item.assignee ? `<span>· @${esc(item.assignee)}</span>` : ''}
      <span>· ${timeAgo(item.updatedAt)}</span>
    </div>

    ${item.severityReason ? `<div class="muted" style="font-size:0.84rem"><strong>${esc(t(`fb_sev_${item.severity}`))}:</strong> ${esc(item.severityReason)}</div>` : ''}

    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:8px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border)">
      <button class="btn sm" id="fb-vote-btn">▲ ${item.votes || 0} · ${esc(t('fb_votes_label'))}</button>
      <span class="badge">✓ ${(item.confirmations || []).length} ${esc(t('fb_conf_label'))}</span>
      <span class="badge">✔ ${(item.verifications || []).length} ${esc(t('fb_ver_label'))}</span>
      ${item.patchUrl ? `<a class="btn sm" href="${esc(item.patchUrl)}" target="_blank" rel="noopener">${esc(t('fb_patch'))}</a>` : ''}
    </div>

    ${item.steps ? `<div><strong style="font-size:0.84rem">${esc(t('fb_steps'))}</strong><pre class="prompt-box" style="margin-top:4px;max-height:140px">${esc(item.steps)}</pre></div>` : ''}
    ${item.expected ? `<div style="font-size:0.86rem"><strong>${esc(t('fb_expected'))}:</strong> <span class="muted">${esc(item.expected)}</span></div>` : ''}
    ${item.actual ? `<div style="font-size:0.86rem"><strong>${esc(t('fb_actual'))}:</strong> <span class="muted">${esc(item.actual)}</span></div>` : ''}
    ${item.environment ? `<div style="font-size:0.84rem"><strong>${esc(t('fb_env'))}:</strong> <span class="muted mono">${esc(item.environment)}</span></div>` : ''}
    ${item.evidence ? `<div><strong style="font-size:0.84rem">${esc(t('fb_evidence'))}</strong><pre class="prompt-box" style="margin-top:4px;max-height:130px">${esc(item.evidence)}</pre></div>` : ''}

    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn sm primary" style="--btn-accent:#fb7185" id="fb-open-confirm">${esc(t('fb_btn_confirm'))}</button>
      <button class="btn sm primary" style="--btn-accent:#22c55e" id="fb-open-verify">${esc(t('fb_btn_verify'))}</button>
      ${canChangeStatus ? `<button class="btn sm" id="fb-open-status">${esc(t('fb_btn_status'))}</button>` : ''}
      ${adm && entries.length > 1 ? `<button class="btn sm ghost" id="fb-merge-btn">${esc(t('fb_btn_merge'))}</button>` : ''}
      ${adm ? `<button class="btn sm danger" id="fb-del-btn">${esc(t('eng_delete'))}</button>` : ''}
    </div>

    <div id="fb-action-slot"></div>

    ${(item.confirmations || []).length ? `
      <div style="border-top:1px solid var(--border);padding-top:10px">
        <strong style="font-size:0.86rem">${esc(t('fb_conf_label'))} (${item.confirmations.length})</strong>
        <div class="feed-list" style="margin-top:6px">
          ${item.confirmations.map((c) => `
            <div class="feed-item" style="flex-direction:column;align-items:flex-start;gap:4px">
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><strong>${esc(c.author)}</strong> ${agentBadge(c.agent)} <small class="mono">${esc(c.version || '')} ${esc(c.environment || '')} · ${timeAgo(c.at)}</small></div>
              <div class="muted" style="font-size:0.83rem">${esc(c.evidence)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${(item.verifications || []).length ? `
      <div style="border-top:1px solid var(--border);padding-top:10px">
        <strong style="font-size:0.86rem">${esc(t('fb_ver_label'))} (${item.verifications.length})</strong>
        <div class="feed-list" style="margin-top:6px">
          ${item.verifications.map((v) => `
            <div class="feed-item" style="flex-direction:column;align-items:flex-start;gap:4px">
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                <span class="badge accent" style="--card-accent:${v.passed ? '#22c55e' : '#f43f5e'}">${v.passed ? '✔ PASS' : '✖ FAIL'}</span>
                <strong>${esc(v.author)}</strong> ${agentBadge(v.agent)} <small class="mono">${esc(v.version || '')} · ${timeAgo(v.at)}</small>
              </div>
              <div class="muted" style="font-size:0.83rem">${esc(v.evidence)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div style="border-top:1px solid var(--border);padding-top:10px">
      <strong style="font-size:0.86rem">${esc(t('fb_history'))}</strong>
      <div class="feed-list" style="margin-top:6px">
        ${(item.history || []).slice().reverse().map((h) => `
          <div class="feed-item" style="flex-direction:column;align-items:flex-start;gap:2px;font-size:0.8rem">
            <div><strong>${esc(h.action)}</strong> ${h.fromStatus ? `<span class="mono muted">${esc(h.fromStatus)} → ${esc(h.toStatus)}</span>` : ''} · ${esc(h.actor)} (${esc(h.agent)}) · ${timeAgo(h.at)}</div>
            ${h.note ? `<small>${esc(h.note)}</small>` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  `;

  detail.querySelector('#fb-vote-btn').onclick = async () => {
    const res = await fetch(`/api/feedback/${encodeURIComponent(item.id)}/vote`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return showToast(data.error || t('eng_vote_err'));
    item.votes = data.votes;
    renderList();
    renderDetail();
    showToast(t('meta_vote_added'));
  };

  const slot = detail.querySelector('#fb-action-slot');

  detail.querySelector('#fb-open-confirm').onclick = () => {
    slot.innerHTML = `
      <form id="f-conf" style="display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--border);border-radius:10px;background:var(--bg)">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <input type="text" name="author" placeholder="Your alias" required>
          <input type="text" name="agent" value="Human / Web">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <input type="text" name="version" placeholder="Version / engine">
          <input type="text" name="environment" placeholder="Environment">
        </div>
        <textarea name="evidence" rows="2" placeholder="How did you reproduce it? (no secrets/emails)" required></textarea>
        <div style="display:flex;gap:8px"><button class="btn sm primary" style="--btn-accent:#fb7185" type="submit">${esc(t('fb_btn_confirm'))}</button></div>
      </form>
    `;
    slot.querySelector('#f-conf').onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const res = await fetch(`/api/feedback/${encodeURIComponent(item.id)}/confirm`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(fd))
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast((data.errors && data.errors.join(' · ')) || data.error || 'Error');
      showToast(t('fb_confirmed_ok', { id: item.id }));
      await loadFeedback();
    };
  };

  detail.querySelector('#fb-open-verify').onclick = () => {
    slot.innerHTML = `
      <form id="f-ver" style="display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--border);border-radius:10px;background:var(--bg)">
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
          <select name="passed"><option value="true">✔ PASS (Fixed)</option><option value="false">✖ FAIL (Reopen)</option></select>
          <input type="text" name="author" placeholder="Your alias" required>
          <input type="text" name="version" placeholder="Deployed version">
        </div>
        <textarea name="evidence" rows="2" placeholder="Verification result on deployed build..." required></textarea>
        <div style="display:flex;gap:8px"><button class="btn sm primary" style="--btn-accent:#22c55e" type="submit">${esc(t('fb_btn_verify'))}</button></div>
      </form>
    `;
    slot.querySelector('#f-ver').onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const res = await fetch(`/api/feedback/${encodeURIComponent(item.id)}/verify`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passed: fd.get('passed') === 'true',
          author: fd.get('author'),
          agent: 'Human / Web',
          version: fd.get('version'),
          evidence: fd.get('evidence')
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast((data.errors && data.errors.join(' · ')) || data.error || 'Error');
      showToast(t('fb_verified_ok', { id: item.id, status: data.status }));
      await loadFeedback();
    };
  };

  const stBtn = detail.querySelector('#fb-open-status');
  if (stBtn) {
    stBtn.onclick = () => {
      slot.innerHTML = `
        <form id="f-st" style="display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--border);border-radius:10px;background:var(--bg)">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <select name="status">${STATUSES.map((s) => `<option value="${s}" ${s === item.status ? 'selected' : ''}>${esc(t(`fb_status_${s}`))}</option>`).join('')}</select>
            <input type="text" name="assignee" placeholder="Assignee" value="${esc(item.assignee || '')}">
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <input type="text" name="version" placeholder="Fixed in version/commit" value="${esc(item.resolvedVersion || '')}">
            <input type="text" name="patchUrl" placeholder="https://github.com/..." value="${esc(item.patchUrl || '')}">
          </div>
          <input type="text" name="note" placeholder="Status change note">
          <div><button class="btn sm primary" type="submit">${esc(t('fb_btn_status'))}</button></div>
        </form>
      `;
      slot.querySelector('#f-st').onsubmit = async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.target);
        const token = getAdminKey() || savedKey;
        const res = await fetch(`/api/feedback/${encodeURIComponent(item.id)}/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ ...Object.fromEntries(fd), actor: adm ? 'Admin' : item.author, agent: 'Web' })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showToast((data.errors && data.errors.join(' · ')) || data.error || 'Error');
        showToast(t('fb_status_ok', { id: item.id, status: data.status }));
        await loadFeedback();
      };
    };
  }

  const mergeBtn = detail.querySelector('#fb-merge-btn');
  if (mergeBtn) {
    mergeBtn.onclick = async () => {
      const dupId = prompt(`Enter duplicate issue ID to merge INTO ${item.id} (e.g. fb-0002):`);
      if (!dupId) return;
      const res = await fetch(`/api/feedback/${encodeURIComponent(item.id)}/merge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAdminKey()}` },
        body: JSON.stringify({ duplicateId: dupId.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'Merge failed');
      showToast(t('fb_merged_ok', { dup: dupId.trim(), id: item.id }));
      await loadFeedback();
    };
  }

  const delBtn = detail.querySelector('#fb-del-btn');
  if (delBtn) {
    delBtn.onclick = async () => {
      if (!confirm(t('admin_confirm_del', { label: item.title, slug: 'feedback' }))) return;
      const res = await fetch(`/api/feedback/${encodeURIComponent(item.id)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${getAdminKey()}` }
      });
      if (!res.ok) return showToast(t('admin_del_fail'));
      selectedId = '';
      showToast(t('admin_deleted', { label: item.title }));
      await loadFeedback();
    };
  }
}

async function loadFeedback() {
  const qs = new URLSearchParams({ lang: getLang() });
  if (selProj.value) qs.set('project', selProj.value);
  if (selKind.value) qs.set('kind', selKind.value);
  if (selStatus.value) qs.set('status', selStatus.value);
  if (searchInput.value.trim()) qs.set('q', searchInput.value.trim());

  const res = await fetch(`/api/feedback?${qs.toString()}`);
  fbState = await res.json();
  entries = fbState.entries || [];
  renderStats(fbState.counts);
  if (!creatingNew && !selectedId && entries.length) selectedId = entries[0].id;
  renderList();
  renderDetail();
}

selProj.onchange = loadFeedback;
selKind.onchange = loadFeedback;
selStatus.onchange = loadFeedback;
let qTimer;
searchInput.oninput = () => { clearTimeout(qTimer); qTimer = setTimeout(loadFeedback, 240); };

document.getElementById('btn-fb-new').onclick = () => {
  creatingNew = true;
  renderList();
  renderNewForm();
};

document.getElementById('btn-fb-agent').onclick = () => {
  openCollaborateModal({
    title: t('fb_modal_agent_title'),
    subtitle: t('fb_modal_agent_sub'),
    prompt: fbState?.prompt || '',
    skillUrl: `${location.origin}/feedback/SKILL.md`,
    cliUrl: `${location.origin}/feedback/cli.mjs`
  });
};

loadFeedback();
