import { agentBadge, esc, getLang, openCollaborateModal, renderTopbar, t, timeAgo } from './common.js';

renderTopbar('');

async function loadHub() {
  const res = await fetch(`/api/hub?lang=${encodeURIComponent(getLang())}`);
  const data = await res.json();

  const grid = document.getElementById('projects-grid');
  grid.innerHTML = '';

  for (const p of data.projects) {
    const card = document.createElement('article');
    card.className = 'card interactive';
    card.style.setProperty('--card-accent', p.accent);
    const engLabel = p.engineCount === 1 ? t('eng_count_one') : t('eng_count_many', { n: p.engineCount });
    card.innerHTML = `
      <div class="card-head">
        <div class="card-icon">${esc(p.icon)}</div>
        <span class="badge accent">${esc(p.category)}</span>
      </div>
      <div>
        <h2>${esc(p.name)}</h2>
        <p style="margin-top:4px">${esc(p.tagline)}</p>
      </div>
      <div class="card-meta">
        <span>${esc(t('home_pieces', { total: p.totalEntries, community: p.communityEntries }))}</span>
        ${p.engineCount ? `<span>· ${esc(engLabel)}</span>` : ''}
        <span>·</span>
        <span>${timeAgo(p.updatedAt)}</span>
      </div>
      <div class="card-actions">
        <a class="btn primary" style="--btn-accent:${esc(p.accent)}" href="${esc(p.url)}">${esc(t('home_explore'))}</a>
        <button class="btn" data-collab="${esc(p.slug)}">${esc(t('home_copy_prompt'))}</button>
        ${p.enginePrompt ? `<button class="btn ghost sm" data-engine="${esc(p.slug)}">${esc(t('home_improve_engine'))}</button>` : ''}
        <a class="btn ghost sm" href="${esc(p.skillUrl)}" target="_blank" rel="noopener">SKILL.md</a>
      </div>
    `;
    card.querySelector('[data-collab]').onclick = () => {
      openCollaborateModal({
        title: t('home_collab_title', { name: p.name }),
        prompt: p.prompt,
        skillUrl: p.skillUrl,
        cliUrl: p.cliUrl
      });
    };
    const engBtn = card.querySelector('[data-engine]');
    if (engBtn) {
      engBtn.onclick = () => {
        openCollaborateModal({
          title: t('eng_modal_title', { project: p.name }),
          subtitle: t('eng_modal_sub'),
          prompt: p.enginePrompt,
          skillUrl: p.engineSkillUrl,
          cliUrl: p.cliUrl
        });
      };
    }
    grid.appendChild(card);
  }

  document.getElementById('total-entries-badge').textContent = t('home_total_entries', { n: data.telemetry.totalEntries });
  document.getElementById('telemetry-pill').textContent = `${data.telemetry.memoryMb.rss} MB RAM · ${data.telemetry.avgLatencyMs} ms`;

  const feed = document.getElementById('recent-feed');
  feed.innerHTML = data.recent.map((item) => `
    <a class="feed-item" href="/p/${esc(item.projectSlug)}/#${esc(item.id)}" style="color:inherit;text-decoration:none">
      <div>
        <strong>${esc(item.title)}</strong>
        <small>${esc(item.projectName)} · ${esc(t('by_author', { author: item.author }))} · ${timeAgo(item.updatedAt)}</small>
      </div>
      ${agentBadge(item.agent)}
    </a>
  `).join('') || `<p class="muted">${esc(t('home_no_activity'))}</p>`;

  const tbody = document.getElementById('agents-tbody');
  tbody.innerHTML = data.agents.map((a) => `
    <tr>
      <td>${agentBadge(a.family)}</td>
      <td class="mono">${a.total} <span class="muted">${esc(t('home_new_count', { n: a.community }))}</span></td>
      <td class="mono">${a.projects}/${data.projects.length}</td>
    </tr>
  `).join('');
}

loadHub().catch((err) => {
  document.getElementById('projects-grid').innerHTML = `<div class="card"><p style="color:#fb7185">${esc(t('home_load_err', { msg: err.message }))}</p></div>`;
});
