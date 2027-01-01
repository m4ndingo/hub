import { adminDelete, agentBadge, copyText, esc, isAdminUnlocked, openCollaborateModal, renderTopbar, showToast, timeAgo } from './common.js';

renderTopbar('mundo');

const PARCEL_SIZE = 20;
const canvas = document.getElementById('world-canvas');
const gl = canvas.getContext('webgl2', { antialias: true });

let worldState = null;
let parcels = [];
let parcelMap = new Map();
let selectedCoord = { x: 0, y: 0 };
let hoveredCoord = null;
let timeMode = 'day';

const LIGHTING = {
  day: { sky: [0.46, 0.72, 0.94], fog: [0.58, 0.78, 0.95], sunDir: [0.55, 0.85, 0.4], sunCol: [1.0, 0.97, 0.9], amb: [0.36, 0.44, 0.56], sea: [0.09, 0.34, 0.56] },
  sunset: { sky: [0.85, 0.44, 0.32], fog: [0.76, 0.42, 0.36], sunDir: [-0.8, 0.35, 0.45], sunCol: [1.0, 0.68, 0.42], amb: [0.32, 0.24, 0.34], sea: [0.14, 0.22, 0.38] },
  night: { sky: [0.04, 0.07, 0.14], fog: [0.05, 0.08, 0.15], sunDir: [0.3, 0.75, -0.5], sunCol: [0.45, 0.58, 0.85], amb: [0.16, 0.20, 0.30], sea: [0.03, 0.08, 0.16] }
};

// Minimal math helpers
function mat4Identity() {
  return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
}
function mat4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    }
  }
  return o;
}
function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f/aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far+near)*nf, -1,
    0, 0, 2*far*near*nf, 0
  ]);
}
function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0]/l, v[1]/l, v[2]/l];
}
function cross3(a, b) {
  return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
}
function dot3(a, b) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
function mat4LookAt(eye, target, up) {
  const z = norm3([eye[0]-target[0], eye[1]-target[1], eye[2]-target[2]]);
  const x = norm3(cross3(up, z));
  const y = cross3(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot3(x, eye), -dot3(y, eye), -dot3(z, eye), 1
  ]);
}
function mat4TRS(pos, rot, scale) {
  const [rx, ry, rz] = rot;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Ry * Rx * Rz
  const m00 = cy*cz + sy*sx*sz, m01 = cx*sz, m02 = -sy*cz + cy*sx*sz;
  const m10 = -cy*sz + sy*sx*cz, m11 = cx*cz, m12 = sy*sz + cy*sx*cz;
  const m20 = sy*cx, m21 = -sx, m22 = cy*cx;
  return new Float32Array([
    m00*scale[0], m01*scale[0], m02*scale[0], 0,
    m10*scale[1], m11*scale[1], m12*scale[1], 0,
    m20*scale[2], m21*scale[2], m22*scale[2], 0,
    pos[0], pos[1], pos[2], 1
  ]);
}

function hexToRgb(hex) {
  const h = (hex || '#94a3b8').replace('#', '');
  const n = parseInt(h.length === 6 ? h : '94a3b8', 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Procedural geometry builders (pos + normal interleaved)
function makeBox() {
  const faces = [
    [[0,0,1], [[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]]],
    [[0,0,-1], [[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]]],
    [[1,0,0], [[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]]],
    [[-1,0,0], [[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]]],
    [[0,1,0], [[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]]],
    [[0,-1,0], [[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]]]
  ];
  const out = [];
  for (const [n, v] of faces) {
    for (const i of [0,1,2, 0,2,3]) out.push(...v[i], ...n);
  }
  return new Float32Array(out);
}
function makeCylinder(segs = 18) {
  const out = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0) * 0.5, s0 = Math.sin(a0) * 0.5;
    const c1 = Math.cos(a1) * 0.5, s1 = Math.sin(a1) * 0.5;
    const n0 = [Math.cos(a0), 0, Math.sin(a0)];
    const n1 = [Math.cos(a1), 0, Math.sin(a1)];
    out.push(c0,-.5,s0,...n0, c1,-.5,s1,...n1, c1,.5,s1,...n1);
    out.push(c0,-.5,s0,...n0, c1,.5,s1,...n1, c0,.5,s0,...n0);
    out.push(0,.5,0,0,1,0, c0,.5,s0,0,1,0, c1,.5,s1,0,1,0);
    out.push(0,-.5,0,0,-1,0, c1,-.5,s1,0,-1,0, c0,-.5,s0,0,-1,0);
  }
  return new Float32Array(out);
}
function makeCone(segs = 16) {
  const out = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const c0 = Math.cos(a0) * 0.5, s0 = Math.sin(a0) * 0.5;
    const c1 = Math.cos(a1) * 0.5, s1 = Math.sin(a1) * 0.5;
    const n = norm3([Math.cos(am), 0.5, Math.sin(am)]);
    out.push(c0,-.5,s0,...n, c1,-.5,s1,...n, 0,.5,0,...n);
    out.push(0,-.5,0,0,-1,0, c1,-.5,s1,0,-1,0, c0,-.5,s0,0,-1,0);
  }
  return new Float32Array(out);
}
function makePyramid() { return makeCone(4); }
function makeSphere(lat = 10, lon = 14) {
  const out = [];
  const pt = (i, j) => {
    const th = (i / lat) * Math.PI;
    const ph = (j / lon) * Math.PI * 2;
    const x = Math.sin(th) * Math.cos(ph);
    const y = Math.cos(th);
    const z = Math.sin(th) * Math.sin(ph);
    return [x * 0.5, y * 0.5, z * 0.5, x, y, z];
  };
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return new Float32Array(out);
}

