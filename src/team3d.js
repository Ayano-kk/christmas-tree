// 第 2 幕的圣诞老人雪橇队：3D 建模 + 表面采样成粒子。
// 驯鹿使用 Quaternius 的 Stag 模型（CC0，自带 Gallop 奔跑动画），每帧对蒙皮网格取样，粒子跟着真实步态运动。
// 雪橇、圣诞老人、礼物袋用 three.js 几何体搭建。

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PALETTE } from './shapes.js';

const rand = (a, b) => a + Math.random() * (b - a);
const LEG_LONG = 1.5, LEG_THIN = 0.58;
const BODY_LONG = 1.1, NECK_LONG = 1.25, HEAD_SCALE = 0.86, TAIL_LIFT = 0.6;
const HORN_SCALE = 1.7, HORN_TILT = 0.45, HORN_W = 1.5; // 腿：拉长、变细
// 躯干、脖子收窄：每根骨骼在 [前后, 上下, 左右] 三个方向上往骨骼收多少
const SLIM_BONES = ['Back', 'Torso', 'Torso2', 'Torso3', 'Neck1', 'Neck2', 'Neck3'];
const SLIM_F = [[0, 0.46, 0.48], [0, 0.46, 0.46], [0, 0.34, 0.44], [0, 0.3, 0.42], [0.38, 0.16, 0.44], [0.36, 0.14, 0.42], [0.26, 0.1, 0.36]];
const NECK_LIFT = 0.32; // 脖子抬高，昂首的姿态更轻盈 // 躯干：收窄
const mix = (c, b = 1, j = 0.05) => [
  Math.min(1, c[0] * b + rand(-j, j)),
  Math.min(1, c[1] * b + rand(-j, j)),
  Math.min(1, c[2] * b + rand(-j, j)),
];

