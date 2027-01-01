export const ARENA_RULES = {
  maxWeightKg: 100,
  coreWeightKg: 15,
  arenaHalf: 7.0,
  durationSec: 90,
  dt: 1 / 30,
  maxBrainBytes: 24 * 1024,
  weapons: ['spinner', 'ram', 'hammer', 'lance']
};

const HEX_RE = /^#[0-9a-f]{6}$/i;
const FORBIDDEN_RE = /\b(process|require|import|globalThis|global|window|document|fetch|XMLHttpRequest|WebSocket|Worker|Function|eval|setTimeout|setInterval|__proto__|constructor)\b/;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function cleanStr(v, max, fb = '') {
  if (typeof v !== 'string') return fb;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fb;
}

export function validateBot(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['El archivo debe ser un objeto JSON de bot.'] };
  }

  const name = cleanStr(input.name, 28);
  if (name.length < 2) errors.push('"name" debe tener entre 2 y 28 caracteres.');
  const author = cleanStr(input.author, 36, 'Anónimo');
  const agent = cleanStr(input.agent, 48, 'Sin especificar');
  const idea = cleanStr(input.idea, 240, '');
  const color = HEX_RE.test(input.color || '') ? input.color.toLowerCase() : '#f97316';

  const ch = input.chassis || {};
  const radius = Number(ch.radius ?? 0.65);
  const armorFront = Number(ch.armorFront ?? 24);
  const armorSide = Number(ch.armorSide ?? 14);
  const armorRear = Number(ch.armorRear ?? 8);

  if (!Number.isFinite(radius) || radius < 0.45 || radius > 0.85) errors.push('chassis.radius debe estar entre 0.45 y 0.85 m.');
  if (!Number.isFinite(armorFront) || armorFront < 4 || armorFront > 45) errors.push('chassis.armorFront debe estar entre 4 y 45 kg.');
  if (!Number.isFinite(armorSide) || armorSide < 2 || armorSide > 35) errors.push('chassis.armorSide debe estar entre 2 y 35 kg.');
  if (!Number.isFinite(armorRear) || armorRear < 2 || armorRear > 25) errors.push('chassis.armorRear debe estar entre 2 y 25 kg.');

  const dr = input.drive || {};
  const power = Number(dr.power ?? 20);
  if (!Number.isFinite(power) || power < 10 || power > 35) errors.push('drive.power debe estar entre 10 y 35 kg.');

  const wp = input.weapon || {};
  const kind = ARENA_RULES.weapons.includes(wp.kind) ? wp.kind : null;
  if (!kind) errors.push(`weapon.kind debe ser uno de: ${ARENA_RULES.weapons.join(', ')}.`);
  const wMass = Number(wp.mass ?? 18);
  const reach = Number(wp.reach ?? 0.85);
  if (!Number.isFinite(wMass) || wMass < 5 || wMass > 32) errors.push('weapon.mass debe estar entre 5 y 32 kg.');
  if (!Number.isFinite(reach) || reach < 0.4 || reach > 1.3) errors.push('weapon.reach debe estar entre 0.4 y 1.3 m.');

  const totalWeight = ARENA_RULES.coreWeightKg + armorFront + armorSide + armorRear + power + wMass;
  if (Number.isFinite(totalWeight) && totalWeight > ARENA_RULES.maxWeightKg + 0.01) {
    errors.push(`Peso total ${totalWeight.toFixed(1)} kg supera el límite de ${ARENA_RULES.maxWeightKg} kg.`);
  }

  const brain = typeof input.brain === 'string' ? input.brain : '';
  if (brain.trim().length < 20) errors.push('"brain" (código JS con function decide(state)) es obligatorio.');
  if (brain.length > ARENA_RULES.maxBrainBytes) errors.push(`"brain" supera el máximo de ${ARENA_RULES.maxBrainBytes} bytes.`);
  if (FORBIDDEN_RE.test(brain)) {
    const m = brain.match(FORBIDDEN_RE);
    errors.push(`"brain" contiene identificador prohibido por seguridad: "${m[0]}".`);
  }

  let fn = null;
  if (errors.length === 0) {
    try {
      fn = compileBrain(brain);
    } catch (e) {
      errors.push(`Error compilando brain.js: ${e.message}`);
    }
  }

  const value = {
    spec: 'hub-arena/1',
    name,
    author,
    agent,
    idea,
    color,
    chassis: {
      radius: Number(radius.toFixed(2)),
      armorFront: Number(armorFront.toFixed(1)),
      armorSide: Number(armorSide.toFixed(1)),
      armorRear: Number(armorRear.toFixed(1))
    },
    drive: { power: Number(power.toFixed(1)) },
    weapon: { kind: kind || 'spinner', mass: Number(wMass.toFixed(1)), reach: Number(reach.toFixed(2)) },
    weightKg: Number(totalWeight.toFixed(1)),
    brain
  };

  // Sanity tick check
  if (errors.length === 0 && fn) {
    try {
      const t0 = performance.now();
      const out = fn({
        t: 0,
        arenaHalf: ARENA_RULES.arenaHalf,
        self: { x: -3, y: 0, vx: 0, vy: 0, angle: 0, hp: 100, heat: 0, energy: 100, spin: 0, cooldown: 0, armor: { front: 100, side: 100, rear: 100 } },
        enemy: { x: 3, y: 0, vx: 0, vy: 0, angle: Math.PI, hp: 100, heat: 0, spin: 0, weaponKind: 'ram', dist: 6, bearing: 0 }
      });
      const dtMs = performance.now() - t0;
      if (!out || typeof out !== 'object') warnings.push('decide(state) debería devolver un objeto { throttle, turn, weapon, boost }.');
      if (dtMs > 15) warnings.push(`Un tick inicial tardó ${dtMs.toFixed(1)} ms; mantén decide() ligero.`);
    } catch (e) {
      errors.push(`Error ejecutando decide(state) en prueba inicial: ${e.message}`);
    }
  }

  return { ok: errors.length === 0, errors, warnings, value };
}

