import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import config from '../content/config.json';
import { ParticleSystem } from './particles.js';
import { starDust, titleText, sampleSleigh, christmasTree, blessingText, PALETTE } from './shapes.js';
import { backgroundStars, Snow, ShootingStars, Fireworks, Ripples } from './effects.js';
import { Photos } from './photos.js';
import { Music } from './music.js';
import { Gestures } from './gestures.js';

const BASE = import.meta.env.BASE_URL;

// ---------- 内容：照片、音乐 ----------
const photoModules = import.meta.glob('../content/photos/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const photoUrls = Object.keys(photoModules).sort().map((k) => photoModules[k]);
const musicModules = import.meta.glob('../content/music/*.mp3', { eager: true, query: '?url', import: 'default' });
const musicUrl = (() => {
  if (!config.music) return '';
  const key = Object.keys(musicModules).find((k) => k.endsWith('/' + config.music));
  return key ? musicModules[key] : '';
})();

const TITLE = config.title || 'Merry Christmas';
const NAME = config.name || '你';
const BLESSING = config.blessing || '圣诞快乐';

// ---------- 渲染 ----------
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.background = (() => {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#02030a');
  grad.addColorStop(0.55, '#0a0b22');
  grad.addColorStop(0.85, '#1a0f2c');
  grad.addColorStop(1, '#241233');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 400);
const camTarget = new THREE.Vector3(0, 5.2, 0);
const cam = { yaw: 0, yawVel: 0, pitch: 0.1, dist: 24, goalDist: 24 };

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.72, 0.42, 0.2);
// 照片单独渲染，不参与辉光，否则会被泛光糊成白块
const photoScene = new THREE.Scene();
composer.addPass(bloom);
composer.addPass(new OutputPass());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- 场景元素 ----------
const N = 90000;
const ps = new ParticleSystem(N);
ps.material.uniforms.uSize.value = 4.2;
scene.add(ps.points);
const stars = backgroundStars();
scene.add(stars);
const snow = new Snow();
scene.add(snow.points);
const shooting = new ShootingStars();
scene.add(shooting.points);
const fireworks = new Fireworks();
scene.add(fireworks.points);
const ripples = new Ripples(scene);
const photos = new Photos(photoScene, photoUrls);
const music = new Music(musicUrl);

// ---------- 形状（字体加载后再生成文字）----------
const shapes = {};
// 每一幕只用一部分粒子组成主体，其余粒子作为周围漂浮的星尘，避免主体过曝
const N_TITLE = Math.floor(N * 0.3);
const N_SLEIGH = Math.floor(N * 0.44);
const N_TRAIL = Math.floor(N * 0.1);
const N_TREE = Math.floor(N * 0.62);
const N_TREE6 = Math.floor(N * 0.46);
const N_BLESS = Math.floor(N * 0.2);
async function buildShapes() {
  try {
    const face = new FontFace('Great Vibes', `url(${BASE}fonts/GreatVibes-Regular.ttf)`);
    document.fonts.add(await face.load());
  } catch (e) {
    console.warn('字体加载失败，使用系统字体', e);
  }
  shapes.dust = starDust(N);
  shapes.dim = starDust(N);
  for (let i = 0; i < shapes.dim.col.length; i++) shapes.dim.col[i] *= 0.45;
  shapes.title = titleText(N_TITLE, TITLE, { center: [0, 6.2, 0], width: 21 });
  shapes.sleigh = sampleSleigh(N_SLEIGH);
  shapes.tree = christmasTree(N_TREE);
  shapes.treeLeft = christmasTree(N_TREE6, { offset: [-6.3, 0.2, 0], scale: 0.84 });
  shapes.blessing = blessingText(N_BLESS, NAME, BLESSING, { center: [6.2, 6.6, 0], width: 11.5 });
}

// ---------- 导演：七幕 ----------
const HINTS = {
  0: '',
  1: '张开手掌或握拳（也可以单击），变出雪橇',
  2: '打响指（或单击）让雪橇化作流星',
  3: '',
  4: '捏合手指或双击，展开照片',
  5: '点击照片放大 · 捏合手指或双击，送上祝福',
  6: '按 R 或点击“再看一遍”从头开始',
};
const AUTO_DURATION = { 1: 10, 2: 12, 4: 20, 5: 20 };

const S = {
  scene: 0,
  t: 0,
  auto: !!config.autoPlay,
  sleighAnchor: new THREE.Vector3(-20, 6, 0),
  cometStart: new THREE.Vector3(),
  cometHead: 0,
  landed: false,
  growth: 0,
  spinSpeed: 0,
  burstTimer: 0,
  pointHover: { index: -1, t: 0 },
};

const hintEl = document.getElementById('hint');
function setHint(text) {
  hintEl.style.opacity = 0;
  setTimeout(() => {
    hintEl.textContent = text;
    hintEl.style.opacity = text ? 1 : 0;
  }, 400);
}

function setColors(col, from = 0, to = N) {
  for (let i = from * 3; i < to * 3; i++) ps.targetCol[i] = col[i - from * 3];
}

function enter(n) {
  S.scene = n;
  S.t = 0;
  setHint(HINTS[n]);
  document.getElementById('end-menu').classList.add('hidden');
  ps.stiffMul = 1;
  switch (n) {
    case 0:
      ps.setTargets(shapes.dust, { spin: true });
      ps.spinCenter.set(0, 0, -6);
      S.spinSpeed = 0.025;
      ps.colorSpeed = 0.02;
      break;
    case 1:
      ps.setTargets(shapes.title, { to: N_TITLE });
      ps.setTargets(shapes.dim, { from: N_TITLE });
      S.spinSpeed = 0;
      ps.spinAngle = 0;
      ps.swirl = 1.2;
      ps.colorSpeed = 0.03;
      snow.goal = 0;
      shooting.enabled = false;
      photos.show(false);
      break;
    case 2: {
      // 先炸散成旋涡，再聚成雪橇
      ps.swirl = 1.6;
      ps.stiffMul = 2.4; // 跟得更紧，奔跑动作才清晰
      S.explode = 1;
      S.sleighAnchor.set(-22, 8, 0);
      // 颜色：雪橇本体粉白，尾迹淡金
      ps.setTargets(shapes.dim, { from: N_SLEIGH + N_TRAIL });
      const kind = shapes.sleigh.kind;
      for (let i = 0; i < N_SLEIGH + N_TRAIL; i++) {
        let c, b = 1;
        if (i >= N_SLEIGH) { c = Math.random() < 0.5 ? PALETTE.gold : PALETTE.pink; b = 0.7; }
        else if (kind[i] === 0) c = Math.random() < 0.6 ? PALETTE.softPink : PALETTE.white; // 轮廓
        else if (kind[i] === 2) c = Math.random() < 0.5 ? PALETTE.gold : PALETTE.white; // 细节
        else { c = PALETTE.pink; b = 0.5; } // 填充
        ps.targetCol[i * 3] = c[0] * b; ps.targetCol[i * 3 + 1] = c[1] * b; ps.targetCol[i * 3 + 2] = c[2] * b;
        ps.spin[i] = 0;
      }
      break;
    }
    case 3:
      S.cometStart.copy(S.sleighAnchor);
      S.cometHead = 0;
      S.landed = false;
      ps.swirl = 0;
      ps.stiffMul = 2.2;
      for (let i = 0; i < N_SLEIGH + N_TRAIL; i++) {
        // 流星粒子很集中，颜色调暗一些避免过曝
        const c = Math.random() < 0.4 ? PALETTE.white : PALETTE.softPink;
        const b = 0.45;
        ps.targetCol[i * 3] = c[0] * b; ps.targetCol[i * 3 + 1] = c[1] * b; ps.targetCol[i * 3 + 2] = c[2] * b;
      }
      break;
    case 4:
      S.growth = 0;
      ps.stiffMul = 1.4;
      setColors(shapes.tree.col, 0, N_TREE);
      ps.setTargets(shapes.dim, { from: N_TREE });
      ps.spin.fill(1);
      freeHeart(shapes.tree, 0);
      ps.spinCenter.set(0, 0, 0);
      S.spinSpeed = 0.2;
      snow.goal = 1;
      shooting.enabled = true;
      photos.show(false);
      break;
    case 5:
      ps.setTargets(shapes.tree, { spin: true, to: N_TREE });
      ps.setTargets(shapes.dim, { spin: true, from: N_TREE });
      freeHeart(shapes.tree, 0);
      ps.spinCenter.set(0, 0, 0);
      S.spinSpeed = 0.2;
      snow.goal = 1;
      shooting.enabled = true;
      photos.show(true);
      break;
    case 6:
      photos.show(false);
      ps.setTargets(shapes.treeLeft, { spin: true, from: 0, to: N_TREE6 });
      ps.setTargets(shapes.blessing, { spin: false, from: N_TREE6, to: N_TREE6 + N_BLESS });
      ps.setTargets(shapes.dim, { spin: false, from: N_TREE6 + N_BLESS });
      freeHeart(shapes.treeLeft, 0);
      ps.spinCenter.set(-6.3, 0, 0);
      ps.swirl = 0.6;
      S.spinSpeed = 0.2;
      S.burstTimer = 1.2;
      snow.goal = 1;
      shooting.enabled = true;
      break;
  }
}

function next(origin) {
  switch (S.scene) {
    case 1: enter(2); break;
    case 2: snap(origin); break;
    case 4: enter(5); break;
    case 5: enter(6); break;
    default: break;
  }
}

function prev() {
  const map = { 2: 1, 3: 2, 4: 2, 5: 4, 6: 5 };
  if (map[S.scene] !== undefined) enter(map[S.scene]);
}

function restart() {
  photos.show(false);
  enter(1);
}

const flashEl = document.getElementById('flash');
function snap(origin) {
  if (S.scene !== 2) return;
  const x = origin ? origin.x : window.innerWidth * 0.6;
  const y = origin ? origin.y : window.innerHeight * 0.35;
  flashEl.style.left = x + 'px';
  flashEl.style.top = y + 'px';
  flashEl.animate(
    [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.8)' }],
    { duration: 700, easing: 'ease-out' },
  );
  enter(3);
}

// 雪橇飞行路径
function sleighPath(t, out) {
  if (t < 4.5) {
    const e = 1 - Math.pow(1 - t / 4.5, 3);
    out.set(-24 + e * 24.5, 8.4 - e * 1.4 + Math.sin(t * 1.6) * 0.4, 0);
  } else {
    const u = t - 4.5;
    out.set(0.5 + Math.sin(u * 0.45) * 2.2, 7 + Math.sin(u * 0.9) * 0.6, Math.sin(u * 0.3) * 1.2);
  }
  return out;
}

const vA = new THREE.Vector3(), vB = new THREE.Vector3();
const DEER_CX = [-0.63, 3.3, 7.2]; // 三只驯鹿在雪橇局部坐标里的大致中心

// 树顶爱心：不跟树一起转，而是自己左右慢慢摆动，始终能看出心形
function freeHeart(shape, from) {
  for (let i = shape.heartStart; i < shape.heartEnd; i++) ps.spin[from + i] = 0;
}
function updateHeart(shape, from, time, visible = true) {
  const w = Math.sin(time * 0.6) * 0.65;
  const c = Math.cos(w), sn = Math.sin(w);
  const [hx, hy, hz] = shape.heartCenter;
  const P = shape.pos, T = ps.targets;
  for (let i = shape.heartStart; i < shape.heartEnd; i++) {
    const j = (from + i) * 3;
    if (!visible) continue;
    const dx = P[i * 3] - hx, dz = P[i * 3 + 2] - hz;
    const beat = 1 + ps.material.uniforms.uPulse.value * 0.06;
    T[j] = hx + (dx * c - dz * sn) * beat;
    T[j + 1] = hy + (P[i * 3 + 1] - hy) * beat;
    T[j + 2] = hz + (dx * sn + dz * c) * beat;
  }
}
function updateScene(dt, time) {
  S.t += dt;
  const t = S.t;
  ps.swirl *= Math.pow(0.35, dt);
  ps.spinAngle += S.spinSpeed * dt;
  const R = ps.rand, T = ps.targets;

  if (S.scene === 2) {
    const nShape = N_SLEIGH;
    // 前 1 秒：保持炸散
    S.explode = Math.max(0, (S.explode || 0) - dt * 0.9);
    sleighPath(t, S.sleighAnchor);
    const a = S.sleighAnchor;
    const tilt = Math.sin(t * 1.6) * 0.05;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const sl = shapes.sleigh;
    const L = sl.pos;
    // 奔跑：每条腿绕腿根摆动，前后腿反相；每只驯鹿身体随步伐起伏
    const w = 7.5;
    const legRot = sl.legs.map((g) => {
      const ph = w * t + g.deer * 0.9 + g.off + (g.back ? Math.PI : 0);
      const ang = (g.back ? 0.32 : 0.42) * Math.sin(ph);
      return [Math.cos(ang), Math.sin(ang)];
    });
    const deerBob = [0, 1, 2].map((d) => [0.1 * Math.sin(w * t * 2 + d * 1.8), 0.035 * Math.sin(w * t + d * 0.9)]);
    // 雪橇本身轻轻上下晃
    const sleighBob = 0.08 * Math.sin(t * 2.2);
    for (let i = 0; i < nShape; i++) {
      let lx = L[i * 3], ly = L[i * 3 + 1];
      const lg = sl.leg[i];
      if (lg >= 0) {
        const g = sl.legs[lg];
        const [c, sn] = legRot[lg];
        const dx = lx - g.x, dy = ly - g.y;
        lx = g.x + dx * c - dy * sn;
        ly = g.y + dx * sn + dy * c;
      }
      const d = sl.deer[i];
      if (d >= 0) {
        // 身体起伏 + 绕自身轻微俯仰
        const [bob, pitch] = deerBob[d];
        ly += bob + (lx - DEER_CX[d]) * pitch * 0.3;
      } else ly += sleighBob;
      T[i * 3] = a.x + lx * ct - ly * st;
      T[i * 3 + 1] = a.y + lx * st + ly * ct;
      T[i * 3 + 2] = a.z + L[i * 3 + 2];
    }
    // 尾迹：从雪橇尾部不断向后流出的光尘
    for (let i = nShape; i < N_SLEIGH + N_TRAIL; i++) {
      const ph = (R[i * 4] + t * 0.35) % 1;
      sleighPath(Math.max(0, t - ph * 1.2), vA);
      const spread = 0.2 + ph * 2.2;
      T[i * 3] = vA.x - 9.0 - ph * 5 + (R[i * 4 + 1] - 0.5) * spread;
      T[i * 3 + 1] = vA.y - 0.9 - ph * 0.8 + Math.sin(ph * 9 + R[i * 4 + 2] * 6) * 0.35 * ph + (R[i * 4 + 2] - 0.5) * spread;
      T[i * 3 + 2] = vA.z + (R[i * 4 + 3] - 0.5) * spread;
    }
    ps.scatter = Math.max(ps.scatter, S.explode * 0.6);
  }

  if (S.scene === 3) {
    S.cometHead += dt / 2.4;
    const h = S.cometHead;
    const s0 = S.cometStart;
    for (let i = 0; i < N_SLEIGH + N_TRAIL; i++) {
      const q = Math.min(1, Math.max(0, h - R[i * 4] * 0.55));
      const e = q * q * (3 - 2 * q);
      const rad = (1 - q) * 3.2;
      const ang = q * Math.PI * 4 + R[i * 4 + 1] * 0.3;
      const jit = 0.25 + (1 - q) * (0.6 + R[i * 4] * 2.2);
      let x = s0.x + (0 - s0.x) * e + Math.cos(ang) * rad + (R[i * 4 + 2] - 0.5) * jit;
      let y = s0.y + (0.3 - s0.y) * e + (R[i * 4 + 3] - 0.5) * jit;
      let z = s0.z + (0 - s0.z) * e + Math.sin(ang) * rad + (R[i * 4 + 1] - 0.5) * jit;
      if (q >= 1) {
        // 落地后向四周溅开成一圈
        const a2 = R[i * 4 + 1] * Math.PI * 2;
        const r2 = 1.2 + R[i * 4 + 2] * 5;
        x = Math.cos(a2) * r2; y = 0.15 + R[i * 4 + 3] * 0.5; z = Math.sin(a2) * r2;
      }
      T[i * 3] = x; T[i * 3 + 1] = y; T[i * 3 + 2] = z;
    }
    if (!S.landed && h > 1.05) {
      S.landed = true;
      vB.set(0, 0, 0);
      ripples.spawn(vB, 0);
      ripples.spawn(vB, 0.35);
      ripples.spawn(vB, 0.7);
    }
    if (h > 1.75) enter(4);
  }

  if (S.scene === 4) {
    S.growth = Math.min(1.02, S.growth + dt / 7);
    const g = S.growth;
    const P = shapes.tree.pos, E = shapes.tree.extra, C = shapes.tree.col, TC = ps.targetCol;
    for (let i = 0; i < N_TREE; i++) {
      if (E[i] <= g) {
        T[i * 3] = P[i * 3]; T[i * 3 + 1] = P[i * 3 + 1]; T[i * 3 + 2] = P[i * 3 + 2];
        TC[i * 3] = C[i * 3]; TC[i * 3 + 1] = C[i * 3 + 1]; TC[i * 3 + 2] = C[i * 3 + 2];
      } else {
        // 还没长上去的粒子在地面宽宽地打旋，颜色调暗，避免挤成一团刺眼的白光
        const a = R[i * 4 + 1] * Math.PI * 2 + time * (0.5 + R[i * 4] * 0.8);
        const r = 2 + R[i * 4 + 2] * 6;
        T[i * 3] = Math.cos(a) * r; T[i * 3 + 1] = 0.2 + R[i * 4 + 3] * 0.8; T[i * 3 + 2] = Math.sin(a) * r;
        TC[i * 3] = C[i * 3] * 0.3; TC[i * 3 + 1] = C[i * 3 + 1] * 0.3; TC[i * 3 + 2] = C[i * 3 + 2] * 0.3;
      }
    }
  }

  if (S.scene === 4) updateHeart(shapes.tree, 0, time, S.growth >= 1);
  if (S.scene === 5) updateHeart(shapes.tree, 0, time);
  if (S.scene === 6) updateHeart(shapes.treeLeft, 0, time);

  if (S.scene === 6) {
    S.burstTimer -= dt;
    if (S.burstTimer < 0 && t < 14) {
      vB.set(-12 + Math.random() * 24, 11 + Math.random() * 5, -6 - Math.random() * 6);
      fireworks.burst(vB);
      S.burstTimer = 1.3 + Math.random() * 1.6;
    }
    if (t > 5) document.getElementById('end-menu').classList.remove('hidden');
  }

  if (S.auto && AUTO_DURATION[S.scene] && t > AUTO_DURATION[S.scene]) next();
}

// ---------- 输入：鼠标、键盘、手势 ----------
const input = { mouseDown: false, dragging: false, holdScatter: false, shift: false, keyYaw: 0, downX: 0, downY: 0, lastX: 0, lastY: 0, holdTimer: 0, mouse: new THREE.Vector2(-9, -9), mouseActive: 0 };
const raycaster = new THREE.Raycaster();

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  input.mouseDown = true;
  input.dragging = false;
  input.holdScatter = false;
  input.downX = input.lastX = e.clientX;
  input.downY = input.lastY = e.clientY;
  clearTimeout(input.holdTimer);
  input.holdTimer = setTimeout(() => {
    if (input.mouseDown && !input.dragging) input.holdScatter = true;
  }, 280);
});
window.addEventListener('pointermove', (e) => {
  input.mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  input.mouseActive = 1.5;
  if (!input.mouseDown) return;
  if (!input.dragging && Math.hypot(e.clientX - input.downX, e.clientY - input.downY) > 6 && !input.holdScatter) {
    input.dragging = true;
  }
  if (input.dragging) cam.yaw -= (e.clientX - input.lastX) * 0.005;
  input.lastX = e.clientX;
  input.lastY = e.clientY;
});
window.addEventListener('pointerup', (e) => {
  if (!input.mouseDown) return;
  input.mouseDown = false;
  clearTimeout(input.holdTimer);
  const wasClick = !input.dragging && !input.holdScatter;
  input.dragging = false;
  input.holdScatter = false;
  if (wasClick && e.target === canvas) onClick(e.clientX, e.clientY);
});
canvas.addEventListener('dblclick', (e) => {
  if (S.scene === 5 && pickPhoto(e.clientX, e.clientY) < 0) enter(6);
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  prev();
});

