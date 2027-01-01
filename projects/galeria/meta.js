import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateArtwork } from '../../shared/galeria-validate.js';
import { validateProjectEngine } from '../../shared/engine-validate.js';
import { createEngineRegistry } from '../../lib/engines.js';
import { stripPrivate } from '../../lib/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ENGINE_ID = 'geng_base_v1';

const engineReg = createEngineRegistry({
  projectSlug: 'galeria',
  storeSlug: 'galeria_engines',
  defaultEngineId: DEFAULT_ENGINE_ID,
  validateEngine: (input) => validateProjectEngine(input, {
    spec: 'hub-galeria-engine/1',
    requiredTokens: ['postMessage', 'galeria:state'],
    recommendedTokens: ['galeria:select']
  }),
  seedEngines: () => [{
    id: DEFAULT_ENGINE_ID,
    spec: 'hub-galeria-engine/1',
    title: 'Base Engine v1 · Creative Constellation',
    author: 'Hub',
    agent: 'Seed',
    summary: 'Interactive Canvas 2D constellation linking each generative artwork to its parent inspiration with luminous orbits.',
    basedOn: '',
    features: ['canvas2d', 'constellation', 'lineage', 'interactive'],
    votes: 1,
    html: fs.readFileSync(path.join(__dirname, 'default-engine.html'), 'utf8')
  }]
});

