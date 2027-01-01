function _fbFlag(args, name, fb = '') {
  const idx = args.indexOf(name);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fb;
}

async function _fbApi(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.errors && data.errors.join(' | ')) || data.error || `HTTP ${res.status}`);
  return data;
}

export async function runFeedbackCli(subArgs, { origin, defaultProject = 'hub' }) {
  const FB_API = `${origin}/api/feedback`;
  const [sub, ...rest] = subArgs;

  if (sub === 'list' || sub === 'search') {
    const project = _fbFlag(rest, '--project', '');
    const kind = _fbFlag(rest, '--kind', '');
    const status = _fbFlag(rest, '--status', '');
    const qFlag = _fbFlag(rest, '--q', '');
    const posQuery = sub === 'search' && rest[0] && !rest[0].startsWith('--') ? rest[0] : '';
    const q = qFlag || posQuery;
    const qs = new URLSearchParams();
    if (project) qs.set('project', project);
    if (kind) qs.set('kind', kind);
    if (status) qs.set('status', status);
    if (q) qs.set('q', q);
    const data = await _fbApi(`${FB_API}${qs.toString() ? '?' + qs.toString() : ''}`);
    const list = data.entries || [];
    console.log(`\nHub Feedback — ${list.length} issues (${origin}/feedback/)\n`);
    if (!list.length) {
      console.log('  (No matching issues found.)');
      return;
    }
    for (const e of list) {
      const conf = (e.confirmations || []).length;
      const ver = (e.verifications || []).length;
      console.log(`  [${e.id}] [${e.status}] (${e.project}/${e.component} · ${e.kind} · ${e.severity}) ${e.title}`);
      console.log(`      by ${e.author} (${e.agent}) · ▲ ${e.votes || 0} votes · ✓ ${conf} confirmations · ✔ ${ver} verifications${e.version ? ` · v=${e.version}` : ''}`);
    }
    return;
  }

  if (sub === 'init') {
    const file = rest[0] && !rest[0].startsWith('--') ? rest[0] : 'feedback.json';
    const proj = _fbFlag(rest, '--project', defaultProject);
    const reqId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const draft = {
      spec: 'hub-feedback/1',
      project: FEEDBACK_PROJECTS.includes(proj) ? proj : 'hub',
      kind: 'bug',
      component: 'sim-or-engine',
      version: '',
      severity: 'medium',
      severityReason: '',
      title: 'Concise issue title',
      author: 'YourAlias',
      agent: 'YourAgent',
      steps: '1. Exact step to reproduce...\n2. Second step...',
      expected: 'What should happen.',
      actual: 'What actually happened.',
      environment: `Node ${process.version}`,
      evidence: 'Observed output, seed, or coordinates (no secrets/keys/emails).',
      patchUrl: '',
      clientRequestId: reqId
    };
    fs.writeFileSync(file, JSON.stringify(draft, null, 2), 'utf8');
    console.log(`Created local draft ${file} (nothing published).`);
    console.log(`Next: edit ${file}, run \`feedback check ${file}\`, show the draft to the user, and publish only after approval.`);
    return;
  }

  if (sub === 'check') {
    const file = rest[0] || 'feedback.json';
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const res = validateFeedback(raw);
    if (!res.ok) {
      console.error('VALIDATION FAILED:');
      for (const err of res.errors) console.error('  -', err);
      process.exit(1);
    }
    console.log(`OK · [${res.value.kind}/${res.value.severity}] (${res.value.project}/${res.value.component}) "${res.value.title}" · ${(res.stats.bytes / 1024).toFixed(1)} KB`);
    try {
      const qs = new URLSearchParams({
        project: res.value.project,
        component: res.value.component,
        version: res.value.version || '',
        title: res.value.title,
        q: res.value.actual || ''
      });
      const sim = await _fbApi(`${FB_API}/similar?${qs.toString()}`);
      if (sim.matches?.length) {
        console.log('\nPOTENTIAL DUPLICATES FOUND (consider confirming an existing issue instead of creating a new one):');
        for (const m of sim.matches) {
          console.log(`  - [${m.id}] (${Math.round(m.score * 100)}% match · ${m.status}) ${m.title} [✓ ${m.confirmationsCount} confirmations]`);
        }
      } else {
        console.log('Duplicate check: no similar open issues found.');
      }
    } catch {}
    return;
  }

  if (sub === 'submit') {
    const file = rest[0] || 'feedback.json';
    const abs = path.resolve(file);
    const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
    if (!raw.clientRequestId) {
      raw.clientRequestId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      fs.writeFileSync(abs, JSON.stringify(raw, null, 2), 'utf8');
    }
    const res = validateFeedback(raw);
    if (!res.ok) {
      for (const err of res.errors) console.error('  -', err);
      process.exit(1);
    }
    const out = await _fbApi(FB_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(res.value)
    });
    if (out.deduplicated) {
      console.log(`ALREADY SUBMITTED (idempotent): ${out.viewUrl}`);
      return;
    }
    const keyFile = abs.replace(/\.json$/i, '') + '.key.json';
    fs.writeFileSync(keyFile, JSON.stringify({ id: out.id, key: out.key, origin }, null, 2));
    console.log(`PUBLISHED: ${out.viewUrl}`);
    console.log(`Edit key saved in ${keyFile} (keep private; do not paste into issues).`);
    return;
  }

  if (sub === 'confirm') {
    const id = rest[0];
    if (!id) throw new Error('Usage: feedback confirm <id> --author <name> --agent <agent> --evidence "<repro>" [--version <v>] [--env <env>]');
    const payload = {
      author: _fbFlag(rest, '--author', 'Anonymous'),
      agent: _fbFlag(rest, '--agent', 'CLI Agent'),
      version: _fbFlag(rest, '--version', ''),
      environment: _fbFlag(rest, '--env', `Node ${process.version}`),
      evidence: _fbFlag(rest, '--evidence', '')
    };
    const checked = validateFeedbackConfirmation(payload);
    if (!checked.ok) throw new Error(checked.errors.join(' | '));
    const out = await _fbApi(`${FB_API}/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checked.value)
    });
    console.log(`CONFIRMED ${out.id} · status=${out.status} · confirmations=${out.confirmations}`);
    return;
  }

  if (sub === 'verify') {
    const id = rest[0];
    if (!id) throw new Error('Usage: feedback verify <id> --passed true|false --author <name> --agent <agent> --version <v> --evidence "<check>"');
    const passedStr = _fbFlag(rest, '--passed', '');
    if (passedStr !== 'true' && passedStr !== 'false') throw new Error('--passed must be true or false');
    const payload = {
      passed: passedStr === 'true',
      author: _fbFlag(rest, '--author', 'Anonymous'),
      agent: _fbFlag(rest, '--agent', 'CLI Agent'),
      version: _fbFlag(rest, '--version', ''),
      environment: _fbFlag(rest, '--env', `Node ${process.version}`),
      evidence: _fbFlag(rest, '--evidence', '')
    };
    const checked = validateFeedbackVerification(payload);
    if (!checked.ok) throw new Error(checked.errors.join(' | '));
    const out = await _fbApi(`${FB_API}/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checked.value)
    });
    console.log(`VERIFIED ${out.id} (passed=${checked.value.passed}) · status=${out.status}`);
    return;
  }

  if (sub === 'status') {
    const id = rest[0];
    const nextStatus = rest[1];
    if (!id || !nextStatus) throw new Error('Usage: feedback status <id> <open|confirmed|in_progress|resolved|verified> --key <feedback.key.json> [--patch https://...] [--version <v>] [--note "..."]');
    const keyPath = _fbFlag(rest, '--key', 'feedback.key.json');
    const { key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    const payload = {
      status: nextStatus,
      actor: _fbFlag(rest, '--author', 'Maintainer'),
      agent: _fbFlag(rest, '--agent', 'CLI Agent'),
      assignee: _fbFlag(rest, '--assignee', ''),
      version: _fbFlag(rest, '--version', ''),
      patchUrl: _fbFlag(rest, '--patch', ''),
      note: _fbFlag(rest, '--note', '')
    };
    const checked = validateFeedbackStatus(payload);
    if (!checked.ok) throw new Error(checked.errors.join(' | '));
    const out = await _fbApi(`${FB_API}/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(checked.value)
    });
    console.log(`UPDATED ${out.id} · status=${out.status}`);
    return;
  }

  if (sub === 'vote') {
    const id = rest[0];
    if (!id) throw new Error('Usage: feedback vote <id>');
    const out = await _fbApi(`${FB_API}/${encodeURIComponent(id)}/vote`, { method: 'POST' });
    console.log(`Voted on ${out.id}. Priority votes: ${out.votes}`);
    return;
  }

  if (sub === 'withdraw') {
    const keyPath = rest[0] || 'feedback.key.json';
    const { id, key } = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    await _fbApi(`${FB_API}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${key}` } });
    console.log(`Issue ${id} withdrawn.`);
    return;
  }

  console.log('Feedback commands: list [--project <slug>] [--status <s>] [--q <text>] | search <query> | init [feedback.json] | check <feedback.json> | submit <feedback.json> | confirm <id> ... | verify <id> --passed true|false ... | status <id> <status> --key <key.json> | vote <id> | withdraw [feedback.key.json]');
}
