/* 磁吊物理实验台 MAGNO LAB — 电磁支臂交互沙盒 v3 */
'use strict';
const { Engine, Bodies, Body, Composite, Constraint, Events, Vector, Query } = Matter;
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const PX_PER_M = 50;
const GROUND = 780;
const WORLD = { x0: -1400, x1: 3000 };

/* ================= parameters ================= */
const DEF = { gravity: 1, gangle: 0, wind: 0, airdrag: .01, timescale: 1, magnet: 1, radius: 90, reach: 280, armspeed: 12, robotspeed: 5.5, friction: 1, restitution: 1, density: 1, spawnScale: 1, zoom: 1 };
const P = { ...DEF };
const T = { grid: false, vectors: false, trails: false, traj: true, contacts: false, labels: false, follow: true };
const L = {
  tool: 'magnet', mat: 'crate', preset: 'bench', paused: false, time: 0,
  cargo: [], statics: [], groundSegs: [], cons: [], measures: [], particles: [], motes: [],
  robot: null, grab: null, grabC: null, truck: null, gate: null, plate: null, belt: null, acid: null,
  arm: { angle: -Math.PI / 2, len: 120 }, tip: null, prevTip: null, tipVel: { x: 0, y: 0 }, aimScreen: { x: 600, y: 300 },
  cam: { x: 800, y: 430 }, shake: 0, tracked: null, watch: null, throwStats: null,
  tele: [], teleT: 0, undo: [], lamps: [], decor: [], pending: null, drag: null, hintT: 0,
  rec: { on: true, frames: [], t: 0 }, replay: { active: false, idx: -1, t: 0, playing: false, speed: 1, ret: null }
};
for (let i = 0; i < 46; i++) L.motes.push({ x: Math.random() * 1600, y: Math.random() * 900, s: .4 + Math.random() * 1.4, p: Math.random() * 7 });
const keys = { left: false, right: false };
let mouseHold = false, spaceHold = false, touchMag = false;
const magnetHeld = () => (mouseHold || spaceHold || touchMag) && !L.paused && !L.replay.active && $('#overlay').hidden && (L.tool === 'magnet' || L.tool === 'repel');

/* ================= audio ================= */
const Snd = {
  ctx: null, master: null, muted: false, hum: null,
  init() { if (this.ctx) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : .5; this.master.connect(this.ctx.destination); },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : .5, this.ctx.currentTime, .03); $('#sndWaves').style.display = m ? 'none' : ''; $('#sndMute').style.display = m ? '' : 'none'; $('#btnSound').classList.toggle('muted', m); },
  env(g, t, a, p, d) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); },
  tone(f, type, p, d, t0 = 0, slide = 0) { if (!this.ctx || this.muted) return; const t = this.ctx.currentTime + t0; const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d); this.env(g, t, .008, p, d); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + .05); },
  noise(p, d, f, type = 'lowpass', t0 = 0) { if (!this.ctx || this.muted) return; const t = this.ctx.currentTime + t0; const n = Math.floor(this.ctx.sampleRate * d); const b = this.ctx.createBuffer(1, n, this.ctx.sampleRate); const ch = b.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = this.ctx.createBufferSource(); s.buffer = b; const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const g = this.ctx.createGain(); this.env(g, t, .005, p, d); s.connect(fl); fl.connect(g); g.connect(this.master); s.start(t); },
  blip() { this.tone(660, 'square', .05, .07); },
  clunk() { this.noise(.3, .12, 900, 'bandpass'); this.tone(180, 'sine', .25, .14, 0, -90); this.tone(1240, 'triangle', .08, .09); },
  drop() { this.tone(320, 'sine', .12, .1, 0, -140); },
  thud(v) { this.noise(.22 * v, .16, 240); this.tone(70, 'sine', .18 * v, .13, 0, -30); },
  spawn() { this.tone(880, 'triangle', .1, .09, 0, 220); },
  del() { this.noise(.16, .12, 2400, 'highpass'); this.tone(500, 'sawtooth', .07, .1, 0, -300); },
  rope() { this.tone(140, 'sawtooth', .08, .16, 0, 40); },
  whoosh() { this.noise(.14, .25, 1200, 'bandpass'); },
  preset() { this.noise(.1, .4, 600); this.tone(220, 'triangle', .1, .3, 0, 220); },
  breakGlass() { this.noise(.24, .22, 3600, 'highpass'); this.tone(1900, 'triangle', .08, .12, 0, -900); this.tone(2600, 'triangle', .06, .1, .03, -1200); },
  blast() { this.noise(.3, .4, 180); this.tone(60, 'sine', .3, .35, 0, -30); },
  freeze() { this.tone(1200, 'sine', .09, .1, 0, 300); },
  humStart() { if (!this.ctx || this.muted || this.hum) return; const t = this.ctx.currentTime; const o1 = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter(); o1.type = 'sawtooth'; o1.frequency.value = 52; o2.type = 'sine'; o2.frequency.value = 104; f.type = 'lowpass'; f.frequency.value = 320; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + .08); o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master); o1.start(); o2.start(); this.hum = { o1, o2, g }; },
  humStop() { if (!this.hum) return; const { o1, o2, g } = this.hum, t = this.ctx.currentTime; g.gain.setTargetAtTime(0, t, .05); o1.stop(t + .3); o2.stop(t + .3); this.hum = null; }
};

/* ================= materials ================= */
const MATS = {
  crate: { name: '铁货箱', mag: true, density: .0022, friction: .6, rest: .05, make: (x, y, s) => Bodies.rectangle(x, y, 62 * s, 62 * s, { label: 'cargo' }) },
  barrel: { name: '钢桶', mag: true, density: .002, friction: .5, rest: .1, make: (x, y, s) => Bodies.circle(x, y, 32 * s, { label: 'cargo' }) },
  beam: { name: '钢梁', mag: true, density: .0026, friction: .55, rest: .05, make: (x, y, s) => Bodies.rectangle(x, y, 110 * s, 34 * s, { label: 'cargo' }) },
  ball: { name: '钢球', mag: true, density: .003, friction: .4, rest: .3, make: (x, y, s) => Bodies.circle(x, y, 22 * s, { label: 'cargo' }) },
  magnet: { name: '永磁块', mag: true, perm: true, density: .003, friction: .6, rest: .05, make: (x, y, s) => Bodies.rectangle(x, y, 46 * s, 30 * s, { label: 'cargo' }) },
  plank: { name: '木板', mag: false, density: .0012, friction: .7, rest: .1, make: (x, y, s) => Bodies.rectangle(x, y, 150 * s, 16 * s, { label: 'cargo' }) },
  rubber: { name: '橡胶球', mag: false, density: .0015, friction: .9, rest: .85, make: (x, y, s) => Bodies.circle(x, y, 24 * s, { label: 'cargo' }) },
  ice: { name: '冰块', mag: false, density: .0018, friction: .02, rest: .05, make: (x, y, s) => Bodies.rectangle(x, y, 56 * s, 56 * s, { label: 'cargo' }) },
  lead: { name: '铅块', mag: false, density: .008, friction: .65, rest: .02, make: (x, y, s) => Bodies.rectangle(x, y, 44 * s, 44 * s, { label: 'cargo' }) },
  glass: { name: '玻璃箱', mag: false, fragile: true, density: .002, friction: .4, rest: .05, make: (x, y, s) => Bodies.rectangle(x, y, 54 * s, 54 * s, { label: 'cargo' }) },
  shard: { name: '碎片', mag: false, density: .001, friction: .5, rest: .2, make: (x, y, s) => Bodies.rectangle(x, y, 14 * s, 10 * s, { label: 'cargo' }) }
};
const PALETTE = Object.keys(MATS).filter(m => m !== 'shard');

/* ================= world ================= */
const engine = Engine.create();
engine.positionIterations = 8; engine.velocityIterations = 6; engine.constraintIterations = 4;
const world = engine.world;
function addStatic(x, y, w, h, label, opts = {}) { const b = Bodies.rectangle(x, y, w, h, Object.assign({ isStatic: true, label, friction: .8 }, opts)); Composite.add(world, b); return b; }
let bodySeq = 0;
function spawnBody(mat, x, y, s = 1, vel = null) {
  const M = MATS[mat];
  const b = M.make(x, y, s);
  Body.setDensity(b, M.density * P.density);
  b.friction = M.friction * P.friction; b.frictionStatic = .9; b.restitution = clamp(M.rest * P.restitution, 0, .95); b.frictionAir = P.airdrag;
  b.plugin = { mat, scale: s, id: ++bodySeq, trail: [], mag: M.mag, perm: !!M.perm, frozen: false };
  if (vel) Body.setVelocity(b, vel);
  Composite.add(world, b); L.cargo.push(b);
  return b;
}
function removeBody(b) {
  for (let i = L.cons.length - 1; i >= 0; i--) if (L.cons[i].a === b || L.cons[i].b === b) { Composite.remove(world, L.cons[i].c); L.cons.splice(i, 1); }
  if (L.grab === b) releaseGrab(false);
  Composite.remove(world, b);
  L.cargo = L.cargo.filter(c => c !== b);
  if (L.tracked === b) L.tracked = L.cargo[0] || L.robot;
}
function addConstraint(type, a, b, pa, pb, len, stiff) {
  const c = Constraint.create({ bodyA: a || undefined, pointA: pa, bodyB: b, pointB: pb, length: len, stiffness: stiff, damping: .08 });
  Composite.add(world, c);
  const rec = { c, type, a: a || null, b, pa: { ...pa }, pb: { ...pb }, len, stiff };
  L.cons.push(rec); return rec;
}
function shatter(b) {
  pushUndo();
  const { x, y } = b.position;
  for (let i = 0; i < 5; i++) { const a = Math.random() * Math.PI * 2; const s = spawnBody('shard', x + Math.cos(a) * 14, y + Math.sin(a) * 14, .8 + Math.random() * .6); Body.setVelocity(s, { x: b.velocity.x + Math.cos(a) * 5, y: b.velocity.y + Math.sin(a) * 5 - 3 }); Body.setAngularVelocity(s, (Math.random() - .5) * .4); }
  spark(x, y, 18, '#bff4ff'); Snd.breakGlass(); L.shake = Math.min(8, L.shake + 4);
  log('bad', '玻璃箱 #' + b.plugin.id + ' 碎裂（冲击超极限）');
  removeBody(b);
}

/* ================= presets ================= */
function buildStatic(id) {
  addStatic((WORLD.x0 + WORLD.x1) / 2, GROUND + 50, WORLD.x1 - WORLD.x0, 100, 'ground');
  L.groundSegs = [{ x0: WORLD.x0, x1: WORLD.x1, top: GROUND }];
  L.statics = [{ kind: 'ground' }];
  addStatic(WORLD.x0 - 20, 500, 40, 620, 'wall'); addStatic(WORLD.x1 + 20, 500, 40, 620, 'wall');
  L.statics.push({ kind: 'wall', x: WORLD.x0 - 20 }, { kind: 'wall', x: WORLD.x1 + 20 });
  L.lamps = [180, 760, 1450, 2100];
  const truck = x => { L.truck = { x }; addStatic(x, 700, 296, 20, 'bed'); addStatic(x - 146, 655, 16, 90, 'bed'); addStatic(x + 146, 655, 16, 90, 'bed'); };
  const belt = (x0, x1, top, sp) => { addStatic((x0 + x1) / 2, top + 12, x1 - x0, 24, 'belt'); L.belt = { x0, x1, top, speed: sp }; L.statics.push({ kind: 'belt' }); };
  const acid = (x0, x1) => { addStatic((x0 + x1) / 2, 828, x1 - x0, 64, 'acid', { isSensor: true }); L.acid = { x0, x1 }; L.statics.push({ kind: 'acid' }); L.groundSegs = [{ x0: WORLD.x0, x1: x0, top: GROUND }, { x0: x1, x1: WORLD.x1, top: GROUND }]; };
  const gate = x => { const b = addStatic(x, 590, 26, 380, 'gate'); L.gate = { x, body: b, open: 0, inWorld: true, wasOpen: false, latch: 0 }; L.statics.push({ kind: 'gate' }); };
  const plate = (x0, x1) => { L.plate = { x0, x1, press: 0 }; L.statics.push({ kind: 'plate' }); };
  const shelf = (x, y, w) => { addStatic(x, y, w, 22, 'platform'); L.statics.push({ kind: 'platform', x, y, w }); };
  if (id === 'bench') { truck(1250); }
  else if (id === 'throw') { acid(880, 1060); truck(1250); }
  else if (id === 'stack') { truck(1500); }
  else if (id === 'belt') { belt(140, 720, 598, 2.4); truck(1250); L.decor = ['hopper']; }
  else if (id === 'levitate') { shelf(800, 700, 200); }
  else if (id === 'newton') { shelf(800, 280, 400); }
  else if (id === 'domino') { truck(1700); }
  else if (id === 'gate') { plate(760, 880); gate(980); truck(1250); }
  else if (id === 'magnetpair') { shelf(800, 640, 260); }
  else if (id === 'materials') { shelf(700, 620, 500); truck(1400); }
}
function buildDynamic(id) {
  const c = (m, x, y, s = 1) => spawnBody(m, x, y, s);
  if (id === 'bench') { c('crate', 430, 749); c('crate', 540, 749); c('barrel', 660, 748); c('plank', 800, 772); }
  else if (id === 'throw') { c('crate', 300, 749); c('crate', 410, 749); c('ball', 520, 758); }
  else if (id === 'stack') { for (let i = 0; i < 6; i++) c('crate', 700, 749 - i * 62); c('plank', 700, 749 - 6 * 62 - 8); c('ball', 700, 749 - 6 * 62 - 30); }
  else if (id === 'belt') { c('crate', 220, 567); c('crate', 330, 567); c('crate', 440, 567); c('barrel', 550, 566); }
  else if (id === 'levitate') { c('ball', 800, 600); c('ball', 860, 640); c('crate', 600, 749); }
  else if (id === 'newton') { for (let i = 0; i < 5; i++) { const b = c('ball', 712 + i * 44, 480); addConstraint('rope', null, b, { x: 712 + i * 44, y: 288 }, { x: 0, y: 0 }, 192, .9); } Body.setPosition(L.cargo[0], { x: 600, y: 440 }); }
  else if (id === 'domino') { for (let i = 0; i < 12; i++) { const b = c('plank', 500 + i * 62, 780 - 75, 1); Body.setAngle(b, Math.PI / 2); } c('ball', 380, 758); }
  else if (id === 'gate') { c('crate', 300, 749); c('crate', 390, 749); c('crate', 480, 749); }
  else if (id === 'magnetpair') { c('magnet', 760, 610); c('magnet', 850, 610); c('ball', 800, 500); c('plank', 800, 772); }
  else if (id === 'materials') { c('crate', 520, 589); c('rubber', 600, 596); c('ice', 680, 592); c('lead', 760, 598); c('glass', 840, 593); c('plank', 920, 612); c('magnet', 620, 749); c('barrel', 1050, 748); }
  robot(240);
  L.tracked = L.cargo[0] || L.robot;
}
function robot(x) { const b = Bodies.rectangle(x, GROUND - 22, 88, 44, { label: 'robot', density: .004, friction: .9, frictionStatic: 1, restitution: 0 }); Body.setInertia(b, Infinity); Composite.add(world, b); L.robot = b; }
const PRESETS = [
  ['bench', '默认台架', '铁箱 + 钢桶 + <b>木板（非磁）</b>：验证材质磁性语义'],
  ['throw', '抛投标定', '酸池 + 轨迹预测 + 网格：标定甩箱初速与射程'],
  ['stack', '堆叠稳定', '六层货箱塔 + 顶球：摩擦/弹性倍率对稳定性的影响'],
  ['belt', '传送带分拣', '运动传送带：半空截吸与分拣节奏'],
  ['levitate', '磁斥悬浮', '自动切斥磁：用斥力场托起钢球'],
  ['newton', '牛顿摆', '五球绳摆：动量传递与恢复系数'],
  ['domino', '多米诺', '十二块立木板：施冲工具触发连锁'],
  ['gate', '闸门逻辑', '压力板 + 延时闸门：状态机与物理耦合'],
  ['magnetpair', '永磁互吸', '两块永磁 + 钢球：观察体间磁耦合'],
  ['materials', '材质陈列', '十种材质同台：磁性 / 摩擦 / 弹性 / 密度 / 碎裂'],
  ['empty', '空台架', '只有底盘与地面：从零搭建']
];
function startPreset(id, push = true) {
  if (push) pushUndo();
  Composite.clear(world, false);
  Object.assign(L, { cargo: [], statics: [], groundSegs: [], cons: [], measures: [], particles: [], robot: null, grab: null, grabC: null, truck: null, gate: null, plate: null, belt: null, acid: null, arm: { angle: -Math.PI / 2, len: 120 }, tip: null, prevTip: null, shake: 0, watch: null, pending: null, drag: null, decor: [], preset: id, time: 0, tele: [] });
  L.replay.active = false; L.rec.frames = []; L.rec.t = 0;
  Snd.humStop();
  buildStatic(id); buildDynamic(id);
  if (id === 'throw') { T.grid = true; T.traj = true; }
  if (id === 'levitate') { L.tool = 'repel'; P.magnet = 2.2; P.radius = 140; }
  if (id === 'newton') { P.restitution = 1.6; T.trails = true; }
  if (id === 'domino') { L.tool = 'push'; }
  if (id === 'magnetpair') { T.vectors = true; }
  L.cam = { x: 800, y: 430 }; P.zoom = 1;
  syncUI();
  log('sys', '载入实验「' + PRESETS.find(p => p[0] === id)[1] + '」');
  Snd.preset();
  showHint(PRESETS.find(p => p[0] === id)[2]);
}