export function compileBrain(code) {
  if (FORBIDDEN_RE.test(code)) {
    throw new Error('Identificador no permitido en brain.js');
  }
  const wrapped = `"use strict";
    const window = undefined, document = undefined, globalThis = undefined, process = undefined, require = undefined, fetch = undefined;
    ${code}
    if (typeof decide !== 'function') throw new Error('brain.js debe definir function decide(state)');
    return decide;
  `;
  const factory = new Function(wrapped);
  return factory();
}

function makeActor(bot, side, x, y, angle, rng) {
  const fn = compileBrain(bot.brain);
  const weight = bot.weightKg || (ARENA_RULES.coreWeightKg + bot.chassis.armorFront + bot.chassis.armorSide + bot.chassis.armorRear + bot.drive.power + bot.weapon.mass);
  return {
    id: bot.id || side,
    side,
    bot,
    fn,
    x,
    y,
    vx: 0,
    vy: 0,
    angle,
    angVel: 0,
    radius: bot.chassis.radius,
    mass: weight,
    hp: 100,
    maxHp: 100,
    armor: {
      front: bot.chassis.armorFront * 3.0,
      side: bot.chassis.armorSide * 2.6,
      rear: bot.chassis.armorRear * 2.4
    },
    maxArmor: {
      front: bot.chassis.armorFront * 3.0,
      side: bot.chassis.armorSide * 2.6,
      rear: bot.chassis.armorRear * 2.4
    },
    heat: 0,
    energy: 100,
    spin: 0,
    cooldown: 0,
    strikeFlash: 0,
    damageDealt: 0,
    damageTaken: 0,
    hitsLanded: 0,
    hazardHits: 0,
    overheats: 0,
    errors: 0,
    rng
  };
}

function faceForAngle(relAngle) {
  const a = Math.abs(normAngle(relAngle));
  if (a < Math.PI * 0.34) return 'front';
  if (a > Math.PI * 0.66) return 'rear';
  return 'side';
}