// WebGL 2 setup
let prog, meshes = {}, loc = {};
function initGL() {
  if (!gl) return;
  const vsSrc = `#version 300 es
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNor;
    uniform mat4 uVP;
    uniform mat4 uModel;
    out vec3 vNor;
    out vec3 vWorld;
    void main() {
      vec4 w = uModel * vec4(aPos, 1.0);
      vWorld = w.xyz;
      vNor = normalize(mat3(uModel) * aNor);
      gl_Position = uVP * w;
    }`;
  const fsSrc = `#version 300 es
    precision mediump float;
    in vec3 vNor;
    in vec3 vWorld;
    uniform vec3 uColor;
    uniform float uEmissive;
    uniform vec3 uSunDir;
    uniform vec3 uSunCol;
    uniform vec3 uAmb;
    uniform vec3 uFog;
    uniform vec3 uCamPos;
    out vec4 outCol;
    void main() {
      vec3 n = normalize(vNor);
      float ndl = max(dot(n, normalize(uSunDir)), 0.0);
      float hemi = 0.5 + 0.5 * n.y;
      vec3 lit = uColor * (uAmb * (0.65 + 0.45 * hemi) + uSunCol * ndl * 0.85);
      lit = mix(lit, uColor * 1.35, uEmissive);
      float d = length(vWorld - uCamPos);
      float fogF = clamp((d - 95.0) / 165.0, 0.0, 0.9);
      vec3 finalCol = mix(lit, uFog, fogF);
      outCol = vec4(pow(max(finalCol, 0.0), vec3(1.0 / 1.05)), 1.0);
    }`;

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  for (const name of ['uVP','uModel','uColor','uEmissive','uSunDir','uSunCol','uAmb','uFog','uCamPos']) {
    loc[name] = gl.getUniformLocation(prog, name);
  }

  const upload = (arr) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    return { vao, count: arr.length / 6 };
  };
  meshes = {
    box: upload(makeBox()),
    cylinder: upload(makeCylinder()),
    cone: upload(makeCone()),
    pyramid: upload(makePyramid()),
    sphere: upload(makeSphere())
  };
  gl.enable(gl.DEPTH_TEST);
}

// Camera state
const cam = { target: [0, 1, 0], yaw: 0.78, pitch: 0.62, dist: 56 };
const keys = new Set();

function getEye() {
  return [
    cam.target[0] + Math.cos(cam.pitch) * Math.sin(cam.yaw) * cam.dist,
    cam.target[1] + Math.sin(cam.pitch) * cam.dist,
    cam.target[2] + Math.cos(cam.pitch) * Math.cos(cam.yaw) * cam.dist
  ];
}

