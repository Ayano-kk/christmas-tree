// 各幕的粒子目标形状。每个生成函数返回 { pos, col, extra } 三个长度为 N 的数组。
// 坐标单位：地面在 y=0，圣诞树高约 11，镜头看向 (0, 5, 0)。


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

export function christmasTree(N, { offset = [0, 0, 0], scale = 1 } = {}) {
  const s = alloc(N);
  const H = 11, R = 4.1;
  const nBranch = Math.floor(N * 0.55);
  const nInner = Math.floor(N * 0.07);
  const nRibbon = Math.floor(N * 0.08);
  const nBeads = Math.floor(N * 0.05);
  const nOrn = Math.floor(N * 0.07);
  const nHeart = Math.floor(N * 0.06);
  let i = 0;
  const put = (x, y, z, c, g, jitter = 0.04, b = 1) => {
    if (i >= N) return;
    s.pos[i * 3] = x * scale + offset[0];
    s.pos[i * 3 + 1] = y * scale + offset[1];
    s.pos[i * 3 + 2] = z * scale + offset[2];
    setCol(s.col, i, [c[0] * b, c[1] * b, c[2] * b], jitter);
    s.extra[i] = g;
    i++;
  };
  // 轮廓：修长的圆锥，下摆微微收进，线条更柔和
  const radiusAt = (h) => R * Math.pow(1 - h, 1.12) * (0.9 + 0.1 * Math.sin(h * Math.PI));
  // 颜色随高度渐变：下方玫瑰粉/淡紫 → 上方柔粉/珍珠白
  const tint = (h, tip) => {
    const lo = Math.random() < 0.7 ? PALETTE.rose : PALETTE.lilac;
    const hi = Math.random() < 0.6 ? PALETTE.softPink : PALETTE.white;
    const m = Math.min(1, h * 0.9 + tip * 0.35);
    return [lo[0] + (hi[0] - lo[0]) * m, lo[1] + (hi[1] - lo[1]) * m, lo[2] + (hi[2] - lo[2]) * m];
  };

  // 1) 层层下垂的枝条：按黄金角排布，每根枝条像一片羽状的冷杉枝，枝尖微微上翘
  const GOLD = Math.PI * (3 - Math.sqrt(5));
  const nBr = 180;
  const branches = [];
  for (let k = 0; k < nBr; k++) {
    // 下半部分枝条更多更密，底部不空
    const h = 0.012 + 0.9 * Math.pow(k / nBr, 1.25);
    const tier = Math.sin(h * 7 * Math.PI * 2) * 0.5 + 0.5; // 隐约分出几层
    const L = radiusAt(h) * (0.86 + 0.16 * tier) * rand(0.94, 1.04);
    // 最下面几层枝条更长、垂得更低，像裙摆一样一直扫到地面
    const skirt = Math.max(0, 1 - h / 0.18);
    branches.push({ h, a: k * GOLD * 3 + rand(-0.1, 0.1), L: L * (1 + skirt * 0.12), y0: h * H + 0.35, droop: 1 + skirt * 1.6 });
  }
  const wsum = branches.reduce((t, b) => t + b.L + 0.2, 0);
  const branchPoint = (b, t, out) => {
    const r = b.L * t;
    const y = Math.max(0.05, b.y0 - b.L * (0.24 * t - 0.15 * t * t) * b.droop); // 先下垂、再轻轻上翘
    out[0] = Math.cos(b.a) * r; out[1] = y; out[2] = Math.sin(b.a) * r;
    return out;
  };
  const tmp = [0, 0, 0];
  for (const b of branches) {
    const n = Math.round((nBranch * (b.L + 0.2)) / wsum);
    const ca = Math.cos(b.a + Math.PI / 2), sa = Math.sin(b.a + Math.PI / 2);
    for (let k = 0; k < n; k++) {
      const t = Math.pow(Math.random(), 0.6);
      branchPoint(b, t, tmp);
      let x = tmp[0], y = tmp[1], z = tmp[2];
      if (Math.random() < 0.82) {
        // 针叶：从主枝两侧斜向外伸出的细枝，越靠外越长，带一点上下起伏，枝条更蓬松
        const side = rand(-1, 1);
        const len = (0.1 + 0.5 * t) * Math.sqrt(Math.random()) * Math.min(1, b.L / 2.2 + 0.4);
        x += (ca * side + Math.cos(b.a) * 0.55) * len;
        z += (sa * side + Math.sin(b.a) * 0.55) * len;
        y += -len * 0.3 + rand(-0.12, 0.1) * t;
      }
      const c = tint(b.h, t);
      put(x, y, z, c, b.h, 0.04, 0.45 + 0.4 * t);
    }
  }
  // 1b) 树冠内部的柔光：让枝条之间不空洞，越靠下越多
  for (let k = 0; k < nInner; k++) {
    const h = Math.pow(Math.random(), 1.6) * 0.85;
    const r = radiusAt(h) * Math.sqrt(Math.random()) * 0.92;
    const a = Math.random() * Math.PI * 2;
    put(Math.cos(a) * r, h * H + 0.2 + rand(-0.2, 0.2), Math.sin(a) * r, tint(h, 0.2), h, 0.05, 0.28);
  }
  // 2) 一条细丝带：均匀绕树 5 圈，按弧长分配粒子，树尖不会更密更亮
  const turns = 5.2;
  for (let k = 0; k < nRibbon; k++) {
    const h = (1 - Math.sqrt(1 - Math.random() * 0.93)) * 0.95 + 0.03;
    const r = radiusAt(h) * 0.96 + 0.18;
    const a = h * turns * Math.PI * 2;
    const w = rand(-0.07, 0.07);
    put(Math.cos(a) * r, h * H + 0.35 - radiusAt(h) * 0.05 + w + rand(-0.02, 0.02), Math.sin(a) * r,
      Math.random() < 0.55 ? PALETTE.white : PALETTE.softPink, h, 0.02, 0.4);
  }
  // 3) 串灯：沿另一条螺旋等距排列的小光珠
  const beadCount = 64;
  const perBead = Math.max(1, Math.floor(nBeads / beadCount));
  for (let bI = 0; bI < beadCount; bI++) {
    const h = 1 - Math.sqrt(1 - ((bI + 0.5) / beadCount) * 0.9);
    const r = radiusAt(h) * 0.98 + 0.12;
    const a = h * turns * Math.PI * 2 + Math.PI;
    const cx = Math.cos(a) * r, cy = h * H + 0.25, cz = Math.sin(a) * r;
    const c = bI % 3 === 0 ? PALETTE.gold : PALETTE.white;
    for (let k = 0; k < perBead; k++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rr = 0.07 * Math.cbrt(Math.random());
      const q = Math.sqrt(1 - u * u);
      put(cx + q * Math.cos(th) * rr, cy + u * rr, cz + q * Math.sin(th) * rr, c, h, 0.02, 0.55);
    }
  }
  // 4) 挂在枝尖的小圆球：空心球壳，配色克制
  const ornN = 34;
  const perOrn = Math.max(1, Math.floor(nOrn / ornN));
  const ornCols = [PALETTE.rose, PALETTE.gold, PALETTE.lilac, PALETTE.white];
  for (let o = 0; o < ornN; o++) {
    const b = branches[Math.floor(((o + 0.5) / ornN) * nBr * 0.92)];
    branchPoint(b, 0.9, tmp);
    const rad = 0.13 + (1 - b.h) * 0.1;
    const cx = tmp[0], cy = tmp[1] - rad - 0.08, cz = tmp[2];
    const c = ornCols[o % ornCols.length];
    for (let k = 0; k < perOrn; k++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
      const q = Math.sqrt(1 - u * u);
      const rr = rad * (Math.random() < 0.85 ? 1 : Math.random());
      put(cx + q * Math.cos(th) * rr, cy + u * rr, cz + q * Math.sin(th) * rr, c, b.h, 0.03, 0.5);
    }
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
  // 5) 地面：两道细光环 + 稀疏的雪地微光（其余全部）
  while (i < N) {
    const r0 = Math.random();
    let r, b, c;
    if (r0 < 0.22) { r = 5.0 + rand(-0.06, 0.06); b = 0.55; c = PALETTE.softPink; }
    else if (r0 < 0.36) { r = 6.6 + rand(-0.05, 0.05); b = 0.4; c = PALETTE.lilac; }
    else if (r0 < 0.6) { r = R * 1.05 * Math.sqrt(Math.random()); b = 0.3; c = Math.random() < 0.6 ? PALETTE.rose : PALETTE.softPink; } // 树下的光晕“树裙”
    else { r = 1.5 + Math.sqrt(Math.random()) * 7; b = 0.22; c = Math.random() < 0.5 ? PALETTE.white : PALETTE.lilac; }
    const a = Math.random() * Math.PI * 2;
    put(Math.cos(a) * r, 0.02 + rand(0, 0.04), Math.sin(a) * r, c, 0.0, 0.04, b);
  }
  return s;
}
