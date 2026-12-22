// 第 2 幕的圣诞老人雪橇队：3D 建模 + 表面采样成粒子。
// 驯鹿使用 Quaternius 的 Stag 模型（CC0），步态是自己编的“腾空飞奔”（见 GAIT），每帧对蒙皮网格取样。
// 雪橇、圣诞老人、礼物袋是离线雕刻的点云；圣诞老人的身体、头、帽子、两只手臂分开动。

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PALETTE } from './shapes.js';
import { STRIDE, phase, frontLeg, hindLeg, bodyMotion, teamWave, waveAmount } from './gait.js';

const rand = (a, b) => a + Math.random() * (b - a);
const BODY_LONG = 1.1, NECK_LONG = 1.25, HEAD_SCALE = 0.86, TAIL_LIFT = 0.6;
const HORN_SCALE = 1.7, HORN_TILT = 0.45, HORN_W = 1.5; // 鹿角：放大、后仰、多给粒子
// 躯干、脖子收窄：每根骨骼在 [前后, 上下, 左右] 三个方向上往骨骼收多少
const SLIM_BONES = ['Back', 'Torso', 'Torso2', 'Torso3', 'Neck1', 'Neck2', 'Neck3'];
const SLIM_F = [[0, 0.46, 0.48], [0, 0.46, 0.46], [0, 0.34, 0.44], [0, 0.3, 0.42], [0.38, 0.16, 0.44], [0.36, 0.14, 0.42], [0.26, 0.1, 0.36]];
const NECK_LIFT = 0.32; // 脖子抬高，昂首的姿态更轻盈 // 躯干：收窄
const smoothstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (c, b = 1, j = 0.05) => [
  Math.min(1, c[0] * b + rand(-j, j)),
  Math.min(1, c[1] * b + rand(-j, j)),
  Math.min(1, c[2] * b + rand(-j, j)),
];

// ---------- 雪橇和圣诞老人：离线雕刻好的点云（tools/gen-sleigh.mjs 生成 public/models/sleigh.bin）----------
// 部件编号 → [颜色, 亮度, 配额]。车身大面积只取少量粒子，金色饰边、胡子、毛边这些细节多取，轮廓才清楚
const SLEIGH_PARTS = {
  0: [PALETTE.softPink, 0.52, 0.17], // 车身
  1: [PALETTE.gold, 0.8, 0.3], // 金色饰边、涡卷、滑板
  2: [PALETTE.rose, 0.9, 0.15], // 红外套、帽子
  3: [PALETTE.white, 0.5, 0.04], // 衣服毛边、领口、绒球
  4: [[1.0, 0.6, 0.56], 0.4, 0.028], // 脸：比胡子红润、暗一点，和胡子分得开
  5: [PALETTE.lilac, 0.75, 0.03], // 腰带、手套
  6: [PALETTE.lilac, 0.6, 0.08], // 礼物袋
  7: [PALETTE.gold, 0.6, 0.025], // 礼物 A
  8: [PALETTE.pink, 0.85, 0.02], // 礼物 B
  9: [PALETTE.white, 0.55, 0.025], // 丝带
  10: [PALETTE.pink, 0.3, 0.01], // 坐垫
};
// 手臂的颜色和身体一样，但单独给配额：挥手时轮廓才清楚
const BEARD = [PALETTE.white, 0.78, 0.06]; // 胡子和帽檐：最亮的一块，一眼认出圣诞老人
const ARM_PARTS = {
  2: [PALETTE.rose, 0.95, 0.034], // 袖子
  3: [PALETTE.white, 0.85, 0.014], // 袖口
  5: [PALETTE.lilac, 0.95, 0.026], // 手套
};
// 活动部位编号，和 tools/gen-sleigh.mjs 的 SEG 一致
const SEG = { sleigh: 0, body: 1, head: 2, hat: 3, farUpper: 4, farFore: 5, nearUpper: 6, nearFore: 7 };