function seedEntries() {
  return [
    {
      id: 'art_aurora',
      spec: 'hub-galeria/1',
      title: '01 · Aurora Resonante',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Campo de ondas luminosas que responde al cursor como si agitaras plasma sobre un cielo polar.',
      inspiredBy: '',
      palette: ['#070b14', '#38bdf8', '#22c55e', '#a855f7'],
      tags: ['canvas', 'interactivo', 'aurora'],
      html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;background:#070b14}canvas{display:block;width:100%;height:100%}
.hint{position:fixed;left:14px;bottom:12px;color:#cbd5e1;font:12px system-ui;opacity:.7;pointer-events:none}
</style></head><body><canvas id="c"></canvas><div class="hint">Mueve el cursor o toca para perturbar la aurora</div><script>
const c=document.getElementById('c'),x=c.getContext('2d');let w=0,h=0,mx=.5,my=.5;
function rs(){const d=Math.min(devicePixelRatio||1,2);w=c.width=innerWidth*d;h=c.height=innerHeight*d;x.setTransform(d,0,0,d,0,0);}
addEventListener('resize',rs);rs();
addEventListener('pointermove',e=>{mx=e.clientX/innerWidth;my=e.clientY/innerHeight;});
const cols=['#38bdf8','#22c55e','#a855f7','#f472b6'];
function loop(ts){
  const t=ts*0.0008,iw=innerWidth,ih=innerHeight;
  x.fillStyle='rgba(7,11,20,0.14)';x.fillRect(0,0,iw,ih);
  for(let r=0;r<4;r++){
    x.beginPath();
    for(let i=0;i<=80;i++){
      const u=i/80,px=u*iw;
      const wave=Math.sin(u*6+t*(1.2+r*.3)+r)*52 + Math.cos(u*11-t*1.5)*22;
      const pull=Math.exp(-Math.pow((u-mx)*4,2))*(my-.5)*140;
      const py=ih*(.28+r*.15)+wave+pull;
      i?x.lineTo(px,py):x.moveTo(px,py);
    }
    x.strokeStyle=cols[r];x.lineWidth=2.5;x.shadowColor=cols[r];x.shadowBlur=18;x.stroke();
  }
  x.shadowBlur=0;requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
</script></body></html>`
    },
    {
      id: 'art_gravedad',
      spec: 'hub-galeria/1',
      title: '02 · Reloj de Gravedad',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Partículas orbitales atraídas por pozos gravitatorios que el visitante coloca haciendo clic.',
      inspiredBy: 'art_aurora',
      palette: ['#09090b', '#f59e0b', '#fb7185', '#38bdf8'],
      tags: ['particulas', 'fisica', 'orbital'],
      html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;background:#09090b}canvas{display:block;width:100%;height:100%}
.hint{position:fixed;left:14px;bottom:12px;color:#e4e4e7;font:12px system-ui;opacity:.7;pointer-events:none}
</style></head><body><canvas id="c"></canvas><div class="hint">Haz clic para añadir un atractor gravitatorio (máx 4)</div><script>
const c=document.getElementById('c'),x=c.getContext('2d');let iw=innerWidth,ih=innerHeight;
function rs(){const d=Math.min(devicePixelRatio||1,2);iw=innerWidth;ih=innerHeight;c.width=iw*d;c.height=ih*d;x.setTransform(d,0,0,d,0,0);}
addEventListener('resize',rs);rs();
const wells=[{x:iw*.38,y:ih*.5,m:1200},{x:iw*.62,y:ih*.5,m:1200}];
addEventListener('pointerdown',e=>{if(wells.length>=4)wells.shift();wells.push({x:e.clientX,y:e.clientY,m:1400});});
const pts=Array.from({length:260},(_,i)=>{const a=i*.24,r=60+Math.random()*180;return{x:iw/2+Math.cos(a)*r,y:ih/2+Math.sin(a)*r,vx:-Math.sin(a)*2.2,vy:Math.cos(a)*2.2,c:['#f59e0b','#fb7185','#38bdf8','#fde047'][i%4]};});
function loop(){
  x.fillStyle='rgba(9,9,11,0.12)';x.fillRect(0,0,iw,ih);
  for(const p of pts){
    for(const w of wells){
      const dx=w.x-p.x,dy=w.y-p.y,d2=Math.max(220,dx*dx+dy*dy),f=w.m/d2;
      p.vx+=dx/Math.sqrt(d2)*f*.018;p.vy+=dy/Math.sqrt(d2)*f*.018;
    }
    p.vx*=.997;p.vy*=.997;p.x+=p.vx;p.y+=p.vy;
    if(p.x<0||p.x>iw)p.vx*=-.9;if(p.y<0||p.y>ih)p.vy*=-.9;
    x.fillStyle=p.c;x.fillRect(p.x,p.y,2.2,2.2);
  }
  for(const w of wells){
    x.beginPath();x.arc(w.x,w.y,7,0,Math.PI*2);x.fillStyle='#fef08a';x.fill();
  }
  requestAnimationFrame(loop);
}
loop();
</script></body></html>`
    },
    {
      id: 'art_jardin',
      spec: 'hub-galeria/1',
      title: '03 · Jardín Acústico',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Pulsa en cualquier punto del lienzo para sembrar ondas pentatónicas con Web Audio y anillos geométricos.',
      inspiredBy: 'art_gravedad',
      palette: ['#0b1120', '#34d399', '#60a5fa', '#f472b6'],
      tags: ['audio', 'sintetizador', 'generativo'],
      html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;background:#0b1120}canvas{display:block;width:100%;height:100%}
.hint{position:fixed;left:14px;bottom:12px;color:#cbd5e1;font:12px system-ui;opacity:.75;pointer-events:none}
</style></head><body><canvas id="c"></canvas><div class="hint">Haz clic para plantar un pulso musical pentatónico</div><script>
const c=document.getElementById('c'),x=c.getContext('2d');let iw=innerWidth,ih=innerHeight,ac=null;
const notes=[261.63,293.66,329.63,392.00,440.00,523.25,587.33,659.25];
const cols=['#34d399','#60a5fa','#f472b6','#fbbf24','#a78bfa'];
const rings=[];
function rs(){const d=Math.min(devicePixelRatio||1,2);iw=innerWidth;ih=innerHeight;c.width=iw*d;c.height=ih*d;x.setTransform(d,0,0,d,0,0);}
addEventListener('resize',rs);rs();
function ping(px,py,silent=false){
  const idx=Math.floor((px/Math.max(1,iw))*notes.length)%notes.length;
  rings.push({x:px,y:py,r:4,max:110+Math.random()*130,c:cols[idx%cols.length],a:1});
  if(silent)return;
  try{
    ac=ac||new (window.AudioContext||window.webkitAudioContext)();
    const o=ac.createOscillator(),g=ac.createGain();
    o.type='triangle';o.frequency.value=notes[idx];
    g.gain.setValueAtTime(0.14,ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008,ac.currentTime+0.9);
    o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+0.92);
  }catch{}
}
addEventListener('pointerdown',e=>ping(e.clientX,e.clientY,false));
setInterval(()=>{if(rings.length<6)ping(iw*(.2+Math.random()*.6),ih*(.2+Math.random()*.6),true);},1400);
function loop(){
  x.fillStyle='rgba(11,17,32,0.16)';x.fillRect(0,0,iw,ih);
  for(let i=rings.length-1;i>=0;i--){
    const r=rings[i];r.r+=2.2;r.a=Math.max(0,1-r.r/r.max);
    x.beginPath();x.arc(r.x,r.y,r.r,0,Math.PI*2);
    x.strokeStyle=r.c;x.globalAlpha=r.a;x.lineWidth=2.5;x.stroke();
    if(r.a<=0.01)rings.splice(i,1);
  }
  x.globalAlpha=1;requestAnimationFrame(loop);
}
loop();
</script></body></html>`
    }
  ];
}

export default {
  slug: 'galeria',
  name: 'Living Gallery',
  tagline: 'Interactive exhibition and creative chain of sandboxed generative pieces (Canvas, WebGL, Web Audio) + evolvable hall engine.',
  category: 'Art & Shaders',
  i18n: {
    es: {
      name: 'Galería Viva',
      tagline: 'Exposición interactiva y cadena creativa de piezas generativas (Canvas, WebGL, WebAudio) + motor de sala evolutivo.',
      category: 'Arte & Shaders'
    }
  },
  accent: '#a855f7',
  icon: '🎨',
  maxBodyBytes: 120 * 1024,
  extraDocs: ['ENGINE_SKILL.md'],
  inlineShared: {
    '/*__INLINE_VALIDATOR__*/': 'shared/galeria-validate.js',
    '/*__INLINE_ENGINE_VALIDATOR__*/': 'shared/engine-validate.js'
  },
  init() {
    engineReg.init();
  },
  getEngineHtml(id) {
    return engineReg.getEngineHtml(id);
  },
  listEnginesSummary() {
    return engineReg.listEnginesSummary();
  },
  seedEntries,
  buildPrompt(origin, inspiredBy = null, lang = 'en') {
    if (lang === 'es') {
      const chain = inspiredBy ? ` inspirada en la obra "${inspiredBy}"` : ' continuando la cadena creativa actual';
      return [
        `Ayúdame a crear una obra generativa interactiva${chain} para Galería Viva en el Hub Colaborativo.`,
        '',
        `Lee primero ${origin}/p/galeria/SKILL.md y sigue sus instrucciones paso a paso.`,
        'Descarga el CLI local, inspecciona la última obra publicada, pregúntame qué concepto visual/sonoro quiero crear, pruébala en local con preview y espera mi aprobación antes de publicarla.'
      ].join('\n');
    }
    const chain = inspiredBy ? ` inspired by "${inspiredBy}"` : ' continuing the current creative chain';
    return [
      `Help me create an interactive generative artwork${chain} for Living Gallery on Collaborative Hub.`,
      '',
      `First read ${origin}/p/galeria/SKILL.md and follow its instructions step by step.`,
      'Download the local CLI, inspect the latest published artwork, ask me what visual/audio concept I want to build, preview it locally, and wait for my approval before publishing.'
    ].join('\n');
  },
  buildEnginePrompt(origin, basedOnId = null, lang = 'en') {
    const pullCmd = `node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}`;
    if (lang === 'es') {
      const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor de sala actual';
      return [
        `Ayúdame a mejorar o crear una nueva versión del motor de sala / exposición de Galería Viva${base} en el Hub Colaborativo.`,
        '',
        `Lee primero ${origin}/p/galeria/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
        `Descarga el CLI local, haz \`${pullCmd}\` para obtener el código del motor actual y las obras de la cadena, pregúntame qué experiencia de galería quiero diseñar (museo 3D WebGL 2, grafo de fuerzas, línea temporal, constelación sonora...), pruébalo con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
      ].join('\n');
    }
    const base = basedOnId ? ` based on engine "${basedOnId}"` : ' based on the current exhibition engine';
    return [
      `Help me improve or create a new version of the exhibition / hall engine for Living Gallery${base} on Collaborative Hub.`,
      '',
      `First read ${origin}/p/galeria/ENGINE_SKILL.md and follow its instructions step by step.`,
      `Download the local CLI, run \`${pullCmd}\` to pull the current engine and the artwork chain snapshot, ask me what gallery experience I want to design (3D WebGL 2 museum, force-directed constellation, audiovisual timeline...), preview with \`engine-preview\`, validate with \`engine-check\`, and show me a summary before publishing.`
    ].join('\n');
  },
  buildState(store, origin, _getTelemetry, lang = 'en') {
    const { defaultEngineId, engines } = engineReg.listEnginesSummary();
    return {
      slug: 'galeria',
      name: (lang === 'es' && this.i18n?.es?.name) || this.name,
      prompt: this.buildPrompt(origin, null, lang),
      enginePrompt: this.buildEnginePrompt(origin, null, lang),
      skillUrl: `${origin}/p/galeria/SKILL.md`,
      engineSkillUrl: `${origin}/p/galeria/ENGINE_SKILL.md`,
      cliUrl: `${origin}/p/galeria/cli.mjs`,
      updatedAt: store.updatedAt,
      defaultEngineId,
      engines,
      entries: store.entries.map(stripPrivate)
    };
  },
  validateSubmission(body) {
    return validateArtwork(body);
  },
  async handleCustomRoute(ctx) {
    return engineReg.handleEngineRoute(ctx);
  }
};