// ---------- 雪橇和圣诞老人（雪橇局部坐标，单位与场景相同）----------
function sleighMeshes() {
  const parts = [];
  const add = (geo, color, weight = 1, mat) => {
    const m = new THREE.Mesh(geo);
    if (mat) m.applyMatrix4(mat);
    m.updateMatrixWorld(true);
    m.geometry.applyMatrix4(m.matrixWorld);
    parts.push({ geo: m.geometry, color, weight });
  };
  const P = (x, y) => new THREE.Vector2((x - 330) / 100, -(y - 330) / 100);

  // 车身侧面轮廓（后背高高卷起，前端带涡卷），挤出成有厚度的车身
  const sh = new THREE.Shape();
  const m = (x, y) => { const p = P(x, y); sh.moveTo(p.x, p.y); };
  const b = (x1, y1, x2, y2, x, y) => { const a = P(x1, y1), c = P(x2, y2), d = P(x, y); sh.bezierCurveTo(a.x, a.y, c.x, c.y, d.x, d.y); };
  const l = (x, y) => { const p = P(x, y); sh.lineTo(p.x, p.y); };
  m(152, 250);
  b(122, 232, 100, 252, 112, 276);
  b(120, 292, 138, 290, 140, 276);
  b(140, 300, 136, 340, 156, 370);
  b(176, 398, 214, 404, 252, 404);
  l(470, 404);
  b(520, 404, 556, 380, 566, 340);
  b(574, 306, 556, 280, 532, 284);
  b(512, 288, 512, 314, 530, 316);
  b(526, 334, 500, 344, 470, 342);
  l(300, 342);
  b(250, 342, 214, 318, 196, 286);
  b(186, 266, 172, 254, 152, 250);
  const body = new THREE.ExtrudeGeometry(sh, { depth: 1.8, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.05, bevelSegments: 2, curveSegments: 28 });
  body.translate(0, 0, -0.9);
  add(body, PALETTE.softPink, 1.0);

  // 两条滑板（前端卷起）和支架
  for (const z of [-0.78, 0.78]) {
    const runner = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.3, -1.06, z), new THREE.Vector3(-2.2, -1.22, z), new THREE.Vector3(-1.5, -1.24, z),
      new THREE.Vector3(1.8, -1.24, z), new THREE.Vector3(2.6, -1.1, z), new THREE.Vector3(2.88, -0.68, z),
      new THREE.Vector3(2.7, -0.4, z), new THREE.Vector3(2.5, -0.55, z), new THREE.Vector3(2.62, -0.7, z),
    ]);
    add(new THREE.TubeGeometry(runner, 120, 0.055, 8), PALETTE.gold, 1.4);
    for (const x of [-1.3, 0.0, 1.3]) {
      const strut = new THREE.CatmullRomCurve3([new THREE.Vector3(x, -0.72, z * 0.95), new THREE.Vector3(x - 0.06, -0.98, z), new THREE.Vector3(x - 0.12, -1.22, z)]);
      add(new THREE.TubeGeometry(strut, 12, 0.045, 6), PALETTE.gold, 1.4);
    }
  }

  // 圣诞老人
  const T = (x, y, z, sx = 1, sy = 1, sz = 1, rz = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(sx, sy, sz));
  add(new THREE.SphereGeometry(1, 32, 24), PALETTE.rose, 1.0, T(0.15, 0.55, 0, 0.62, 0.78, 0.62, -0.12)); // 身体
  add(new THREE.SphereGeometry(1, 24, 16), PALETTE.white, 1.3, T(0.36, 0.3, 0, 0.5, 0.12, 0.6)); // 腰带下的毛边
  add(new THREE.SphereGeometry(0.3, 24, 18), PALETTE.softPink, 1.0, T(0.42, 1.48, 0)); // 头
  add(new THREE.SphereGeometry(1, 24, 18), PALETTE.white, 1.4, T(0.6, 1.25, 0, 0.26, 0.38, 0.27, 0.25)); // 胡子
  add(new THREE.TorusGeometry(0.3, 0.075, 10, 32), PALETTE.white, 1.5, T(0.38, 1.7, 0, 1, 1, 1, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).premultiply(new THREE.Matrix4().makeRotationZ(0.25).setPosition(0, 0, 0))); // 帽檐
  {
    // 帽子：弯向后方的锥形
    const hat = new THREE.CatmullRomCurve3([new THREE.Vector3(0.36, 1.72, 0), new THREE.Vector3(0.22, 2.05, 0), new THREE.Vector3(-0.08, 2.2, 0), new THREE.Vector3(-0.3, 2.08, 0)]);
    const g = new THREE.TubeGeometry(hat, 40, 1, 14);
    const pos = g.attributes.position;
    const v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const seg = Math.floor(i / 15) / 40;
      hat.getPointAt(Math.min(1, seg), c);
      v.fromBufferAttribute(pos, i).sub(c).normalize().multiplyScalar(0.28 * (1 - seg) + 0.02);
      pos.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z);
    }
    add(g, PALETTE.rose, 1.2);
    add(new THREE.SphereGeometry(0.1, 16, 12), PALETTE.white, 1.6, T(-0.32, 2.04, 0));
  }
  for (const z of [-0.36, 0.36]) {
    const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(0.35, 1.0, z), new THREE.Vector3(0.75, 0.82, z * 0.9), new THREE.Vector3(1.2, 0.9, z * 0.6)]);
    add(new THREE.TubeGeometry(arm, 20, 0.13, 10), PALETTE.rose, 1.0);
    add(new THREE.SphereGeometry(0.13, 14, 10), PALETTE.white, 1.4, T(1.25, 0.9, z * 0.6));
  }

  // 礼物袋和露出来的礼物
  add(new THREE.SphereGeometry(1, 28, 20), PALETTE.lilac, 0.9, T(-1.35, 0.75, 0, 0.7, 0.85, 0.7, 0.15));
  add(new THREE.BoxGeometry(0.5, 0.5, 0.5), PALETTE.gold, 1.2, T(-1.25, 1.72, 0.15, 1, 1, 1, -0.3));
  add(new THREE.BoxGeometry(0.38, 0.38, 0.38), PALETTE.softPink, 1.2, T(-1.62, 1.6, -0.2, 1, 1, 1, 0.35));
  return parts;
}

function sampleStatic(parts, count) {
  const areas = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const pos = g.attributes.position;
    let a = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      A.fromBufferAttribute(pos, i); B.fromBufferAttribute(pos, i + 1); C.fromBufferAttribute(pos, i + 2);
      a += B.sub(A).cross(C.sub(A)).length() / 2;
    }
    return a * p.weight;
  });
  const total = areas.reduce((s, a) => s + a, 0);
  const pos = [], col = [];
  const v = new THREE.Vector3();
  parts.forEach((p, k) => {
    const n = Math.round((count * areas[k]) / total);
    const sampler = new MeshSurfaceSampler(new THREE.Mesh(p.geo)).build();
    for (let i = 0; i < n; i++) {
      sampler.sample(v);
      pos.push(v.x, v.y, v.z);
      col.push(...mix(p.color, rand(0.55, 1)));
    }
  });
  return { pos, col };
}

// ---------- 驯鹿：蒙皮网格上的固定采样点 ----------
function deerPattern(meshes, count) {
  // 每个点 = (网格编号, 三角形三个顶点, 重心坐标)，按三角形面积加权
  const tris = [];
  let total = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  meshes.forEach((mesh, mi) => {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const idx = g.index ? g.index.array : null;
    const n = idx ? idx.length : pos.count;
    // 鹿角多给一点粒子，轮廓更清楚
    const w = mesh.name.includes('Horn') ? HORN_W : 1;
    for (let i = 0; i < n; i += 3) {
      const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2;
      A.fromBufferAttribute(pos, a); B.fromBufferAttribute(pos, b); C.fromBufferAttribute(pos, c);
      const area = B.sub(A).cross(C.sub(A)).length() / 2 * w;
      total += area;
      tris.push([mi, a, b, c, total]);
    }
  });
  const out = [];
  for (let k = 0; k < count; k++) {
    const r = Math.random() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid][4] < r) lo = mid + 1; else hi = mid; }
    let u = Math.random(), v = Math.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const [mi, a, b, c] = tris[lo];
    out.push([mi, a, b, c, u, v]);
  }
  return out;
}

