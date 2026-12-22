import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

import config from '@content/config.json';
import { ParticleSystem } from './particles.js';
import { starDust, titleText, christmasTree, snowField, blessingText, PALETTE } from './shapes.js';
import { TreeLight } from './treelight.js';
import { buildTeam } from './team3d.js';
import { backgroundStars, Snow, ShootingStars, Fireworks, Ripples } from './effects.js';
import { Photos } from './photos.js';
import { Sky } from './sky.js';
import { Music } from './music.js';
import { Gestures } from './gestures.js';

const BASE = import.meta.env.BASE_URL;
const DEBUG_SNAP = new URLSearchParams(location.search).has("snap");

// ---------- 内容：照片、音乐 ----------
// 照片 / 视频 / 实况照片：构建时 tools/prepare-media.mjs 整理到 public/media，并生成清单
const SITE = __SITE__; // 这一份圣诞树：{ folder, slug, max }
const mediaItems = fetch(`${BASE}media/${SITE.slug}/manifest.json`, { cache: 'no-cache' })
  .then((r) => (r.ok ? r.json() : []))
  .catch(() => []);
const musicModules = import.meta.glob('@content/music/*.{mp3,m4a,wav,ogg,MP3,M4A,WAV,OGG}', { eager: true, query: '?url', import: 'default' });
// BGM：config.json 里写了文件名就用那首；没写但 music 文件夹里有歌，就用第一首；都没有就用合成的八音盒
const musicUrl = (() => {
  const keys = Object.keys(musicModules).sort();
  const key = config.music ? keys.find((k) => k.endsWith('/' + config.music)) : keys[0];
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
  grad.addColorStop(0, '#010106');
  grad.addColorStop(0.55, '#050614');
  grad.addColorStop(0.85, '#0c0716');
  grad.addColorStop(1, '#110919');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 400);
const camTarget = new THREE.Vector3(0, 5.2, 0);
const cam = { yaw: 0, yawVel: 0, pitch: 0.1, dist: 24, goalDist: 24 };

// 选择性辉光：先渲染一遍只算辉光（照片画成黑色，只负责遮挡），再正常渲染一遍叠上辉光。
// 这样照片和粒子在同一个场景里有真实的前后遮挡，照片自己又不会被泛光糊成白块。
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.72, 0.42, 0.2);
const bloomComposer = new EffectComposer(renderer);
bloomComposer.renderToScreen = false;
bloomComposer.addPass(new RenderPass(scene, camera));
bloomComposer.addPass(bloom);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new ShaderPass(new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, bloomTexture: { value: bloom.renderTargetsHorizontal[0].texture } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform sampler2D bloomTexture; varying vec2 vUv; void main(){ vec4 b = texture2D(tDiffuse, vUv); gl_FragColor = vec4(b.rgb + texture2D(bloomTexture, vUv).rgb, b.a); }',
}), 'tDiffuse'));
composer.addPass(new OutputPass());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomComposer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- 场景元素 ----------
const N = 140000;
const ps = new ParticleSystem(N);
ps.material.uniforms.uSize.value = 3.5;
scene.add(ps.points);
const sky = new Sky(scene);
const stars = backgroundStars();
scene.add(stars);
const snow = new Snow();
scene.add(snow.points);
const shooting = new ShootingStars();
scene.add(shooting.points);
const fireworks = new Fireworks();
scene.add(fireworks.points);
const ripples = new Ripples(scene);
const music = new Music(musicUrl);
// 花体字：标题粒子和照片卡片上的手写字都要用
const fontReady = new FontFace('Great Vibes', `url(${BASE}fonts/GreatVibes-Regular.ttf)`).load()
  .then((face) => document.fonts.add(face))
  .catch((e) => console.warn('字体加载失败，使用系统字体', e));
const photos = new Photos(scene, mediaItems, { base: BASE, max: SITE.max, font: fontReady, onAudio: (on) => music.duck(on) });

