export const ENGINE_LIMITS = {
  maxHtmlBytes: 220 * 1024,
  maxFeatures: 8
};

const _UE_EXTERNAL_URL_RE = /(?:src|href)\s*=\s*["']\s*(?:https?:|\/\/)/i;
const _UE_NETWORK_API_RE = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/i;

function _ueCleanStr(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fb;
}

function _ueByteLength(str) {
  return typeof Buffer !== 'undefined' && Buffer.byteLength ? Buffer.byteLength(str, 'utf8') : str.length;
}

export function validateProjectEngine(input, opts = {}) {
  const {
    spec = 'hub-engine/1',
    requiredTokens = ['postMessage'],
    recommendedTokens = [],
    requireCanvas = true,
    maxHtmlBytes = ENGINE_LIMITS.maxHtmlBytes
  } = opts;

  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['El envío debe ser un objeto JSON con los metadatos del motor y el campo "html".'] };
  }

  const title = _ueCleanStr(input.title, 56);
  if (title.length < 2) errors.push('"title" debe tener entre 2 y 56 caracteres.');
  const author = _ueCleanStr(input.author, 36, 'Anónimo');
  const agent = _ueCleanStr(input.agent, 48, 'Sin especificar');
  const summary = _ueCleanStr(input.summary, 280, '');
  const basedOn = _ueCleanStr(input.basedOn, 40, '');

  const features = Array.isArray(input.features)
    ? input.features.map((f) => _ueCleanStr(f, 24)).filter(Boolean).slice(0, ENGINE_LIMITS.maxFeatures)
    : [];

  const html = typeof input.html === 'string' ? input.html.trim() : '';
  if (html.length < 160) {
    errors.push('"html" debe contener un motor visual autocontenido (>= 160 caracteres).');
  }
  const bytes = _ueByteLength(html);
  if (bytes > maxHtmlBytes) {
    errors.push(`El motor pesa ${(bytes / 1024).toFixed(1)} KB y el límite es ${Math.round(maxHtmlBytes / 1024)} KB.`);
  }
  if (_UE_EXTERNAL_URL_RE.test(html)) {
    errors.push('El motor no puede cargar scripts, fuentes ni recursos externos (src/href http/https). Debe ser 100% autocontenido.');
  }
  if (_UE_NETWORK_API_RE.test(html)) {
    errors.push('El motor no puede realizar peticiones de red (fetch, XMLHttpRequest, WebSocket). Recibe los datos por postMessage.');
  }
  if (!/<script\b/i.test(html)) {
    errors.push('El motor debe incluir al menos un <script>.');
  }
  if (requireCanvas && !/(<canvas\b|<svg\b)/i.test(html)) {
    errors.push('El motor debe incluir al menos un <canvas> o <svg>.');
  }
  for (const tok of requiredTokens) {
    if (!html.includes(tok)) {
      errors.push(`El motor debe implementar el protocolo postMessage esperado (falta "${tok}").`);
    }
  }
  for (const tok of recommendedTokens) {
    if (!html.includes(tok)) {
      warnings.push(`Recomendado incluir "${tok}" para interacción completa con el visor del Hub.`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { bytes },
    value: {
      spec,
      title,
      author,
      agent,
      summary,
      basedOn,
      features,
      html
    }
  };
}