/* ================= undo / serialize ================= */
function snapshot() {
  return {
    preset: L.preset, robot: { x: L.robot.position.x, y: L.robot.position.y },
    dyn: L.cargo.map(b => ({ m: b.plugin.mat, s: b.plugin.scale, x: b.position.x, y: b.position.y, a: b.angle, vx: b.velocity.x, vy: b.velocity.y, av: b.angularVelocity, f: b.isStatic })),
    cons: L.cons.map(r => ({ t: r.type, a: r.a ? L.cargo.indexOf(r.a) : -1, b: L.cargo.indexOf(r.b), pa: r.pa, pb: r.pb, len: r.len, st: r.stiff })),
    measures: L.measures.map(m => ({ ...m }))
  };
}
function restore(s) {
  Composite.clear(world, false);
  Object.assign(L, { cargo: [], cons: [], measures: [], grab: null, grabC: null, statics: [], groundSegs: [], truck: null, gate: null, plate: null, belt: null, acid: null, watch: null, pending: null, drag: null, decor: [], preset: s.preset });
  buildStatic(s.preset);
  for (const d of s.dyn) { const b = spawnBody(d.m, d.x, d.y, d.s); Body.setAngle(b, d.a); Body.setVelocity(b, { x: d.vx, y: d.vy }); Body.setAngularVelocity(b, d.av); if (d.f) { Body.setStatic(b, true); b.plugin.frozen = true; } }
  robot(s.robot.x); Body.setPosition(L.robot, { x: s.robot.x, y: s.robot.y });
  for (const r of s.cons) addConstraint(r.t, r.a >= 0 ? L.cargo[r.a] : null, L.cargo[r.b], r.pa, r.pb, r.len, r.st);
  L.measures = s.measures.map(m => ({ ...m }));
  L.tracked = L.cargo[0] || L.robot;
  syncUI();
}
function pushUndo() { L.undo.push(snapshot()); if (L.undo.length > 30) L.undo.shift(); }
function doUndo() { if (L.replay.active) exitReplay(); if (!L.undo.length) { toast('没有可撤销的变更', 'warn'); return; } restore(L.undo.pop()); Snd.blip(); log('sys', '撤销：恢复上一场景状态'); toast('已撤销', 'info'); }

/* ================= replay ================= */
function enterReplay() {
  if (L.rec.frames.length < 2) { toast('录制缓冲不足，先操作几秒再回放', 'warn'); return; }
  L.replay = { active: true, idx: -1, t: 0, playing: true, speed: +$('#rpSpeed').value, ret: snapshot() };
  Snd.humStop(); Snd.blip();
  log('sys', '进入回放（' + L.rec.frames.length + ' 帧）');
  syncUI();
}
function exitReplay() {
  if (!L.replay.active) return;
  const ret = L.replay.ret;
  L.replay.active = false;
  restore(ret);
  log('sys', '退出回放，回到实时');
  syncUI();
}
function replaySeek(i) {
  const f = L.rec.frames[clamp(i, 0, L.rec.frames.length - 1)];
  if (f) { restore(f); L.replay.idx = i; }
}

/* ================= collision / throw watch ================= */
Events.on(engine, 'collisionStart', ev => {
  for (const pair of ev.pairs) {
    const a = pair.bodyA, b = pair.bodyB;
    const cargo = a.label === 'cargo' ? a : b.label === 'cargo' ? b : null;
    const other = cargo === a ? b : a;
    if (cargo && other.label === 'acid') { log('bad', '货物坠入酸池 #' + cargo.plugin.id); toast('货物坠入酸池', 'bad'); spark(cargo.position.x, 790, 16, '#86ff5e'); removeBody(cargo); continue; }
    const rel = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y);
    if (cargo && MATS[cargo.plugin.mat].fragile && rel > 8 && !L.replay.active) { shatter(cargo); continue; }
    if (L.watch && (a === L.watch.b || b === L.watch.b)) finishThrow();
    if (cargo || a.label === 'robot' || b.label === 'robot') {
      if (rel > 5.5) {
        const sp = pair.collision.supports[0] || (cargo || a).position;
        dust(sp.x, sp.y, Math.min(10, rel)); Snd.thud(clamp(rel / 18, .15, 1));
        L.shake = Math.min(9, L.shake + rel * .28);
        if (rel > 9) log('hit', '碰撞 #' + (cargo ? cargo.plugin.id : ' chassis') + ' 冲击 ' + (rel * 60 / PX_PER_M).toFixed(1) + ' m/s');
      }
    }
  }
});
function finishThrow() {
  const w = L.watch; if (!w) return; L.watch = null;
  const b = w.b;
  const range = Math.abs(b.position.x - w.x0) / PX_PER_M;
  const flight = L.time - w.t0;
  const apex = (GROUND - w.apex) / PX_PER_M;
  L.throwStats = { v: w.v0, a: w.ang, r: range, h: apex, t: flight };
  $('#twV').textContent = w.v0.toFixed(1) + ' m/s';
  $('#twA').textContent = w.ang.toFixed(0) + '°';
  $('#twR').textContent = range.toFixed(2) + ' m';
  $('#twH').textContent = apex.toFixed(2) + ' m';
  $('#twT').textContent = flight.toFixed(2) + ' s';
  $('#twTip').textContent = '落点已记录。对照「轨迹预测」虚线可校验积分误差；调整磁力/臂响应会改变出手速度。';
  log('throw', '抛投 v₀=' + w.v0.toFixed(1) + 'm/s θ=' + w.ang.toFixed(0) + '° 射程=' + range.toFixed(2) + 'm 滞空=' + flight.toFixed(2) + 's');
}

/* ================= particles ================= */
function spark(x, y, n, col) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 220; L.particles.push({ t: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: .35 + Math.random() * .3, max: .6, col: col || (Math.random() < .5 ? '#35e0ff' : '#ffb020'), s: 1 + Math.random() * 2 }); } }
function dust(x, y, n) { for (let i = 0; i < n; i++) { const a = -Math.PI * Math.random(); L.particles.push({ t: 'dust', x: x + (Math.random() - .5) * 20, y, vx: Math.cos(a) * (30 + Math.random() * 70), vy: Math.sin(a) * (20 + Math.random() * 50), life: .5 + Math.random() * .4, max: .9, s: 2 + Math.random() * 4 }); } }
function stepParticles(dt) { for (let i = L.particles.length - 1; i >= 0; i--) { const p = L.particles[i]; p.life -= dt; if (p.life <= 0) { L.particles.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; if (p.t === 'spark') p.vy += 500 * dt; else { p.vx *= .96; p.vy *= .96; p.s += 6 * dt; } } }

/* ================= camera / view ================= */
const canvas = $('#game'), ctx = canvas.getContext('2d');
let DPR = 1, CW = 0, CH = 0;
function resize() { DPR = Math.min(window.devicePixelRatio || 1, 1.75); const r = $('#stage').getBoundingClientRect(); CW = r.width; CH = r.height; canvas.width = Math.round(CW * DPR); canvas.height = Math.round(CH * DPR); resizeCharts(); }
window.addEventListener('resize', resize);
function view() {
  const base = Math.min(CW / 1600, CH / 900);
  const cx = T.follow ? L.robot.position.x : L.cam.x;
  const cy = T.follow ? 430 : L.cam.y;
  if (CW < 760 || CH / CW > 1.05) {
    const s = (CH / 620) * P.zoom;
    return { s, ox: CW / 2 - cx * s, oy: CH - 950 * s + (430 - cy) * s, follow: true };
  }
  const s = base * P.zoom;
  return { s, ox: CW / 2 - cx * s, oy: CH / 2 - cy * s, follow: false };
}
function edgeIndicators(v) {
  if (!v.follow || !L.truck) return;
  const targets = [[L.truck.x, 640, '#ffb020', '卡车']];
  const c = L.cargo.find(c => c !== L.grab);
  if (c) targets.push([c.position.x, c.position.y, '#35e0ff', '货物']);
  ctx.save();
  ctx.font = '700 11px "Segoe UI","Microsoft YaHei",sans-serif';
  for (const [wx, wy, col, label] of targets) {
    const sx = v.ox + wx * v.s, sy = v.oy + wy * v.s;
    if (sx > -10 && sx < CW + 10 && sy > -10 && sy < CH + 10) continue;
    const cx = clamp(sx, 30, CW - 30), cy = clamp(sy, 70, CH - 90);
    const a = Math.atan2(sy - cy, sx - cx);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9); ctx.fill();
    ctx.restore();
    ctx.fillStyle = col; ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 24);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}
function toWorld(sx, sy) { const v = L.view || view(); return { x: (sx - v.ox) / v.s, y: (sy - v.oy) / v.s }; }
function pivot() { return { x: L.robot.position.x, y: L.robot.position.y - 32 }; }
function tipPos() { const p = pivot(); return { x: p.x + Math.cos(L.arm.angle) * L.arm.len, y: p.y + Math.sin(L.arm.angle) * L.arm.len }; }