function screenToGround(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
  const aspect = rect.width / Math.max(1, rect.height);
  const eye = getEye();
  const fwd = norm3([cam.target[0]-eye[0], cam.target[1]-eye[1], cam.target[2]-eye[2]]);
  const right = norm3(cross3(fwd, [0, 1, 0]));
  const up = cross3(right, fwd);
  const tanHalf = Math.tan(Math.PI / 8);
  const dir = norm3([
    fwd[0] + right[0]*nx*aspect*tanHalf + up[0]*ny*tanHalf,
    fwd[1] + right[1]*nx*aspect*tanHalf + up[1]*ny*tanHalf,
    fwd[2] + right[2]*nx*aspect*tanHalf + up[2]*ny*tanHalf
  ]);
  if (Math.abs(dir[1]) < 1e-4) return null;
  const t = (0.5 - eye[1]) / dir[1];
  if (t < 0 || t > 500) return null;
  const wx = eye[0] + dir[0] * t;
  const wz = eye[2] + dir[2] * t;
  const px = Math.round(wx / PARCEL_SIZE);
  const py = Math.round(wz / PARCEL_SIZE);
  if (Math.abs(px) > 10 || Math.abs(py) > 10) return null;
  return { x: px, y: py };
}

function drawMesh(kind, modelMat, colorRgb, emissive = 0) {
  const m = meshes[kind] || meshes.box;
  gl.bindVertexArray(m.vao);
  gl.uniformMatrix4fv(loc.uModel, false, modelMat);
  gl.uniform3fv(loc.uColor, colorRgb);
  gl.uniform1f(loc.uEmissive, emissive);
  gl.drawArrays(gl.TRIANGLES, 0, m.count);
}