// 返回按活动部位排好序的点：segs[s] = [起点, 终点)
function sampleSleighCloud(buf, count) {
  const n = new DataView(buf).getUint32(0, true);
  const P = new Float32Array(buf, 4, n * 3);
  const ids = new Uint8Array(buf, 4 + n * 12, n);
  const groups = {};
  for (let i = 0; i < n; i++) {
    const seg = ids[i] >> 4, part = ids[i] & 15;
    const key = seg >= SEG.farUpper ? 'arm' + part : seg === SEG.head && part === 3 ? 'beard' : part;
    (groups[key] ||= []).push(i);
  }
  const quota = [
    ...Object.entries(SLEIGH_PARTS),
    ['beard', BEARD],
    ...Object.entries(ARM_PARTS).map(([id, v]) => ['arm' + id, v]),
  ];
  const total = quota.reduce((t, [, p]) => t + p[2], 0);
  const picked = [];
  for (const [key, [c, b, q]] of quota) {
    const list = groups[key] || [];
    const m = Math.min(list.length, Math.round((count * q) / total));
    for (let k = 0; k < m; k++) picked.push([list[k], mix(c, b * rand(0.7, 1))]);
  }
  picked.sort((a, b) => (ids[a[0]] >> 4) - (ids[b[0]] >> 4));
  const pos = new Float32Array(picked.length * 3), col = new Float32Array(picked.length * 3);
  const segs = Array.from({ length: 8 }, () => [0, 0]);
  picked.forEach(([i, c], k) => {
    pos.set([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], k * 3);
    col.set(c, k * 3);
    const s = segs[ids[i] >> 4];
    if (s[1] === 0) s[0] = k;
    s[1] = k + 1;
  });
  return { n: picked.length, pos, col, segs };
}

// ---------- 驯鹿：蒙皮网格上的固定采样点 ----------
// keep(x, y, z)：可选，只保留落在某个区域里的点（坐标是模型站立时的位置）
function deerPattern(meshes, count, keep = null) {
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
  for (let tries = 0; out.length < count && tries < (keep ? 400000 : count); tries++) {
    const r = Math.random() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid][4] < r) lo = mid + 1; else hi = mid; }
    let u = Math.random(), v = Math.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const [mi, a, b, c] = tris[lo];
    if (keep) {
      if (!meshes[mi].isSkinnedMesh) continue;
      const pos = meshes[mi].geometry.attributes.position;
      A.fromBufferAttribute(pos, a); B.fromBufferAttribute(pos, b); C.fromBufferAttribute(pos, c);
      A.multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(C, v);
      if (!keep(A)) continue;
    }
    out.push([mi, a, b, c, u, v]);
  }
  return out;
}

export async function buildTeam(count, modelUrl, sleighUrl) {
  const [gltf, sleighBuf] = await Promise.all([
    new GLTFLoader().loadAsync(modelUrl),
    fetch(sleighUrl).then((r) => r.arrayBuffer()),
  ]);
  return buildTeamFrom(gltf, count, sleighBuf);
}

// ---------- 驯鹿的腿 ----------
// 模型自带的动画里，蹄子是单独的 IK 骨骼，不跟着腿走；腿一拉长蹄子就掉在半路。
// 所以这里不用自带动画：从大腿根开始一段接一段往下算，每段给一个角度，蹄子永远接在腿的末端。
// 坐标是骨架空间：x 左右，y 向后，z 向上。每段：[骨骼（可以几根一起动）, 拉长, 变细]
const LEGS = [
  { side: 'L', at: 0.0, front: true }, { side: 'R', at: 0.55, front: true },
  { side: 'L', at: 0.35, front: false }, { side: 'R', at: -0.15, front: false },
].map(({ side, at, front }) => ({
  at,
  angles: front ? frontLeg : hindLeg,
  root: (front ? 'FrontShoulder' : 'BackShoulder') + side,
  segs: front
    ? [[['FrontUpperLeg'], 1.4, 0.66], [['FrontLowerLeg'], 1.5, 0.62], [['IKFrontLeg', 'FF'], 1.25, 0.78]]
    : [[['BackLeg'], 1.08, 0.86], [['BackUpperLeg'], 1.3, 0.64], [['BackLowerLeg'], 1.35, 0.62], [['IKBackLeg', 'FFB'], 1.25, 0.78]],
})).map((leg) => ({ ...leg, segs: leg.segs.map(([names, long, thin]) => ({ names: names.map((n) => n + leg.root.slice(-1)), long, thin })) }));

function makeLegRig(root, skeleton) {
  const idx = (name) => skeleton.bones.findIndex((b) => b.name === name);
  const restOf = (i) => skeleton.boneInverses[i].clone().invert();
  return LEGS.map((leg) => {
    const segs = leg.segs.map((s) => {
      const bones = s.names.map(idx);
      return { ...s, bones, rest: bones.map(restOf), joint: new THREE.Vector3().setFromMatrixPosition(restOf(bones[0])) };
    });
    // 每段的方向：指向下一个关节；蹄子指向蹄尖
    segs.forEach((s, k) => {
      const next = k + 1 < segs.length ? segs[k + 1].joint : new THREE.Vector3().setFromMatrixPosition(s.rest[1]);
      s.dir = next.clone().sub(s.joint).setX(0).normalize();
    });
    return { ...leg, segs, rootIdx: idx(leg.root) };
  });
}