/* ================= gameplay step ================= */
function releaseGrab(overload) {
  if (!L.grab) return;
  const b = L.grab;
  Composite.remove(world, L.grabC); L.grabC = null; L.grab = null;
  const tv = L.tipVel;
  Body.setVelocity(b, { x: lerp(b.velocity.x, tv.x, .7), y: lerp(b.velocity.y, tv.y, .7) });
  Body.setAngularVelocity(b, b.angularVelocity + tv.x * .0012);
  const v0 = Math.hypot(b.velocity.x, b.velocity.y) * 60 / PX_PER_M;
  const ang = Math.atan2(-b.velocity.y, b.velocity.x) * 180 / Math.PI;
  if (v0 > 3) { L.watch = { b, x0: b.position.x, y0: b.position.y, apex: b.position.y, v0, ang, t0: L.time }; Snd.whoosh(); }
  Snd.drop();
  log('grab', '释放 #' + b.plugin.id + (v0 > 3 ? ' → 抛投 v₀=' + v0.toFixed(1) + 'm/s' : ''));
  if (overload) toast('磁力过载，货物脱吸', 'warn');
}
function step(dtms) {
  const dt = dtms / 1000;
  const ga = P.gangle * Math.PI / 180;
  engine.gravity.x = P.gravity * Math.sin(ga);
  engine.gravity.y = P.gravity * Math.cos(ga);
  L.time += dt; L.hintT += dt;
  if (L.hintT > 8) $('#hint').classList.remove('show');
  const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  Body.setVelocity(L.robot, { x: lerp(L.robot.velocity.x, dir * P.robotspeed, .22), y: L.robot.velocity.y });
  const pv = pivot(), aw = toWorld(L.aimScreen.x, L.aimScreen.y);
  const d = dist(pv.x, pv.y, aw.x, aw.y);
  const wantA = Math.atan2(aw.y - pv.y, aw.x - pv.x), wantL = clamp(d, 46, P.reach);
  const k = 1 - Math.exp(-P.armspeed * dt), slew = (P.armspeed / 12) * (dt * 60);
  let da = (wantA - L.arm.angle) % (Math.PI * 2); if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
  L.arm.angle += clamp(da * k, -0.06 * slew, 0.06 * slew);
  L.arm.len += clamp((wantL - L.arm.len) * k, -16 * slew, 16 * slew);
  const tip = tipPos();
  L.tipVel = { x: (tip.x - (L.prevTip || tip).x) / (dt * 60), y: (tip.y - (L.prevTip || tip).y) / (dt * 60) };
  L.prevTip = tip; L.tip = tip; L.aimClamped = d > P.reach;
  const on = magnetHeld();
  if (on) Snd.humStart(); else Snd.humStop();
  const sign = L.tool === 'repel' ? -1 : 1;
  if (on) {
    let best = null, bd = 1e9;
    for (const c of L.cargo) {
      if (!c.plugin.mag || c.plugin.frozen) continue;
      const dd = dist(tip.x, tip.y, c.position.x, c.position.y);
      if (dd < P.radius) {
        const f = (.004 + .02 * P.magnet * (1 - dd / P.radius)) * sign;
        Body.applyForce(c, c.position, { x: (tip.x - c.position.x) / (dd || 1) * f, y: (tip.y - c.position.y) / (dd || 1) * f });
        if (sign > 0 && dd < bd) { bd = dd; best = c; }
      }
    }
    if (sign > 0 && !L.grab && best && bd < 34) {
      L.grab = best; L.tracked = best;
      L.grabC = Constraint.create({ pointA: { x: tip.x, y: tip.y }, bodyB: best, pointB: { x: 0, y: 0 }, stiffness: .5, damping: .18, length: 0 });
      Composite.add(world, L.grabC);
      Snd.clunk(); spark(tip.x, tip.y, 14); L.shake = Math.min(6, L.shake + 2);
      log('grab', '吸持 #' + best.plugin.id + '（' + MATS[best.plugin.mat].name + '）');
    }
  } else if (L.grab) releaseGrab(false);
  if (L.grab) {
    L.grabC.pointA = { x: tip.x, y: tip.y };
    L.grab.angularVelocity *= .96;
    if (dist(tip.x, tip.y, L.grab.position.x, L.grab.position.y) > 320) releaseGrab(true);
  }
  // permanent magnet coupling
  const perms = L.cargo.filter(c => c.plugin.perm && !c.plugin.frozen);
  for (const p of perms) for (const c of L.cargo) {
    if (c === p || !c.plugin.mag || c.plugin.frozen) continue;
    const dd = dist(p.position.x, p.position.y, c.position.x, c.position.y);
    if (dd < 200 && dd > 4) {
      const f = .013 * (1 - dd / 200);
      const ux = (p.position.x - c.position.x) / dd, uy = (p.position.y - c.position.y) / dd;
      Body.applyForce(c, c.position, { x: ux * f, y: uy * f });
      Body.applyForce(p, p.position, { x: -ux * f * .6, y: -uy * f * .6 });
    }
  }
  for (const c of L.cargo) {
    if (P.wind && !c.plugin.frozen) Body.applyForce(c, c.position, { x: P.wind * c.mass * .00035, y: 0 });
    if (T.trails) { c.plugin.trail.push({ x: c.position.x, y: c.position.y }); if (c.plugin.trail.length > 46) c.plugin.trail.shift(); }
    if (L.belt && !c.plugin.frozen) { const hh = (c.bounds.max.y - c.bounds.min.y) / 2; const bottom = c.position.y + hh; if (c.position.x > L.belt.x0 && c.position.x < L.belt.x1 && bottom > L.belt.top - 8 && bottom < L.belt.top + 12) Body.setVelocity(c, { x: lerp(c.velocity.x, L.belt.speed, .35), y: c.velocity.y }); }
    if (c.position.y > 1400 || c.position.x < WORLD.x0 - 300 || c.position.x > WORLD.x1 + 300) { log('bad', '货物 #' + c.plugin.id + ' 出界回收'); removeBody(c); }
  }
  if (L.plate) {
    let pressed = false;
    for (const b of L.cargo.concat([L.robot])) { const hh = (b.bounds.max.y - b.bounds.min.y) / 2; if (b.position.x > L.plate.x0 - 12 && b.position.x < L.plate.x1 + 12 && b.position.y + hh > GROUND - 10 && Math.abs(b.velocity.y) < 2) pressed = true; }
    L.plate.press = lerp(L.plate.press, pressed ? 1 : 0, 1 - Math.exp(-10 * dt)); L.platePressed = pressed;
  }
  if (L.gate) {
    if (L.platePressed) L.gate.latch = 4; else L.gate.latch = Math.max(0, L.gate.latch - dt);
    let blocked = false;
    for (const b of L.cargo.concat([L.robot])) { const hw = (b.bounds.max.x - b.bounds.min.x) / 2; if (Math.abs(b.position.x - L.gate.x) < hw + 16 && b.position.y > 380) blocked = true; }
    L.gate.open = lerp(L.gate.open, (L.gate.latch > 0 || blocked) ? 1 : 0, 1 - Math.exp(-5 * dt));
    const open = L.gate.open > .5;
    if (open && L.gate.inWorld) { Composite.remove(world, L.gate.body); L.gate.inWorld = false; }
    if (!open && !L.gate.inWorld) { Composite.add(world, L.gate.body); L.gate.inWorld = true; }
    if (open !== L.gate.wasOpen) { L.gate.wasOpen = open; log('sys', open ? '闸门升起' : '闸门落下'); }
  }
  Engine.update(engine, dtms);
  if (L.watch) { L.watch.apex = Math.min(L.watch.apex, L.watch.b.position.y); if (L.watch.b.position.y > GROUND - 20 || L.time - L.watch.t0 > 6) finishThrow(); }
  L.teleT += dt;
  if (L.teleT > .1) {
    L.teleT = 0;
    const tb = L.tracked && L.cargo.includes(L.tracked) ? L.tracked : L.robot;
    const v = Math.hypot(tb.velocity.x, tb.velocity.y) * 60 / PX_PER_M;
    let ke = 0; for (const b of L.cargo) { const vv = Math.hypot(b.velocity.x, b.velocity.y) * 60 / PX_PER_M; ke += .5 * b.mass * vv * vv; }
    L.tele.push({ t: L.time, v, ke, h: Math.max(0, (GROUND - tb.position.y) / PX_PER_M) });
    if (L.tele.length > 600) L.tele.shift();
  }
  L.rec.t += dt;
  if (L.rec.on && L.rec.t > .1) { L.rec.t = 0; L.rec.frames.push(snapshot()); if (L.rec.frames.length > 120) L.rec.frames.shift(); }
  stepParticles(dt);
  for (const m of L.motes) { m.x -= (4 + m.s * 6) * dt; m.y -= (2 + m.s * 3) * dt; if (m.x < -20) m.x = 1620; if (m.y < -20) m.y = 920; }
  L.shake *= Math.exp(-6 * dt);
}

