// 离线生成第 2 幕雪橇和圣诞老人的粒子点云：用带平滑融合的距离场（SDF）雕刻模型，再在表面均匀取点。
// 运行：node tools/gen-sleigh.mjs  → public/models/sleigh.bin
// 文件格式：uint32 点数 N，float32[N*3] 坐标，uint8[N]：低 4 位是部件编号（见 PART，决定颜色），高 4 位是活动部位（见 SEG，决定跟着哪块身体动）
import fs from 'fs';

export const PART = { body: 0, gold: 1, coat: 2, fur: 3, face: 4, dark: 5, sack: 6, giftA: 7, giftB: 8, ribbon: 9, inner: 10 };
// 活动部位：0 雪橇本身不动，其余由 src/team3d.js 每帧驱动。z<0 是离镜头远的那只手（负责挥手），z>0 是近的那只（握缰绳）
export const SEG = { sleigh: 0, body: 1, head: 2, hat: 3, farUpper: 4, farFore: 5, nearUpper: 6, nearFore: 7 };

// ---------- 基础距离函数 ----------
const sqrt = Math.sqrt, abs = Math.abs, min = Math.min, max = Math.max;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const sphere = (x, y, z, cx, cy, cz, r) => sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r;
function ellipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz;
  const k0 = sqrt(a * a + b * b + c * c), k1 = sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
  return k1 < 1e-9 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