const mA = new THREE.Matrix4(), mInv = new THREE.Matrix4(), mD = new THREE.Matrix4();
const joint = new THREE.Vector3(), step = new THREE.Vector3();
function poseLegs(d, th) {
  const { skeleton, armature } = d;
  mA.copy(armature.matrixWorld);
  mInv.copy(mA).invert();
  for (const leg of d.legs) {
    const ang = leg.angles(th - leg.at);
    // 大腿根跟着躯干走
    mD.multiplyMatrices(skeleton.bones[leg.rootIdx].matrixWorld, skeleton.boneInverses[leg.rootIdx]).premultiply(mInv);
    joint.copy(leg.segs[0].joint).applyMatrix4(mD);
    leg.segs.forEach((s, k) => {
      // 先沿腿的方向拉长、垂直方向变细，再在前后平面里转 ang
      const { y: dy, z: dz } = s.dir, e = s.long - s.thin;
      const yy = s.thin + e * dy * dy, yz = e * dy * dz, zz = s.thin + e * dz * dz;
      const c = Math.cos(-ang[k]), n = Math.sin(-ang[k]);
      const J = s.joint;
      const r11 = c * yy - n * yz, r12 = c * yz - n * zz, r21 = n * yy + c * yz, r22 = n * yz + c * zz;
      mD.set(
        s.thin, 0, 0, joint.x - s.thin * J.x,
        0, r11, r12, joint.y - (r11 * J.y + r12 * J.z),
        0, r21, r22, joint.z - (r21 * J.y + r22 * J.z),
        0, 0, 0, 1,
      );
      if (k + 1 < leg.segs.length) step.copy(leg.segs[k + 1].joint).applyMatrix4(mD);
      mD.premultiply(mA);
      s.bones.forEach((b, q) => skeleton.bones[b].matrixWorld.multiplyMatrices(mD, s.rest[q]));
      joint.copy(step);
    });
  }
}

// 圣诞老人手臂的关节（雪橇坐标系），和 tools/gen-sleigh.mjs 里雕刻的位置一致
const ARM = (s) => ({ shoulder: new THREE.Vector3(-0.48, 1.0, s * 0.5), elbow: new THREE.Vector3(-0.12, 0.62, s * 0.6), hand: new THREE.Vector3(0.58, 0.82, s * 0.29) });
const HIP = new THREE.Vector3(-0.4, 0.1, 0), NECK = new THREE.Vector3(-0.36, 1.22, 0);