function pickPhoto(x, y) {
  raycaster.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), camera);
  return photos.pick(raycaster);
}

function onClick(x, y) {
  if (S.scene === 5) {
    const i = pickPhoto(x, y);
    if (i >= 0) photos.toggleZoom(i);
    else if (photos.zoomed >= 0) photos.toggleZoom(photos.zoomed);
    return;
  }
  next({ x, y });
}

window.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('.ed')) return;
  if (S.scene === 0) {
    if (e.code === 'Space' || e.code === 'Enter') start();
    return;
  }
  switch (e.code) {
    case 'Space':
    case 'Enter':
      e.preventDefault();
      next();
      break;
    case 'Backspace':
      prev();
      break;
    case 'ArrowLeft': input.keyYaw = 1; break;
    case 'ArrowRight': input.keyYaw = -1; break;
    case 'ShiftLeft':
    case 'ShiftRight': input.shift = true; break;
    case 'KeyP': if (S.scene === 4 || S.scene === 5) next(); break;
    case 'KeyR': restart(); break;
    case 'KeyA': toggleAuto(); break;
    case 'KeyM': toggleMute(); break;
    case 'KeyC': toggleCamera(); break;
    case 'KeyF': toggleFull(); break;
    case 'KeyH': document.getElementById('hud').classList.toggle('hidden'); break;
    case 'Escape': if (photos.zoomed >= 0) photos.toggleZoom(photos.zoomed); break;
    default:
      if (S.scene === 5 && /^Digit[1-9]$/.test(e.code)) {
        const i = Number(e.code.slice(5)) - 1;
        if (i < photos.cards.length) photos.toggleZoom(i);
      }
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') input.keyYaw = 0;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.shift = false;
});