// ---------- 形状（字体加载后再生成文字）----------
const shapes = {};
let treeLight = null, treeLight6 = null; // 大树、结尾小树上的灯光
// 每一幕只用一部分粒子组成主体，其余粒子作为周围漂浮的星尘，避免主体过曝
const TREE_SCALE = 1.4; // 圣诞树整体放大
const N_TITLE = Math.floor(N * 0.3);
const N_SLEIGH = Math.floor(N * 0.44);
const N_TRAIL = Math.floor(N * 0.1);
const N_TREE = Math.floor(N * 0.66);
const N_TREE6 = Math.floor(N * 0.46);
const N_BLESS = Math.floor(N * 0.2);
let NT = N_SLEIGH, NTT = N_SLEIGH + N_TRAIL; // 雪橇队实际粒子数、加上尾迹
async function buildShapes() {
  await fontReady;
  shapes.dust = starDust(N);
  shapes.dim = starDust(N);
  for (let i = 0; i < shapes.dim.col.length; i++) shapes.dim.col[i] *= 0.45;
  shapes.title = titleText(N_TITLE, TITLE, { center: [0, 6.2, 0], width: 21 });
  shapes.team = await buildTeam(N_SLEIGH, BASE + 'models/stag.glb', BASE + 'models/sleigh.bin');
  NT = Math.min(shapes.team.count, N_SLEIGH);
  NTT = NT + N_TRAIL;
  shapes.tree = christmasTree(N_TREE, { scale: TREE_SCALE });
  shapes.snow = snowField(N - N_TREE);
  treeLight = new TreeLight(shapes.tree, { scale: TREE_SCALE });
  scene.add(treeLight.group);
  const left = { offset: [-6.3, 0.2, 0], scale: 0.84 };
  shapes.treeLeft = christmasTree(N_TREE6, { ...left, bright: 0.62 });
  shapes.snowLeft = snowField(N - N_TREE6 - N_BLESS, { center: left.offset, scale: left.scale / TREE_SCALE, bright: 0.62 });
  treeLight6 = new TreeLight(shapes.treeLeft, left);
  scene.add(treeLight6.group);
  shapes.blessing = blessingText(N_BLESS, NAME, BLESSING, { center: [6.2, 6.6, 0], width: 11.5 });
}

