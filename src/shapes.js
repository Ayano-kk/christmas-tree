// 各幕的粒子目标形状。每个生成函数返回 { pos, col, extra } 三个长度为 N 的数组。
// 坐标单位：地面在 y=0，圣诞树高约 11，镜头看向 (0, 5, 0)。

import { ART_W, ART_H, DEER, drawStatic, drawDetail, legParts } from './sleighArt.js';

export const PALETTE = {
  pink: [1.0, 0.62, 0.78],
  softPink: [1.0, 0.7, 0.84],
  white: [1.0, 0.9, 0.95],
  rose: [1.0, 0.36, 0.6],
  gold: [1.0, 0.84, 0.62],
  lilac: [0.86, 0.7, 1.0],
};

const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

function setCol(col, i, c, jitter = 0.06) {
  col[i * 3] = Math.min(1, c[0] + rand(-jitter, jitter));
  col[i * 3 + 1] = Math.min(1, c[1] + rand(-jitter, jitter));
  col[i * 3 + 2] = Math.min(1, c[2] + rand(-jitter, jitter));
}

function alloc(N) {
  return { pos: new Float32Array(N * 3), col: new Float32Array(N * 3), extra: new Float32Array(N) };
}

// ---------- 星尘（开场）----------
export function starDust(N) {
  const s = alloc(N);
  for (let i = 0; i < N; i++) {
    // 在镜头前方的一个扁球壳里随机分布
    const r = Math.cbrt(Math.random()) * 26 + 4;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(rand(-1, 1));
    s.pos[i * 3] = Math.cos(th) * Math.sin(ph) * r * 1.3;
    s.pos[i * 3 + 1] = 5 + Math.cos(ph) * r * 0.6;
    s.pos[i * 3 + 2] = Math.sin(th) * Math.sin(ph) * r - 6;
    setCol(s.col, i, Math.random() < 0.7 ? PALETTE.softPink : PALETTE.white, 0.08);
  }
  return s;
}

// ---------- 从 2D 画布采样点 ----------
// draw(ctx, W, H) 负责在画布上画白色图形；返回采样后的局部坐标（宽度 = width 世界单位，居中）
export function sampleCanvas(N, W, H, draw, { width, depth = 0.3, step = 2 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  draw(ctx, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const cand = [];
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const a = data[(y * W + x) * 4 + 3];
      if (a > 100) cand.push(x, y);
    }
  }
  const count = cand.length / 2;
  const out = new Float32Array(N * 3);
  if (!count) return out;
  // 计算包围盒，居中
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < count; k++) {
    minX = Math.min(minX, cand[k * 2]); maxX = Math.max(maxX, cand[k * 2]);
    minY = Math.min(minY, cand[k * 2 + 1]); maxY = Math.max(maxY, cand[k * 2 + 1]);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const scale = width / Math.max(1, maxX - minX);
  for (let i = 0; i < N; i++) {
    const k = (Math.random() * count) | 0;
    out[i * 3] = (cand[k * 2] - cx + rand(-step, step) * 0.5) * scale;
    out[i * 3 + 1] = -(cand[k * 2 + 1] - cy + rand(-step, step) * 0.5) * scale;
    out[i * 3 + 2] = rand(-depth, depth);
  }
  return out;
}

const SCRIPT_FONT = "'Great Vibes', 'Snell Roundhand', cursive";
const CJK_FONT = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif";
const hasCJK = (t) => /[　-鿿＀-￯]/.test(t);

function fitFont(ctx, text, maxW, size, family, weight = '') {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 20) {
    s -= 4;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

// ---------- 标题文字 ----------
export function titleText(N, title, { center = [0, 6, 0], width = 22 } = {}) {
  const s = alloc(N);
  const local = sampleCanvas(N, 2000, 520, (ctx, W, H) => {
    const fam = hasCJK(title) ? CJK_FONT : SCRIPT_FONT;
    fitFont(ctx, title, W - 80, hasCJK(title) ? 200 : 300, fam, hasCJK(title) ? '300' : '');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, W / 2, H / 2);
  }, { width, depth: 0.35, step: 2 });
  for (let i = 0; i < N; i++) {
    s.pos[i * 3] = local[i * 3] + center[0];
    s.pos[i * 3 + 1] = local[i * 3 + 1] + center[1];
    s.pos[i * 3 + 2] = local[i * 3 + 2] + center[2];
    const r = Math.random();
    setCol(s.col, i, r < 0.55 ? PALETTE.softPink : r < 0.8 ? PALETTE.pink : r < 0.93 ? PALETTE.white : PALETTE.gold, 0.05);
  }
  return s;
}