// 两端半径不同的胶囊（圆锥台）
function cone(x, y, z, a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return sqrt((px - bx * t) ** 2 + (py - by * t) ** 2 + (pz - bz * t) ** 2) - (ra + (rb - ra) * t);
}
function torus(x, y, z, c, n, R, r) {
  const qx = x - c[0], qy = y - c[1], qz = z - c[2];
  const h = qx * n[0] + qy * n[1] + qz * n[2];
  const rx = qx - n[0] * h, ry = qy - n[1] * h, rz = qz - n[2] * h;
  return sqrt((sqrt(rx * rx + ry * ry + rz * rz) - R) ** 2 + h * h) - r;
}
function roundBox(x, y, z, c, h, r, ry = 0, rz = 0) {
  let px = x - c[0], py = y - c[1], pz = z - c[2];
  if (ry) { const cs = Math.cos(ry), sn = Math.sin(ry); [px, pz] = [px * cs - pz * sn, px * sn + pz * cs]; }
  if (rz) { const cs = Math.cos(rz), sn = Math.sin(rz); [px, py] = [px * cs - py * sn, px * sn + py * cs]; }
  const qx = abs(px) - h[0] + r, qy = abs(py) - h[1] + r, qz = abs(pz) - h[2] + r;
  return sqrt(max(qx, 0) ** 2 + max(qy, 0) ** 2 + max(qz, 0) ** 2) + min(max(qx, qy, qz), 0) - r;
}
// 折线管子：pts=[[x,y,z],...]，半径从 r0 渐变到 r1
function tubeSDF(pts, r0, r1 = r0) {
  const n = pts.length - 1;
  const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { bb[k] = min(bb[k], p[k]); bb[k + 3] = max(bb[k + 3], p[k]); }
  const pad = max(r0, r1) + 0.05;
  return (x, y, z) => {
    if (x < bb[0] - pad || y < bb[1] - pad || z < bb[2] - pad || x > bb[3] + pad || y > bb[4] + pad || z > bb[5] + pad) return 1;
    let d = 1e9;
    for (let i = 0; i < n; i++) d = min(d, cone(x, y, z, pts[i], pts[i + 1], r0 + ((r1 - r0) * i) / n, r0 + ((r1 - r0) * (i + 1)) / n));
    return d;
  };
}
// Catmull-Rom 平滑曲线
function spline(ctrl, per = 12, closed = false) {
  const out = [];
  const n = ctrl.length;
  const get = (i) => (closed ? ctrl[(i + n) % n] : ctrl[clamp(i, 0, n - 1)]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((_, j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  if (!closed) out.push(ctrl[n - 1]);
  return out;
}
// 二维多边形距离（内部为负）
function polySDF(poly) {
  return (x, y) => {
    let d = Infinity, s = 1;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[j];
      const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
      d = min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
      const c1 = y >= ay, c2 = y < by, c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * sqrt(d);
  };
}
// 侧面贴着车身的涡卷花纹（对数螺线）
function spiral(cx, cy, r0, r1, turns, dir = 1, start = 0) {
  const pts = [];
  const steps = Math.round(turns * 40);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + dir * t * turns * Math.PI * 2;
    const r = r1 * Math.pow(r0 / r1, t);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}
const noise = (x, y, z) => Math.sin(x * 9.1 + Math.sin(z * 7.3)) * Math.sin(y * 8.7 + 1.3) * Math.sin(z * 9.7 + x * 3.1);

// ---------- 雪橇车身 ----------
const profile = spline([
  [-1.95, -0.72], [-0.6, -0.74], [0.8, -0.74], [1.55, -0.7], [2.05, -0.5], [2.35, -0.1], [2.48, 0.4], [2.42, 0.82],
  [2.22, 0.98], [1.95, 0.9], [1.45, 0.58], [1.05, 0.36], [0.6, 0.3], [-1.3, 0.3], [-1.62, 0.42], [-1.76, 0.8],
  [-1.86, 1.22], [-2.0, 1.5], [-2.22, 1.56], [-2.38, 1.42], [-2.3, 1.18], [-2.18, 0.7], [-2.14, 0.1], [-2.08, -0.45],
], 10, true);
const prof = polySDF(profile);
const halfW = (x, y) => 0.8 - 0.2 * clamp((x - 1.3) / 1.2, 0, 1) + 0.06 * clamp((y - 0.5) / 0.8, 0, 1) * (x < -1.5 ? 1 : 0) + 0.04 * Math.cos(clamp(y, -0.7, 0.3) * 2.2);
function bodySDF(x, y, z) {
  if (x < -2.6 || x > 2.7 || y < -1 || y > 1.8 || abs(z) > 1.1) return 0.3;
  const r = 0.05;
  const hw = halfW(x, y);
  const wx = prof(x, y) + r, wy = abs(z) - hw + r;
  let d = min(max(wx, wy), 0) + sqrt(max(wx, 0) ** 2 + max(wy, 0) ** 2) - r;
  // 车厢挖空（顶部敞开）
  const cav = max(abs(z) - (hw - 0.09), -0.5 - y, x - 1.0, -1.84 - x);
  d = max(d, -cav);
  return d;
}
// 车厢里的坐垫
const seat = (x, y, z) => roundBox(x, y, z, [-0.55, -0.3, 0], [1.2, 0.2, 0.68], 0.08);

// 金色装饰：沿车身上沿的饰边、侧面涡卷、前后卷头、滑板和支架
const goldParts = [];
const onSide = (pts2, sgn, off = 0.012) => pts2.map(([x, y]) => [x, y, sgn * (halfW(x, y) + off)]);
const rim = spline([[-2.02, 1.5], [-1.86, 1.1], [-1.72, 0.55], [-1.4, 0.32], [0.6, 0.32], [1.1, 0.4], [1.5, 0.62], [1.95, 0.92], [2.25, 0.99]], 14);
const bottomTrim = spline([[-2.06, -0.5], [0.0, -0.55], [1.6, -0.52], [2.1, -0.3], [2.38, 0.1]], 14);
for (const s of [-1, 1]) {
  goldParts.push(tubeSDF(onSide(rim, s), 0.04));
  goldParts.push(tubeSDF(onSide(bottomTrim, s), 0.03));
  // 侧板上的一对 S 形涡卷 + 两侧小涡卷
  goldParts.push(tubeSDF(onSide(spiral(-0.75, -0.12, 0.05, 0.3, 1.6, 1, Math.PI), s), 0.026));
  goldParts.push(tubeSDF(onSide(spiral(0.15, -0.12, 0.05, 0.3, 1.6, -1, 0), s), 0.026));
  goldParts.push(tubeSDF(onSide(spline([[-0.45, -0.12], [-0.15, 0.06], [-0.15, -0.3]], 10), s), 0.022));
  goldParts.push(tubeSDF(onSide(spiral(-1.55, -0.2, 0.04, 0.2, 1.4, -1, Math.PI * 0.5), s), 0.022));
  goldParts.push(tubeSDF(onSide(spiral(1.25, -0.15, 0.04, 0.22, 1.4, 1, Math.PI * 0.5), s), 0.022));
  // 前端和后背顶上的卷头
  goldParts.push(tubeSDF(onSide(spiral(2.15, 0.62, 0.05, 0.3, 1.3, 1, -Math.PI * 0.2), s, 0.02), 0.035));
  goldParts.push(tubeSDF(onSide(spiral(-2.15, 1.3, 0.04, 0.22, 1.3, -1, Math.PI * 1.2), s, 0.02), 0.032));
  // 滑板：后端小卷，前端高高扬起再卷回来
  const runner = spline([[-2.5, -0.82], [-2.38, -1.08], [-2.0, -1.2], [0.0, -1.22], [1.9, -1.2], [2.55, -1.02], [2.95, -0.55], [3.08, 0.05], [2.98, 0.5], [2.72, 0.66], [2.52, 0.5], [2.58, 0.3], [2.75, 0.33]], 14).map(([x, y]) => [x, y, s * 0.74]);
  goldParts.push(tubeSDF(runner, 0.065, 0.045));
  for (const x0 of [-1.55, -0.3, 0.95]) {
    const strut = spline([[x0, -0.68, s * 0.68], [x0 + 0.08, -0.9, s * 0.8], [x0 - 0.02, -1.04, s * 0.78], [x0 + 0.1, -1.2, s * 0.74]], 10);
    goldParts.push(tubeSDF(strut, 0.045, 0.035));
  }
}
goldParts.push(tubeSDF([[-1.5, -1.0, -0.78], [-1.5, -1.0, 0.78]], 0.03));
goldParts.push(tubeSDF([[0.95, -1.0, -0.78], [0.95, -1.0, 0.78]], 0.03));
const goldSDF = (x, y, z) => { let d = 1; for (const f of goldParts) d = min(d, f(x, y, z)); return d; };

// ---------- 圣诞老人（坐姿，面朝 +x）----------
const SX = -0.2; // 整体前后位置
function coatSDF(x, y, z) {
  x -= SX;
  let d = ellipsoid(x, y, z, -0.2, 0.55, 0, 0.5, 0.72, 0.58); // 躯干
  d = smin(d, sphere(x, y, z, 0.05, 0.32, 0, 0.47), 0.3); // 啤酒肚
  d = smin(d, ellipsoid(x, y, z, -0.25, 1.0, 0, 0.36, 0.25, 0.6), 0.25); // 肩膀
  for (const s of [-1, 1]) {
    d = smin(d, cone(x, y, z, [-0.1, -0.05, s * 0.26], [0.6, -0.02, s * 0.28], 0.25, 0.2), 0.12); // 大腿
    d = smin(d, sphere(x, y, z, -0.26, 1.0, s * 0.46, 0.17), 0.12); // 肩头（手臂单独做，见下）
  }
  return d;
}
// 手臂：上臂、前臂、袖口、手套分开雕刻，运行时绕肩膀和手肘转动。关节坐标要和 src/team3d.js 里的 ARM 一致
const upperArm = (s) => (x, y, z) => cone(x - SX, y, z, [-0.28, 1.0, s * 0.5], [0.08, 0.62, s * 0.6], 0.16, 0.14);
const foreArm = (s) => (x, y, z) => cone(x - SX, y, z, [0.08, 0.62, s * 0.6], [0.62, 0.78, s * 0.36], 0.14, 0.115);
const cuff = (s) => (x, y, z) => torus(x - SX, y, z, [0.6, 0.775, s * 0.37], [0.88, 0.26, -s * 0.39], 0.12, 0.052);
// 连指手套：手掌 + 一根大拇指
const glove = (s) => (x, y, z) => {
  x -= SX;
  const d = cone(x, y, z, [0.7, 0.805, s * 0.325], [0.86, 0.85, s * 0.255], 0.105, 0.115);
  return smin(d, cone(x, y, z, [0.7, 0.86, s * 0.32], [0.78, 0.98, s * 0.27], 0.05, 0.045), 0.05);
};
function furSDF(x, y, z) {
  x -= SX;
  let d = cone(x, y, z, [0.2, 1.0, 0], [0.48, 0.05, 0], 0.07, 0.07); // 前襟毛边
  d = min(d, torus(x, y, z, [-0.18, 1.16, 0], [0.25, 1, 0], 0.3, 0.08)); // 领口
  return d;
}
function beardSDF(x, y, z) {
  x -= SX;
  // 胡子：一大团带起伏的胡子 + 两撇八字胡 + 眉毛
  let b = ellipsoid(x, y, z, 0.03, 1.16, 0, 0.27, 0.38, 0.33) + noise(x * 2, y * 2, z * 2) * 0.03;
  for (const s of [-1, 1]) {
    b = smin(b, cone(x, y, z, [0.14, 1.47, s * 0.02], [0.12, 1.42, s * 0.2], 0.06, 0.04), 0.04);
    b = min(b, cone(x, y, z, [0.12, 1.68, s * 0.06], [0.08, 1.69, s * 0.18], 0.028, 0.02));
  }
  return min(b, torus(x, y, z, [-0.1, 1.83, 0], [-0.25, 1, 0], 0.3, 0.08)); // 帽子毛边
}
const pompom = (x, y, z) => sphere(x - SX, y, z, -0.7, 2.12, 0, 0.12); // 帽尖绒球
const hatCurve = spline([[-0.1, 1.85, 0], [-0.17, 2.2, 0], [-0.4, 2.38, 0], [-0.62, 2.28, 0], [-0.7, 2.14, 0]], 8);
const hatTube = tubeSDF(hatCurve, 0.28, 0.04);
const hatSDF = (x, y, z) => hatTube(x - SX, y, z);
function faceSDF(x, y, z) {
  x -= SX;
  let d = sphere(x, y, z, -0.12, 1.56, 0, 0.3);
  d = smin(d, sphere(x, y, z, 0.17, 1.55, 0, 0.075), 0.03); // 鼻子
  for (const s of [-1, 1]) d = smin(d, sphere(x, y, z, 0.08, 1.5, s * 0.15, 0.09), 0.05); // 脸颊
  return d;
}
function darkSDF(x, y, z) {
  x -= SX;
  // 腰带：躯干外面的一圈
  let d = max(abs(y - 0.42) - 0.06, ellipsoid(x, y, z, -0.18, 0.42, 0, 0.66, 0.4, 0.62));
  d = max(d, -ellipsoid(x, y, z, -0.18, 0.42, 0, 0.6, 0.4, 0.56));
  return d;
}
const buckle = (x, y, z) => roundBox(x - SX, y, z, [0.46, 0.42, 0], [0.03, 0.1, 0.11], 0.02);

// ---------- 礼物袋和礼物 ----------
function sackSDF(x, y, z) {
  let d = ellipsoid(x, y, z, -1.3, 0.42, 0.02, 0.48, 0.72, 0.55) + noise(x * 1.6, y * 1.6, z * 1.6) * 0.05;
  d = smin(d, cone(x, y, z, [-1.32, 0.95, 0], [-1.38, 1.25, 0.02], 0.2, 0.1), 0.12);
  d = smin(d, ellipsoid(x, y, z, -1.4, 1.32, 0.02, 0.22, 0.1, 0.26), 0.06); // 袋口散开
  return d;
}
const tie = (x, y, z) => torus(x, y, z, [-1.36, 1.16, 0.01], [-0.15, 1, 0], 0.12, 0.03);
const giftA = (x, y, z) => roundBox(x, y, z, [-1.02, 1.28, 0.3], [0.2, 0.2, 0.2], 0.025, 0.5, -0.25);
const giftB = (x, y, z) => roundBox(x, y, z, [-1.72, 1.12, -0.26], [0.17, 0.17, 0.17], 0.025, -0.3, 0.3);
function ribbonOf(c, h, ry, rz) {
  // 礼物上的十字丝带：贴着盒子的一条窄带
  return (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    { const cs = Math.cos(ry), sn = Math.sin(ry); [px, pz] = [px * cs - pz * sn, px * sn + pz * cs]; }
    { const cs = Math.cos(rz), sn = Math.sin(rz); [px, py] = [px * cs - py * sn, px * sn + py * cs]; }
    const box = roundBox(px, py, pz, [0, 0, 0], [h + 0.012, h + 0.012, h + 0.012], 0.03);
    return max(box, min(abs(px), abs(pz)) - 0.035);
  };
}
const ribA = ribbonOf([-1.02, 1.28, 0.3], 0.2, 0.5, -0.25);
const ribB = ribbonOf([-1.72, 1.12, -0.26], 0.17, -0.3, 0.3);

const parts = [
  [PART.body, bodySDF], [PART.inner, seat], [PART.gold, goldSDF], [PART.sack, sackSDF], [PART.gold, tie],
  [PART.coat, coatSDF, SEG.body], [PART.fur, furSDF, SEG.body], [PART.dark, darkSDF, SEG.body], [PART.gold, buckle, SEG.body],
  [PART.fur, beardSDF, SEG.head], [PART.face, faceSDF, SEG.head], [PART.coat, hatSDF, SEG.hat], [PART.fur, pompom, SEG.hat],
  [PART.coat, upperArm(-1), SEG.farUpper], [PART.coat, foreArm(-1), SEG.farFore], [PART.fur, cuff(-1), SEG.farFore], [PART.dark, glove(-1), SEG.farFore],
  [PART.coat, upperArm(1), SEG.nearUpper], [PART.coat, foreArm(1), SEG.nearFore], [PART.fur, cuff(1), SEG.nearFore], [PART.dark, glove(1), SEG.nearFore],
  [PART.giftA, giftA], [PART.giftB, giftB], [PART.ribbon, ribA], [PART.ribbon, ribB],
];
const sdf = (x, y, z) => { let d = 1e9; for (const [, f] of parts) d = min(d, f(x, y, z)); return d; };
const partAt = (x, y, z) => { let best = 0, bd = 1e9; for (const [id, f, seg = 0] of parts) { const d = f(x, y, z); if (d < bd) { bd = d; best = id | (seg << 4); } } return best; };

// ---------- 表面取点 ----------
const STEP = 0.018, COARSE = 0.12;
const B = [-2.75, -1.4, -1.05, 3.25, 2.55, 1.05];
const out = [];
const e = 0.002;
for (let cx = B[0]; cx < B[3]; cx += COARSE) for (let cy = B[1]; cy < B[4]; cy += COARSE) for (let cz = B[2]; cz < B[5]; cz += COARSE) {
  if (abs(sdf(cx + COARSE / 2, cy + COARSE / 2, cz + COARSE / 2)) > COARSE * 0.9) continue;
  for (let x = cx; x < cx + COARSE - 1e-6; x += STEP) for (let y = cy; y < cy + COARSE - 1e-6; y += STEP) for (let z = cz; z < cz + COARSE - 1e-6; z += STEP) {
    const jx = x + Math.random() * STEP, jy = y + Math.random() * STEP, jz = z + Math.random() * STEP;
    let d = sdf(jx, jy, jz);
    if (abs(d) > STEP * 0.5) continue;
    let px = jx, py = jy, pz = jz;
    for (let it = 0; it < 3; it++) {
      const gx = sdf(px + e, py, pz) - sdf(px - e, py, pz), gy = sdf(px, py + e, pz) - sdf(px, py - e, pz), gz = sdf(px, py, pz + e) - sdf(px, py, pz - e);
      const gl = sqrt(gx * gx + gy * gy + gz * gz) || 1;
      d = sdf(px, py, pz);
      px -= (gx / gl) * d; py -= (gy / gl) * d; pz -= (gz / gl) * d;
    }
    if (abs(sdf(px, py, pz)) > 0.004) continue;
    out.push([px, py, pz, partAt(px, py, pz)]);
  }
}
// 每个部件最多保留多少点（运行时按配额从里面取，够用即可，文件小一些）
const CAP = { [PART.body]: 9000, [PART.inner]: 600, [PART.gold]: 14000, [PART.coat]: 7000, [PART.fur]: 5000, [PART.face]: 1800, [PART.dark]: 2400, [PART.sack]: 3500, [PART.giftA]: 1200, [PART.giftB]: 900, [PART.ribbon]: 1200 };
for (let i = out.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [out[i], out[j]] = [out[j], out[i]]; }
const used = {};
// 手臂面积小，单独计数、全部保留，挥手时才看得清
const kept = out.filter((p) => { const arm = p[3] >> 4 >= SEG.farUpper, id = arm ? 'arm' : p[3] & 15; return (used[id] = (used[id] || 0) + 1) <= (arm ? 12000 : CAP[id]); });
const N = kept.length;
const buf = Buffer.alloc(4 + N * 13);
buf.writeUInt32LE(N, 0);
kept.forEach((p, i) => { buf.writeFloatLE(p[0], 4 + i * 12); buf.writeFloatLE(p[1], 4 + i * 12 + 4); buf.writeFloatLE(p[2], 4 + i * 12 + 8); buf.writeUInt8(p[3], 4 + N * 12 + i); });
fs.writeFileSync(new URL('../public/models/sleigh.bin', import.meta.url), buf);
const counts = {};
for (const p of kept) { const k = `${p[3] & 15}/${p[3] >> 4}`; counts[k] = (counts[k] || 0) + 1; }
console.log('raw', out.length, 'kept', N, JSON.stringify(counts));