/* ================= render ================= */
let grain = null;
(function () { grain = document.createElement('canvas'); grain.width = grain.height = 140; const g = grain.getContext('2d'), im = g.createImageData(140, 140); for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 22; } g.putImageData(im, 0, 0); })();
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function hazardStripe(x, y, w, h) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = '#131c26'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#ffb020'; for (let i = -h; i < w + h; i += 22) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + h, y); ctx.lineTo(x + i + h + 11, y); ctx.lineTo(x + i + 11, y + h); ctx.fill(); } ctx.restore(); }
function drawBackground(t, v) {
  const g = ctx.createLinearGradient(0, 0, 0, CH);
  g.addColorStop(0, '#0a1a2c'); g.addColorStop(.45, '#0d2130'); g.addColorStop(.8, '#123039'); g.addColorStop(1, '#0b1520');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
  ctx.globalCompositeOperation = 'screen';
  let a = ctx.createRadialGradient(CW * .22 + Math.sin(t * .11) * 60, CH * .18, 0, CW * .22, CH * .18, CW * .45);
  a.addColorStop(0, 'rgba(53,224,255,.10)'); a.addColorStop(1, 'rgba(53,224,255,0)'); ctx.fillStyle = a; ctx.fillRect(0, 0, CW, CH);
  a = ctx.createRadialGradient(CW * .8 + Math.cos(t * .09) * 70, CH * .3, 0, CW * .8, CH * .3, CW * .4);
  a.addColorStop(0, 'rgba(255,61,126,.07)'); a.addColorStop(1, 'rgba(255,61,126,0)'); ctx.fillStyle = a; ctx.fillRect(0, 0, CW, CH);
  a = ctx.createRadialGradient(CW * .55, CH * .72, 0, CW * .55, CH * .72, CW * .5);
  a.addColorStop(0, 'rgba(255,176,32,.06)'); a.addColorStop(1, 'rgba(255,176,32,0)'); ctx.fillStyle = a; ctx.fillRect(0, 0, CW, CH);
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 42; i++) { const sx = (i * 197.3) % CW, sy = (i * 89.7) % (CH * .4); ctx.fillStyle = 'rgba(234,244,251,' + (.05 + .07 * Math.abs(Math.sin(t * .8 + i))) + ')'; ctx.fillRect(sx, sy, 1.6, 1.6); }
  ctx.strokeStyle = '#0f2434'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(0, 34); ctx.lineTo(CW, 34); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = '#122c3f'; ctx.beginPath();
  for (let x = 0; x < CW; x += 60) { ctx.moveTo(x, 34); ctx.lineTo(x + 30, 62); ctx.lineTo(x + 60, 34); } ctx.stroke();
  const gy = v.oy + GROUND * v.s;
  const px = (L.aimScreen.x - CW / 2);
  ctx.fillStyle = '#0e2231'; ctx.save(); ctx.translate(-px * .012 - L.cam.x * .02, 0);
  for (let i = -2; i < 12; i++) { const bx = i * 260 + 40, bh = 120 + ((i * 53) % 90); ctx.fillRect(bx, gy - bh, 150, bh); ctx.fillRect(bx + 60, gy - bh - 46, 12, 46); } ctx.restore();
  ctx.fillStyle = '#132c3d'; ctx.save(); ctx.translate(-px * .026 - L.cam.x * .05, 0);
  for (let i = -2; i < 11; i++) { const bx = i * 340 + 120, bh = 70 + ((i * 37) % 60); ctx.fillRect(bx, gy - bh, 210, bh); ctx.beginPath(); ctx.moveTo(bx, gy - bh); ctx.lineTo(bx + 105, gy - bh - 34); ctx.lineTo(bx + 210, gy - bh); ctx.fill(); } ctx.restore();
  ctx.save(); ctx.translate(-px * .04 - L.cam.x * .09, 0);
  const cols = ['#1d3a4a', '#33283e', '#3a3122', '#20404a'];
  for (let i = -2; i < 13; i++) { const bx = i * 210 + 60, bh = 46 + ((i * 29) % 30); ctx.fillStyle = cols[(i + 8) % 4]; ctx.fillRect(bx, gy - bh, 168, bh); ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let cI = 0; cI < 8; cI++) ctx.fillRect(bx + 8 + cI * 20, gy - bh + 5, 3, bh - 10); ctx.fillStyle = 'rgba(234,244,251,.06)'; ctx.fillRect(bx, gy - bh, 168, 3); }
  ctx.restore();
}
function drawGroundBand(v) {
  for (let i = 0; i < L.groundSegs.length; i++) {
    const s = L.groundSegs[i];
    const x0 = i === 0 ? -4 : v.ox + s.x0 * v.s, x1 = i === L.groundSegs.length - 1 ? CW + 4 : v.ox + s.x1 * v.s;
    if (x1 < 0 || x0 > CW) continue;
    const y = v.oy + s.top * v.s;
    const g = ctx.createLinearGradient(0, y, 0, CH);
    g.addColorStop(0, '#1b2f40'); g.addColorStop(.12, '#142433'); g.addColorStop(1, '#0a141f');
    ctx.fillStyle = g; ctx.fillRect(x0, y, x1 - x0, CH - y + 4);
    ctx.fillStyle = '#2c4a63'; ctx.fillRect(x0, y, x1 - x0, 3 * v.s);
    ctx.fillStyle = 'rgba(53,224,255,.25)'; ctx.fillRect(x0, y, x1 - x0, 1.2);
    ctx.fillStyle = 'rgba(255,176,32,.14)';
    for (let dx = x0 + 20; dx < x1 - 30; dx += 90) ctx.fillRect(dx, y + 52 * v.s, 44 * v.s, 4 * v.s);
  }
  for (let i = 0; i < L.groundSegs.length - 1; i++) {
    const gx0 = v.ox + L.groundSegs[i].x1 * v.s, gx1 = v.ox + L.groundSegs[i + 1].x0 * v.s;
    const gy = v.oy + GROUND * v.s;
    const pg = ctx.createLinearGradient(0, gy, 0, CH); pg.addColorStop(0, '#071018'); pg.addColorStop(1, '#03070c');
    ctx.fillStyle = pg; ctx.fillRect(gx0, gy, gx1 - gx0, CH - gy + 4);
  }
}
function drawStatics(t) {
  for (const s of L.statics) {
    if (s.kind === 'platform') { const { x, y, w } = s; ctx.fillStyle = '#22405a'; rr(x - w / 2, y - 11, w, 22, 4); ctx.fill(); ctx.fillStyle = '#2f5473'; ctx.fillRect(x - w / 2, y - 11, w, 4); hazardStripe(x - w / 2, y + 5, w, 6); ctx.fillStyle = '#8fa6ba'; for (let i = 0; i < Math.floor(w / 54); i++) { ctx.beginPath(); ctx.arc(x - w / 2 + 26 + i * 54, y, 2.2, 0, 7); ctx.fill(); } }
    else if (s.kind === 'belt' && L.belt) { const { x0, x1, top, speed } = L.belt; ctx.fillStyle = '#1a3245'; rr(x0 - 10, top - 4, x1 - x0 + 20, 32, 8); ctx.fill(); ctx.fillStyle = '#0d1826'; rr(x0, top, x1 - x0, 24, 6); ctx.fill(); ctx.save(); ctx.beginPath(); ctx.rect(x0, top, x1 - x0, 24); ctx.clip(); ctx.strokeStyle = 'rgba(53,224,255,.55)'; ctx.lineWidth = 3; const off = (t * speed * 60) % 34; for (let x = x0 - 34 + off; x < x1 + 34; x += 34) { ctx.beginPath(); ctx.moveTo(x, top + 20); ctx.lineTo(x + 12, top + 12); ctx.lineTo(x, top + 4); ctx.stroke(); } ctx.restore(); ctx.fillStyle = '#16293a'; ctx.fillRect(x0 + 30, top + 28, 12, GROUND - top - 28); ctx.fillRect(x1 - 42, top + 28, 12, GROUND - top - 28); }
    else if (s.kind === 'plate' && L.plate) { const { x0, x1, press } = L.plate; const y = GROUND - 12 + press * 10; ctx.fillStyle = '#3a2c10'; ctx.fillRect(x0 - 6, GROUND - 4, x1 - x0 + 12, 4); ctx.fillStyle = press > .5 ? '#86ff5e' : '#ffb020'; rr(x0, y, x1 - x0, 12, 3); ctx.fill(); ctx.fillStyle = '#131c26'; for (let x = x0 + 8; x < x1 - 8; x += 18) ctx.fillRect(x, y + 4, 9, 4); ctx.fillStyle = press > .5 ? '#86ff5e' : '#5d768c'; ctx.beginPath(); ctx.arc((x0 + x1) / 2, y - 6, 3.4, 0, 7); ctx.fill(); }
    else if (s.kind === 'gate' && L.gate) { const { x, open } = L.gate; const slide = open * 380; ctx.fillStyle = '#1a3245'; rr(x - 26, 386, 52, 26, 4); ctx.fill(); ctx.save(); ctx.beginPath(); ctx.rect(x - 30, 412, 60, GROUND - 412); ctx.clip(); ctx.translate(0, -slide); const g = ctx.createLinearGradient(x - 13, 0, x + 13, 0); g.addColorStop(0, '#2f5473'); g.addColorStop(.5, '#22405a'); g.addColorStop(1, '#16293a'); ctx.fillStyle = g; ctx.fillRect(x - 13, 400, 26, 380); hazardStripe(x - 13, 740, 26, 40); ctx.fillStyle = '#ffb020'; for (let y = 430; y < 720; y += 60) { ctx.beginPath(); ctx.moveTo(x - 8, y + 14); ctx.lineTo(x, y); ctx.lineTo(x + 8, y + 14); ctx.lineTo(x, y + 8); ctx.fill(); } ctx.restore(); ctx.strokeStyle = '#22405a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 20, 400); ctx.lineTo(x - 20, GROUND); ctx.moveTo(x + 20, 400); ctx.lineTo(x + 20, GROUND); ctx.stroke(); }
    else if (s.kind === 'acid' && L.acid) { const { x0, x1 } = L.acid; const g = ctx.createLinearGradient(0, 780, 0, 880); g.addColorStop(0, 'rgba(134,255,94,.85)'); g.addColorStop(.3, 'rgba(60,180,60,.55)'); g.addColorStop(1, 'rgba(20,60,25,.2)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, 880); for (let x = x0; x <= x1; x += 10) ctx.lineTo(x, 792 + Math.sin(x * .06 + t * 2.4) * 4); ctx.lineTo(x1, 880); ctx.fill(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(134,255,94,.7)'; ctx.lineWidth = 2; ctx.beginPath(); for (let x = x0; x <= x1; x += 10) { const y = 792 + Math.sin(x * .06 + t * 2.4) * 4; x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); for (let i = 0; i < 10; i++) { const bx = x0 + ((i * 53 + t * 26) % (x1 - x0)); const by = 860 - ((t * 34 + i * 37) % 70); ctx.fillStyle = 'rgba(134,255,94,' + (.35 * (1 - (860 - by) / 70)) + ')'; ctx.beginPath(); ctx.arc(bx, by, 2 + (i % 3), 0, 7); ctx.fill(); } ctx.restore(); hazardStripe(x0 - 26, 776, 26, 8); hazardStripe(x1, 776, 26, 8); }
    else if (s.kind === 'wall') { const x = s.x; const g = ctx.createLinearGradient(x - 20, 0, x + 20, 0); g.addColorStop(0, '#1a3245'); g.addColorStop(.5, '#22405a'); g.addColorStop(1, '#142433'); ctx.fillStyle = g; ctx.fillRect(x - 20, 190, 40, GROUND - 190); hazardStripe(x - 20, 190, 40, 14); }
  }
  if (L.decor.includes('hopper') && L.belt) { const x = L.belt.x0 + 30, y = L.belt.top - 90; ctx.fillStyle = '#22405a'; ctx.beginPath(); ctx.moveTo(x - 46, y - 60); ctx.lineTo(x + 46, y - 60); ctx.lineTo(x + 18, y); ctx.lineTo(x - 18, y); ctx.fill(); hazardStripe(x - 46, y - 66, 92, 8); }
}
function drawLamps(t) { for (const lx of L.lamps) { ctx.strokeStyle = '#1c3448'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(lx, GROUND); ctx.lineTo(lx, 300); ctx.lineTo(lx + 34, 300); ctx.stroke(); ctx.fillStyle = '#22405a'; rr(lx + 22, 292, 30, 14, 4); ctx.fill(); const flick = .9 + Math.sin(t * 13 + lx) * .04; ctx.save(); ctx.globalCompositeOperation = 'screen'; const g = ctx.createRadialGradient(lx + 37, 306, 0, lx + 37, 306, 300); g.addColorStop(0, 'rgba(255,217,160,' + (.34 * flick) + ')'); g.addColorStop(.35, 'rgba(255,176,32,' + (.12 * flick) + ')'); g.addColorStop(1, 'rgba(255,176,32,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(lx + 37, 306); ctx.lineTo(lx - 130, GROUND + 40); ctx.lineTo(lx + 210, GROUND + 40); ctx.fill(); ctx.fillStyle = 'rgba(255,236,200,' + flick + ')'; ctx.beginPath(); ctx.arc(lx + 37, 304, 5, 0, 7); ctx.fill(); ctx.restore(); } }
function drawTruck(t) {
  if (!L.truck) return;
  const x = L.truck.x;
  ctx.save(); ctx.translate(x, 0);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(40, 782, 250, 12, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#16293a'; rr(-160, 700, 400, 26, 6); ctx.fill();
  for (const wx of [-110, -40, 180]) { ctx.fillStyle = '#0a121b'; ctx.beginPath(); ctx.arc(wx, 752, 28, 0, 7); ctx.fill(); ctx.fillStyle = '#22405a'; ctx.beginPath(); ctx.arc(wx, 752, 15, 0, 7); ctx.fill(); ctx.strokeStyle = '#8fa6ba'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(wx - 11, 752); ctx.lineTo(wx + 11, 752); ctx.moveTo(wx, 741); ctx.lineTo(wx, 763); ctx.stroke(); }
  const bg = ctx.createLinearGradient(0, 640, 0, 700); bg.addColorStop(0, '#ffb020'); bg.addColorStop(1, '#c97a10');
  ctx.fillStyle = bg; rr(-154, 610, 16, 92, 3); ctx.fill(); rr(138, 610, 16, 92, 3); ctx.fill();
  ctx.fillStyle = '#8a5a1a'; ctx.fillRect(-150, 690, 300, 12); hazardStripe(-150, 702, 300, 8);
  ctx.fillStyle = '#241300'; ctx.font = '700 15px "Segoe UI","Microsoft YaHei",sans-serif'; ctx.fillText('磁吊物流', -60, 668);
  const cg = ctx.createLinearGradient(150, 560, 240, 720); cg.addColorStop(0, '#ff7a1a'); cg.addColorStop(1, '#b34d0a');
  ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(152, 706); ctx.lineTo(152, 590); ctx.lineTo(196, 566); ctx.lineTo(232, 566); ctx.lineTo(240, 706); ctx.fill();
  const wg = ctx.createLinearGradient(160, 576, 220, 620); wg.addColorStop(0, '#9ff0ff'); wg.addColorStop(1, '#1ba8c9');
  ctx.fillStyle = wg; ctx.beginPath(); ctx.moveTo(162, 620); ctx.lineTo(166, 592); ctx.lineTo(196, 578); ctx.lineTo(216, 578); ctx.lineTo(216, 620); ctx.fill();
  ctx.fillStyle = '#0d1826'; ctx.beginPath(); ctx.arc(196, 606, 8, 0, 7); ctx.fill();
  ctx.fillStyle = '#22405a'; ctx.fillRect(222, 540, 10, 40);
  ctx.fillStyle = '#ffb020'; rr(232, 660, 12, 20, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(134,255,94,.28)'; ctx.lineWidth = 2; ctx.setLineDash([8, 7]); ctx.strokeRect(-130, 560, 260, 128); ctx.setLineDash([]);
  ctx.restore();
}
function drawBody(c, t) {
  const m = c.plugin.mat, s = c.plugin.scale;
  ctx.save(); ctx.translate(c.position.x, c.position.y); ctx.rotate(c.angle);
  if (c === L.tracked) { ctx.strokeStyle = 'rgba(53,224,255,.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(0, 0, (c.circleRadius || 40 * s) + 8, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (c.plugin.frozen) { ctx.strokeStyle = 'rgba(191,244,255,.85)'; ctx.lineWidth = 2; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(0, 0, (c.circleRadius || 40 * s) + 4, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (m === 'barrel' || m === 'ball' || m === 'rubber') {
    const r = c.circleRadius;
    const g = ctx.createRadialGradient(-r * .3, -r * .35, r * .1, 0, 0, r);
    if (m === 'rubber') { g.addColorStop(0, '#ff7ab0'); g.addColorStop(1, '#a1123f'); }
    else if (m === 'ball') { g.addColorStop(0, '#9db4c6'); g.addColorStop(1, '#2f5473'); }
    else { g.addColorStop(0, '#4a7fa0'); g.addColorStop(1, '#1c3448'); }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.strokeStyle = m === 'rubber' ? '#ff3d7e' : '#35e0ff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, r * .75, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.ellipse(-r * .3, -r * .42, r * .28, r * .16, -.6, 0, 7); ctx.fill();
  } else if (m === 'beam') {
    const g = ctx.createLinearGradient(0, -17 * s, 0, 17 * s); g.addColorStop(0, '#ffc95e'); g.addColorStop(1, '#c97a10');
    ctx.fillStyle = g; rr(-55 * s, -17 * s, 110 * s, 34 * s, 4); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(-55 * s, -17 * s, 110 * s, 34 * s); ctx.clip(); ctx.fillStyle = 'rgba(19,28,38,.8)'; for (let i = -70 * s; i < 70 * s; i += 26 * s) { ctx.beginPath(); ctx.moveTo(i, 17 * s); ctx.lineTo(i + 17 * s, -17 * s); ctx.lineTo(i + 28 * s, -17 * s); ctx.lineTo(i + 11 * s, 17 * s); ctx.fill(); } ctx.restore();
    ctx.strokeStyle = '#ffdf9e'; ctx.lineWidth = 2; rr(-55 * s, -17 * s, 110 * s, 34 * s, 4); ctx.stroke();
  } else if (m === 'plank') {
    const g = ctx.createLinearGradient(0, -8 * s, 0, 8 * s); g.addColorStop(0, '#c98d4a'); g.addColorStop(1, '#7a4d1a');
    ctx.fillStyle = g; rr(-75 * s, -8 * s, 150 * s, 16 * s, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(36,19,0,.5)'; ctx.lineWidth = 1;
    for (let i = -60 * s; i < 70 * s; i += 24 * s) { ctx.beginPath(); ctx.moveTo(i, -6 * s); ctx.lineTo(i + 10 * s, 6 * s); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,217,160,.5)'; ctx.font = '700 ' + (8 * s) + 'px monospace'; ctx.textAlign = 'center'; ctx.fillText('WOOD · 非磁', 0, 3 * s); ctx.textAlign = 'left';
  } else if (m === 'ice') {
    const h = 28 * s;
    ctx.save(); ctx.globalAlpha = .82;
    const g = ctx.createLinearGradient(-h, -h, h, h); g.addColorStop(0, '#bff4ff'); g.addColorStop(.5, '#5fd4ef'); g.addColorStop(1, '#1ba8c9');
    ctx.fillStyle = g; rr(-h, -h, h * 2, h * 2, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-h * .6, -h * .2); ctx.lineTo(-h * .1, h * .3); ctx.lineTo(h * .4, -h * .1); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-h + 3, -h + 3, h * 1.2, 4);
    ctx.restore();
    ctx.strokeStyle = '#9ff0ff'; ctx.lineWidth = 2; rr(-h, -h, h * 2, h * 2, 6); ctx.stroke();
  } else if (m === 'lead') {
    const h = 22 * s;
    const g = ctx.createLinearGradient(-h, -h, h, h); g.addColorStop(0, '#6b7684'); g.addColorStop(1, '#2b333d');
    ctx.fillStyle = g; rr(-h, -h, h * 2, h * 2, 3); ctx.fill();
    ctx.strokeStyle = '#8fa6ba'; ctx.lineWidth = 2; rr(-h, -h, h * 2, h * 2, 3); ctx.stroke();
    ctx.fillStyle = 'rgba(234,244,251,.6)'; ctx.font = '700 ' + (10 * s) + 'px monospace'; ctx.textAlign = 'center'; ctx.fillText('Pb', 0, 4 * s); ctx.textAlign = 'left';
  } else if (m === 'glass') {
    const h = 27 * s;
    ctx.save(); ctx.globalAlpha = .6;
    const g = ctx.createLinearGradient(-h, -h, h, h); g.addColorStop(0, '#eaf4fb'); g.addColorStop(.5, '#9db4c6'); g.addColorStop(1, '#5d768c');
    ctx.fillStyle = g; rr(-h, -h, h * 2, h * 2, 3); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(234,244,251,.9)'; ctx.lineWidth = 1.6; rr(-h, -h, h * 2, h * 2, 3); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-h * .5, h * .6); ctx.lineTo(h * .5, -h * .6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,71,71,.85)'; ctx.font = '700 ' + (8 * s) + 'px monospace'; ctx.textAlign = 'center'; ctx.fillText('FRAGILE', 0, h * .8); ctx.textAlign = 'left';
  } else if (m === 'magnet') {
    const w = 23 * s, h = 15 * s;
    ctx.fillStyle = '#ff4747'; rr(-w, -h, w, h * 2, 3); ctx.fill();
    ctx.fillStyle = '#35e0ff'; rr(0, -h, w, h * 2, 3); ctx.fill();
    ctx.strokeStyle = '#eaf4fb'; ctx.lineWidth = 1.6; rr(-w, -h, w * 2, h * 2, 3); ctx.stroke();
    ctx.fillStyle = '#0d1826'; ctx.font = '800 ' + (11 * s) + 'px monospace'; ctx.textAlign = 'center';
    ctx.fillText('N', -w * .5, 4 * s); ctx.fillText('S', w * .5, 4 * s); ctx.textAlign = 'left';
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(255,61,126,.35)'; ctx.lineWidth = 1.2;
    for (let i = 1; i <= 2; i++) { ctx.beginPath(); ctx.arc(0, 0, w + i * 9 + Math.sin(t * 3) * 2, -.6, .6); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, w + i * 9 + Math.sin(t * 3) * 2, Math.PI - .6, Math.PI + .6); ctx.stroke(); }
    ctx.restore();
  } else if (m === 'shard') {
    ctx.fillStyle = 'rgba(191,244,255,.75)';
    ctx.beginPath(); ctx.moveTo(-7 * s, -5 * s); ctx.lineTo(7 * s, -3 * s); ctx.lineTo(4 * s, 5 * s); ctx.lineTo(-5 * s, 4 * s); ctx.fill();
  } else {
    const h = 31 * s;
    const g = ctx.createLinearGradient(-h, -h, h, h); g.addColorStop(0, '#3b5a75'); g.addColorStop(1, '#1c3448');
    ctx.fillStyle = g; rr(-h, -h, h * 2, h * 2, 5); ctx.fill();
    ctx.fillStyle = 'rgba(234,244,251,.14)'; ctx.fillRect(-h + 2, -h + 1, h * 2 - 4, 4);
    ctx.strokeStyle = '#4a6d8c'; ctx.lineWidth = 2.5; rr(-h, -h, h * 2, h * 2, 5); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,176,32,.85)'; ctx.lineWidth = 4;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.moveTo(sx * h - sx * 12, sy * h); ctx.lineTo(sx * h, sy * h); ctx.lineTo(sx * h, sy * h - sy * 12); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(143,166,186,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-h * .6, -h * .6); ctx.lineTo(h * .6, h * .6); ctx.moveTo(h * .6, -h * .6); ctx.lineTo(-h * .6, h * .6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,217,160,.65)'; ctx.font = '700 ' + (10 * s) + 'px monospace'; ctx.textAlign = 'center'; ctx.fillText('C-' + String(c.plugin.id).padStart(2, '0'), 0, 4); ctx.textAlign = 'left';
  }
  ctx.restore();
}
function drawRobot(t) {
  const r = L.robot, { x, y } = r.position;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, 24, 52, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#0a121b'; rr(-44, 4, 88, 20, 10); ctx.fill();
  ctx.fillStyle = '#22405a';
  for (const wx of [-28, 0, 28]) { ctx.beginPath(); ctx.arc(wx, 14, 8, 0, 7); ctx.fill(); ctx.save(); ctx.translate(wx, 14); ctx.rotate(x * .06); ctx.strokeStyle = '#8fa6ba'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.stroke(); ctx.restore(); }
  const g = ctx.createLinearGradient(0, -26, 0, 8); g.addColorStop(0, '#ffc95e'); g.addColorStop(.5, '#ffb020'); g.addColorStop(1, '#b3610a');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-40, 6); ctx.lineTo(-40, -14); ctx.lineTo(-28, -26); ctx.lineTo(28, -26); ctx.lineTo(40, -14); ctx.lineTo(40, 6); ctx.fill();
  ctx.fillStyle = '#0d1826'; rr(-24, -18, 48, 10, 4); ctx.fill();
  ctx.save(); ctx.shadowColor = '#35e0ff'; ctx.shadowBlur = 10; ctx.fillStyle = '#35e0ff'; rr(-20, -16, 40 * (.6 + .4 * Math.abs(Math.sin(t * 1.7))), 6, 3); ctx.fill(); ctx.restore();
  hazardStripe(-40, 0, 80, 6);
  ctx.fillStyle = Math.sin(t * 5) > 0 ? '#ff3d7e' : '#7a2040'; ctx.beginPath(); ctx.arc(30, -30, 4, 0, 7); ctx.fill();
  ctx.restore();
  const pv = pivot(), tip = L.tip || tipPos(), a = L.arm.angle, len = L.arm.len;
  ctx.save(); ctx.translate(pv.x, pv.y); ctx.rotate(a);
  for (const [sx, sl, sw] of [[0, len * .5, 18], [len * .32, len * .42, 13], [len * .62, len * .4, 9]]) { const sg = ctx.createLinearGradient(0, -sw / 2, 0, sw / 2); sg.addColorStop(0, '#3b5a75'); sg.addColorStop(.5, '#22405a'); sg.addColorStop(1, '#142433'); ctx.fillStyle = sg; rr(sx, -sw / 2, sl, sw, 4); ctx.fill(); ctx.fillStyle = 'rgba(255,176,32,.8)'; for (let i = sx + 8; i < sx + sl - 6; i += 24) ctx.fillRect(i, -sw / 2 + 2, 8, 3); }
  ctx.restore();
  ctx.fillStyle = '#2f5473'; ctx.beginPath(); ctx.arc(pv.x, pv.y, 13, 0, 7); ctx.fill();
  ctx.fillStyle = '#8fa6ba'; ctx.beginPath(); ctx.arc(pv.x, pv.y, 5, 0, 7); ctx.fill();
  const on = magnetHeld(), repel = L.tool === 'repel';
  ctx.save(); ctx.translate(tip.x, tip.y); ctx.rotate(a); ctx.scale(1.25, 1.25);
  if (on) { ctx.shadowColor = repel ? '#ff3d7e' : '#35e0ff'; ctx.shadowBlur = 22; }
  const mg = ctx.createLinearGradient(-14, 0, 14, 0); mg.addColorStop(0, '#2f5473'); mg.addColorStop(1, '#16293a');
  ctx.fillStyle = mg; rr(-12, -16, 20, 32, 5); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = on ? (repel ? '#ff3d7e' : '#35e0ff') : '#5d768c';
  rr(6, -16, 8, 12, 2); ctx.fill(); rr(6, 4, 8, 12, 2); ctx.fill();
  ctx.fillStyle = on ? (repel ? '#35e0ff' : '#ff3d7e') : '#7a2040'; rr(6, -4, 8, 8, 2); ctx.fill();
  ctx.restore();
  if (on) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { const rr_ = ((t * 90 + i * P.radius / 3) % P.radius); ctx.strokeStyle = repel ? 'rgba(255,61,126,' + (.4 * (1 - rr_ / P.radius)) + ')' : 'rgba(53,224,255,' + (.4 * (1 - rr_ / P.radius)) + ')'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(tip.x, tip.y, rr_, 0, 7); ctx.stroke(); }
    ctx.restore();
  }
  if (L.grab && L.grabC) { ctx.save(); ctx.strokeStyle = 'rgba(53,224,255,.5)'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(L.grab.position.x, L.grab.position.y); ctx.stroke(); ctx.restore(); }
}
function drawOverlays(t) {
  for (const r of L.cons) {
    const pa = r.a ? Vector.add(r.a.position, Vector.rotate(r.pa, r.a.angle)) : r.pa;
    const pb = Vector.add(r.b.position, Vector.rotate(r.pb, r.b.angle));
    ctx.strokeStyle = r.type === 'rope' ? 'rgba(255,217,160,.75)' : 'rgba(255,61,126,.8)';
    ctx.lineWidth = r.type === 'rope' ? 2 : 3;
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    ctx.fillStyle = '#8fa6ba'; ctx.beginPath(); ctx.arc(pa.x, pa.y, 4, 0, 7); ctx.fill();
  }
  if (T.trails) for (const c of L.cargo) { const tr = c.plugin.trail; if (tr.length < 2) continue; ctx.strokeStyle = 'rgba(53,224,255,.28)'; ctx.lineWidth = 1.5; ctx.beginPath(); tr.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); }
  if (T.traj && L.grab) {
    const b = L.grab; let px = b.position.x, py = b.position.y, vx = b.velocity.x, vy = b.velocity.y;
    const hh = (b.bounds.max.y - b.bounds.min.y) / 2;
    ctx.save(); ctx.strokeStyle = 'rgba(134,255,94,.6)'; ctx.lineWidth = 2; ctx.setLineDash([6, 7]); ctx.beginPath(); ctx.moveTo(px, py);
    for (let i = 0; i < 110; i++) { vx = vx * (1 - b.frictionAir) + P.wind * .0972 + engine.gravity.x * .2778; vy = vy * (1 - b.frictionAir) + engine.gravity.y * .2778; px += vx; py += vy; ctx.lineTo(px, py); if (py > GROUND - hh) break; }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(134,255,94,.8)'; ctx.beginPath(); ctx.arc(px, py, 5, 0, 7); ctx.fill();
    ctx.restore();
  }
  if (T.vectors) for (const c of L.cargo) { ctx.strokeStyle = 'rgba(134,255,94,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c.position.x, c.position.y); ctx.lineTo(c.position.x + c.velocity.x * 6, c.position.y + c.velocity.y * 6); ctx.stroke(); }
  if (T.contacts) { ctx.fillStyle = 'rgba(255,176,32,.9)'; for (const p of engine.pairs.list) { if (!p.isActive) continue; for (const s of p.collision.supports) { ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, 7); ctx.fill(); } } }
  if (T.labels) { ctx.font = '700 11px monospace'; for (const c of L.cargo) { ctx.fillStyle = 'rgba(234,244,251,.75)'; ctx.fillText(MATS[c.plugin.mat].name + '#' + c.plugin.id + ' ' + c.mass.toFixed(1) + 'kg ' + (c.plugin.mag ? '磁' : '非磁'), c.position.x + 20, c.position.y - 20 - (c.plugin.id % 3) * 13); } }
  for (const m of L.measures) {
    ctx.strokeStyle = 'rgba(255,217,160,.85)'; ctx.lineWidth = 1.6; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(m.ax, m.ay); ctx.lineTo(m.bx, m.by); ctx.stroke(); ctx.setLineDash([]);
    for (const [x, y] of [[m.ax, m.ay], [m.bx, m.by]]) { ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); ctx.stroke(); }
    ctx.fillStyle = '#ffd9a0'; ctx.font = '700 12px monospace';
    ctx.fillText((dist(m.ax, m.ay, m.bx, m.by) / PX_PER_M).toFixed(2) + ' m', (m.ax + m.bx) / 2 + 8, (m.ay + m.by) / 2 - 8);
  }
  const aw = toWorld(L.aimScreen.x, L.aimScreen.y);
  if (L.pending) { ctx.strokeStyle = 'rgba(255,217,160,.6)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(L.pending.x, L.pending.y); ctx.lineTo(aw.x, aw.y); ctx.stroke(); ctx.setLineDash([]); }
  if (L.drag && L.tool === 'push' && L.drag.body) { ctx.strokeStyle = 'rgba(255,61,126,.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L.drag.body.position.x, L.drag.body.position.y); ctx.lineTo(aw.x, aw.y); ctx.stroke(); ctx.fillStyle = 'rgba(255,61,126,.9)'; ctx.beginPath(); ctx.arc(aw.x, aw.y, 5, 0, 7); ctx.fill(); }
  if (L.drag && L.tool === 'spawn') {
    ctx.save(); ctx.globalAlpha = .5; ctx.strokeStyle = '#35e0ff'; ctx.lineWidth = 2;
    const s = P.spawnScale;
    if (L.mat === 'barrel' || L.mat === 'ball' || L.mat === 'rubber') { ctx.beginPath(); ctx.arc(L.drag.x, L.drag.y, (L.mat === 'barrel' ? 32 : L.mat === 'ball' ? 22 : 24) * s, 0, 7); ctx.stroke(); }
    else { const w = (L.mat === 'crate' ? 62 : L.mat === 'beam' ? 110 : L.mat === 'plank' ? 150 : L.mat === 'magnet' ? 46 : L.mat === 'lead' ? 44 : L.mat === 'glass' ? 54 : 56) * s, h = (L.mat === 'crate' ? 62 : L.mat === 'beam' ? 34 : L.mat === 'plank' ? 16 : L.mat === 'magnet' ? 30 : L.mat === 'lead' ? 44 : L.mat === 'glass' ? 54 : 56) * s; ctx.strokeRect(L.drag.x - w / 2, L.drag.y - h / 2, w, h); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(134,255,94,.8)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(L.drag.x, L.drag.y); ctx.lineTo(aw.x, aw.y); ctx.stroke();
  }
  if (L.tool === 'blast') { ctx.strokeStyle = 'rgba(255,122,26,.6)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.arc(aw.x, aw.y, 220, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (L.tool === 'magnet' || L.tool === 'repel') {
    ctx.strokeStyle = L.aimClamped ? 'rgba(255,176,32,.85)' : 'rgba(53,224,255,.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(aw.x, aw.y, 10, 0, 7); ctx.stroke();
    ctx.beginPath(); for (const [dx, dy] of [[-16, 0], [16, 0], [0, -16], [0, 16]]) { ctx.moveTo(aw.x + dx * .6, aw.y + dy * .6); ctx.lineTo(aw.x + dx, aw.y + dy); } ctx.stroke();
  }
}
function drawParticles() { for (const p of L.particles) { const al = clamp(p.life / p.max, 0, 1); if (p.t === 'spark') { ctx.strokeStyle = p.col; ctx.globalAlpha = al; ctx.lineWidth = p.s; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); ctx.stroke(); } else { ctx.fillStyle = 'rgba(143,166,186,' + (.3 * al) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill(); } } ctx.globalAlpha = 1; }
function render(t) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  L.view = view(); const v = L.view;
  drawBackground(t, v); drawGroundBand(v);
  const shx = (Math.random() - .5) * L.shake, shy = (Math.random() - .5) * L.shake;
  ctx.save(); ctx.translate(v.ox + shx, v.oy + shy); ctx.scale(v.s, v.s);
  if (T.grid) { ctx.strokeStyle = 'rgba(53,224,255,.09)'; ctx.lineWidth = 1; ctx.beginPath(); for (let x = Math.floor((v.ox * -1 / v.s) / 100) * 100; x < (CW - v.ox) / v.s; x += 100) { ctx.moveTo(x, 0); ctx.lineTo(x, 900); } for (let y = 0; y <= 900; y += 100) { ctx.moveTo(-1400, y); ctx.lineTo(3000, y); } ctx.stroke(); ctx.fillStyle = 'rgba(53,224,255,.35)'; ctx.font = '10px monospace'; for (let x = 0; x <= 2000; x += 200) ctx.fillText((x / PX_PER_M) + 'm', x + 3, GROUND + 16); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const m of L.motes) { ctx.fillStyle = m.s > 1.2 ? 'rgba(255,217,160,.14)' : 'rgba(53,224,255,.12)'; ctx.beginPath(); ctx.arc(m.x + Math.sin(t + m.p) * 8, m.y, m.s, 0, 7); ctx.fill(); }
  ctx.restore();
  drawLamps(t); drawStatics(t); drawTruck(t);
  for (const c of L.cargo) drawBody(c, t);
  drawRobot(t); drawParticles(); drawOverlays(t);
  ctx.restore();
  edgeIndicators(v);
  const vg = ctx.createRadialGradient(CW / 2, CH / 2, Math.min(CW, CH) * .35, CW / 2, CH / 2, Math.max(CW, CH) * .75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,6,12,.55)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, CW, CH);
  ctx.save(); ctx.globalAlpha = .5; const pat = ctx.createPattern(grain, 'repeat'); ctx.translate((t * 60 | 0) % 140, (t * 47 | 0) % 140); ctx.fillStyle = pat; ctx.fillRect(-140, -140, CW + 280, CH + 280); ctx.restore();
  if (L.replay.active) {
    ctx.fillStyle = 'rgba(255,61,126,.9)'; ctx.font = '800 12px monospace';
    ctx.fillText('● REPLAY ' + (L.replay.idx + 1) + '/' + L.rec.frames.length, 14, 24);
    ctx.strokeStyle = 'rgba(255,61,126,.5)'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, CW - 8, CH - 8);
  }
}