// ---------- 祝福文字（两行：To 名字 / 祝福语）----------
export function blessingText(N, name, blessing, { center = [5.5, 6, 0], width = 11 } = {}) {
  const s = alloc(N);
  const line1 = `To ${name}`;
  const local = sampleCanvas(N, 1400, 900, (ctx, W) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const f1 = hasCJK(name) ? `${SCRIPT_FONT}` : SCRIPT_FONT;
    // 第一行：To + 名字（名字含中文时 To 用花体，名字用黑体）
    if (hasCJK(name)) {
      ctx.font = `150px ${SCRIPT_FONT}`;
      const toW = ctx.measureText('To ').width;
      fitFont(ctx, name, W - 200 - toW, 130, CJK_FONT, '400');
      const nameFont = ctx.font;
      const nameW = ctx.measureText(name).width;
      const startX = W / 2 - (toW + nameW) / 2;
      ctx.textAlign = 'left';
      ctx.font = `150px ${SCRIPT_FONT}`;
      ctx.fillText('To ', startX, 260);
      ctx.font = nameFont;
      ctx.fillText(name, startX + toW, 270);
      ctx.textAlign = 'center';
    } else {
      fitFont(ctx, line1, W - 120, 190, f1);
      ctx.fillText(line1, W / 2, 260);
    }
    // 第二行起：祝福语，自动换行
    const fam = hasCJK(blessing) ? CJK_FONT : SCRIPT_FONT;
    const size = hasCJK(blessing) ? 92 : 120;
    ctx.font = `${hasCJK(blessing) ? '300' : ''} ${size}px ${fam}`;
    const lines = wrap(ctx, blessing, W - 140);
    lines.slice(0, 3).forEach((ln, k) => ctx.fillText(ln, W / 2, 500 + k * (size * 1.35)));
  }, { width, depth: 0.25, step: 2 });
  for (let i = 0; i < N; i++) {
    s.pos[i * 3] = local[i * 3] + center[0];
    s.pos[i * 3 + 1] = local[i * 3 + 1] + center[1];
    s.pos[i * 3 + 2] = local[i * 3 + 2] + center[2];
    const r = Math.random();
    setCol(s.col, i, r < 0.55 ? PALETTE.softPink : r < 0.8 ? PALETTE.pink : r < 0.93 ? PALETTE.white : PALETTE.gold, 0.05);
  }
  return s;
}

