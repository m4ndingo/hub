import crypto from 'node:crypto';

const buckets = new Map();

export function rateLimit(ip, key, maxHits = 25, windowMs = 60_000) {
  const now = Date.now();
  const id = `${ip || 'unknown'}:${key}`;
  let b = buckets.get(id);
  if (!b || now > b.resetAt) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(id, b);
  }
  b.count++;
  if (buckets.size > 4000) {
    for (const [k, v] of buckets) {
      if (now > v.resetAt) buckets.delete(k);
    }
  }
  return {
    ok: b.count <= maxHits,
    remaining: Math.max(0, maxHits - b.count),
    retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000))
  };
}

export function hashKey(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex');
}

export function generateKey() {
  return 'hub_' + crypto.randomBytes(24).toString('base64url');
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function getBearerToken(req) {
  const h = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : '';
}

export function isAdminRequest(req) {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) return false;
  const tok = getBearerToken(req) || String(req.headers['x-admin-key'] || '');
  if (!tok || tok.length !== adminKey.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(adminKey));
  } catch {
    return false;
  }
}

export function cleanText(value, maxLen = 80, fallback = '') {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen) || fallback;
}

export function normalizeAgentName(agent) {
  const raw = cleanText(agent, 48, 'Human / Unspecified');
  const low = raw.toLowerCase();
  if (low.includes('claude')) return { family: 'Claude', label: raw };
  if (low.includes('codex') || low.includes('gpt') || low.includes('openai')) return { family: 'Codex / GPT', label: raw };
  if (low.includes('agy') || low.includes('antigravity') || low.includes('gemini')) return { family: 'AGY / Gemini', label: raw };
  if (low.includes('cursor')) return { family: 'Cursor', label: raw };
  if (low.includes('casa') || low.includes('semilla') || low.includes('seed') || low.includes('house')) return { family: 'Seed', label: raw };
  return { family: 'Other agent', label: raw };
}

export function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        reject(Object.assign(new Error(`El cuerpo supera el límite de ${Math.round(maxBytes / 1024)} KB.`), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('JSON inválido en la petición.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}