/* ================= charts ================= */
const charts = $('#charts'), cctx = charts.getContext('2d');
function resizeCharts() { const r = charts.getBoundingClientRect(); charts.width = Math.max(50, Math.round(r.width * DPR)); charts.height = Math.max(40, Math.round(r.height * DPR)); }
function drawCharts() {
  const w = charts.width, h = charts.height;
  cctx.setTransform(1, 0, 0, 1, 0, 0); cctx.clearRect(0, 0, w, h);
  const lanes = [['v', '#35e0ff'], ['ke', '#ffb020'], ['h', '#86ff5e']];
  const lh = h / 3;
  const data = L.tele.slice(-160);
  lanes.forEach(([key, col], li) => {
    const y0 = li * lh;
    cctx.strokeStyle = 'rgba(34,64,90,.8)'; cctx.lineWidth = 1;
    cctx.beginPath(); cctx.moveTo(0, y0 + lh - 1); cctx.lineTo(w, y0 + lh - 1); cctx.stroke();
    cctx.strokeStyle = 'rgba(34,64,90,.4)';
    for (let i = 1; i < 4; i++) { cctx.beginPath(); cctx.moveTo(w * i / 4, y0 + 2); cctx.lineTo(w * i / 4, y0 + lh - 2); cctx.stroke(); }
    if (data.length < 2) return;
    let max = 1e-6; for (const d of data) max = Math.max(max, d[key]);
    cctx.strokeStyle = col; cctx.lineWidth = 1.6 * DPR; cctx.beginPath();
    data.forEach((d, i) => { const x = i / (data.length - 1) * w; const y = y0 + lh - 4 - (d[key] / max) * (lh - 10); i ? cctx.lineTo(x, y) : cctx.moveTo(x, y); });
    cctx.stroke();
    const last = data[data.length - 1][key];
    cctx.fillStyle = col; cctx.font = (10 * DPR) + 'px monospace';
    cctx.fillText(last.toFixed(1), 4 * DPR, y0 + 12 * DPR);
  });
}