// ---------- 导演：七幕 ----------
const HINTS = {
  0: '',
  1: '张开手掌或握拳（也可以单击），变出雪橇',
  2: '打响指（或单击）让雪橇化作流星',
  3: '',
  4: '圣诞树长好后照片会自动展开（捏合手指或单击可提前）',
  5: '握拳移到照片上、张开手掌放大，再握拳关闭（也可单击）· 打响指或双击送上祝福',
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
  fistHover: -1,
  fistHoverAt: 0,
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
      ps.stiffMul = 3.2; // 跟得更紧，奔跑动作才清晰
      S.explode = 1;
      S.sleighAnchor.set(-22, 8, 0);
      // 颜色：雪橇队用模型自带的配色，尾迹淡金
      ps.setTargets(shapes.dim, { from: NTT });
      const TC0 = shapes.team.col;
      for (let i = 0; i < NTT; i++) {
        if (i < NT) {
          ps.targetCol[i * 3] = TC0[i * 3] * TEAM_B; ps.targetCol[i * 3 + 1] = TC0[i * 3 + 1] * TEAM_B; ps.targetCol[i * 3 + 2] = TC0[i * 3 + 2] * TEAM_B;
        } else {
          const c = Math.random() < 0.5 ? PALETTE.gold : PALETTE.pink;
          ps.targetCol[i * 3] = c[0] * 0.42; ps.targetCol[i * 3 + 1] = c[1] * 0.42; ps.targetCol[i * 3 + 2] = c[2] * 0.42;
        }
        ps.spin[i] = 0;
      }
      break;
    }
    case 3:
      S.cometStart.copy(S.sleighAnchor);
      S.cometHead = 0;
      S.landed = false;
      // 记下雪橇队此刻的形状：粒子从这里一颗颗剥离、汇成彗星，不会先挤成一个亮球
      S.cometFrom = ps.targets.slice(0, NTT * 3);
      ps.swirl = 0;
      ps.stiffMul = 2.2;
      break;
    case 4:
      S.growth = 0;
      ps.stiffMul = 1.4;
      setColors(shapes.tree.col, 0, N_TREE);
      ps.setTargets(shapes.snow, { from: N_TREE });
      ps.spin.fill(1, 0, N_TREE);
      freeHeart(shapes.tree, 0);
      ps.spinCenter.set(0, 0, 0);
      S.spinSpeed = 0.2;
      snow.goal = 1;
      shooting.enabled = true;
      photos.show(false);
      break;
    case 5:
      ps.setTargets(shapes.tree, { spin: true, to: N_TREE });
      ps.setTargets(shapes.snow, { from: N_TREE });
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
      ps.setTargets(shapes.snowLeft, { spin: false, from: N_TREE6 + N_BLESS });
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
  flashAt(origin);
  enter(3);
}
// 打响指时手指处闪一下光
function flashAt(origin) {
  const x = origin ? origin.x : window.innerWidth * 0.6;
  const y = origin ? origin.y : window.innerHeight * 0.35;
  flashEl.style.left = x + 'px';
  flashEl.style.top = y + 'px';
  flashEl.animate(
    [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.8)' }],
    { duration: 700, easing: 'ease-out' },
  );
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
const TEAM_B = 0.62; // 雪橇队整体亮度
const TEAM_YAW = -0.32; // 斜侧着飞，带出纵深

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
    // 前 1 秒：保持炸散
    S.explode = Math.max(0, (S.explode || 0) - dt * 0.9);
    sleighPath(t, S.sleighAnchor);
    const a = S.sleighAnchor;
    const L = shapes.team.update(t);
    // 整队：斜侧 3/4 视角 + 随飞行轻轻俯仰、起伏
    const tilt = 0.06 + Math.sin(t * 1.6) * 0.04;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const cy = Math.cos(TEAM_YAW), sy = Math.sin(TEAM_YAW);
    const bob = 0.1 * Math.sin(t * 2.2);
    for (let i = 0; i < NT; i++) {
      const lx = L[i * 3], ly = L[i * 3 + 1] + bob, lz = L[i * 3 + 2];
      const x1 = lx * ct - ly * st, y1 = lx * st + ly * ct;
      T[i * 3] = a.x + x1 * cy + lz * sy;
      T[i * 3 + 1] = a.y + y1;
      T[i * 3 + 2] = a.z - x1 * sy + lz * cy;
    }
    // 尾迹：从雪橇尾部不断向后流出的光尘
    const tx = -8.6, ty = -0.6;
    for (let i = NT; i < NTT; i++) {
      const ph = (R[i * 4] + t * 0.35) % 1;
      sleighPath(Math.max(0, t - ph * 1.2), vA);
      const spread = 0.2 + ph * 2.2;
      const lx = tx - ph * 5 + (R[i * 4 + 1] - 0.5) * spread;
      const ly = ty - ph * 0.8 + Math.sin(ph * 9 + R[i * 4 + 2] * 6) * 0.35 * ph + (R[i * 4 + 2] - 0.5) * spread;
      const lz = (R[i * 4 + 3] - 0.5) * spread;
      T[i * 3] = vA.x + lx * cy + lz * sy;
      T[i * 3 + 1] = vA.y + ly;
      T[i * 3 + 2] = vA.z - lx * sy + lz * cy;
      // 飘到尽头的光尘回到雪橇尾部重新出发：直接挪过去再慢慢亮起来，不会倒着飞回去堆成一团亮斑
      if (t > 1.5 && ph < dt * 0.35) {
        for (let k = i * 3; k < i * 3 + 3; k++) { ps.pos[k] = T[k]; ps.vel[k] = 0; ps.col[k] = 0; }
      }
    }
    ps.scatter = Math.max(ps.scatter, S.explode * 0.6);
  }

  if (S.scene === 3) {
    S.cometHead += dt / 2.6;
    const h = S.cometHead;
    const s0 = S.cometStart;
    const TC = ps.targetCol;
    for (let i = 0; i < NTT; i++) {
      const q = Math.min(1, Math.max(0, h - R[i * 4] * 0.6));
      const e = q * q * (3 - 2 * q);
      // 每颗粒子落向地面光环上各自的位置，而不是挤到同一个点：越接近地面越散开，没有亮斑
      const a2 = R[i * 4 + 1] * Math.PI * 2;
      const r2 = 2.2 + R[i * 4 + 2] * 5.5;
      const ex = Math.cos(a2) * r2, ey = 0.1 + R[i * 4 + 3] * 0.35, ez = Math.sin(a2) * r2;
      // 飞行途中：螺旋下落的彗星，彗头保持一定体积
      const fly = Math.sin(q * Math.PI); // 中途最散，起止收拢
      const rad = 0.9 + fly * 1.6;
      const ang = q * Math.PI * 3 + R[i * 4 + 1] * Math.PI * 2;
      const jit = 0.5 + (1 - q) * R[i * 4] * 1.8;
      const ce = e * e; // 落点散开得晚一点，前半程仍是一颗彗星
      const hx = s0.x + (0 - s0.x) * e + ex * ce + (Math.cos(ang) * rad + (R[i * 4 + 2] - 0.5) * jit) * (1 - ce);
      const hy = s0.y + (ey - s0.y) * e + (R[i * 4 + 3] - 0.5) * jit * (1 - ce);
      const hz = s0.z + (0 - s0.z) * e + ez * ce + (Math.sin(ang) * rad + (R[i * 4 + 1] - 0.5) * jit) * (1 - ce);
      const k0 = Math.min(1, q * 2.5), k = k0 * k0 * (3 - 2 * k0);
      const F = S.cometFrom;
      const x = F[i * 3] + (hx - F[i * 3]) * k;
      const y = F[i * 3 + 1] + (hy - F[i * 3 + 1]) * k;
      const z = F[i * 3 + 2] + (hz - F[i * 3 + 2]) * k;
      T[i * 3] = x; T[i * 3 + 1] = y; T[i * 3 + 2] = z;
      // 亮度：飞行时柔和，越接近地面越暗，落地后只剩淡淡一圈
      const c = i % 5 < 2 ? PALETTE.white : PALETTE.softPink;
      const br = 0.4 - 0.24 * e;
      TC[i * 3] = c[0] * br; TC[i * 3 + 1] = c[1] * br; TC[i * 3 + 2] = c[2] * br;
    }
    if (!S.landed && h > 1.0) {
      S.landed = true;
      vB.set(0, 0, 0);
      ripples.spawn(vB, 0);
      ripples.spawn(vB, 0.5);
    }
    if (h > 1.7) enter(4);
  }

  if (S.scene === 4) {
    S.growth = Math.min(1.02, S.growth + dt / 7);
    // 树长好、爱心亮起后稍等一会儿，照片自动展开
    if (S.growth >= 1 && t > 9.5 && !S.auto) enter(5);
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
        TC[i * 3] = C[i * 3] * 0.2; TC[i * 3 + 1] = C[i * 3 + 1] * 0.2; TC[i * 3 + 2] = C[i * 3 + 2] * 0.2;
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
  // 双击的第一下单击可能刚把第 4 幕切到第 5 幕，这时不能再跳到第 6 幕，否则照片一闪而过
  if (S.scene === 5 && S.t > 1 && pickPhoto(e.clientX, e.clientY) < 0) enter(6);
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
    if (type === 'pinch' && S.scene === 4) next();
    // 照片环节 → 祝福：打响指（照片放大时先不切）
    if (type === 'snap' && S.scene === 5 && photos.zoomed < 0) { flashAt(sp); next(); }
    if (S.scene === 5) {
      // 放大后握拳 → 关闭；握拳停在照片上再张开手掌 → 放大
      if (type === 'fist' && photos.zoomed >= 0) photos.toggleZoom(photos.zoomed);
      if (type === 'palm' && photos.zoomed < 0 && S.fistHover >= 0 && performance.now() - S.fistHoverAt < 900) {
        photos.toggleZoom(S.fistHover);
        S.fistHover = -1;
      }
    }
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
  const treeView = S.scene === 4 || S.scene === 5;
  cam.goalDist = S.scene === 6 ? 25.5 : treeView ? 29 : 24;
  camTarget.y += ((treeView ? 8.7 : 5.2) - camTarget.y) * Math.min(1, dt * 1.2);
  // 照片环绕时镜头略微抬高，螺旋的前后层次更明显
  cam.pitch += ((S.scene === 5 ? 0.2 : 0.1) - cam.pitch) * Math.min(1, dt * 0.8);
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

  // 握拳时手所在的照片高亮；之后张开手掌就放大它
  if (S.scene === 5 && hand.present && hand.fist && photos.zoomed < 0) {
    raycaster.setFromCamera(new THREE.Vector2(hand.x * 2 - 1, -(hand.y * 2 - 1)), camera);
    const i = photos.pick(raycaster);
    photos.hover = i;
    if (i >= 0) { S.fistHover = i; S.fistHoverAt = performance.now(); }
  } else if (S.scene === 5 && !hand.present && input.mouseActive > 0 && photos.zoomed < 0) {
    raycaster.setFromCamera(input.mouse, camera);
    photos.hover = photos.pick(raycaster);
  } else if (!(hand.present && hand.palm)) {
    photos.hover = -1;
  }
  canvas.style.cursor = photos.hover >= 0 && !hand.present ? 'pointer' : '';
  handCursor.classList.toggle('grab', !!(hand.present && hand.fist));

  const pulse = music.update(dt);
  ps.material.uniforms.uPulse.value = pulse;
  ps.update(dt, time);
  if (DEBUG_SNAP && S.scene === 2) ps.pos.set(ps.targets.subarray(0, NT * 3));
  if (DEBUG_SNAP && S.scene >= 4) { S.growth = Math.max(S.growth, 1); ps.pos.set(ps.targets); ps.col.set(ps.targetCol); }
  stars.material.uniforms.uTime.value = time;
  snow.update(dt, time);
  shooting.update(dt, time);
  fireworks.update(dt, time);
  ripples.update(dt);
  // 极光：圣诞树出现后慢慢变亮（参考视频里 sky.wake(aurora)）
  sky.goal = S.scene >= 4 ? 0.14 : S.scene >= 1 ? 0.06 : 0.03;
  sky.update(dt, time);
  if (treeLight) {
    treeLight.goal = S.scene === 5 || (S.scene === 4 && S.t > 1) ? 1 : 0;
    treeLight6.goal = S.scene === 6 && S.t > 0.8 ? 1 : 0;
    const dim = Math.min(1, ps.scatter * 1.5);
    treeLight.update(dt, time, camera, { angle: ps.spinAngle, growth: S.scene === 4 ? S.growth : 1, dim });
    treeLight6.update(dt, time, camera, { angle: ps.spinAngle, dim });
  }
  photos.update(dt, camera, ps.spinCenter.clone().setY(0));

  photos.setDark(true);
  bloomComposer.render();
  photos.setDark(false);
  composer.render();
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
  import('./editor.js').then((m) => mediaItems.then((items) => m.mountEditor(config, items, BASE, Object.keys(musicModules), SITE)));
}