const gestures = new Gestures({
  video: document.getElementById('cam'),
  overlay: document.getElementById('cam-overlay'),
  status: document.getElementById('cam-status'),
  // 手势是“触发”：识别到的那一刻就进入下一幕，转场动画会自己播完，不需要一直保持
  onEvent: (type) => {
    if (S.auto || S.t < 1.2) return; // 刚进入新的一幕时忽略，避免一个手势连跳两幕
    const sp = handScreen();
    if ((type === 'fist' || type === 'palm') && S.scene === 1) next();
    if (type === 'snap' && S.scene === 2) snap(sp);
    if (type === 'pinch' && (S.scene === 4 || S.scene === 5)) next();
    if (type === 'palm' && S.scene === 6) {
      vB.set(-8 + Math.random() * 16, 11 + Math.random() * 4, -6);
      fireworks.burst(vB);
    }
  },
});
const handCursor = document.getElementById('hand-cursor');
function handScreen() {
  return { x: gestures.state.x * window.innerWidth, y: gestures.state.y * window.innerHeight };
}

// ---------- 工具栏 ----------
const btnCam = document.getElementById('btn-camera');
const btnAuto = document.getElementById('btn-auto');
const btnMute = document.getElementById('btn-mute');
const camBox = document.getElementById('cam-box');
async function toggleCamera(force) {
  const on = force !== undefined ? force : !gestures.enabled;
  if (on) {
    camBox.classList.add('on');
    const ok = await gestures.start();
    btnCam.classList.toggle('off', !ok);
    if (!ok) setTimeout(() => camBox.classList.remove('on'), 2500);
  } else {
    gestures.stop();
    camBox.classList.remove('on');
    btnCam.classList.add('off');
  }
}
function toggleAuto() {
  S.auto = !S.auto;
  btnAuto.textContent = S.auto ? '自动播放' : '手势模式';
  setHint(S.auto ? '' : HINTS[S.scene]);
}
function toggleMute() {
  music.setMuted(!music.muted);
  btnMute.classList.toggle('off', music.muted);
}
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}
btnCam.onclick = () => toggleCamera();
btnAuto.onclick = toggleAuto;
btnMute.onclick = toggleMute;
document.getElementById('btn-full').onclick = toggleFull;
document.getElementById('btn-replay').onclick = restart;
btnAuto.textContent = S.auto ? '自动播放' : '手势模式';
btnCam.classList.add('off');