export function buildTeamFrom(gltf, count, sleighBuf) {
  const DEER_N = Math.floor(count * 0.168);
  const HARNESS_N = 700; // 每只鹿身上的挽具：颈圈 + 肚带
  const REIN_N = Math.floor(count * 0.045);
  const STATIC_N = count - DEER_N * 3 - REIN_N;

  // 三只驯鹿：前后错开，越往前越高，左右略微交错；步子依次错开，像波浪一样传过去
  const holder = new THREE.Group();
  const layout = [
    { x: -0.4, y: -1.75, z: 0.15, phase: 0.0 },
    { x: 3.7, y: -1.35, z: -0.25, phase: 0.3 },
    { x: 7.8, y: -0.95, z: 0.2, phase: 0.62 },
  ];
  const PIVOT = 1.55; // 躯干中心离脚底的高度，俯仰绕着这里转
  const deer = layout.map((L) => {
    const root = SkeletonUtils.clone(gltf.scene);
    root.scale.setScalar(0.62);
    root.rotation.y = Math.PI / 2; // 模型朝 +Z，转成朝 +X 飞行
    root.position.y = -PIVOT;
    const pivot = new THREE.Group();
    pivot.add(root);
    holder.add(pivot);
    const meshes = [];
    root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    meshes.sort((a, b) => a.name.localeCompare(b.name));
    const skeleton = meshes.find((m) => m.isSkinnedMesh).skeleton;
    skeleton.pose(); // 从站立姿势开始摆
    const bone = (n) => root.getObjectByName(n);
    // 体态修饰：脖子拉长、昂首，再按蒙皮权重把躯干往脊柱收窄，整体更像纤细灵活的鹿
    const moving = {};
    for (const n of ['Torso', 'Torso2', 'Neck1', 'Neck2', 'Head', 'Tail1', 'Tail2']) { const b = bone(n); moving[n] = { b, q: b.quaternion.clone() }; }
    moving.Torso.b.scale.set(1, BODY_LONG, 1);
    moving.Neck1.b.scale.set(0.78, NECK_LONG, 0.82);
    moving.Head.b.scale.setScalar(HEAD_SCALE);
    // 鹿角：参考图里的鹿角高大、向后扬起
    root.traverse((o) => { if (o.isMesh && o.name.includes('Horn')) { o.scale.multiplyScalar(HORN_SCALE); o.rotateX(HORN_TILT); } });
    const torsoBones = SLIM_BONES.map(bone);
    const torsoW = meshes.map((m) => {
      if (!m.isSkinnedMesh) return null;
      const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      const bones = m.skeleton.bones;
      const n = si.count;
      // 每个顶点在各根躯干骨上的权重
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
    return { L, pivot, meshes, moving, skeleton, armature: bone('AnimalArmature'), legs: makeLegRig(root, skeleton), torsoBones, torsoW, torsoPos: torsoBones.map(() => new THREE.Vector3()), cache: meshes.map((m) => new Float32Array(m.geometry.attributes.position.count * 3)) };
  });

  // 挽具：在鹿身表面上取一圈点（站立时的坐标：y 向后，z 向上），会跟着身体一起动
  const collar = deerPattern(deer[0].meshes, HARNESS_N >> 1, (p) => Math.abs((p.y + 0.0146) * -0.57 + (p.z - 0.0262) * 0.82) < 0.0004 && Math.hypot(p.y + 0.0146, p.z - 0.0262) < 0.009);
  const girth = deerPattern(deer[0].meshes, HARNESS_N >> 1, (p) => Math.abs(p.y + 0.0062) < 0.0004 && p.z > 0.014);
  const pattern = [...deerPattern(deer[0].meshes, DEER_N - collar.length - girth.length), ...collar, ...girth];
  const bodyN = pattern.length - collar.length - girth.length;
  const deerColors = pattern.map(([mi], k) => {
    if (k >= bodyN) return mix(PALETTE.gold, rand(0.4, 0.7));
    const name = deer[0].meshes[mi].name;
    if (name.includes('Horn')) return mix(Math.random() < 0.7 ? PALETTE.gold : PALETTE.softPink, rand(0.4, 0.7));
    return mix(Math.random() < 0.55 ? PALETTE.softPink : Math.random() < 0.6 ? PALETTE.pink : PALETTE.white, rand(0.55, 1));
  });

  // 雪橇：放在驯鹿后面
  const SLEIGH_X = -6.1, SLEIGH_Y = -0.3;
  const st = sampleSleighCloud(sleighBuf, STATIC_N);
  // 上身的点越高越跟着身体晃，坐着的部分不动；帽子越靠近绒球甩得越厉害
  const soft = new Float32Array(st.n);
  for (let k = st.segs[SEG.body][0]; k < st.segs[SEG.body][1]; k++) soft[k] = smoothstep(0.1, 0.75, st.pos[k * 3 + 1]);
  for (let k = st.segs[SEG.hat][0]; k < st.segs[SEG.hat][1]; k++) soft[k] = smoothstep(0.15, 0.62, -0.2 - st.pos[k * 3]) * smoothstep(1.85, 2.15, st.pos[k * 3 + 1]);

  const total = DEER_N * 3 + REIN_N + st.n;
  const pos = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  // 颜色：驯鹿 ×3、缰绳、雪橇
  let o = 0;
  for (let d = 0; d < 3; d++) for (let k = 0; k < DEER_N; k++, o++) col.set(deerColors[k], o * 3);
  for (let k = 0; k < REIN_N; k++, o++) col.set(mix(PALETTE.gold, rand(0.6, 0.9)), o * 3);
  col.set(st.col, o * 3);

  // 缰绳：左右各一条，从手里出发，依次穿过每只鹿肚带侧面的环
  const reinSeeds = Array.from({ length: REIN_N }, () => [Math.random() * 3, Math.random() < 0.5 ? 0 : 1, rand(-0.022, 0.022), rand(-0.022, 0.022)]);
  const rings = deer.map(() => [new THREE.Vector3(), new THREE.Vector3()]);
  let ringIdx = null; // 肚带上最靠外的两个点，第一次算出位置后确定
  const v = new THREE.Vector3();

  const hands = [new THREE.Vector3(), new THREE.Vector3()]; // 远的那只手、近的那只手
  const arms = [ARM(-1), ARM(1)].map((a) => ({ ...a, upRest: a.elbow.clone().sub(a.shoulder).normalize(), foreRest: a.hand.clone().sub(a.elbow).normalize(), up: new THREE.Matrix4(), fore: new THREE.Matrix4() }));
  const M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), tmpM = new THREE.Matrix4();
  const q = new THREE.Quaternion(), dir = new THREE.Vector3(), dir2 = new THREE.Vector3(), E = new THREE.Vector3(), eul = new THREE.Euler();
  // 绕 pivot 点旋转 + 平移
  const about = (out, pivot, rx, ry, rz, dx = 0, dy = 0) => {
    out.makeRotationFromEuler(eul.set(rx, ry, rz, 'YZX'));
    v.copy(pivot).applyMatrix4(out);
    return out.setPosition(pivot.x - v.x + dx, pivot.y - v.y + dy, pivot.z - v.z);
  };
  const applyRange = (seg, M) => {
    const e = M.elements, S = st.pos, b = (DEER_N * 3 + REIN_N) * 3;
    for (let k = st.segs[seg][0]; k < st.segs[seg][1]; k++) {
      const j = k * 3, x = S[j], y = S[j + 1], z = S[j + 2];
      pos[b + j] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pos[b + j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pos[b + j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  };

  function updateDeer(t) {
    for (const d of deer) {
      const th = phase(t, d.L.phase);
      const b = bodyMotion(th);
      const [wy, slope] = teamWave(d.L.x, t);
      const pitch = b.pitch + slope;
      d.pivot.position.set(d.L.x, d.L.y + PIVOT + b.lift + wy, d.L.z);
      d.pivot.rotation.z = pitch;
      const m = d.moving;
      for (const k in m) m[k].b.quaternion.copy(m[k].q);
      m.Torso.b.rotateX(b.flex);
      m.Torso2.b.rotateX(b.flex);
      // 身体起伏时脖子和头往反方向补偿，头始终稳稳看着前方
      const calm = b.pitch + b.flex * 2;
      m.Neck1.b.rotateX(NECK_LIFT - calm * 0.5);
      m.Neck2.b.rotateX(NECK_LIFT * 0.4);
      m.Head.b.rotateX(-NECK_LIFT * 1.2 - calm * 0.4);
      m.Tail1.b.rotateX(TAIL_LIFT + b.tail);
      m.Tail2.b.rotateX(b.tail * 0.6);
    }
    holder.updateMatrixWorld(true);
    deer.forEach((d, di) => {
      poseLegs(d, phase(t, d.L.phase));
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
      // 采样点 = 三角形三个顶点按重心坐标插值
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
      if (!ringIdx) {
        ringIdx = [DEER_N - 1, DEER_N - 1];
        for (let k = DEER_N - girth.length; k < DEER_N; k++) {
          if (pos[k * 3 + 2] < pos[ringIdx[0] * 3 + 2]) ringIdx[0] = k;
          if (pos[k * 3 + 2] > pos[ringIdx[1] * 3 + 2]) ringIdx[1] = k;
        }
      }
      rings[di].forEach((r, s) => r.fromArray(pos, (base + ringIdx[s]) * 3));
    });
  }

  function updateSanta(t) {
    const w = waveAmount(t);
    const beat = (t / STRIDE) * Math.PI * 2;
    // 雪橇：跟在鹿后面，随同一条波浪起伏、俯仰
    const [wy, slope] = teamWave(SLEIGH_X, t);
    about(M0, v.set(0, -0.4, 0).clone(), 0.03 * Math.sin(t * 1.1), 0, slope * 1.3 + 0.012 * Math.sin(beat));
    M0.premultiply(tmpM.makeTranslation(SLEIGH_X, SLEIGH_Y + wy, 0));
    applyRange(SEG.sleigh, M0);
    // 上身：驾车时身体微微前倾，跟着鹿的步子一颠一颠；挥手时坐直一些
    const lean = -0.1 + 0.05 * Math.sin(beat) + 0.1 * w;
    about(M1, HIP, 0.03 * Math.sin(t * 1.1 + 0.6), -0.12 * w, lean, 0, 0.018 * Math.sin(beat + 0.8) + 0.012 * w * Math.sin(t * 15)).premultiply(M0);
    const S = st.pos, off = (DEER_N * 3 + REIN_N) * 3;
    for (let k = st.segs[SEG.body][0]; k < st.segs[SEG.body][1]; k++) {
      const j = k * 3, f = soft[k];
      v.set(S[j], S[j + 1], S[j + 2]); dir.copy(v).applyMatrix4(M0); v.applyMatrix4(M1);
      dir.lerp(v, f).toArray(pos, off + j);
    }
    // 头：平时看着前方、偶尔左右看看；挥手时转过来看镜头，轻轻点头
    about(M2, NECK, 0.06 * w * Math.sin(t * 3.7), -0.95 * w - 0.16 * Math.sin(t * 0.8) * (1 - w), 0.04 * Math.sin(beat - 0.6) + 0.05 * w * Math.sin(t * 5)).premultiply(M1);
    applyRange(SEG.head, M2);
    // 帽子：帽尖和绒球被风吹着，比身体慢半拍
    applyRange(SEG.hat, M2);
    const hx = -0.05 + 0.05 * Math.sin(beat * 1.5 - 1), hy = 0.05 + 0.1 * Math.sin(beat - 1.3), hz = 0.08 * Math.sin(t * 2.3);
    for (let k = st.segs[SEG.hat][0]; k < st.segs[SEG.hat][1]; k++) {
      const j = off + k * 3, f = soft[k];
      pos[j] += hx * f; pos[j + 1] += hy * f; pos[j + 2] += hz * f;
    }
    // 手臂：两只手跟着步子收放缰绳；远的那只会高高举起来挥手
    arms.forEach((a, i) => {
      const s = i ? 1 : -1, k = i ? 0 : w;
      const tug = 0.1 * Math.sin(beat + (i ? 0 : 0.5));
      dir.copy(a.upRest); dir.x += tug; dir.y += tug * 0.3;
      dir2.copy(a.foreRest); dir2.x -= tug * 0.3; dir2.y -= tug * 0.5;
      if (k > 0) {
        dir.lerp(v.set(0.86, 0.5, s * 0.4), k);
        dir2.lerp(v.set(0.38 + 0.42 * Math.sin(t * 7), 1, s * 0.08), k);
      }
      dir.normalize(); dir2.normalize();
      q.setFromUnitVectors(a.upRest, dir);
      E.copy(a.elbow).sub(a.shoulder).applyQuaternion(q).add(a.shoulder);
      v.copy(a.shoulder).applyQuaternion(q);
      a.up.makeRotationFromQuaternion(q).setPosition(a.shoulder.x - v.x, a.shoulder.y - v.y, a.shoulder.z - v.z).premultiply(M1);
      q.setFromUnitVectors(a.foreRest, dir2);
      v.copy(a.elbow).applyQuaternion(q);
      a.fore.makeRotationFromQuaternion(q).setPosition(E.x - v.x, E.y - v.y, E.z - v.z).premultiply(M1);
      applyRange(i ? SEG.nearUpper : SEG.farUpper, a.up);
      applyRange(i ? SEG.nearFore : SEG.farFore, a.fore);
      hands[i].copy(a.hand).applyMatrix4(a.fore);
    });
    // 挥手时，远的那条缰绳交到近的那只手里
    hands[0].lerp(hands[1], smoothstep(0, 0.35, w));
  }

  function update(t) {
    updateDeer(t);
    updateSanta(t);
    const rb = DEER_N * 3;
    for (let k = 0; k < REIN_N; k++) {
      const [u, side, jy, jz] = reinSeeds[k];
      const i = Math.min(2, u | 0), s = u - i;
      const a = i ? rings[i - 1][side] : hands[side], b = rings[i][side];
      const belly = Math.sin(s * Math.PI);
      const sag = belly * (0.2 + 0.05 * Math.sin(t * 2 + i)) - belly * 0.05 * Math.sin(s * 9 - t * 7); // 微微下垂，抖动沿着绳子往前传
      const j = (rb + k) * 3;
      pos[j] = a.x + (b.x - a.x) * s;
      pos[j + 1] = a.y + (b.y - a.y) * s - sag + jy;
      pos[j + 2] = a.z + (b.z - a.z) * s + jz;
    }
    return pos;
  }
  update(0);
  return { count: total, pos, col, update };
}