export async function buildTeam(count, modelUrl) {
  return buildTeamFrom(await new GLTFLoader().loadAsync(modelUrl), count);
}

export function buildTeamFrom(gltf, count) {
  const clip = gltf.animations.find((a) => a.name === 'Gallop') || gltf.animations[0];

  const DEER_N = Math.floor(count * 0.17);
  const REIN_N = Math.floor(count * 0.04);
  const STATIC_N = count - DEER_N * 3 - REIN_N;

  // 三只驯鹿：前后错开，越往前越高，左右略微交错
  const holder = new THREE.Group();
  const layout = [
    { x: -0.6, y: -1.7, z: 0.15, t: 0.0 },
    { x: 3.2, y: -1.35, z: -0.25, t: 0.17 },
    { x: 7.0, y: -1.0, z: 0.2, t: 0.31 },
  ];
  const deer = layout.map((L) => {
    const root = SkeletonUtils.clone(gltf.scene);
    root.scale.setScalar(0.62);
    root.rotation.y = Math.PI / 2; // 模型朝 +Z，转成朝 +X 飞行
    root.position.set(L.x, L.y, L.z);
    holder.add(root);
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    const meshes = [];
    root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    meshes.sort((a, b) => a.name.localeCompare(b.name));
    let neck = null;
    root.traverse((o) => { if (!neck && o.isBone && /neck/i.test(o.name)) neck = o; });
    // 体态修饰：模型原本偏壮、腿短，像牛。用骨骼缩放把腿拉长变细、脖子拉长，
    // 再按蒙皮权重把躯干往脊柱收窄，整体更像纤细灵活的鹿
    const bone = (n) => root.getObjectByName(n);
    const legTops = ['FrontUpperLegL', 'FrontUpperLegR', 'BackLegL', 'BackLegR'].map(bone).filter(Boolean);
    const neck1 = bone('Neck1');
    const neck2 = bone('Neck2');
    const head = bone('Head');
    const torso = bone('Torso');
    const tail = bone('Tail1');
    // 鹿角：参考图里的鹿角高大、向后扬起
    root.traverse((o) => { if (o.isMesh && o.name.includes('Horn')) { o.scale.multiplyScalar(HORN_SCALE); o.rotateX(HORN_TILT); } });
    const torsoBones = SLIM_BONES.map(bone);
    const torsoW = meshes.map((m) => {
      if (!m.isSkinnedMesh) return null;
      const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      const bones = m.skeleton.bones;
      const n = si.count;
      // 每个顶点在 4 根躯干骨上的权重
      const NB = SLIM_BONES.length;
      const w = new Float32Array(n * NB);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 4; k++) {
          const b = bones[si.getComponent(i, k)];
          const t = torsoBones.indexOf(b);
          if (t >= 0) w[i * NB + t] += sw.getComponent(i, k);
        }
      }
      return w;
    });
    return { root, mixer, meshes, neck, legTops, neck1, neck2, head, torso, tail, torsoBones, torsoW, torsoPos: torsoBones.map(() => new THREE.Vector3()), offset: L.t, cache: meshes.map((m) => new Float32Array(m.geometry.attributes.position.count * 3)) };
  });
  holder.updateMatrixWorld(true);
  const pattern = deerPattern(deer[0].meshes, DEER_N);
  const deerColors = pattern.map(([mi]) => {
    const name = deer[0].meshes[mi].name;
    if (name.includes('Horn')) return mix(Math.random() < 0.7 ? PALETTE.gold : PALETTE.softPink, rand(0.4, 0.7));
    return mix(Math.random() < 0.55 ? PALETTE.softPink : Math.random() < 0.6 ? PALETTE.pink : PALETTE.white, rand(0.55, 1));
  });

  // 雪橇：放在驯鹿后面
  const SLEIGH_X = -5.6, SLEIGH_Y = -0.3;
  const st = sampleStatic(sleighMeshes(), STATIC_N);

  const total = DEER_N * 3 + REIN_N + st.pos.length / 3;
  const pos = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  // 颜色：驯鹿 ×3、缰绳、雪橇
  let o = 0;
  for (let d = 0; d < 3; d++) for (let k = 0; k < DEER_N; k++, o++) col.set(deerColors[k], o * 3);
  for (let k = 0; k < REIN_N; k++, o++) col.set(mix(PALETTE.gold, rand(0.6, 0.9)), o * 3);
  for (let k = 0; k < st.pos.length / 3; k++, o++) {
    col[o * 3] = st.col[k * 3]; col[o * 3 + 1] = st.col[k * 3 + 1]; col[o * 3 + 2] = st.col[k * 3 + 2];
    pos[o * 3] = st.pos[k * 3] + SLEIGH_X; pos[o * 3 + 1] = st.pos[k * 3 + 1] + SLEIGH_Y; pos[o * 3 + 2] = st.pos[k * 3 + 2];
  }
  const reinSeeds = Array.from({ length: REIN_N }, () => [Math.random(), (Math.random() * 3) | 0, rand(-0.03, 0.03), rand(-0.03, 0.03)]);
  const v = new THREE.Vector3();
  const neckPos = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const hands = [new THREE.Vector3(SLEIGH_X + 1.25, SLEIGH_Y + 0.9, -0.22), new THREE.Vector3(SLEIGH_X + 1.25, SLEIGH_Y + 0.9, 0.22)];

  function update(t) {
    // 1) 驯鹿动画 → 蒙皮后的顶点位置
    deer.forEach((d) => {
      d.mixer.setTime(t * 0.75 + d.offset);
      for (const b of d.legTops) b.scale.set(LEG_THIN, LEG_LONG, LEG_THIN);
      if (d.torso) d.torso.scale.set(1, BODY_LONG, 1);
      if (d.neck1) { d.neck1.scale.set(0.78, NECK_LONG, 0.82); d.neck1.rotateX(NECK_LIFT); }
      if (d.neck2) d.neck2.rotateX(NECK_LIFT * 0.4);
      if (d.head) { d.head.scale.setScalar(HEAD_SCALE); d.head.rotateX(-NECK_LIFT * 1.2); }
      if (d.tail) d.tail.rotateX(TAIL_LIFT);
    });
    holder.updateMatrixWorld(true);
    deer.forEach((d, di) => {
      d.torsoBones.forEach((b, k) => b.getWorldPosition(d.torsoPos[k]));
      const TP = d.torsoPos;
      d.meshes.forEach((mesh, mi) => {
        const c = d.cache[mi];
        const W = d.torsoW[mi];
        const NB = SLIM_BONES.length;
        const n = mesh.geometry.attributes.position.count;
        for (let i = 0; i < n; i++) {
          mesh.getVertexPosition(i, v);
          v.applyMatrix4(mesh.matrixWorld);
          if (W) {
            // 躯干和脖子上的点朝骨骼收：肚子不那么圆、身子和脖子更窄
            let dx = 0, dy = 0, dz = 0;
            for (let k = 0; k < NB; k++) {
              const w = W[i * NB + k];
              if (w < 0.001) continue;
              const f = SLIM_F[k], P = TP[k];
              dx += (P.x - v.x) * w * f[0];
              dy += (P.y - v.y) * w * f[1];
              dz += (P.z - v.z) * w * f[2];
            }
            v.x += dx; v.y += dy; v.z += dz;
          }
          c[i * 3] = v.x; c[i * 3 + 1] = v.y; c[i * 3 + 2] = v.z;
        }
      });
      if (d.neck) d.neck.getWorldPosition(neckPos[di]);
      // 2) 采样点 = 三角形三个顶点按重心坐标插值
      const base = di * DEER_N;
      for (let k = 0; k < DEER_N; k++) {
        const [mi, a, b, c2, u, w] = pattern[k];
        const C = d.cache[mi];
        const z = 1 - u - w;
        const j = (base + k) * 3;
        pos[j] = C[a * 3] * z + C[b * 3] * u + C[c2 * 3] * w;
        pos[j + 1] = C[a * 3 + 1] * z + C[b * 3 + 1] * u + C[c2 * 3 + 1] * w;
        pos[j + 2] = C[a * 3 + 2] * z + C[b * 3 + 2] * u + C[c2 * 3 + 2] * w;
      }
    });
    // 3) 缰绳：从圣诞老人的手连到每只驯鹿的脖子，中间微微下垂
    const rb = DEER_N * 3;
    for (let k = 0; k < REIN_N; k++) {
      const [s, di, jy, jz] = reinSeeds[k];
      const h = hands[di % 2];
      const n = neckPos[di];
      const sag = Math.sin(s * Math.PI) * (0.35 + di * 0.15);
      const j = (rb + k) * 3;
      pos[j] = h.x + (n.x - h.x) * s;
      pos[j + 1] = h.y + (n.y - h.y) * s - sag + jy;
      pos[j + 2] = h.z + (n.z - h.z) * s + jz;
    }
    return pos;
  }
  update(0);
  return { count: total, pos, col, update };
}