// ---------- 开始 ----------
const intro = document.getElementById('intro');
let started = false;
function start() {
  if (started || !shapes.title) return;
  started = true;
  intro.classList.add('hidden');
  music.start();
  toggleCamera(true);
  enter(1);
}
intro.addEventListener('click', start);

// ---------- 主循环 ----------
const timer = new THREE.Timer();
const planeN = new THREE.Vector3();
const handWorld = new THREE.Vector3();
const ray = new THREE.Ray();
function screenToWorld(ndc, out) {
  raycaster.setFromCamera(ndc, camera);
  camera.getWorldDirection(planeN);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeN, camTarget);
  ray.copy(raycaster.ray);
  return ray.intersectPlane(plane, out);
}

const CLAMP_YAW = { 0: 0.4, 1: 0.6, 2: 0.6, 3: 0.6, 6: 0.55 };
function loop() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  const time = timer.getElapsed();
  const now = performance.now();

  const hand = gestures.update(now);
  updateScene(dt, time);

  // 散开：张开手掌 / 长按鼠标 / 按住 Shift
  const canScatter = S.scene !== 0 && S.scene !== 3;
  const wantScatter = canScatter && (input.holdScatter || input.shift);
  const goal = wantScatter ? 1 : 0;
  if (S.scene !== 2 || !S.explode) ps.scatter += (goal - ps.scatter) * Math.min(1, dt * (goal ? 2.2 : 1.6));

  // 视角
  if (hand.present) {
    const dx = hand.x - 0.5;
    if (Math.abs(dx) > 0.18) cam.yawVel += -(dx - Math.sign(dx) * 0.18) * dt * 1.2;
  }
  cam.yawVel += input.keyYaw * dt * 0.8;
  cam.yawVel *= Math.pow(0.08, dt);
  cam.yaw += cam.yawVel * dt;
  const lim = CLAMP_YAW[S.scene];
  if (lim !== undefined) {
    cam.yaw = Math.max(-lim, Math.min(lim, cam.yaw));
    if (!input.dragging && !input.keyYaw) cam.yaw *= Math.pow(0.6, dt);
  }
  cam.goalDist = S.scene === 6 ? 25.5 : 24;
  cam.dist += (cam.goalDist - cam.dist) * Math.min(1, dt * 1.5);
  camera.position.set(
    camTarget.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
    camTarget.y + Math.sin(cam.pitch) * cam.dist,
    camTarget.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
  );
  camera.lookAt(camTarget);
  camera.updateMatrixWorld();

  // 手或鼠标拨动粒子
  input.mouseActive -= dt;
  if (hand.present) {
    screenToWorld(new THREE.Vector2(hand.x * 2 - 1, -(hand.y * 2 - 1)), handWorld);
    ps.hand.copy(handWorld);
    ps.handStrength = 1;
    handCursor.style.opacity = 1;
    handCursor.style.left = hand.x * window.innerWidth + 'px';
    handCursor.style.top = hand.y * window.innerHeight + 'px';
  } else if (input.mouseActive > 0 && started) {
    if (screenToWorld(input.mouse, handWorld)) ps.hand.copy(handWorld);
    ps.handStrength = 0.6;
    handCursor.style.opacity = 0;
  } else {
    ps.handStrength = 0;
    handCursor.style.opacity = 0;
  }

  // 手指指向照片 1 秒放大
  if (S.scene === 5 && hand.present && hand.point) {
    raycaster.setFromCamera(new THREE.Vector2(hand.x * 2 - 1, -(hand.y * 2 - 1)), camera);
    const i = photos.pick(raycaster);
    if (i >= 0 && i === S.pointHover.index) {
      S.pointHover.t += dt;
      if (S.pointHover.t > 1) {
        photos.toggleZoom(i);
        S.pointHover.t = -1.5;
      }
    } else {
      S.pointHover.index = i;
      S.pointHover.t = 0;
    }
  }

  const pulse = music.update(dt);
  ps.material.uniforms.uPulse.value = pulse;
  ps.update(dt, time);
  stars.material.uniforms.uTime.value = time;
  snow.update(dt, time);
  shooting.update(dt, time);
  fireworks.update(dt, time);
  ripples.update(dt);
  photos.update(dt, camera, ps.spinCenter.clone().setY(0));

  composer.render();
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(photoScene, camera);
  renderer.autoClear = true;
  requestAnimationFrame(loop);
}

buildShapes().then(() => {
  enter(0);
  requestAnimationFrame(loop);
  // 调试/截图用：?scene=4 直接跳到某一幕
  const q = new URLSearchParams(location.search);
  if (q.get('scene')) {
    started = true;
    intro.classList.add('hidden');
    const target = Number(q.get('scene'));
    enter(target === 3 ? 2 : target);
    if (target >= 5) S.growth = 1;
    if (target === 3) setTimeout(() => snap(), 3000);
  }
});

if (import.meta.env.DEV) {
  import('./editor.js').then((m) => m.mountEditor(config, photoUrls, Object.keys(musicModules)));
}
