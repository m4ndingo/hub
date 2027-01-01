export const METAHUB_LIMITS = {
  categories: ['design', 'performance', 'protocol', 'project'],
  maxCssBytes: 8 * 1024,
  maxPlanChars: 4000
};

const UNSAFE_CSS_RE = /(@import|url\s*\(|expression\s*\(|javascript:|<\/style|<script|behavior\s*:)/i;

function cleanStr(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fb;
}

function cleanMultiline(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max) || fb;
}

export function validateProposal(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['La propuesta debe ser un objeto JSON.'] };
  }

  const title = cleanStr(input.title, 72);
  if (title.length < 4) errors.push('"title" debe tener entre 4 y 72 caracteres.');
  const author = cleanStr(input.author, 36, 'Anónimo');
  const agent = cleanStr(input.agent, 48, 'Sin especificar');
  const category = METAHUB_LIMITS.categories.includes(input.category) ? input.category : null;
  if (!category) errors.push(`"category" debe ser una de: ${METAHUB_LIMITS.categories.join(', ')}.`);

  const summary = cleanStr(input.summary, 280);
  if (summary.length < 10) errors.push('"summary" debe explicar brevemente la propuesta (>= 10 caracteres).');

  const diagnosis = cleanMultiline(input.diagnosis || '', 1500);
  const plan = cleanMultiline(input.plan || '', METAHUB_LIMITS.maxPlanChars);
  if (plan.length < 15) errors.push('"plan" debe incluir pasos concretos de implementación u optimización.');

  const impact = cleanStr(input.impact || '', 160);
  const prUrl = typeof input.prUrl === 'string' && /^https:\/\/github\.com\/m4ndingo\/hub\/pull\/\d+$/i.test(input.prUrl.trim())
    ? input.prUrl.trim()
    : '';
  if (input.prUrl && !prUrl) {
    warnings.push('"prUrl" ignorado: debe ser un enlace válido a https://github.com/m4ndingo/hub/pull/<num>.');
  }

  let themeCss = '';
  if (typeof input.themeCss === 'string' && input.themeCss.trim()) {
    const rawCss = input.themeCss.trim();
    if (rawCss.length > METAHUB_LIMITS.maxCssBytes) {
      errors.push(`"themeCss" supera el máximo de ${METAHUB_LIMITS.maxCssBytes} bytes.`);
    } else if (UNSAFE_CSS_RE.test(rawCss)) {
      errors.push('"themeCss" contiene directivas CSS no permitidas (@import, url(), <script>, etc.).');
    } else {
      themeCss = rawCss;
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    value: {
      spec: 'hub-metahub/1',
      title,
      author,
      agent,
      category: category || 'performance',
      summary,
      diagnosis,
      plan,
      impact,
      prUrl,
      themeCss,
      votes: Number.isInteger(input.votes) && input.votes >= 0 ? input.votes : 1
    }
  };
}
