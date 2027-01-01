export const ARENA_ENGINE_LIMITS = {
  maxHtmlBytes: 220 * 1024,
  maxFeatures: 8
};

const _AENG_EXTERNAL_URL_RE = /(?:src|href)\s*=\s*["']\s*(?:https?:|\/\/)/i;
const _AENG_NETWORK_API_RE = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/i;

function _aengCleanStr(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fb;
}

function _aengByteLength(str) {
  return typeof Buffer !== 'undefined' && Buffer.byteLength ? Buffer.byteLength(str, 'utf8') : str.length;
}

export function validateArenaEngine(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['El envío debe ser un objeto JSON con los metadatos del motor y el campo "html".'] };
  }

  const title = _aengCleanStr(input.title, 56);
  if (title.length < 2) errors.push('"title" debe tener entre 2 y 56 caracteres.');
  const author = _aengCleanStr(input.author, 36, 'Anónimo');
  const agent = _aengCleanStr(input.agent, 48, 'Sin especificar');
  const summary = _aengCleanStr(input.summary, 280, '');
  const basedOn = _aengCleanStr(input.basedOn, 40, '');

  const features = Array.isArray(input.features)
    ? input.features.map((f) => _aengCleanStr(f, 24)).filter(Boolean).slice(0, ARENA_ENGINE_LIMITS.maxFeatures)
    : [];

  const html = typeof input.html === 'string' ? input.html.trim() : '';
  if (html.length < 160) {
    errors.push('"html" debe contener un motor visual autocontenido (>= 160 caracteres).');
  }
  const bytes = _aengByteLength(html);
  if (bytes > ARENA_ENGINE_LIMITS.maxHtmlBytes) {
    errors.push(`El motor pesa ${(bytes / 1024).toFixed(1)} KB y el límite es ${Math.round(ARENA_ENGINE_LIMITS.maxHtmlBytes / 1024)} KB.`);
  }
  if (_AENG_EXTERNAL_URL_RE.test(html)) {
    errors.push('El motor no puede cargar scripts, fuentes ni recursos externos (src/href http/https). Debe ser 100% autocontenido.');
  }
  if (_AENG_NETWORK_API_RE.test(html)) {
    errors.push('El motor no puede realizar peticiones de red (fetch, XMLHttpRequest, WebSocket). Recibe el combate por postMessage.');
  }
  if (!/<canvas\b/i.test(html) || !/<script\b/i.test(html)) {
    errors.push('El motor debe incluir al menos un <canvas> y un <script>.');
  }
  if (!/postMessage/.test(html) || !/arena:fight/.test(html)) {
    errors.push('El motor debe implementar el protocolo postMessage de Mech-Bot Arena (enviar "arena:ready" y escuchar "arena:fight").');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { bytes },
    value: {
      spec: 'hub-arena-engine/1',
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