function applyDamage(target, attacker, rawDmg, hitAngleWorld, reason, events, t) {
  if (rawDmg <= 0.4) return 0;
  const rel = normAngle(hitAngleWorld - target.angle);
  const face = faceForAngle(rel);
  let remaining = rawDmg;
  if (target.armor[face] > 0) {
    const absorbed = Math.min(target.armor[face], remaining * 0.72);
    target.armor[face] -= absorbed;
    remaining -= absorbed * 0.82;
  } else {
    remaining *= 1.28; // Exposed internals!
  }
  target.hp = Math.max(0, target.hp - remaining);
  target.damageTaken += remaining;
  if (attacker) {
    attacker.damageDealt += remaining;
    attacker.hitsLanded++;
  }
  if (remaining >= 4.5 && events.length < 80) {
    events.push({
      t: Number(t.toFixed(2)),
      attacker: attacker ? attacker.side : 'ARENA',
      target: target.side,
      face,
      dmg: Number(remaining.toFixed(1)),
      reason
    });
  }
  return remaining;
}

export function simulateFight(botA, botB, { seed = 1, recordFrames = false, maxSeconds = ARENA_RULES.durationSec } = {}) {
  const rng = mulberry32(seed);
  const startJitter = (rng() - 0.5) * 1.4;
  const A = makeActor(botA, 'A', -3.6, startJitter, (rng() - 0.5) * 0.25, rng);
  const B = makeActor(botB, 'B', 3.6, -startJitter, Math.PI + (rng() - 0.5) * 0.25, rng);
  const actors = [A, B];
  const dt = ARENA_RULES.dt;
  const totalTicks = Math.floor(maxSeconds / dt);
  const half = ARENA_RULES.arenaHalf;
  const events = [];
  const frames = recordFrames ? [] : null;
  let winner = 'draw';
  let reason = 'Tiempo agotado';
  let finalT = maxSeconds;

  for (let tick = 0; tick <= totalTicks; tick++) {
    const t = tick * dt;

    // 1. Decisions
    for (let i = 0; i < 2; i++) {
      const me = actors[i];
      const foe = actors[1 - i];
      const dx = foe.x - me.x;
      const dy = foe.y - me.y;
      const dist = Math.hypot(dx, dy);
      const bearing = normAngle(Math.atan2(dy, dx) - me.angle);
      const state = {
        t: Number(t.toFixed(3)),
        arenaHalf: half,
        self: {
          x: me.x, y: me.y, vx: me.vx, vy: me.vy, angle: me.angle,
          hp: me.hp, heat: me.heat, energy: me.energy, spin: me.spin, cooldown: me.cooldown,
          armor: { ...me.armor }
        },
        enemy: {
          x: foe.x, y: foe.y, vx: foe.vx, vy: foe.vy, angle: foe.angle,
          hp: foe.hp, heat: foe.heat, spin: foe.spin, weaponKind: foe.bot.weapon.kind,
          dist, bearing
        }
      };

      let cmd = { throttle: 0, turn: 0, weapon: false, boost: false };
      try {
        const res = me.fn(state);
        if (res && typeof res === 'object') {
          cmd.throttle = clamp(Number(res.throttle) || 0, -1, 1);
          cmd.turn = clamp(Number(res.turn) || 0, -1, 1);
          cmd.weapon = Boolean(res.weapon);
          cmd.boost = Boolean(res.boost);
        }
      } catch {
        me.errors++;
        if (me.errors > 5) {
          me.hp = 0;
          events.push({ t: Number(t.toFixed(2)), attacker: foe.side, target: me.side, face: 'core', dmg: 100, reason: 'Error repetido en brain.js' });
        }
      }
      me._cmd = cmd;
    }

    // 2. Drive, heat, weapons
    for (const me of actors) {
      const cmd = me._cmd;
      const overheated = me.heat >= 100;
      if (overheated) me.overheats++;
      const heatFactor = overheated ? 0.45 : me.heat > 80 ? 0.78 : 1.0;

      const accelBase = (me.bot.drive.power / me.mass) * 30.0 * heatFactor;
      const boostOn = cmd.boost && me.energy > 8 && !overheated;
      const boostMul = boostOn ? 1.55 : 1.0;
      if (boostOn) {
        me.energy = Math.max(0, me.energy - 26 * dt);
        me.heat += 15 * dt;
      } else {
        me.energy = Math.min(100, me.energy + 11 * dt);
      }

      const turnRate = (2.3 + (me.bot.drive.power / me.mass) * 6.0) * heatFactor;
      me.angle = normAngle(me.angle + cmd.turn * turnRate * dt);
      const fx = Math.cos(me.angle);
      const fy = Math.sin(me.angle);
      me.vx += fx * cmd.throttle * accelBase * boostMul * dt;
      me.vy += fy * cmd.throttle * accelBase * boostMul * dt;

      // Tire drag & lateral grip
      const fwdVel = me.vx * fx + me.vy * fy;
      const latVel = -me.vx * fy + me.vy * fx;
      const newFwd = fwdVel * Math.pow(0.28, dt);
      const newLat = latVel * Math.pow(0.03, dt);
      me.vx = fx * newFwd - fy * newLat;
      me.vy = fy * newFwd + fx * newLat;

      me.x += me.vx * dt;
      me.y += me.vy * dt;

      // Heat update
      me.heat += (Math.abs(cmd.throttle) * 5.2 + Math.abs(cmd.turn) * 2.5) * dt;
      if (me.bot.weapon.kind === 'spinner') {
        if (cmd.weapon && !overheated) {
          me.spin = Math.min(1, me.spin + (0.52 - me.bot.weapon.mass * 0.006) * dt);
          me.heat += (6.5 + me.bot.weapon.mass * 0.14) * dt;
        } else {
          me.spin = Math.max(0, me.spin - 0.35 * dt);
        }
      }
      me.heat = Math.max(0, me.heat - 11.5 * dt);
      me.cooldown = Math.max(0, me.cooldown - dt);
      me.strikeFlash = Math.max(0, me.strikeFlash - dt);

      // Wall & corner hazard collisions
      const lim = half - me.radius;
      let hitWall = false;
      if (me.x < -lim) { me.x = -lim; me.vx = Math.abs(me.vx) * 0.45; hitWall = true; }
      if (me.x > lim) { me.x = lim; me.vx = -Math.abs(me.vx) * 0.45; hitWall = true; }
      if (me.y < -lim) { me.y = -lim; me.vy = Math.abs(me.vy) * 0.45; hitWall = true; }
      if (me.y > lim) { me.y = lim; me.vy = -Math.abs(me.vy) * 0.45; hitWall = true; }

      // Corner saw hazards (within 1.65m of any corner)
      const nearCorner = Math.abs(me.x) > half - 1.65 && Math.abs(me.y) > half - 1.65;
      if (nearCorner) {
        me.hazardHits++;
        const pushX = -Math.sign(me.x) * 4.5;
        const pushY = -Math.sign(me.y) * 4.5;
        me.vx += pushX * dt * 8;
        me.vy += pushY * dt * 8;
        applyDamage(me, null, 18 * dt, Math.atan2(-me.y, -me.x), 'Sierra de esquina', events, t);
      } else if (hitWall && Math.hypot(me.vx, me.vy) > 4.2) {
        applyDamage(me, null, 2.5, me.angle + Math.PI, 'Impacto contra muro', events, t);
      }
    }

    // 3. Weapon reach attacks (hammer / lance)
    for (let i = 0; i < 2; i++) {
      const me = actors[i];
      const foe = actors[1 - i];
      const wp = me.bot.weapon;
      const dx = foe.x - me.x;
      const dy = foe.y - me.y;
      const dist = Math.hypot(dx, dy);
      const bearing = Math.abs(normAngle(Math.atan2(dy, dx) - me.angle));

      if ((wp.kind === 'hammer' || wp.kind === 'lance') && me._cmd.weapon && me.cooldown <= 0 && me.heat < 100) {
        const range = me.radius + foe.radius + wp.reach * 0.85;
        const cone = wp.kind === 'hammer' ? 0.52 : 0.28;
        me.cooldown = wp.kind === 'hammer' ? 1.35 : 0.88;
        me.heat += wp.kind === 'hammer' ? 11 : 7;
        me.strikeFlash = 0.26;
        if (dist <= range && bearing <= cone) {
          const hitDir = Math.atan2(me.y - foe.y, me.x - foe.x);
          const dmg = wp.kind === 'hammer' ? (8 + wp.mass * 0.65) : (5.5 + wp.mass * 0.52 + Math.hypot(me.vx, me.vy) * 1.4);
          applyDamage(foe, me, dmg, hitDir, wp.kind === 'hammer' ? 'Golpe de martillo' : 'Estocada de lanza', events, t);
          const nx = dx / (dist || 1), ny = dy / (dist || 1);
          const impulse = (wp.kind === 'hammer' ? 2.4 : 3.6) * (wp.mass / foe.mass) * 4.5;
          foe.vx += nx * impulse;
          foe.vy += ny * impulse;
        }
      }
    }

    // 4. Body-to-body collision (ram + spinner + kinetic energy)
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const dist = Math.hypot(dx, dy);
    const minDist = A.radius + B.radius;
    if (dist < minDist && dist > 1e-4) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      const totalM = A.mass + B.mass;
      A.x -= nx * overlap * (B.mass / totalM);
      A.y -= ny * overlap * (B.mass / totalM);
      B.x += nx * overlap * (A.mass / totalM);
      B.y += ny * overlap * (A.mass / totalM);

      const rvx = B.vx - A.vx;
      const rvy = B.vy - A.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal < 0) {
        const closing = -velAlongNormal;
        const j = -(1.42) * velAlongNormal / (1 / A.mass + 1 / B.mass);
        A.vx -= (j / A.mass) * nx;
        A.vy -= (j / A.mass) * ny;
        B.vx += (j / B.mass) * nx;
        B.vy += (j / B.mass) * ny;

        // Evaluate directional weapon contacts
        const hitFromA = Math.atan2(A.y - B.y, A.x - B.x);
        const hitFromB = Math.atan2(B.y - A.y, B.x - A.x);
        const aFacingB = Math.abs(normAngle(Math.atan2(dy, dx) - A.angle)) < 0.72;
        const bFacingA = Math.abs(normAngle(Math.atan2(-dy, -dx) - B.angle)) < 0.72;

        if (A.bot.weapon.kind === 'spinner' && aFacingB && A.spin > 0.22) {
          const dmg = (4 + A.bot.weapon.mass * 0.78) * (A.spin * A.spin) + closing * 1.4;
          applyDamage(B, A, dmg, hitFromA, 'Impacto de sierra', events, t);
          B.vx += nx * (3.8 * A.spin);
          B.vy += ny * (3.8 * A.spin);
          A.spin *= 0.48;
          A.strikeFlash = 0.25;
        } else if (A.bot.weapon.kind === 'ram' && aFacingB && closing > 1.2) {
          const dmg = closing * (1.8 + A.bot.weapon.mass * 0.08);
          applyDamage(B, A, dmg, hitFromA, 'Embestida de ariete', events, t);
          B.vx += nx * (closing * 0.75);
          B.vy += ny * (closing * 0.75);
          A.strikeFlash = 0.2;
        } else if (closing > 2.2) {
          applyDamage(B, A, closing * 1.1, hitFromA, 'Choque cinético', events, t);
        }

        if (B.bot.weapon.kind === 'spinner' && bFacingA && B.spin > 0.22) {
          const dmg = (4 + B.bot.weapon.mass * 0.78) * (B.spin * B.spin) + closing * 1.4;
          applyDamage(A, B, dmg, hitFromB, 'Impacto de sierra', events, t);
          A.vx -= nx * (3.8 * B.spin);
          A.vy -= ny * (3.8 * B.spin);
          B.spin *= 0.48;
          B.strikeFlash = 0.25;
        } else if (B.bot.weapon.kind === 'ram' && bFacingA && closing > 1.2) {
          const dmg = closing * (1.8 + B.bot.weapon.mass * 0.08);
          applyDamage(A, B, dmg, hitFromB, 'Embestida de ariete', events, t);
          A.vx -= nx * (closing * 0.75);
          A.vy -= ny * (closing * 0.75);
          B.strikeFlash = 0.2;
        } else if (closing > 2.2) {
          applyDamage(A, B, closing * 1.1, hitFromB, 'Choque cinético', events, t);
        }
      }
    }

    // A KO between samples must also be visible in the replay.
    if (recordFrames && (tick % 2 === 0 || A.hp <= 0 || B.hp <= 0 || tick === totalTicks)) {
      frames.push([
        Number(t.toFixed(2)),
        Number(A.x.toFixed(2)), Number(A.y.toFixed(2)), Number(A.angle.toFixed(2)), Number(A.hp.toFixed(1)), Number(A.heat.toFixed(0)), Number(A.spin.toFixed(2)), A.strikeFlash > 0 ? 1 : 0,
        Number(B.x.toFixed(2)), Number(B.y.toFixed(2)), Number(B.angle.toFixed(2)), Number(B.hp.toFixed(1)), Number(B.heat.toFixed(0)), Number(B.spin.toFixed(2)), B.strikeFlash > 0 ? 1 : 0
      ]);
    }

    if (A.hp <= 0 || B.hp <= 0) {
      finalT = Number(t.toFixed(2));
      if (A.hp <= 0 && B.hp <= 0) { winner = 'draw'; reason = 'Doble KO'; }
      else if (B.hp <= 0) { winner = 'A'; reason = `KO a los ${finalT}s`; }
      else { winner = 'B'; reason = `KO a los ${finalT}s`; }
      break;
    }
  }

  if (winner === 'draw' && A.hp > 0 && B.hp > 0) {
    const scoreA = A.hp + A.damageDealt * 0.55;
    const scoreB = B.hp + B.damageDealt * 0.55;
    if (Math.abs(scoreA - scoreB) < 2) {
      winner = 'draw';
      reason = 'Empate por decisión';
    } else if (scoreA > scoreB) {
      winner = 'A';
      reason = `Decisión (${A.hp.toFixed(0)} HP vs ${B.hp.toFixed(0)} HP)`;
    } else {
      winner = 'B';
      reason = `Decisión (${B.hp.toFixed(0)} HP vs ${A.hp.toFixed(0)} HP)`;
    }
  }

  const summary = {
    seed,
    winner,
    winnerName: winner === 'A' ? botA.name : winner === 'B' ? botB.name : 'Empate',
    reason,
    durationSec: finalT,
    A: {
      name: botA.name, hp: Number(A.hp.toFixed(1)), damageDealt: Number(A.damageDealt.toFixed(1)),
      hitsLanded: A.hitsLanded, overheats: A.overheats, hazardHits: A.hazardHits,
      armorLeft: { front: Number(A.armor.front.toFixed(1)), side: Number(A.armor.side.toFixed(1)), rear: Number(A.armor.rear.toFixed(1)) }
    },
    B: {
      name: botB.name, hp: Number(B.hp.toFixed(1)), damageDealt: Number(B.damageDealt.toFixed(1)),
      hitsLanded: B.hitsLanded, overheats: B.overheats, hazardHits: B.hazardHits,
      armorLeft: { front: Number(B.armor.front.toFixed(1)), side: Number(B.armor.side.toFixed(1)), rear: Number(B.armor.rear.toFixed(1)) }
    },
    events,
    ...(recordFrames ? { frames } : {})
  };

  summary.reportMd = formatFightMarkdown(summary);
  return summary;
}

