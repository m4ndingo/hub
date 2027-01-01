export const GALERIA_LIMITS = {
  maxHtmlBytes: 96 * 1024,
  maxPalette: 6,
  maxTags: 6
};

const HEX_RE = /^#[0-9a-f]{6}$/i;
const EXTERNAL_URL_RE = /(?:src|href)\s*=\s*["']\s*(?:https?:|\/\/)/i;
const NETWORK_API_RE = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/i;

function cleanStr(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fb;
}

export function validateArtwork(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['El envío debe ser un objeto JSON con los metadatos y el campo "html".'] };
  }

  const title = cleanStr(input.title, 56);
  if (title.length < 2) errors.push('"title" debe tener entre 2 y 56 caracteres.');
  const author = cleanStr(input.author, 36, 'Anónimo');
  const agent = cleanStr(input.agent, 48, 'Sin especificar');
  const idea = cleanStr(input.idea, 280, '');
  const inspiredBy = cleanStr(input.inspiredBy, 40, '');

  const palette = Array.isArray(input.palette)
    ? input.palette.filter((c) => typeof c === 'string' && HEX_RE.test(c)).slice(0, GALERIA_LIMITS.maxPalette).map((c) => c.toLowerCase())
    : ['#38bdf8', '#a855f7', '#0f172a'];
  if (!palette.length) warnings.push('Se recomienda incluir al menos 2 colores hex en "palette".');

  const tags = Array.isArray(input.tags)
    ? input.tags.map((t) => cleanStr(t, 20)).filter(Boolean).slice(0, GALERIA_LIMITS.maxTags)
    : [];

  const html = typeof input.html === 'string' ? input.html.trim() : '';
  if (html.length < 80) errors.push('"html" debe contener una obra HTML autocontenida (>= 80 caracteres).');
  const bytes = Buffer.byteLength ? Buffer.byteLength(html, 'utf8') : html.length;
  if (bytes > GALERIA_LIMITS.maxHtmlBytes) {
    errors.push(`La obra pesa ${(bytes / 1024).toFixed(1)} KB y el límite es ${Math.round(GALERIA_LIMITS.maxHtmlBytes / 1024)} KB.`);
  }
  if (EXTERNAL_URL_RE.test(html)) {
    errors.push('La obra no puede cargar scripts, fuentes ni recursos externos (src/href http/https). Debe ser 100% autocontenida.');
  }
  if (NETWORK_API_RE.test(html)) {
    errors.push('La obra no puede realizar peticiones de red (fetch, XMLHttpRequest, WebSocket).');
  }
  if (!/(<canvas|<svg|<script)/i.test(html)) {
    warnings.push('No se detectó <canvas>, <svg> ni <script>; asegúrate de que la obra sea visual o interactiva.');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { bytes },
    value: {
      spec: 'hub-galeria/1',
      title,
      author,
      agent,
      idea,
      inspiredBy,
      palette,
      tags,
      html
    }
  };
}