function wrap(ctx, text, maxW) {
  const cjk = hasCJK(text);
  const tokens = cjk ? [...text] : text.split(' ');
  const lines = [];
  let cur = '';
  for (const t of tokens) {
    const next = cur ? (cjk ? cur + t : cur + ' ' + t) : t;
    if (ctx.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = t;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------- 圣诞老人雪橇 + 驯鹿 ----------
// 从精细剪影上采样：外轮廓密集（发光的描边感）、内部稀疏填充、细节线（缰绳/铃铛/花纹）单独一层。
// 驯鹿的每条腿单独采样并记录腿根位置，飞行时绕腿根摆动，形成奔跑动画。
// 返回 pos（局部坐标）、kind（0 轮廓 1 填充 2 细节）、leg（-1 或腿编号）、deer（-1 或驯鹿编号）、legs（腿的参数）
export function sampleSleigh(N) {
  const W = ART_W, H = ART_H;
  const mask = (draw) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    draw(ctx);
    const d = ctx.getImageData(0, 0, W, H).data;
    const a = new Uint8Array(W * H);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 110 ? 1 : 0;
    return a;
  };
  const stat = mask(drawStatic);
  const detail = mask(drawDetail);
  const parts = legParts();
  const legMasks = parts.map((p) => mask((ctx) => p.draw(ctx)));
  const anyLeg = new Uint8Array(W * H);
  legMasks.forEach((m) => { for (let i = 0; i < m.length; i++) anyLeg[i] |= m[i]; });

  const R = 2; // 轮廓判定的邻域
  const isEdge = (m, x, y) =>
    !m[y * W + x - R] || !m[y * W + x + R] || !m[(y - R) * W + x] || !m[(y + R) * W + x];
  // 候选点：[x, y, kind, leg]
  const cand = [];
  const step = 2;
  for (let y = R; y < H - R; y += step) {
    for (let x = R; x < W - R; x += step) {
      const i = y * W + x;
      if (stat[i]) {
        if (isEdge(stat, x, y)) { if (!anyLeg[i]) cand.push([x, y, 0, -1, 1.0]); }
        else if ((x + y) % 6 === 0) cand.push([x, y, 1, -1, 0.35]);
      }
      if (detail[i]) cand.push([x, y, 2, -1, 0.9]);
      for (let k = 0; k < legMasks.length; k++) {
        const m = legMasks[k];
        if (!m[i] || stat[i]) continue;
        if (isEdge(m, x, y)) cand.push([x, y, 0, k, 1.0]);
        else if ((x + y) % 6 === 0) cand.push([x, y, 1, k, 0.35]);
      }
    }
  }
  // 按权重抽样（累积分布 + 二分）
  const cum = new Float64Array(cand.length);
  let tot = 0;
  for (let k = 0; k < cand.length; k++) { tot += cand[k][4]; cum[k] = tot; }
  const scale = 19 / 1500, cx = W / 2, cy = H / 2 - 20;
  const out = {
    pos: new Float32Array(N * 3),
    kind: new Uint8Array(N),
    leg: new Int8Array(N),
    deer: new Int8Array(N),
    legs: parts.map((p) => ({
      x: (p.pivot[0] - cx) * scale,
      y: -(p.pivot[1] - cy) * scale,
      deer: p.deer,
      back: p.back,
      off: p.off,
    })),
  };
  const deerX = DEER.map(([x]) => x);
  for (let n = 0; n < N; n++) {
    const r = Math.random() * tot;
    let lo = 0, hi = cand.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
    const [x, y, kind, leg] = cand[lo];
    const jx = x + (Math.random() - 0.5) * step, jy = y + (Math.random() - 0.5) * step;
    out.pos[n * 3] = (jx - cx) * scale;
    out.pos[n * 3 + 1] = -(jy - cy) * scale;
    out.pos[n * 3 + 2] = (Math.random() - 0.5) * (kind === 1 ? 0.5 : 0.2);
    out.kind[n] = kind;
    out.leg[n] = leg;
    // 属于哪只驯鹿：腿直接知道；其余按横坐标就近（雪橇部分为 -1）
    if (leg >= 0) out.deer[n] = parts[leg].deer;
    else if (x < 640) out.deer[n] = -1;
    else {
      let best = 0;
      for (let d = 1; d < deerX.length; d++) if (Math.abs(x - deerX[d]) < Math.abs(x - deerX[best])) best = d;
      out.deer[n] = best;
    }
  }
  return out;
}

// ---------- 圣诞树（含粉色爱心、礼物盒、地面光环）----------
// extra[i] = 生长参数 0~1：生长进度超过它时该粒子才上树
export function christmasTree(N, { offset = [0, 0, 0], scale = 1 } = {}) {
  const s = alloc(N);
  const H = 11, R = 4.4;
  const nGarland = Math.floor(N * 0.3);
  const nBody = Math.floor(N * 0.36);
  const nLights = Math.floor(N * 0.05);
  const nHeart = Math.floor(N * 0.06);
  const nGifts = Math.floor(N * 0.06);
  let i = 0;
  const put = (x, y, z, c, g, jitter = 0.06) => {
    s.pos[i * 3] = x * scale + offset[0];
    s.pos[i * 3 + 1] = y * scale + offset[1];
    s.pos[i * 3 + 2] = z * scale + offset[2];
    setCol(s.col, i, c, jitter);
    s.extra[i] = g;
    i++;
  };
  const radiusAt = (h) => {
    // 层次：用正弦做出几层“树枝”的轮廓
    const wave = Math.max(0, Math.sin((h * 5.5 + 0.1) * Math.PI * 2));
    return Math.pow(1 - h, 1.05) * R * (0.82 + 0.28 * wave);
  };

  // 螺旋灯带：两条交错
  for (let k = 0; k < nGarland; k++) {
    // 按周长分配：越往上圈越小，粒子也越少，避免树尖过亮
    const h = 1 - Math.sqrt(1 - Math.random() * 0.97);
    const r = radiusAt(h) * rand(0.97, 1.08) + 0.05;
    const a = h * 7.5 * Math.PI * 2 + (k % 2) * Math.PI + rand(-0.06, 0.06);
    put(Math.cos(a) * r, h * H + 0.3 + rand(-0.06, 0.06), Math.sin(a) * r,
      Math.random() < 0.45 ? PALETTE.white : PALETTE.softPink, h, 0.03);
  }
  // 树身
  for (let k = 0; k < nBody; k++) {
    const h = 1 - Math.sqrt(Math.random());
    const r = radiusAt(h) * Math.pow(Math.random(), 0.35);
    const a = Math.random() * Math.PI * 2;
    put(Math.cos(a) * r, h * H + 0.3 + rand(-0.1, 0.1), Math.sin(a) * r,
      Math.random() < 0.75 ? PALETTE.pink : PALETTE.lilac, h, 0.08);
  }
  // 小彩灯
  for (let k = 0; k < nLights; k++) {
    const h = Math.random() * 0.92;
    const r = radiusAt(h) * rand(0.9, 1.05);
    const a = Math.random() * Math.PI * 2;
    const c = pick([PALETTE.gold, PALETTE.white, PALETTE.rose]);
    // 每盏灯是一小团
    const cx = Math.cos(a) * r, cy = h * H + 0.3, cz = Math.sin(a) * r;
    put(cx + rand(-0.08, 0.08), cy + rand(-0.08, 0.08), cz + rand(-0.08, 0.08), c, Math.min(1, h + 0.05), 0.02);
  }
  // 树顶粉色 3D 爱心：用经典心形曲线做轮廓，向两面鼓起成饱满的立体心
  // （单独记录范围，方便让它自己慢慢摆动，而不是跟着树转成侧面）
  const k = 1.3 / 17; // 心形曲线大约 32 x 29，缩放到宽约 2.4
  const heartY = H + 0.35 + 17 * k;
  s.heartStart = i;
  s.heartCenter = [offset[0], heartY * scale + offset[1], offset[2]];
  const thick = 0.5;
  for (let n = 0; n < nHeart; n++) {
    const t = Math.random() * Math.PI * 2;
    const cx = 16 * Math.pow(Math.sin(t), 3);
    const cy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const r = Math.random();
    let sc, z, col, jit;
    if (r < 0.34) {
      // 轮廓：最亮的一圈
      sc = 1 + (Math.random() - 0.5) * 0.03;
      z = (Math.random() - 0.5) * thick * 0.5;
      col = Math.random() < 0.5 ? PALETTE.softPink : PALETTE.white;
      jit = 0.02;
    } else if (r < 0.88) {
      // 前后两个鼓起的面
      sc = Math.sqrt(Math.random()) * 0.98;
      z = Math.sign(Math.random() - 0.5) * thick * Math.pow(1 - sc * sc, 0.6);
      col = Math.random() < 0.75 ? PALETTE.rose : PALETTE.pink;
      jit = 0.04;
    } else {
      // 内部的柔光
      sc = Math.random() * 0.7;
      z = (Math.random() - 0.5) * thick;
      col = PALETTE.rose;
      jit = 0.05;
    }
    put(cx * sc * k, heartY + cy * sc * k, z, col, 1.0, jit);
  }
  s.heartEnd = i;
  // 礼物盒
  const gifts = [
    { c: [2.6, 0, 1.9], w: 1.3, h: 1.1, col: PALETTE.softPink },
    { c: [-2.8, 0, 1.3], w: 1.0, h: 0.9, col: PALETTE.gold },
    { c: [0.4, 0, 3.1], w: 0.8, h: 0.7, col: PALETTE.lilac },
  ];
  for (let k = 0; k < nGifts; k++) {
    const g = gifts[k % gifts.length];
    const hw = g.w / 2;
    let x, y, z, col = g.col;
    if (Math.random() < 0.3) {
      // 丝带：十字
      if (Math.random() < 0.5) { x = rand(-0.06, 0.06); z = rand(-hw, hw); }
      else { x = rand(-hw, hw); z = rand(-0.06, 0.06); }
      y = Math.random() < 0.5 ? g.h : rand(0, g.h);
      if (y < g.h) { if (Math.abs(x) < 0.1) z = Math.sign(rand(-1, 1)) * hw; else x = Math.sign(rand(-1, 1)) * hw; }
      col = PALETTE.white;
    } else {
      const face = (Math.random() * 5) | 0;
      x = rand(-hw, hw); y = rand(0, g.h); z = rand(-hw, hw);
      if (face === 0) y = g.h; else if (face === 1) x = hw; else if (face === 2) x = -hw; else if (face === 3) z = hw; else z = -hw;
    }
    put(x + g.c[0], y + g.c[1], z + g.c[2], col, 0.05, 0.04);
  }
  // 地面光环（其余全部）
  const rings = [4.9, 6.2, 7.5, 8.8];
  while (i < N) {
    const ring = pick(rings);
    const r = ring + (Math.random() - 0.5) * 0.35;
    const a = Math.random() * Math.PI * 2;
    put(Math.cos(a) * r, 0.02, Math.sin(a) * r, Math.random() < 0.8 ? PALETTE.lilac : PALETTE.white, 0.0, 0.05);
  }
  return s;
}
