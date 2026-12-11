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

// ---------- 圣诞老人雪橇 + 驯鹿（线稿）----------
export function sleighLocal(N) {
  return sampleCanvas(N, 1500, 560, (ctx) => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;

    // 雪橇：车身
    ctx.beginPath();
    ctx.moveTo(130, 230);
    ctx.bezierCurveTo(120, 300, 160, 340, 230, 345);
    ctx.lineTo(420, 345);
    ctx.bezierCurveTo(470, 345, 485, 300, 470, 265);
    ctx.bezierCurveTo(462, 245, 440, 245, 438, 262);
    ctx.stroke();
    // 车身装饰线
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(150, 290);
    ctx.bezierCurveTo(220, 305, 340, 305, 450, 290);
    ctx.stroke();
    // 滑板（前端卷起）
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(110, 395);
    ctx.lineTo(470, 395);
    ctx.bezierCurveTo(530, 395, 545, 345, 515, 330);
    ctx.bezierCurveTo(495, 322, 488, 345, 505, 350);
    ctx.stroke();
    for (const x of [190, 300, 400]) {
      ctx.beginPath();
      ctx.moveTo(x, 345);
      ctx.lineTo(x - 10, 395);
      ctx.stroke();
    }
    // 礼物袋
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(185, 220, 52, 62, -0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(165, 160); ctx.lineTo(150, 135); ctx.moveTo(172, 160); ctx.lineTo(190, 132);
    ctx.stroke();
    // 圣诞老人：身体
    ctx.beginPath();
    ctx.ellipse(320, 245, 58, 62, 0, 0, Math.PI * 2);
    ctx.stroke();
    // 头
    ctx.beginPath();
    ctx.arc(338, 160, 30, 0, Math.PI * 2);
    ctx.stroke();
    // 帽子
    ctx.beginPath();
    ctx.moveTo(308, 145);
    ctx.bezierCurveTo(320, 95, 370, 80, 405, 112);
    ctx.lineTo(366, 140);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(410, 115, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(305, 142); ctx.lineTo(372, 140);
    ctx.stroke();
    // 胡子
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(322, 175);
    ctx.bezierCurveTo(320, 220, 360, 225, 368, 172);
    ctx.stroke();
    // 手臂拉缰绳
    ctx.beginPath();
    ctx.moveTo(355, 225);
    ctx.bezierCurveTo(390, 230, 410, 215, 430, 205);
    ctx.stroke();
    // 腰带
    ctx.beginPath();
    ctx.moveTo(266, 255); ctx.lineTo(376, 255);
    ctx.stroke();

    // 三只驯鹿
    const deer = [
      [700, 250, 0.95],
      [960, 205, 1.0],
      [1225, 160, 1.05],
    ];
    deer.forEach(([x, y, s]) => drawReindeer(ctx, x, y, s));
    // 缰绳：从圣诞老人的手到每只驯鹿脖子
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(430, 205);
    ctx.bezierCurveTo(540, 230, 620, 230, deer[0][0] + 58, deer[0][1] - 28);
    ctx.moveTo(deer[0][0] + 58, deer[0][1] - 28);
    ctx.bezierCurveTo(800, 205, 880, 185, deer[1][0] + 58, deer[1][1] - 28);
    ctx.moveTo(deer[1][0] + 58, deer[1][1] - 28);
    ctx.bezierCurveTo(1060, 160, 1140, 140, deer[2][0] + 60, deer[2][1] - 30);
    ctx.stroke();
  }, { width: 15, depth: 0.25, step: 2 });
}

function drawReindeer(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6;
  // 身体
  ctx.beginPath();
  ctx.ellipse(0, 0, 70, 30, -0.12, 0, Math.PI * 2);
  ctx.stroke();
  // 脖子
  ctx.beginPath();
  ctx.moveTo(48, -18);
  ctx.bezierCurveTo(62, -40, 70, -60, 78, -78);
  ctx.moveTo(66, 4);
  ctx.bezierCurveTo(80, -20, 92, -45, 100, -66);
  ctx.stroke();
  // 头
  ctx.beginPath();
  ctx.ellipse(100, -86, 22, 14, 0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(124, -76, 5, 0, Math.PI * 2);
  ctx.fill();
  // 耳朵
  ctx.beginPath();
  ctx.moveTo(86, -96); ctx.lineTo(70, -104);
  ctx.stroke();
  // 鹿角
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(92, -98);
  ctx.bezierCurveTo(86, -130, 70, -150, 54, -160);
  ctx.moveTo(84, -126); ctx.lineTo(62, -128);
  ctx.moveTo(74, -144); ctx.lineTo(72, -166);
  ctx.moveTo(100, -100);
  ctx.bezierCurveTo(104, -130, 112, -148, 126, -162);
  ctx.moveTo(106, -130); ctx.lineTo(124, -134);
  ctx.moveTo(114, -148); ctx.lineTo(112, -170);
  ctx.stroke();
  // 腿：飞奔姿态
  ctx.lineWidth = 6;
  ctx.beginPath();
  // 前腿向前伸
  ctx.moveTo(40, 22); ctx.lineTo(78, 46); ctx.lineTo(108, 40);
  ctx.moveTo(28, 26); ctx.lineTo(56, 58); ctx.lineTo(84, 60);
  // 后腿向后蹬
  ctx.moveTo(-42, 20); ctx.lineTo(-80, 40); ctx.lineTo(-116, 52);
  ctx.moveTo(-52, 16); ctx.lineTo(-96, 24); ctx.lineTo(-128, 28);
  ctx.stroke();
  // 尾巴
  ctx.beginPath();
  ctx.moveTo(-68, -10); ctx.lineTo(-84, -22);
  ctx.stroke();
  ctx.restore();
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
    const u = Math.random();
    const h = Math.pow(u, 1.25);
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
  // 树顶粉色 3D 爱心（单独记录范围，方便让它自己慢慢摆动，而不是跟着树转成侧面）
  const heartTop = H + 1.25;
  s.heartStart = i;
  s.heartCenter = [offset[0], heartTop * scale + offset[1], offset[2]];
  let guard = 0;
  for (let k = 0; k < nHeart && guard < 1e6; guard++) {
    const x = rand(-1.3, 1.3), y = rand(-1.3, 1.3), z = rand(-1.3, 1.3);
    // 经典 3D 心形隐式曲面，z 朝上
    const f = Math.pow(x * x + 2.25 * y * y + z * z - 1, 3) - x * x * z * z * z - 0.1125 * y * y * z * z * z;
    if (f <= 0 && f > -0.06) {
      put(x * 0.95, heartTop + z * 0.95, y * 0.95, Math.random() < 0.8 ? PALETTE.rose : PALETTE.softPink, 1.0, 0.05);
      k++;
    }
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