/* ================= UI ================= */
const TOOLS = [
  ['magnet', '磁吸', 'M12 3a7 7 0 0 1 7 7v6h-4v-6a3 3 0 0 0-6 0v6H5v-6a7 7 0 0 1 7-7Zm-7 15h4v3H5Zm10 0h4v3h-4Z', '按住左键 / 空格通电吸货（<b>仅铁磁材质</b>），松手放货；<b>甩动鼠标再松手 = 抛投</b>'],
  ['repel', '斥磁', 'M12 21a7 7 0 0 1-7-7v-6h4v6a3 3 0 0 0 6 0v-6h4v6a7 7 0 0 1-7 7ZM5 3h4v3H5Zm10 0h4v3h-4Z', '按住左键产生<b>斥力场</b>推开铁磁货物；可托举钢球做悬浮演示'],
  ['spawn', '生成', 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6Z', '点击放置当前材质；<b>按住拖拽再松开</b> = 弹弓初速生成'],
  ['delete', '删除', 'M6 7h12l-1 14H7L6 7Zm3-3h6l1 2H8l1-2Z', '点击刚体将其移除（可撤销）'],
  ['rope', '绳索', 'M4 6a2 2 0 1 1 4 0c0 4 8 4 8 8a2 2 0 1 1-4 0c0-4-8-4-8-8Z', '先点 A 再点 B 建立<b>绳约束</b>；第一点点空白 = 世界锚点'],
  ['hinge', '铰链', 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z', '点击刚体：以点击处为轴<b>钉在世界坐标</b>，可自由摆动'],
  ['push', '施冲', 'M4 12h10m0 0-4-4m4 4-4 4M18 5v14', '在刚体上按住拖拽：沿拖拽方向施加<b>冲量</b>'],
  ['probe', '探针', 'M12 3v4m0 10v4M3 12h4m10 0h4M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z', '点击刚体设为<b>追踪体</b>：检查卡 / 遥测 / 高亮跟随它'],
  ['measure', '测距', 'M3 17 17 3l4 4L7 21l-4-4Zm5-1 1.5 1.5M11 13l1.5 1.5M14 10l1.5 1.5', '点两个点放置<b>持久标尺</b>（1 m = 50 px）'],
  ['pan', '平移', 'M12 3l3 3h-2v4h4V8l3 3-3 3v-2h-4v4h2l-3 3-3-3h2v-4H7v2l-3-3 3-3v2h4V6H9l3-3Z', '拖拽平移相机；<b>滚轮缩放</b>任何工具下都可用'],
  ['freeze', '冻结', 'M12 3v18M5 6l14 12M19 6 5 18M12 3l-2 2m2-2 2 2M12 21l-2-2m2 2 2-2', '点击刚体<b>冻结 / 解冻</b>（变为静态刚体，可作固定平台）'],
  ['clone', '克隆', 'M8 8h11v11H8Zm-3-3h11v3H8v8H5Z', '点击刚体：在旁边<b>复制</b>一个同材质同尺寸副本'],
  ['blast', '引爆', 'M12 3l2 5 5-2-2 5 5 2-5 2 2 5-5-2-2 5-2-5-5 2 2-5-5-2 5-2-2-5 5 2Z', '点击空间：以点击处为中心施加<b>径向爆炸冲量</b>（半径 4.4 m）']
];
const MAT_ICONS = {
  crate: '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 9h16M9 4v16" stroke="currentColor" stroke-width="1.3"/>',
  barrel: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 9h14M5 15h14" stroke="currentColor" stroke-width="1.3"/>',
  beam: '<rect x="3" y="9" width="18" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 15l3-6m3 6 3-6" stroke="currentColor" stroke-width="1.3"/>',
  ball: '<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/>',
  magnet: '<rect x="4" y="8" width="8" height="8" fill="#ff4747"/><rect x="12" y="8" width="8" height="8" fill="#35e0ff"/><rect x="4" y="8" width="16" height="8" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  plank: '<rect x="3" y="10" width="18" height="4" rx="1" fill="none" stroke="currentColor" stroke-width="2"/>',
  rubber: '<circle cx="12" cy="12" r="7" fill="none" stroke="#ff3d7e" stroke-width="2.4"/><path d="M8 10a5 5 0 0 1 4-2" stroke="#ff7ab0" stroke-width="1.6" fill="none"/>',
  ice: '<rect x="5" y="5" width="14" height="14" rx="3" fill="none" stroke="#9ff0ff" stroke-width="2"/><path d="M8 10l3 4 4-5" stroke="#bff4ff" stroke-width="1.4" fill="none"/>',
  lead: '<rect x="6" y="6" width="12" height="12" rx="1" fill="none" stroke="#8fa6ba" stroke-width="2.4"/><path d="M9 12h6" stroke="#8fa6ba" stroke-width="1.6"/>',
  glass: '<rect x="5" y="5" width="14" height="14" rx="1" fill="none" stroke="#eaf4fb" stroke-width="1.6"/><path d="M8 16 16 8" stroke="#eaf4fb" stroke-width="1.4"/><path d="M12 5l-2 4 3 3-2 4" stroke="#ff4747" stroke-width="1.2" fill="none"/>'
};
function log(kind, msg) {
  const el = document.createElement('div');
  el.className = 'log-line ' + kind;
  el.innerHTML = '<span class="lt">' + fmtTime(L.time) + '</span><span class="lm"></span>';
  el.querySelector('.lm').textContent = msg;
  const box = $('#log'); box.prepend(el);
  while (box.children.length > 80) box.lastChild.remove();
}
const fmtTime = s => { const m = Math.floor(s / 60), ss = Math.floor(s % 60), d = Math.floor((s % 1) * 10); return String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0') + '.' + d; };
function toast(msg, kind) { const el = document.createElement('div'); el.className = 'toast ' + (kind || ''); el.textContent = msg; $('#toasts').appendChild(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 2200); while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove(); }
function showHint(html) { $('#hint').innerHTML = html; $('#hint').classList.add('show'); L.hintT = 0; }
let overlayMode = null;
function openOverlay(html) { overlayMode = 'modal'; $('#modal').innerHTML = html; $('#overlay').hidden = false; }
function closeOverlay() { $('#overlay').hidden = true; $('#modal').innerHTML = ''; overlayMode = null; }
function openHelp() {
  openOverlay(`
  <div class="m-kicker">MAGNO LAB MANUAL · v3</div>
  <div class="m-title">操作与物理说明</div>
  <div class="m-sub">以电磁支臂为核心的刚体物理沙盒。1 m = 50 px。<b>磁性按材质定义</b>：铁货箱 / 钢桶 / 钢梁 / 钢球 / 永磁块可被磁吸与斥磁；木板 / 橡胶 / 冰 / 铅 / 玻璃<b>不受磁场影响</b>。玻璃冲击超 8 m/s 会碎裂。</div>
  <div class="help-grid">
    <div><h4>工具（13）</h4><div class="help-list">${TOOLS.map(t => '<b>' + t[1] + '</b> — ' + t[3].replace(/<[^>]+>/g, '')).join('<br>')}</div></div>
    <div><h4>快捷键</h4><div class="keys">
      <kbd>A / D · ← →</kbd><span>底盘移动</span>
      <kbd>鼠标移动</kbd><span>瞄准支臂 / 工具光标</span>
      <kbd>按住左键 / 空格</kbd><span>磁吸 / 斥磁通电</span>
      <kbd>滚轮</kbd><span>相机缩放</span>
      <kbd>中键拖拽 / 平移工具</kbd><span>相机平移</span>
      <kbd>1…0</kbd><span>前十个工具</span>
      <kbd>Q / W / E</kbd><span>冻结 / 克隆 / 引爆</span>
      <kbd>P / .</kbd><span>暂停 / 单步</span>
      <kbd>R / Ctrl+Z</kbd><span>重置实验 / 撤销</span>
      <kbd>M / H</kbd><span>静音 / 说明</span>
    </div></div>
  </div>
  <div class="help-grid" style="margin-top:16px">
    <div><h4>甩箱抛投要领</h4><div class="help-list">吸住货物后<b>快速甩动鼠标</b>积累摆速，在摆到目标方向时<b>松手</b>：出手速度 ≈ 臂尖速度 × 0.7 + 货物摆速 × 0.3。开启<b>轨迹预测</b>可看到含重力、重力方向、风与空气阻尼的积分抛物线（落点即首次接触点）；抛投分析卡记录初速 / 仰角 / 射程 / 滞空。</div></div>
    <div><h4>实验建议</h4><div class="help-list">「材质陈列」对照磁 / 非磁与摩擦弹性差异；「永磁互吸」观察体间磁耦合；「堆叠稳定」调弹性倍率看塔倒塌；「牛顿摆」弹性倍率 1.6 看动量传递；玻璃箱用施冲或高处坠落触发碎裂；<b>回放</b>可逐帧 scrub 碰撞；自定义实验可存档到本机。</div></div>
  </div>
  <div class="m-row"><button class="mbtn" data-act="close">开始实验</button></div>`);
}
$('#modal').addEventListener('click', e => { const a = e.target.closest('[data-act]'); if (!a) return; Snd.blip(); if (a.dataset.act === 'close') closeOverlay(); });
$('#overlay').addEventListener('pointerdown', e => { if (e.target === $('#overlay')) closeOverlay(); });

/* console build */
const SLIDERS = [
  ['gravity', '重力加速度', 0, 2.6, .02, ' ×g', 'env'],
  ['gangle', '重力方向', -180, 180, 5, '°', 'env'],
  ['wind', '风力（水平）', -3, 3, .1, '', 'env'],
  ['airdrag', '空气阻尼', 0, .08, .002, '', 'env'],
  ['timescale', '时间流速', .1, 2, .05, ' ×', 'env'],
  ['magnet', '磁力强度', .2, 3, .05, ' ×', 'mag'],
  ['radius', '磁场半径', 40, 200, 5, ' px', 'mag'],
  ['reach', '最大臂长', 140, 460, 10, ' px', 'mag'],
  ['armspeed', '臂架响应', 4, 24, 1, '', 'mag'],
  ['robotspeed', '底盘速度', 2, 12, .5, '', 'mag'],
  ['friction', '摩擦倍率', 0, 2, .05, ' ×', 'mat'],
  ['restitution', '弹性倍率', 0, 2, .05, ' ×', 'mat'],
  ['density', '密度倍率', .3, 3, .1, ' ×', 'mat'],
  ['spawnScale', '生成尺寸', .5, 1.8, .1, ' ×', 'mat'],
  ['zoom', '相机缩放', .45, 3, .05, ' ×', 'view']
];
const SECTIONS = [['env', '环境场'], ['mag', '电磁支臂'], ['mat', '材质与生成'], ['view', '视图与相机'], ['exp', '实验预设'], ['save', '我的实验'], ['act', '场景动作']];
const TOGGLES = [['grid', '参考网格 + 米标尺'], ['vectors', '速度矢量'], ['trails', '运动轨迹'], ['traj', '轨迹预测（抛投）'], ['contacts', '碰撞接触点'], ['labels', '刚体标签（含磁性）'], ['follow', '相机跟随底盘']];
function sliderHTML(s) { return '<div class="ctl" data-p="' + s[0] + '"><label>' + s[1] + '<span class="val mono"></span></label><input type="range" min="' + s[2] + '" max="' + s[3] + '" step="' + s[4] + '" value="' + P[s[0]] + '"></div>'; }
function buildConsole() {
  const host = $('#consoleBody');
  host.innerHTML = SECTIONS.map(([id, name]) => '<section class="p-sec" data-sec="' + id + '"><h3>' + name + '</h3><div class="sec-body"></div></section>').join('');
  const sec = id => host.querySelector('[data-sec=' + id + '] .sec-body');
  sec('env').innerHTML = '<div class="selrow" id="gravPresets"></div>' + SLIDERS.filter(s => s[6] === 'env').map(sliderHTML).join('');
  sec('mag').innerHTML = SLIDERS.filter(s => s[6] === 'mag').map(sliderHTML).join('') + '<p class="p-note">磁场只作用于铁磁材质；木板等非金属不受影响。</p>';
  sec('mat').innerHTML = '<div class="selrow" id="matPresets"></div>' + SLIDERS.filter(s => s[6] === 'mat').map(sliderHTML).join('');
  sec('view').innerHTML = TOGGLES.map(t => '<div class="tgl" data-t="' + t[0] + '"><span>' + t[1] + '</span><button class="sw" role="switch" aria-checked="false" aria-label="' + t[1] + '"></button></div>').join('') + SLIDERS.filter(s => s[6] === 'view').map(sliderHTML).join('') + '<div class="p-actions" style="margin-top:8px"><button class="pbtn cy wide" id="clearMeasures">清除标尺</button></div>';
  sec('exp').innerHTML = '<div class="p-actions">' + PRESETS.map(p => '<button class="pbtn gr" data-preset="' + p[0] + '" title="' + p[2].replace(/<[^>]+>/g, '') + '">' + p[1] + '</button>').join('') + '</div>';
  sec('save').innerHTML = '<div class="save-row"><input id="saveName" class="save-input" placeholder="实验名称…" maxlength="18"><button class="pbtn gr" id="saveBtn">存档</button></div><div id="saveList" class="save-list"></div>';
  sec('act').innerHTML = '<div class="p-actions"><button class="pbtn" id="aResetP">重置参数</button><button class="pbtn alt" id="aRandomP">随机参数</button><button class="pbtn alt" id="aRandomS">随机场景</button><button class="pbtn" id="aUndo">撤销变更</button><button class="pbtn cy" id="aPng">导出截图</button><button class="pbtn cy" id="aJson">导出场景</button><button class="pbtn cy" id="aCsv">导出遥测</button><button class="pbtn gr" id="aImport">导入场景</button></div><p class="p-note">甩箱手感标定：吸住 → 甩动 → 松手；对照轨迹预测与抛投分析卡调整臂架响应与磁力。撤销栈 30 步；回放缓冲 12 s。</p>';
  $('#gravPresets').innerHTML = [['月球', .16], ['地球', 1], ['木星', 2.53], ['微重力', .05]].map(g => '<button class="selbtn" data-grav="' + g[1] + '">' + g[0] + '</button>').join('');
  $('#matPresets').innerHTML = PALETTE.map(m => '<button class="selbtn" data-mat="' + m + '" title="' + MATS[m].name + (MATS[m].mag ? ' · 可磁' : ' · 非磁') + '">' + MATS[m].name + '</button>').join('');
  host.querySelectorAll('.ctl').forEach(ctl => {
    const key = ctl.dataset.p, input = ctl.querySelector('input'), val = ctl.querySelector('.val');
    const paint = () => { const min = +input.min, max = +input.max, v = P[key]; input.value = v; input.style.setProperty('--fill', ((v - min) / (max - min) * 100) + '%'); val.textContent = (Math.round(v * 100) / 100) + SLIDERS.find(s => s[0] === key)[5]; };
    input.addEventListener('input', () => { P[key] = +input.value; paint(); applyParam(key); });
    ctl._paint = paint;
  });
  host.querySelectorAll('.tgl').forEach(tg => {
    const key = tg.dataset.t, sw = tg.querySelector('.sw');
    const paint = () => sw.setAttribute('aria-checked', T[key] ? 'true' : 'false');
    sw.addEventListener('click', () => { T[key] = !T[key]; paint(); Snd.blip(); if (key === 'follow' && !T.follow) L.cam = { x: L.robot.position.x, y: 430 }; });
    tg._paint = paint;
  });
  host.querySelectorAll('[data-grav]').forEach(b => b.addEventListener('click', () => { P.gravity = +b.dataset.grav; syncUI(); Snd.blip(); log('sys', '重力预设 ' + b.textContent); }));
  host.querySelectorAll('[data-mat]').forEach(b => b.addEventListener('click', () => { L.mat = b.dataset.mat; L.tool = 'spawn'; syncUI(); Snd.blip(); showHint('点击放置<b>' + MATS[L.mat].name + '</b>（' + (MATS[L.mat].mag ? '可磁' : '非磁') + '）；按住拖拽再松开 = 弹弓初速'); }));
  host.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => { startPreset(b.dataset.preset); }));
  $('#clearMeasures').addEventListener('click', () => { L.measures = []; Snd.blip(); toast('标尺已清除', 'info'); });
  $('#aResetP').addEventListener('click', () => { Object.assign(P, DEF); syncUI(); applyAll(); Snd.blip(); toast('参数已恢复出厂', 'warn'); });
  $('#aRandomP').addEventListener('click', () => { for (const s of SLIDERS) { if (s[0] === 'zoom' || s[0] === 'gangle') continue; P[s[0]] = Math.round((s[2] + Math.random() * (s[3] - s[2])) / s[4]) * s[4]; } syncUI(); applyAll(); Snd.blip(); toast('参数已随机 · 注意物理失控', 'warn'); log('sys', '随机参数'); });
  $('#aRandomS').addEventListener('click', () => { pushUndo(); for (let i = 0; i < 6; i++) spawnBody(PALETTE[Math.random() * PALETTE.length | 0], 300 + Math.random() * 900, 300 + Math.random() * 300, .7 + Math.random() * .8); Snd.spawn(); log('sys', '随机投放 6 件货物'); });
  $('#aUndo').addEventListener('click', doUndo);
  $('#aPng').addEventListener('click', () => { const a = document.createElement('a'); a.download = 'magno-lab.png'; a.href = canvas.toDataURL('image/png'); a.click(); Snd.blip(); toast('截图已导出', 'good'); });
  $('#aJson').addEventListener('click', () => { const blob = new Blob([JSON.stringify({ params: P, toggles: T, scene: snapshot() }, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.download = 'magno-lab-scene.json'; a.href = URL.createObjectURL(blob); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); Snd.blip(); toast('场景 JSON 已导出', 'good'); });
  $('#aCsv').addEventListener('click', () => { const rows = ['t_s,speed_mps,kinetic_J,height_m'].concat(L.tele.map(d => [d.t.toFixed(2), d.v.toFixed(3), d.ke.toFixed(2), d.h.toFixed(3)].join(','))); const blob = new Blob([rows.join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.download = 'magno-lab-telemetry.csv'; a.href = URL.createObjectURL(blob); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); Snd.blip(); toast('遥测 CSV 已导出（' + L.tele.length + ' 行）', 'good'); });
  $('#aImport').addEventListener('click', () => $('#fileImport').click());
  $('#fileImport').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { try { const j = JSON.parse(rd.result); pushUndo(); if (j.params) Object.assign(P, j.params); if (j.toggles) Object.assign(T, j.toggles); restore(j.scene); applyAll(); syncUI(); log('good', '导入场景 ' + f.name); toast('场景已导入', 'good'); } catch (err) { toast('导入失败：JSON 无效', 'bad'); } };
    rd.readAsText(f); e.target.value = '';
  });
  $('#saveBtn').addEventListener('click', () => {
    const name = ($('#saveName').value || '').trim() || ('实验 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    const list = loadSaved();
    list.unshift({ name, params: { ...P }, toggles: { ...T }, scene: snapshot() });
    if (list.length > 8) list.pop();
    try { localStorage.setItem('magnolab.saved.v1', JSON.stringify(list)); } catch (err) {}
    $('#saveName').value = '';
    renderSaved(); Snd.blip(); toast('已存档「' + name + '」', 'good'); log('good', '存档实验 ' + name);
  });
  renderSaved();
}
function loadSaved() { try { return JSON.parse(localStorage.getItem('magnolab.saved.v1') || '[]'); } catch (e) { return []; } }
function renderSaved() {
  const list = loadSaved();
  $('#saveList').innerHTML = list.length ? list.map((s, i) => '<div class="save-item"><button class="save-load" data-load="' + i + '">' + s.name + '</button><button class="save-del" data-del="' + i + '" title="删除存档">×</button></div>').join('') : '<p class="p-note">暂无存档。搭好场景后命名存档，随时一键复原。</p>';
  $('#saveList').querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => { const s = loadSaved()[+b.dataset.load]; if (!s) return; pushUndo(); Object.assign(P, s.params); Object.assign(T, s.toggles); restore(s.scene); applyAll(); syncUI(); Snd.preset(); log('good', '载入存档 ' + s.name); toast('已载入「' + s.name + '」', 'good'); }));
  $('#saveList').querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { const list = loadSaved(); const nm = list[+b.dataset.del] && list[+b.dataset.del].name; list.splice(+b.dataset.del, 1); try { localStorage.setItem('magnolab.saved.v1', JSON.stringify(list)); } catch (err) {} renderSaved(); Snd.del(); toast('已删除存档 ' + nm, 'warn'); }));
}
function applyParam(key) {
  if (key === 'friction' || key === 'restitution') for (const c of L.cargo) { c.friction = MATS[c.plugin.mat].friction * P.friction; c.restitution = clamp(MATS[c.plugin.mat].rest * P.restitution, 0, .95); }
  if (key === 'density') for (const c of L.cargo) Body.setDensity(c, MATS[c.plugin.mat].density * P.density);
  if (key === 'airdrag') for (const c of L.cargo) c.frictionAir = P.airdrag;
}
function applyAll() { applyParam('friction'); applyParam('density'); applyParam('airdrag'); }
function syncUI() {
  document.querySelectorAll('.ctl').forEach(c => c._paint && c._paint());
  document.querySelectorAll('.tgl').forEach(t => t._paint && t._paint());
  document.querySelectorAll('[data-grav]').forEach(b => b.classList.toggle('on', Math.abs(P.gravity - +b.dataset.grav) < .01));
  document.querySelectorAll('[data-mat]').forEach(b => b.classList.toggle('on', b.dataset.mat === L.mat));
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === L.tool));
  document.querySelectorAll('.pal').forEach(b => b.classList.toggle('on', b.dataset.mat === L.mat));
  $('#btnPause').textContent = L.paused ? '继续' : '暂停';
  $('#btnPause').classList.toggle('on', L.paused);
  canvas.classList.toggle('pan', L.tool === 'pan');
  $('#rpEnter').classList.toggle('on', L.replay.active);
  $('#rpEnter').textContent = L.replay.active ? '退出回放' : '回放';
  $('#rpTimeline').disabled = !L.replay.active;
  $('#rpTimeline').max = Math.max(1, L.rec.frames.length - 1);
  $('#rpRec').classList.toggle('on', L.rec.on);
}
function buildRail() {
  const rail = $('#rail');
  rail.innerHTML = TOOLS.map((t, i) => '<button class="tool" data-tool="' + t[0] + '" title="' + t[1] + (i < 10 ? ' (' + ((i + 1) % 10) + ')' : ' (' + ['Q', 'W', 'E'][i - 10] + ')') + '"><svg viewBox="0 0 24 24"><path d="' + t[2] + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>' + t[1] + '</span></button>').join('') + '<div class="rail-sep"></div>' + PALETTE.map(m => '<button class="pal" data-mat="' + m + '" title="生成：' + MATS[m].name + (MATS[m].mag ? ' · 可磁' : ' · 非磁') + '"><svg viewBox="0 0 24 24">' + MAT_ICONS[m] + '</svg></button>').join('');
  rail.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => { L.tool = b.dataset.tool; L.pending = null; L.drag = null; syncUI(); Snd.blip(); showHint(TOOLS.find(t => t[0] === L.tool)[3]); }));
  rail.querySelectorAll('.pal').forEach(b => b.addEventListener('click', () => { L.mat = b.dataset.mat; L.tool = 'spawn'; syncUI(); Snd.blip(); showHint('点击放置<b>' + MATS[L.mat].name + '</b>（' + (MATS[L.mat].mag ? '可磁' : '非磁') + '）；按住拖拽再松开 = 弹弓初速'); }));
}