export function formatFightMarkdown(s) {
  const lines = [
    `# Combate: ${s.A.name} (A) vs ${s.B.name} (B) · seed ${s.seed}`,
    `**Resultado:** ${s.winnerName} — ${s.reason} (${s.durationSec}s)`,
    '',
    '| Lado | Bot | HP final | Daño causado | Golpes | Sobrecalentamientos | Blindaje restante (F/L/T) |',
    '| --- | --- | ---: | ---: | ---: | ---: | --- |',
    `| A | ${s.A.name} | ${s.A.hp} | ${s.A.damageDealt} | ${s.A.hitsLanded} | ${s.A.overheats} | ${s.A.armorLeft.front}/${s.A.armorLeft.side}/${s.A.armorLeft.rear} |`,
    `| B | ${s.B.name} | ${s.B.hp} | ${s.B.damageDealt} | ${s.B.hitsLanded} | ${s.B.overheats} | ${s.B.armorLeft.front}/${s.B.armorLeft.side}/${s.B.armorLeft.rear} |`,
    '',
    '## Momentos clave'
  ];
  for (const ev of s.events.slice(0, 18)) {
    lines.push(`- **${ev.t}s** · ${ev.attacker} → ${ev.target} (${ev.face}): -${ev.dmg} HP · ${ev.reason}`);
  }
  if (!s.events.length) lines.push('- Sin impactos significativos.');
  return lines.join('\n');
}
