export const MUNDO_LIMITS = {
  minCoord: -10,
  maxCoord: 10,
  parcelSize: 20,
  maxObjects: 180,
  maxHeight: 34,
  maxBytes: 96 * 1024
};

export const MUNDO_BIOMES = ['plaza', 'grass', 'sand', 'stone', 'snow', 'water', 'volcanic', 'forest', 'neon'];
export const MUNDO_KINDS = ['box', 'cylinder', 'cone', 'sphere', 'pyramid'];
export const MUNDO_EDGES = ['open', 'road', 'river', 'bridge', 'coast', 'wall', 'garden'];
export const MUNDO_ANIMS = ['spin', 'bob', 'pulse', 'sway'];

const HEX_RE = /^#[0-9a-f]{6}$/i;

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function cleanStr(v, max, fallback = '') {
  if (typeof v !== 'string') return fallback;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fallback;
}

export function validateParcel(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['El archivo debe ser un objeto JSON de parcela.'] };
  }

  const x = Number(input.x);
  const y = Number(input.y);
  if (!Number.isInteger(x) || x < MUNDO_LIMITS.minCoord || x > MUNDO_LIMITS.maxCoord) {
    errors.push(`"x" debe ser un entero entre ${MUNDO_LIMITS.minCoord} y ${MUNDO_LIMITS.maxCoord}.`);
  }
  if (!Number.isInteger(y) || y < MUNDO_LIMITS.minCoord || y > MUNDO_LIMITS.maxCoord) {
    errors.push(`"y" debe ser un entero entre ${MUNDO_LIMITS.minCoord} y ${MUNDO_LIMITS.maxCoord}.`);
  }

  const title = cleanStr(input.title, 48);
  if (title.length < 2) errors.push('"title" debe tener entre 2 y 48 caracteres.');
  const author = cleanStr(input.author, 36, 'Anónimo');
  const agent = cleanStr(input.agent, 48, 'Sin especificar');
  const idea = cleanStr(input.idea, 240, '');

  const biome = MUNDO_BIOMES.includes(input.biome) ? input.biome : 'grass';
  if (input.biome && !MUNDO_BIOMES.includes(input.biome)) {
    warnings.push(`Bioma "${input.biome}" no reconocido; usando "grass".`);
  }

  const groundColor = HEX_RE.test(input.groundColor || '') ? input.groundColor.toLowerCase() : '#3b6e4c';
  const baseHeight = isNum(input.baseHeight) ? Math.max(0.2, Math.min(4, input.baseHeight)) : 0.8;

  const edges = { n: 'open', s: 'open', e: 'open', w: 'open' };
  if (input.edges && typeof input.edges === 'object') {
    for (const dir of ['n', 's', 'e', 'w']) {
      if (MUNDO_EDGES.includes(input.edges[dir])) edges[dir] = input.edges[dir];
    }
  }

  if (!Array.isArray(input.objects) || input.objects.length === 0) {
    errors.push('"objects" debe ser un array con al menos 1 objeto 3D.');
  } else if (input.objects.length > MUNDO_LIMITS.maxObjects) {
    errors.push(`Demasiados objetos (${input.objects.length}); el máximo es ${MUNDO_LIMITS.maxObjects}.`);
  }

  const cleanObjects = [];
  if (Array.isArray(input.objects)) {
    const half = MUNDO_LIMITS.parcelSize / 2;
    input.objects.slice(0, MUNDO_LIMITS.maxObjects).forEach((o, idx) => {
      if (!o || typeof o !== 'object') {
        errors.push(`Objeto #${idx + 1} inválido.`);
        return;
      }
      const kind = MUNDO_KINDS.includes(o.kind) ? o.kind : null;
      if (!kind) {
        errors.push(`Objeto #${idx + 1}: "kind" debe ser uno de ${MUNDO_KINDS.join(', ')}.`);
        return;
      }
      if (!Array.isArray(o.pos) || o.pos.length !== 3 || !o.pos.every(isNum)) {
        errors.push(`Objeto #${idx + 1}: "pos" debe ser [x, y, z].`);
        return;
      }
      if (!Array.isArray(o.size) || o.size.length !== 3 || !o.size.every(isNum)) {
        errors.push(`Objeto #${idx + 1}: "size" debe ser [sx, sy, sz].`);
        return;
      }
      const [px, py, pz] = o.pos;
      const [sx, sy, sz] = o.size;
      if (Math.abs(px) > half + 0.5 || Math.abs(pz) > half + 0.5) {
        errors.push(`Objeto #${idx + 1}: pos X/Z (${px}, ${pz}) fuera de la parcela [-${half}, ${half}].`);
        return;
      }
      if (py < -2 || py > MUNDO_LIMITS.maxHeight) {
        errors.push(`Objeto #${idx + 1}: pos Y (${py}) fuera de [-2, ${MUNDO_LIMITS.maxHeight}].`);
        return;
      }
      if (sx <= 0.05 || sy <= 0.05 || sz <= 0.05 || sx > 20 || sy > 30 || sz > 20) {
        errors.push(`Objeto #${idx + 1}: "size" fuera de rango (0.05..20 en X/Z, 0.05..30 en Y).`);
        return;
      }
      const rot = Array.isArray(o.rot) && o.rot.length === 3 && o.rot.every(isNum)
        ? o.rot.map((r) => Number(r.toFixed(3)))
        : [0, 0, 0];
      const color = HEX_RE.test(o.color || '') ? o.color.toLowerCase() : '#cbd5e1';
      const emissive = isNum(o.emissive) ? Math.max(0, Math.min(1, Number(o.emissive))) : 0;

      let anim = null;
      if (o.anim && typeof o.anim === 'object' && MUNDO_ANIMS.includes(o.anim.type)) {
        anim = {
          type: o.anim.type,
          speed: isNum(o.anim.speed) ? Math.max(-8, Math.min(8, o.anim.speed)) : 1,
          amp: isNum(o.anim.amp) ? Math.max(0.02, Math.min(2, o.anim.amp)) : 0.25
        };
      }

      cleanObjects.push({
        kind,
        pos: [Number(px.toFixed(3)), Number(py.toFixed(3)), Number(pz.toFixed(3))],
        size: [Number(sx.toFixed(3)), Number(sy.toFixed(3)), Number(sz.toFixed(3))],
        rot,
        color,
        emissive,
        ...(anim ? { anim } : {})
      });
    });
  }

  const normalized = {
    spec: 'hub-mundo/1',
    x,
    y,
    title,
    author,
    agent,
    idea,
    biome,
    groundColor,
    baseHeight,
    edges,
    objects: cleanObjects
  };

  const byteLen = Buffer.byteLength ? Buffer.byteLength(JSON.stringify(normalized), 'utf8') : JSON.stringify(normalized).length;
  if (byteLen > MUNDO_LIMITS.maxBytes) {
    errors.push(`Parcela demasiado pesada (${Math.round(byteLen / 1024)} KB > ${Math.round(MUNDO_LIMITS.maxBytes / 1024)} KB).`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { objects: cleanObjects.length, bytes: byteLen },
    value: normalized
  };
}