/* ================= input ================= */
function bodyAt(w) { const hits = Query.point(L.cargo, w); return hits[0] || null; }
function bindInput() {
  canvas.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); L.aimScreen = { x: e.clientX - r.left, y: e.clientY - r.top }; if (L.drag && L.drag.pan) { if (T.follow) { L.cam = { x: L.robot.position.x, y: 430 }; T.follow = false; syncUI(); } const v = L.view; L.cam.x -= (e.clientX - L.drag.lx) / v.s; L.cam.y -= (e.clientY - L.drag.ly) / v.s; L.cam.x = clamp(L.cam.x, WORLD.x0, WORLD.x1); L.cam.y = clamp(L.cam.y, -200, 1200); L.drag.lx = e.clientX; L.drag.ly = e.clientY; } });
  canvas.addEventListener('pointerdown', e => {
    Snd.init(); Snd.resume();
    const r = canvas.getBoundingClientRect(); L.aimScreen = { x: e.clientX - r.left, y: e.clientY - r.top };
    const w = toWorld(L.aimScreen.x, L.aimScreen.y);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    if (e.button === 1 || L.tool === 'pan') { L.drag = { pan: true, lx: e.clientX, ly: e.clientY }; return; }
    if (L.replay.active) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (L.tool === 'magnet' || L.tool === 'repel') { mouseHold = true; return; }
    if (L.tool === 'spawn') { L.drag = { x: w.x, y: w.y }; return; }
    if (L.tool === 'delete') { const b = bodyAt(w); if (b) { pushUndo(); spark(b.position.x, b.position.y, 10, '#ff4747'); log('sys', '删除 #' + b.plugin.id); removeBody(b); Snd.del(); } return; }
    if (L.tool === 'probe') { const b = bodyAt(w); if (b) { L.tracked = b; Snd.blip(); toast('追踪体 → #' + b.plugin.id + ' ' + MATS[b.plugin.mat].name, 'info'); } return; }
    if (L.tool === 'freeze') { const b = bodyAt(w); if (b) { pushUndo(); if (L.grab === b) releaseGrab(false); const f = !b.isStatic; Body.setStatic(b, f); b.plugin.frozen = f; if (f) Body.setVelocity(b, { x: 0, y: 0 }); Snd.freeze(); spark(b.position.x, b.position.y, 8, '#bff4ff'); log('sys', (f ? '冻结' : '解冻') + ' #' + b.plugin.id); toast(f ? '已冻结 #' + b.plugin.id : '已解冻 #' + b.plugin.id, 'info'); } return; }
    if (L.tool === 'clone') { const b = bodyAt(w); if (b) { pushUndo(); const n = spawnBody(b.plugin.mat, b.position.x + 46, b.position.y - 46, b.plugin.scale, { x: b.velocity.x, y: b.velocity.y }); L.tracked = n; Snd.spawn(); log('sys', '克隆 #' + b.plugin.id + ' → #' + n.plugin.id); } return; }
    if (L.tool === 'blast') { pushUndo(); for (const c of L.cargo) { if (c.isStatic) continue; const dd = dist(w.x, w.y, c.position.x, c.position.y); if (dd < 220 && dd > 1) { const f = (1 - dd / 220) * 18; Body.setVelocity(c, { x: c.velocity.x + (c.position.x - w.x) / dd * f, y: c.velocity.y + (c.position.y - w.y) / dd * f - 4 }); } } spark(w.x, w.y, 26, '#ff7a1a'); L.shake = Math.min(12, L.shake + 8); Snd.blast(); log('hit', '引爆 @(' + (w.x / PX_PER_M).toFixed(1) + ', ' + (w.y / PX_PER_M).toFixed(1) + ') m'); return; }
    if (L.tool === 'push') { const b = bodyAt(w); if (b && !b.isStatic) L.drag = { body: b }; return; }
    if (L.tool === 'rope') {
      const b = bodyAt(w);
      if (!L.pending) { L.pending = { x: w.x, y: w.y, body: b }; Snd.blip(); }
      else {
        const a = L.pending.body;
        if (b && b !== a) { pushUndo(); const pa = a ? Vector.rotate(Vector.sub(L.pending, a.position), -a.angle) : { x: L.pending.x, y: L.pending.y }; const pb = Vector.rotate(Vector.sub(w, b.position), -b.angle); addConstraint('rope', a, b, a ? pa : { x: L.pending.x, y: L.pending.y }, pb, dist(L.pending.x, L.pending.y, w.x, w.y), .9); Snd.rope(); log('sys', '绳约束建立'); }
        else if (!b && a) { pushUndo(); const pa = Vector.rotate(Vector.sub(L.pending, a.position), -a.angle); addConstraint('rope', null, a, { x: L.pending.x, y: L.pending.y }, pa, dist(L.pending.x, L.pending.y, a.position.x, a.position.y), .9); Snd.rope(); log('sys', '绳锚定世界点'); }
        L.pending = null;
      }
      return;
    }
    if (L.tool === 'hinge') { const b = bodyAt(w); if (b) { pushUndo(); const pb = Vector.rotate(Vector.sub(w, b.position), -b.angle); addConstraint('hinge', null, b, { x: w.x, y: w.y }, pb, 0, 1); Snd.rope(); log('sys', '铰链 #' + b.plugin.id); } return; }
    if (L.tool === 'measure') { if (!L.pending) { L.pending = { x: w.x, y: w.y }; Snd.blip(); } else { L.measures.push({ ax: L.pending.x, ay: L.pending.y, bx: w.x, by: w.y }); L.pending = null; Snd.blip(); log('sys', '标尺 ' + (dist(L.measures[L.measures.length - 1].ax, L.measures[L.measures.length - 1].ay, w.x, w.y) / PX_PER_M).toFixed(2) + ' m'); } return; }
  });
  const up = e => {
    mouseHold = false;
    if (!L.drag) return;
    const w = toWorld(L.aimScreen.x, L.aimScreen.y);
    if (L.drag.pan) { L.drag = null; return; }
    if (L.replay.active) { L.drag = null; return; }
    if (L.tool === 'spawn') { pushUndo(); const vx = (L.drag.x - w.x) * .06, vy = (L.drag.y - w.y) * .06; const b = spawnBody(L.mat, L.drag.x, L.drag.y, P.spawnScale, { x: clamp(vx, -30, 30), y: clamp(vy, -30, 30) }); L.tracked = b; Snd.spawn(); log('sys', '生成 ' + MATS[L.mat].name + ' #' + b.plugin.id + (Math.hypot(vx, vy) > 1 ? ' 弹弓 v=' + (Math.hypot(vx, vy) * 60 / PX_PER_M).toFixed(1) + 'm/s' : '')); }
    if (L.tool === 'push' && L.drag.body) { const b = L.drag.body; const dx = w.x - b.position.x, dy = w.y - b.position.y; Body.setVelocity(b, { x: clamp(b.velocity.x + dx * .06, -32, 32), y: clamp(b.velocity.y + dy * .06, -32, 32) }); Snd.whoosh(); log('hit', '施冲 #' + b.plugin.id + ' Δv=' + (Math.hypot(dx, dy) * .06 * 60 / PX_PER_M).toFixed(1) + 'm/s'); }
    L.drag = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); P.zoom = clamp(P.zoom * Math.exp(-e.deltaY * .001), .45, 3); syncUI(); }, { passive: false });
  const hold = (el, set) => { el.addEventListener('pointerdown', e => { e.preventDefault(); Snd.init(); Snd.resume(); set(true); el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (err) {} }); const off = () => { set(false); el.classList.remove('on'); }; el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); };
  hold($('#tLeft'), v => keys.left = v); hold($('#tRight'), v => keys.right = v); hold($('#tMag'), v => touchMag = v);
  window.addEventListener('keydown', e => {
    Snd.init(); Snd.resume();
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); doUndo(); return; }
    if (k === 'a' || k === 'arrowleft') keys.left = true;
    else if (k === 'd' || k === 'arrowright') keys.right = true;
    else if (k === ' ') { spaceHold = true; e.preventDefault(); }
    else if (k === 'p') togglePause();
    else if (k === '.') { if (L.paused) step(16.666); }
    else if (k === 'r') startPreset(L.preset);
    else if (k === 'm') Snd.setMuted(!Snd.muted);
    else if (k === 'h') { $('#overlay').hidden ? openHelp() : closeOverlay(); }
    else if (k === 'escape') { if (L.replay.active) exitReplay(); else closeOverlay(); }
    else if (k === 'q') { L.tool = 'freeze'; syncUI(); showHint(TOOLS[10][3]); }
    else if (k === 'w') { L.tool = 'clone'; syncUI(); showHint(TOOLS[11][3]); }
    else if (k === 'e') { L.tool = 'blast'; syncUI(); showHint(TOOLS[12][3]); }
    else if (/^[0-9]$/.test(k)) { const i = (+k + 9) % 10; if (TOOLS[i]) { L.tool = TOOLS[i][0]; L.pending = null; syncUI(); showHint(TOOLS[i][3]); } }
    if (['arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  });
  window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k === 'a' || k === 'arrowleft') keys.left = false; if (k === 'd' || k === 'arrowright') keys.right = false; if (k === ' ') spaceHold = false; });
  window.addEventListener('blur', () => { keys.left = keys.right = false; mouseHold = spaceHold = touchMag = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !L.paused && !L.replay.active) togglePause(); });
  $('#btnPause').addEventListener('click', e => { e.currentTarget.blur(); togglePause(); });
  $('#btnStep').addEventListener('click', e => { e.currentTarget.blur(); if (!L.paused) togglePause(); step(16.666); Snd.blip(); });
  $('#btnUndo').addEventListener('click', e => { e.currentTarget.blur(); doUndo(); });
  $('#btnReset').addEventListener('click', e => { e.currentTarget.blur(); startPreset(L.preset); toast('实验已重置', 'warn'); });
  $('#btnHelp').addEventListener('click', e => { e.currentTarget.blur(); Snd.blip(); openHelp(); });
  $('#btnSound').addEventListener('click', e => { e.currentTarget.blur(); Snd.init(); Snd.resume(); Snd.setMuted(!Snd.muted); });
  $('#btnPanel').addEventListener('click', e => { e.currentTarget.blur(); $('#console').classList.toggle('open'); Snd.blip(); });
  $('#btnData').addEventListener('click', e => { e.currentTarget.blur(); $('#telemetry').classList.toggle('open'); setTimeout(resizeCharts, 320); Snd.blip(); });
  $('#rpRec').addEventListener('click', e => { e.currentTarget.blur(); L.rec.on = !L.rec.on; if (L.rec.on) L.rec.frames = []; syncUI(); Snd.blip(); toast(L.rec.on ? '录制开启（12 s 环形缓冲）' : '录制关闭', 'info'); });
  $('#rpEnter').addEventListener('click', e => { e.currentTarget.blur(); L.replay.active ? exitReplay() : enterReplay(); });
  $('#rpTimeline').addEventListener('input', e => { L.replay.playing = false; L.replay.t = +e.target.value / 10; replaySeek(+e.target.value); });
  $('#rpSpeed').addEventListener('change', e => { L.replay.speed = +e.target.value; });
}
function togglePause() { L.paused = !L.paused; if (L.paused) Snd.humStop(); syncUI(); log('sys', L.paused ? '暂停' : '继续'); }

