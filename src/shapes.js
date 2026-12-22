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
    const lines = wrapPhrases(ctx, blessing, W - 140, 3);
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

// 中文祝福语里写了空格时，优先在空格处换行，不把后半句拆开；这样排会超过 maxLines 行时，才按字数换行
function wrapPhrases(ctx, text, maxW, maxLines) {
  const plain = wrap(ctx, text, maxW);
  if (!hasCJK(text) || plain.length < 2) return plain;
  const lines = [];
  for (const part of text.trim().split(/\s+/)) {
    const joined = lines.length ? lines[lines.length - 1] + ' ' + part : part;
    if (lines.length && ctx.measureText(joined).width <= maxW) lines[lines.length - 1] = joined;
    else lines.push(...wrap(ctx, part, maxW));
  }
  return lines.length <= maxLines ? lines : plain;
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

// 粉紫色的冷杉：一层层枝条里深外亮，挂着线描小球和小礼物盒、玫瑰金灯串、发光小光点，铜色树干。
// 枝梢上闪烁的小灯和树身的底色光在 treelight.js，树下的雪地和礼物堆在 snowField()。
const ROSE_GOLD = [1.0, 0.72, 0.6];
const COPPER = [1.0, 0.56, 0.36];
const TREE_ROSE = [1.0, 0.54, 0.8];
// bright：小树的粒子更密、叠起来更亮，用它把整体压暗一点
export function christmasTree(N, { offset = [0, 0, 0], scale = 1, bright = 1 } = {}) {
  const s = alloc(N);
  const H = 11, R = 4.0, BASE = 1.3; // 树冠从 BASE 高度开始，下面露出树干
  const nStroke = Math.floor(N * 0.72);
  const nOrn = Math.floor(N * 0.065);
  const nGift = Math.floor(N * 0.03);
  const nGarland = Math.floor(N * 0.05);
  const nOrb = Math.floor(N * 0.035);
  const nTrunk = Math.floor(N * 0.025);
  const nHeart = Math.floor(N * 0.06);
  let i = 0;
  const put = (x, y, z, c, g, jitter = 0.04, b = 1) => {
    if (i >= N) return;
    b *= bright;
    s.pos[i * 3] = x * scale + offset[0];
    s.pos[i * 3 + 1] = y * scale + offset[1];
    s.pos[i * 3 + 2] = z * scale + offset[2];
    setCol(s.col, i, [c[0] * b, c[1] * b, c[2] * b], jitter);
    s.extra[i] = g;
    i++;
  };
  const crownH = H - BASE + 0.35;
  const radiusAt = (h) => R * Math.pow(1 - h, 1.05);
  const yAt = (h) => BASE + h * crownH;

  // 1) 枝条：一层一层的冷杉枝。每根从树干向外伸、下垂、梢头微微翘起，两侧长满斜向前的针叶；
  //    靠里颜色深、梢头颜色浅而亮（像落了雪），层与层之间留出暗缝，远看就有清楚的树形
  const TIERS = 17;
  const strokes = [];
  let totalLen = 0;
  for (let L = 0; L < TIERS; L++) {
    const f = L / (TIERS - 1);
    const h = 0.015 + 0.93 * Math.pow(f, 0.86);
    const Rt = radiusAt(h) + 0.22;
    const nb = Math.round(9 + 24 * (Rt / R));
    for (let k = 0; k < nb; k++) {
      const a = ((k + rand(-0.32, 0.32)) / nb) * Math.PI * 2 + L * 0.7;
      const hh = Math.max(0.005, h + rand(-0.024, 0.024));
      const r2 = Rt * rand(0.76, 1.12);
      const y0 = yAt(hh) + 0.25;
      const droop = (0.4 + Rt * 0.34) * rand(0.7, 1.25);
      const ca = Math.cos(a), sa = Math.sin(a), rm = r2 * 0.55;
      strokes.push({
        h: hh, a, len: r2 * (0.6 + 0.4 * (Rt / R)), r2,
        P0: [ca * 0.08, y0, sa * 0.08], P1: [ca * rm, y0 - droop * 0.25, sa * rm],
        P2: [ca * r2, y0 - droop, sa * r2], tone: Math.random(),
      });
      totalLen += strokes[strokes.length - 1].len;
    }
  }
  const DEEP = [0.62, 0.12, 0.42], MID = [1.0, 0.36, 0.66], TIP = [1.0, 0.74, 0.88], LILAC = [0.78, 0.46, 1.0];
  const mixc = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  for (const S of strokes) {
    const n = Math.max(6, Math.round((nStroke * S.len) / totalLen));
    const px = -Math.sin(S.a), pz = Math.cos(S.a); // 枝条的侧向
    for (let k = 0; k < n; k++) {
      const t = Math.pow(Math.random(), 0.72);
      const u = 1 - t;
      const q = [0, 1, 2].map((j) => u * u * S.P0[j] + 2 * u * t * S.P1[j] + t * t * S.P2[j]);
      q[1] += 0.28 * Math.pow(t, 5) * (0.4 + S.r2 / R); // 梢头翘起
      let w = 0;
      if (Math.random() < 0.8) {
        // 针叶：从枝上向两侧斜前方伸出，中段最宽、梢头收尖
        const wide = (0.1 + 0.5 * Math.sin(Math.PI * Math.pow(t, 0.75))) * (0.35 + 0.65 * (S.r2 / R)) * 0.95;
        const step = Math.round(Math.random() * 14) / 14;
        w = Math.pow(Math.random(), 0.8);
        const side = Math.random() < 0.5 ? -1 : 1;
        const l = w * wide * (0.8 + 0.2 * step);
        q[0] += px * side * l + Math.cos(S.a) * l * 0.55;
        q[2] += pz * side * l + Math.sin(S.a) * l * 0.55;
        q[1] -= l * 0.28;
      }
      const edge = Math.min(1, t * 0.75 + w * 0.35);
      let c = edge < 0.55 ? mixc(DEEP, MID, edge / 0.55) : mixc(MID, TIP, (edge - 0.55) / 0.45);
      if (S.tone > 0.72) c = mixc(c, LILAC, 0.45);
      const j = 0.018;
      put(q[0] + rand(-j, j), q[1] + rand(-j, j), q[2] + rand(-j, j), c, S.h, 0.03, 0.34 + 0.66 * Math.pow(edge, 1.5));
    }
  }
  // 枝条中段的位置，用来铺一层很柔的底色光，让树身有厚度
  s.mids = strokes.flatMap((S) => [0.35, 0.65, 0.9].map((t) => ({ h: S.h, t, w: S.r2 / R, x: S.P1[0] * 2 * (1 - t) * t + S.P2[0] * t * t, y: S.P0[1] * (1 - t) * (1 - t) + S.P1[1] * 2 * (1 - t) * t + S.P2[1] * t * t, z: S.P1[2] * 2 * (1 - t) * t + S.P2[2] * t * t })));
  s.tips = strokes.map((S) => ({ h: S.h, x: S.P2[0], y: S.P2[1] + 0.1, z: S.P2[2] }));

  // 2) 线描小球：空心球壳（叠加发光后边缘自然更亮，像一圈描边）+ 顶上的小挂钩
  const ornN = 28;
  const perOrn = Math.floor(nOrn / ornN);
  const ornCols = [ROSE_GOLD, PALETTE.white, PALETTE.softPink, PALETTE.gold];
  for (let o = 0; o < ornN; o++) {
    const h = 0.08 + 0.78 * ((o + Math.random() * 0.8) / ornN);
    const a = o * 2.399 + rand(-0.2, 0.2);
    const r = radiusAt(h) * rand(0.82, 0.98) + 0.1;
    const rad = 0.13 + (1 - h) * 0.12;
    const cx = Math.cos(a) * r, cy = yAt(h) - 0.35 - rad, cz = Math.sin(a) * r;
    const c = ornCols[o % ornCols.length];
    for (let k = 0; k < perOrn; k++) {
      const q = Math.random();
      if (q < 0.82) {
        const u = rand(-1, 1), th = Math.random() * Math.PI * 2, sq = Math.sqrt(1 - u * u);
        put(cx + sq * Math.cos(th) * rad, cy + u * rad, cz + sq * Math.sin(th) * rad, c, h, 0.03, 0.55);
      } else if (q < 0.92) {
        // 挂钩：一小段弧
        const th = rand(0, Math.PI);
        put(cx + Math.cos(th) * 0.05, cy + rad + 0.06 + Math.sin(th) * 0.05, cz, c, h, 0.02, 0.8);
      } else {
        // 挂绳
        put(cx, cy + rad + rand(0, 0.35), cz, ROSE_GOLD, h, 0.02, 0.5);
      }
    }
  }

  // 3) 线描小礼物盒：只画 12 条棱和十字丝带
  const giftN = 10;
  const perGift = Math.floor(nGift / giftN);
  for (let g = 0; g < giftN; g++) {
    const h = 0.12 + 0.6 * (g / giftN) + rand(0, 0.05);
    const a = g * 2.0 + 0.7;
    const r = radiusAt(h) * rand(0.8, 0.95) + 0.1;
    const cx = Math.cos(a) * r, cy = yAt(h) - 0.55, cz = Math.sin(a) * r;
    const hs = rand(0.13, 0.19);
    const rot = Math.random() * Math.PI;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const c = g % 2 ? PALETTE.gold : PALETTE.softPink;
    for (let k = 0; k < perGift; k++) {
      let x, y, z, b = 0.6, cc = c;
      const e = Math.random();
      const t = rand(-hs, hs);
      const sx = Math.random() < 0.5 ? -hs : hs, sy = Math.random() < 0.5 ? -hs : hs;
      if (e < 0.75) {
        const axis = (Math.random() * 3) | 0; // 棱
        if (axis === 0) { x = t; y = sx; z = sy; } else if (axis === 1) { x = sx; y = t; z = sy; } else { x = sx; y = sy; z = t; }
      } else {
        // 丝带：每个面上的十字
        cc = PALETTE.white; b = 0.7;
        if (Math.random() < 0.5) { x = 0; y = t; z = sx; } else { x = sx; y = t; z = 0; }
        if (Math.random() < 0.3) { x = t; y = hs; z = 0; }
      }
      put(cx + x * cr - z * sr, cy + y, cz + x * sr + z * cr, cc, h, 0.015, b);
    }
  }

  // 4) 玫瑰金灯串：绕树几圈、在枝间一段段下垂的珠串
  const loops = 6;
  for (let k = 0; k < nGarland; k++) {
    const L = (Math.random() * loops) | 0;
    const h0 = 0.1 + (L / loops) * 0.75;
    const sw = 5 - Math.floor(L / 2);
    const sPos = Math.round(Math.random() * 90) / 90 + rand(-0.002, 0.002); // 珠子之间留空隙
    const a = sPos * Math.PI * 2 + L * 1.3;
    const hh = h0 + sPos * (0.75 / loops) * 0.9;
    const sag = Math.sin(Math.PI * ((sPos * sw) % 1)) * 0.35;
    const r = radiusAt(hh) + 0.12;
    put(Math.cos(a) * r, yAt(hh) - 0.3 - sag, Math.sin(a) * r, ROSE_GOLD, hh, 0.03, 0.95);
  }

  // 5) 发光小光点：一小团很亮的粒子，经过辉光变成柔和的光斑
  const orbN = 80;
  const perOrb = Math.max(1, Math.floor(nOrb / orbN));
  for (let o = 0; o < orbN; o++) {
    const h = Math.random() * 0.92;
    const a = Math.random() * Math.PI * 2;
    const r = radiusAt(h) * rand(0.5, 1.15) + 0.1;
    const cx = Math.cos(a) * r, cy = yAt(h) - rand(0, 0.6), cz = Math.sin(a) * r;
    const c = Math.random() < 0.7 ? PALETTE.white : PALETTE.gold;
    for (let k = 0; k < perOrb; k++) put(cx + rand(-0.04, 0.04), cy + rand(-0.04, 0.04), cz + rand(-0.04, 0.04), c, h, 0.02, 0.6);
  }

  // 6) 铜色树干
  for (let k = 0; k < nTrunk; k++) {
    const y = Math.random() * (BASE + 0.4);
    const a = Math.random() * Math.PI * 2;
    const r = 0.2 * (1 - y / (BASE + 4)) * (Math.random() < 0.8 ? 1 : Math.random());
    put(Math.cos(a) * r, y, Math.sin(a) * r, COPPER, 0, 0.05, 0.4);
  }

  // 树顶粉色 3D 爱心：用经典心形曲线做轮廓，向两面鼓起成饱满的立体心
  // （单独记录范围，方便让它自己慢慢摆动，而不是跟着树转成侧面）
  const k = 1.3 / 17; // 心形曲线大约 32 x 29，缩放到宽约 2.4
  const heartY = H - 0.15 + 17 * k; // 心尖略微插进树梢，不悬空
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
  // 剩下的零头：树脚边很淡的雪光
  while (i < N) {
    const r = 0.8 + Math.sqrt(Math.random()) * 7.5;
    const a = Math.random() * Math.PI * 2;
    const b = Math.random() < 0.06 ? 0.45 : 0.13;
    put(Math.cos(a) * r, 0.02 + rand(0, 0.05), Math.sin(a) * r, Math.random() < 0.5 ? PALETTE.white : TREE_ROSE, 0.0, 0.04, b);
  }
  return s;
}

// 树下礼物：x, z, 边长, 高, 转角, 配色
export const GIFT_SPOTS = [[-4.4, 3.6, 1.7, 1.35, 0.3, 0], [-2.35, 5.0, 1.3, 0.95, -0.25, 1], [2.3, 4.7, 1.5, 1.2, 0.5, 2], [4.6, 3.3, 1.3, 1.8, -0.2, 1], [0.2, 4.5, 1.0, 0.75, 0.15, 3], [-5.9, 1.2, 1.2, 1.7, 0.6, 2], [6.2, 0.9, 1.5, 1.1, -0.5, 0]];
export const GIFT_COLORS = [[1.0, 0.3, 0.55], [1.0, 0.78, 0.5], [0.72, 0.5, 1.0], [1.0, 0.7, 0.84]];

// ---------- 雪地：树下微微隆起的雪坡，树根附近被灯光照亮，远处渐渐隐进夜色 ----------
// scale：配合树的大小，整片雪地和礼物一起缩放
export function snowField(N, { center = [0, 0, 0], scale = 1, dust = 0.2, bright = 1 } = {}) {
  const s = starDust(N);
  for (let i = 0; i < s.col.length; i++) s.col[i] *= 0.4;
  const n = Math.floor(N * (1 - dust));
  const nGift = Math.floor(N * 0.36);
  const at = (j, x, y, z) => { s.pos[j * 3] = x * scale + center[0]; s.pos[j * 3 + 1] = y * scale + center[1]; s.pos[j * 3 + 2] = z * scale + center[2]; };
  let i = 0;
  // 树下的礼物堆：线描的大盒子，棱和丝带最亮，面上稀疏地铺一点颜色
  const GIFTS = GIFT_SPOTS;
  const GC = [[[1.0, 0.3, 0.55], PALETTE.gold], [[1.0, 0.78, 0.5], [1.0, 0.45, 0.68]], [[0.72, 0.5, 1.0], PALETTE.white], [[1.0, 0.7, 0.84], [1.0, 0.3, 0.55]]];
  const perBig = Math.floor(nGift / GIFTS.length);
  for (const [gx, gz, w, hgt, rot, ci] of GIFTS) {
    const cr = Math.cos(rot), sr = Math.sin(rot), [cb, cr2] = GC[ci], W = w / 2;
    for (let k = 0; k < perBig; k++) {
      const e = Math.random();
      let x = rand(-W, W), y = rand(0, hgt), z = rand(-W, W), c = cb, b = 0.5;
      const sg = () => (Math.random() < 0.5 ? -1 : 1);
      if (e < 0.3) { // 棱
        const ax = (Math.random() * 3) | 0;
        if (ax === 0) { y = Math.random() < 0.5 ? 0 : hgt; z = sg() * W; } else if (ax === 1) { x = sg() * W; z = sg() * W; } else { x = sg() * W; y = Math.random() < 0.5 ? 0 : hgt; }
        b = 1;
      } else if (e < 0.62) { // 丝带
        c = cr2; b = 1;
        const o = rand(-0.07, 0.07) * w;
        const f = Math.random();
        if (f < 0.36) { x = o; z = sg() * W; } else if (f < 0.72) { z = o; x = sg() * W; } else if (f < 0.86) { x = o; y = hgt; } else { z = o; y = hgt; }
      } else if (e < 0.74) { // 蝴蝶结
        c = cr2; b = 1;
        const th = Math.random() * Math.PI * 2, sd = sg();
        x = sd * (0.14 + 0.14 * Math.cos(th)) * w * 1.1; y = hgt + (0.11 + 0.1 * Math.sin(th)) * w * 1.1; z = rand(-0.05, 0.05);
      } else { // 面
        const f = (Math.random() * 3) | 0;
        if (f === 0) z = sg() * W; else if (f === 1) x = sg() * W; else y = hgt;
        b = 0.6;
      }
      const X = gx + x * cr - z * sr, Z = gz + x * sr + z * cr;
      at(i, X, y + snowHeight(gx, gz), Z);
      setCol(s.col, i, c.map((v) => v * b * bright), 0.02);
      i++;
    }
  }
  for (; i < n; i++) {
    const r = Math.pow(Math.random(), 0.62) * 24;
    const a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    at(i, x, snowHeight(x, z) + rand(-0.03, 0.05), z);
    const lit = Math.exp(-r / 7);
    const sparkle = Math.random() < 0.035 ? 2.2 : 1;
    const c = [0.55 + 0.45 * lit, 0.6 + 0.02 * lit, 0.95 - 0.12 * lit];
    const b = (0.16 + 0.95 * lit) * sparkle * Math.max(0, 1 - Math.pow(r / 24, 3));
    setCol(s.col, i, c.map((v) => v * b * bright), 0.02);
  }
  return s;
}
export function snowHeight(x, z) {
  const r = Math.hypot(x, z);
  return 0.55 * Math.exp(-(r * r) / 14) - 0.5 + 0.22 * Math.sin(x * 0.42 + 1) * Math.cos(z * 0.37) * Math.min(1, r / 6) - r * 0.02;
}