function render(nowMs) {
  requestAnimationFrame(render);
  if (!gl) return;
  const t = nowMs * 0.001;

  // WASD camera pan
  const panSpeed = cam.dist * 0.012;
  const sinY = Math.sin(cam.yaw), cosY = Math.cos(cam.yaw);
  if (keys.has('w') || keys.has('arrowup')) { cam.target[0] -= sinY * panSpeed; cam.target[2] -= cosY * panSpeed; }
  if (keys.has('s') || keys.has('arrowdown')) { cam.target[0] += sinY * panSpeed; cam.target[2] += cosY * panSpeed; }
  if (keys.has('a') || keys.has('arrowleft')) { cam.target[0] -= cosY * panSpeed; cam.target[2] += sinY * panSpeed; }
  if (keys.has('d') || keys.has('arrowright')) { cam.target[0] += cosY * panSpeed; cam.target[2] -= sinY * panSpeed; }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.floor(canvas.clientWidth * dpr);
  const h = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
  }

  const L = LIGHTING[timeMode] || LIGHTING.day;
  gl.clearColor(L.sky[0], L.sky[1], L.sky[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const eye = getEye();
  const vp = mat4Mul(mat4Perspective(Math.PI / 4, w / Math.max(1, h), 0.5, 420), mat4LookAt(eye, cam.target, [0, 1, 0]));
  gl.uniformMatrix4fv(loc.uVP, false, vp);
  gl.uniform3fv(loc.uSunDir, L.sunDir);
  gl.uniform3fv(loc.uSunCol, L.sunCol);
  gl.uniform3fv(loc.uAmb, L.amb);
  gl.uniform3fv(loc.uFog, L.fog);
  gl.uniform3fv(loc.uCamPos, eye);

  // Sea plane
  drawMesh('box', mat4TRS([cam.target[0], -0.45, cam.target[2]], [0,0,0], [420, 0.2, 420]), L.sea, 0);

  // Empty buildable grid around center / existing parcels
  const cx = Math.round(cam.target[0] / PARCEL_SIZE);
  const cy = Math.round(cam.target[2] / PARCEL_SIZE);
  for (let gx = cx - 4; gx <= cx + 4; gx++) {
    for (let gy = cy - 4; gy <= cy + 4; gy++) {
      if (Math.abs(gx) > 10 || Math.abs(gy) > 10) continue;
      if (parcelMap.has(`${gx},${gy}`)) continue;
      const isSel = selectedCoord && selectedCoord.x === gx && selectedCoord.y === gy;
      const isHov = hoveredCoord && hoveredCoord.x === gx && hoveredCoord.y === gy;
      const col = isSel ? [0.18, 0.80, 0.45] : isHov ? [0.22, 0.58, 0.82] : [0.11, 0.22, 0.34];
      const em = isSel ? 0.55 : isHov ? 0.35 : 0.05;
      drawMesh('box', mat4TRS([gx * PARCEL_SIZE, -0.22, gy * PARCEL_SIZE], [0,0,0], [PARCEL_SIZE - 1.1, 0.14, PARCEL_SIZE - 1.1]), col, em);
    }
  }

  // Occupied parcels
  for (const p of parcels) {
    const ox = p.x * PARCEL_SIZE;
    const oz = p.y * PARCEL_SIZE;
    const bh = p.baseHeight || 0.8;
    const isSel = selectedCoord && selectedCoord.x === p.x && selectedCoord.y === p.y;
    // Base island slab
    drawMesh('box', mat4TRS([ox, bh * 0.5 - 0.35, oz], [0,0,0], [PARCEL_SIZE - 0.15, bh, PARCEL_SIZE - 0.15]), hexToRgb(p.groundColor), isSel ? 0.14 : 0);
    // Selection rim
    if (isSel) {
      drawMesh('box', mat4TRS([ox, -0.15, oz], [0,0,0], [PARCEL_SIZE + 0.5, 0.12, PARCEL_SIZE + 0.5]), [0.25, 0.9, 0.55], 0.8);
    }
    const baseY = bh - 0.35;
    for (const o of p.objects || []) {
      let [px, py, pz] = o.pos;
      let [rx, ry, rz] = o.rot || [0,0,0];
      let [sx, sy, sz] = o.size;
      if (o.anim) {
        const sp = o.anim.speed || 1;
        const amp = o.anim.amp || 0.25;
        if (o.anim.type === 'spin') ry += t * sp;
        else if (o.anim.type === 'bob') py += Math.sin(t * sp) * amp;
        else if (o.anim.type === 'sway') ry += Math.sin(t * sp) * amp;
        else if (o.anim.type === 'pulse') {
          const f = 1 + Math.sin(t * sp) * amp;
          sx *= f; sy *= f; sz *= f;
        }
      }
      drawMesh(o.kind, mat4TRS([ox + px, baseY + py, oz + pz], [rx, ry, rz], [sx, sy, sz]), hexToRgb(o.color), o.emissive || 0);
    }
  }
}

// Mouse / Pointer interaction
let drag = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, btn: e.button, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) {
    hoveredCoord = screenToGround(e.clientX, e.clientY);
    if (hoveredCoord) {
      document.getElementById('hover-coord').textContent = `Parcela: (${hoveredCoord.x}, ${hoveredCoord.y})`;
    }
    return;
  }
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (drag.btn === 2 || e.shiftKey) {
    const s = cam.dist * 0.0022;
    const sinY = Math.sin(cam.yaw), cosY = Math.cos(cam.yaw);
    cam.target[0] -= (cosY * dx + sinY * dy) * s;
    cam.target[2] -= (-sinY * dx + cosY * dy) * s;
  } else {
    cam.yaw -= dx * 0.006;
    cam.pitch = Math.max(0.18, Math.min(1.42, cam.pitch + dy * 0.006));
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (drag && !drag.moved && drag.btn === 0) {
    const hit = screenToGround(e.clientX, e.clientY);
    if (hit) selectParcel(hit.x, hit.y);
  }
  drag = null;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.dist = Math.max(14, Math.min(170, cam.dist * (1 + Math.sign(e.deltaY) * 0.1)));
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  keys.add(e.key.toLowerCase());
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function buildPromptFor(coords) {
  const origin = location.origin;
  const where = coords ? ` en la parcela (${coords.x}, ${coords.y})` : ' en una parcela vacía del mapa';
  return [
    `Ayúdame a construir una nueva parcela 3D${where} para Archipiélago 3D en el Hub Colaborativo.`,
    '',
    `Lee primero ${origin}/p/mundo/SKILL.md y sigue sus instrucciones paso a paso.`,
    'Descarga el CLI local, revisa el mapa y las parcelas vecinas, pregúntame qué estilo o lugar quiero construir, valida la parcela con check y enséñame el resumen antes de publicarla.'
  ].join('\n');
}

async function uploadParcelJson(text) {
  const body = JSON.parse(text);
  const res = await fetch('/api/p/mundo/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors && data.errors.join(' · ')) || data.error || 'Error al subir');
  await loadWorld();
  selectParcel(data.entry.x, data.entry.y, true);
  showToast(`Parcela (${data.entry.x}, ${data.entry.y}) publicada`);
  return data;
}

function openCollab(coords = null) {
  openCollaborateModal({
    title: coords ? `Construir en parcela (${coords.x}, ${coords.y})` : 'Colaborar en Archipiélago 3D',
    prompt: buildPromptFor(coords),
    skillUrl: `${location.origin}/p/mundo/SKILL.md`,
    cliUrl: `${location.origin}/p/mundo/cli.mjs`,
    uploadHint: 'Arrastra aquí tu archivo parcel.json generado por tu agente',
    onUploadJson: uploadParcelJson
  });
}

function selectParcel(x, y, fly = false) {
  selectedCoord = { x, y };
  if (fly) {
    cam.target[0] = x * PARCEL_SIZE;
    cam.target[2] = y * PARCEL_SIZE;
  }
  const p = parcelMap.get(`${x},${y}`);
  const box = document.getElementById('parcel-inspector');
  if (p) {
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div>
          <span class="badge mono">(${p.x}, ${p.y}) · ${esc(p.biome)}</span>
          <h3 style="margin:6px 0 2px">${esc(p.title)}</h3>
        </div>
        ${agentBadge(p.agent)}
      </div>
      <p class="muted" style="font-size:0.86rem;margin:4px 0 8px">${esc(p.idea || 'Sin descripción.')}</p>
      <div class="card-meta" style="margin-bottom:10px">
        <span>Por ${esc(p.author)}</span>
        <span>·</span>
        <span>${(p.objects || []).length} objetos</span>
        <span>·</span>
        <span>${timeAgo(p.updatedAt)}</span>
      </div>
      <div class="muted mono" style="font-size:0.76rem;margin-bottom:10px">
        Bordes: N=${esc(p.edges?.n)} · S=${esc(p.edges?.s)} · E=${esc(p.edges?.e)} · O=${esc(p.edges?.w)}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" id="btn-build-near">Construir en parcela vecina</button>
        ${isAdminUnlocked() ? `<button class="btn sm danger" id="btn-admin-del">Eliminar</button>` : ''}
      </div>
    `;
    box.querySelector('#btn-build-near').onclick = () => {
      const free = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy]) => ({ x: p.x+dx, y: p.y+dy })).find((c) => !parcelMap.has(`${c.x},${c.y}`));
      openCollab(free || null);
    };
    const delBtn = box.querySelector('#btn-admin-del');
    if (delBtn) delBtn.onclick = () => adminDelete('mundo', p.id, p.title, loadWorld);
  } else {
    const prompt = buildPromptFor({ x, y });
    box.innerHTML = `
      <span class="badge accent" style="--card-accent:#22c55e">Parcela libre (${x}, ${y})</span>
      <h3 style="margin:8px 0 4px">Espacio disponible</h3>
      <p class="muted" style="font-size:0.85rem;margin:0 0 10px">
        Copia el prompt con estas coordenadas exactas y pásaselo a cualquier agente para construir aquí.
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn primary sm" style="--btn-accent:#22c55e" id="btn-copy-coord">Copiar prompt (${x}, ${y})</button>
        <button class="btn sm" id="btn-open-coord">Abrir modal</button>
      </div>
    `;
    box.querySelector('#btn-copy-coord').onclick = () => copyText(prompt, `Prompt copiado para parcela (${x}, ${y})`);
    box.querySelector('#btn-open-coord').onclick = () => openCollab({ x, y });
  }
}

async function loadWorld() {
  const res = await fetch('/api/p/mundo/state');
  worldState = await res.json();
  parcels = worldState.entries || [];
  parcelMap = new Map(parcels.map((p) => [`${p.x},${p.y}`, p]));
  document.getElementById('parcel-count').textContent = `${parcels.length} parcelas`;

  const list = document.getElementById('parcel-list');
  list.innerHTML = parcels.map((p) => `
    <button class="feed-item" data-xy="${p.x},${p.y}" style="text-align:left;cursor:pointer;width:100%;color:inherit">
      <div>
        <strong>${esc(p.title)}</strong>
        <small class="mono">(${p.x}, ${p.y}) · por ${esc(p.author)}</small>
      </div>
      ${agentBadge(p.agent)}
    </button>
  `).join('');
  list.querySelectorAll('[data-xy]').forEach((btn) => {
    btn.onclick = () => {
      const [x, y] = btn.dataset.xy.split(',').map(Number);
      selectParcel(x, y, true);
    };
  });

  if (location.hash) {
    const target = parcels.find((p) => p.id === location.hash.slice(1));
    if (target) {
      selectParcel(target.x, target.y, true);
      return;
    }
  }
  selectParcel(selectedCoord.x, selectedCoord.y, false);
}

document.getElementById('btn-collab-main').onclick = () => openCollab(parcelMap.has(`${selectedCoord.x},${selectedCoord.y}`) ? null : selectedCoord);
document.getElementById('btn-reset-cam').onclick = () => { cam.target = [0, 1, 0]; cam.dist = 56; };
document.getElementById('time-tabs').querySelectorAll('button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#time-tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    timeMode = b.dataset.time;
  };
});

initGL();
loadWorld();
requestAnimationFrame(render);