/* ================= loop / boot ================= */
let last = 0, acc = 0, hudT = 0, fps = 60, fpsAcc = 0, fpsN = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  if (!last) last = ts;
  const dt = Math.min(ts - last, 50); last = ts;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 500) { fps = 1000 / (fpsAcc / fpsN); fpsAcc = 0; fpsN = 0; }
  if (L.replay.active) {
    if (L.replay.playing) {
      L.replay.t += dt * L.replay.speed;
      const idx = Math.floor(L.replay.t * 10);
      if (idx >= L.rec.frames.length - 1) { L.replay.playing = false; replaySeek(L.rec.frames.length - 1); }
      else if (idx !== L.replay.idx) replaySeek(idx);
      $('#rpTimeline').value = L.replay.idx;
    }
  } else if (!L.paused) {
    acc += dt * P.timescale; let n = 0;
    while (acc >= 16.666 && n < 4) { step(16.666); acc -= 16.666; n++; }
    if (n === 4) acc = 0;
  }
  render(ts / 1000); drawCharts();
  hudT += dt;
  if (hudT > 100) { hudT = 0; updateHud(); }
}
function updateHud() {
  $('#timeText').textContent = fmtTime(L.time);
  $('#bodyText').textContent = L.cargo.length;
  $('#fpsText').textContent = Math.round(fps);
  const tb = L.tracked && L.cargo.includes(L.tracked) ? L.tracked : L.robot;
  const v = Math.hypot(tb.velocity.x, tb.velocity.y) * 60 / PX_PER_M;
  $('#velText').textContent = v.toFixed(1) + ' m/s';
  const M = MATS[tb.plugin.mat] || null;
  $('#insName').textContent = (M ? M.name : '底盘') + ' #' + (tb.plugin.id || '—');
  $('#insMass').textContent = tb.mass.toFixed(1) + ' kg';
  $('#insVel').textContent = v.toFixed(2) + ' m/s';
  $('#insAng').textContent = (tb.angle * 180 / Math.PI % 360).toFixed(0) + '°';
  $('#insKe').textContent = (.5 * tb.mass * v * v).toFixed(1) + ' J';
  $('#insMag').textContent = tb.plugin.mag ? (tb.plugin.perm ? '永磁' : '可磁') : '非磁';
  $('#insMag').className = tb.plugin.mag ? 'ok' : 'no';
  $('#insState').textContent = L.grab === tb ? '吸持' : tb.isStatic ? '冻结' : '自由';
}
buildRail(); buildConsole(); bindInput(); resize();
Snd.setMuted(false);
startPreset('bench', false);
updateHud();
log('sys', 'MAGNO LAB v3 就绪 · 1 m = 50 px · 磁性按材质');
showHint('磁吊物理实验台 v3：<b>A/D</b> 移动 · 鼠标瞄准 · <b>按住左键</b> 吸货（木板等非金属<b>不被磁吸</b>）· 甩动松手抛投 · 左侧 13 工具 / 10 材质 · 底部回放与遥测 · <b>H</b> 说明');
requestAnimationFrame(frame);
window.__ML = { L, P, T, step, render, keys, startPreset, spawnBody, removeBody, snapshot, restore, pushUndo, doUndo, enterReplay, exitReplay, replaySeek, updateHud, setMouse: v => { mouseHold = v; }, aim: (x, y) => { L.aimScreen = { x, y }; }, Snd, engine, MATS };