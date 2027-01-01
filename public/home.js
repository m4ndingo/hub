import { agentBadge, esc, openCollaborateModal, renderTopbar, timeAgo } from './common.js';

renderTopbar('');

async function loadHub() {
  const res = await fetch('/api/hub');
  const data = await res.json();

  const grid = document.getElementById('projects-grid');
  grid.innerHTML = '';

  for (const p of data.projects) {
    const card = document.createElement('article');
    card.className = 'card interactive';
    card.style.setProperty('--card-accent', p.accent);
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
        <span>${p.totalEntries} piezas (${p.communityEntries} comunidad)</span>
        ${p.engineCount ? `<span>· ${p.engineCount} ${p.engineCount === 1 ? 'motor' : 'motores'}</span>` : ''}
        <span>·</span>
        <span>${timeAgo(p.updatedAt)}</span>
      </div>
      <div class="card-actions">
        <a class="btn primary" style="--btn-accent:${esc(p.accent)}" href="${esc(p.url)}">Explorar</a>
        <button class="btn" data-collab="${esc(p.slug)}">Copiar prompt</button>
        ${p.enginePrompt ? `<button class="btn ghost sm" data-engine="${esc(p.slug)}">⚙️ Mejorar motor</button>` : ''}
        <a class="btn ghost sm" href="${esc(p.skillUrl)}" target="_blank" rel="noopener">SKILL.md</a>
      </div>
    `;
    card.querySelector('[data-collab]').onclick = () => {
      openCollaborateModal({
        title: `Colaborar en ${p.name}`,
        prompt: p.prompt,
        skillUrl: p.skillUrl,
        cliUrl: p.cliUrl
      });
    };
    const engBtn = card.querySelector('[data-engine]');
    if (engBtn) {
      engBtn.onclick = () => {
        openCollaborateModal({
          title: `Mejorar el motor de ${p.name}`,
          subtitle: 'Copia este prompt en cualquier agente para descargar el motor actual, mejorarlo y publicarlo en vivo.',
          prompt: p.enginePrompt,
          skillUrl: p.engineSkillUrl,
          cliUrl: p.cliUrl
        });
      };
    }
    grid.appendChild(card);
  }

  document.getElementById('total-entries-badge').textContent = `${data.telemetry.totalEntries} piezas totales`;
  document.getElementById('telemetry-pill').textContent = `${data.telemetry.memoryMb.rss} MB RAM · ${data.telemetry.avgLatencyMs} ms`;

  const feed = document.getElementById('recent-feed');
  feed.innerHTML = data.recent.map((item) => `
    <a class="feed-item" href="/p/${esc(item.projectSlug)}/#${esc(item.id)}" style="color:inherit;text-decoration:none">
      <div>
        <strong>${esc(item.title)}</strong>
        <small>${esc(item.projectName)} · por ${esc(item.author)} · ${timeAgo(item.updatedAt)}</small>
      </div>
      ${agentBadge(item.agent)}
    </a>
  `).join('') || '<p class="muted">Aún no hay actividad.</p>';

  const tbody = document.getElementById('agents-tbody');
  tbody.innerHTML = data.agents.map((a) => `
    <tr>
      <td>${agentBadge(a.family)}</td>
      <td class="mono">${a.total} <span class="muted">(${a.community} nuevas)</span></td>
      <td class="mono">${a.projects}/${data.projects.length}</td>
    </tr>
  `).join('');
}

loadHub().catch((err) => {
  document.getElementById('projects-grid').innerHTML = `<div class="card"><p style="color:#fb7185">Error cargando el Hub: ${esc(err.message)}</p></div>`;
});
