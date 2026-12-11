// 圣诞老人雪橇 + 三只驯鹿的剪影。
// drawFill 画实心剪影（用来取外轮廓和内部填充），drawDetail 画内部细节线（缰绳、铃铛、毛边、花纹等）。
// 画布 1700 x 620，朝右飞行。

export const ART_W = 1700;
export const ART_H = 620;

function limb(ctx, pts) {
  // pts: [[x, y, width], ...]，逐段画出粗细渐变的肢体
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0, w0] = pts[i];
    const [x1, y1, w1] = pts[i + 1];
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const a = k / steps, b = (k + 1) / steps;
      ctx.lineWidth = w0 + (w1 - w0) * (a + b) / 2;
      ctx.beginPath();
      ctx.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a);
      ctx.lineTo(x0 + (x1 - x0) * b, y0 + (y1 - y0) * b);
      ctx.stroke();
    }
  }
}

function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}


// 四条腿单独画，方便做奔跑动画。pivot 是腿根（髋/肩）的位置，动画时腿绕它摆动。
// back: 后腿；front: 前腿。两条同侧腿有一点相位差，看起来更自然。
const LEGS = [
  { pts: [[-70, 0, 34], [-104, 26, 17], [-150, 40, 9], [-172, 40, 8]], pivot: [-66, -2], back: true, off: 0 },
  { pts: [[-58, 6, 30], [-90, 40, 15], [-132, 60, 9], [-152, 62, 8]], pivot: [-56, 4], back: true, off: 0.5 },
  { pts: [[42, 8, 24], [70, 34, 14], [100, 24, 9], [114, 34, 8]], pivot: [40, 6], back: false, off: 0 },
  { pts: [[30, 12, 22], [50, 46, 13], [80, 54, 9], [90, 66, 8]], pivot: [30, 10], back: false, off: 0.5 },
];

function deerTransform(ctx, x, y, s) {
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.rotate(-0.08);
}

// ---------- 驯鹿（飞奔姿态，朝右）----------
function reindeerFill(ctx, x, y, s) {
  ctx.save();
  deerTransform(ctx, x, y, s);
  // 躯干：胸、腹、臀三个椭圆连成流线
  ellipse(ctx, 0, -6, 74, 30, -0.04);
  ellipse(ctx, 44, -8, 36, 33, -0.3);
  ellipse(ctx, -56, -10, 40, 31, 0.15);
  // 脖子
  ctx.beginPath();
  ctx.moveTo(22, -30);
  ctx.bezierCurveTo(50, -50, 72, -70, 88, -92);
  ctx.lineTo(112, -70);
  ctx.bezierCurveTo(96, -48, 80, -18, 66, 6);
  ctx.closePath();
  ctx.fill();
  // 头和口鼻
  ellipse(ctx, 104, -84, 27, 15, 0.42);
  ellipse(ctx, 128, -68, 15, 10, 0.35);
  // 耳朵
  ellipse(ctx, 84, -98, 12, 5, 0.6);
  // 尾巴
  ellipse(ctx, -98, -30, 11, 6, -0.7);
  // 鹿角（两支，后一支略错开）
  ctx.strokeStyle = '#fff';
  for (const [dx, dy] of [[0, 0], [-10, 4]]) {
    ctx.save();
    ctx.translate(dx, dy);
    limb(ctx, [[92, -98, 7], [86, -124, 6], [72, -148, 5], [56, -164, 4], [42, -172, 3]]);
    limb(ctx, [[86, -124, 4.5], [100, -146, 3.5], [104, -164, 2.5]]);
    limb(ctx, [[74, -146, 4], [80, -170, 3], [80, -186, 2.5]]);
    limb(ctx, [[60, -161, 3.5], [58, -184, 2.5]]);
    limb(ctx, [[92, -104, 4], [108, -116, 3], [118, -128, 2.5]]);
    ctx.restore();
  }
  ctx.restore();
}

function reindeerDetail(ctx, x, y, s) {
  ctx.save();
  deerTransform(ctx, x, y, s);
  ctx.lineCap = 'round';
  // 项圈和铃铛
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(40, -46);
  ctx.bezierCurveTo(58, -36, 72, -18, 76, -2);
  ctx.stroke();
  for (const [bx, by] of [[50, -36], [62, -24], [72, -10]]) {
    ctx.beginPath();
    ctx.arc(bx + 4, by + 6, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // 胸带和腹带
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-4, -34);
  ctx.bezierCurveTo(-8, -22, -8, -12, -6, -4);
  ctx.stroke();
  // 眼睛与鼻子
  ctx.beginPath();
  ctx.arc(106, -88, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(140, -66, 5, 0, Math.PI * 2);
  ctx.fill();
  // 肚皮的毛边
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-50, 18);
  ctx.bezierCurveTo(-20, 26, 10, 26, 30, 20);
  ctx.stroke();
  ctx.restore();
}

// ---------- 雪橇和圣诞老人 ----------
function sleighFill(ctx) {
  // 礼物袋（在雪橇后部）
  ctx.beginPath();
  ctx.moveTo(150, 330);
  ctx.bezierCurveTo(118, 300, 128, 220, 168, 196);
  ctx.bezierCurveTo(186, 186, 204, 186, 214, 178);
  ctx.bezierCurveTo(224, 172, 236, 178, 232, 190);
  ctx.bezierCurveTo(268, 206, 282, 270, 262, 330);
  ctx.closePath();
  ctx.fill();
  // 袋口露出的礼物
  ctx.save();
  ctx.translate(196, 176);
  ctx.rotate(-0.25);
  ctx.fillRect(-26, -40, 44, 40);
  ctx.restore();
  ctx.save();
  ctx.translate(236, 182);
  ctx.rotate(0.3);
  ctx.fillRect(-14, -30, 28, 30);
  ctx.restore();

  // 圣诞老人：身体（坐姿，上半身在雪橇边缘之上）
  ctx.beginPath();
  ctx.moveTo(268, 340);
  ctx.bezierCurveTo(262, 280, 280, 226, 318, 212);
  ctx.bezierCurveTo(352, 200, 386, 212, 398, 250);
  ctx.bezierCurveTo(408, 282, 404, 316, 396, 340);
  ctx.closePath();
  ctx.fill();
  // 头
  ellipse(ctx, 352, 176, 28, 30);
  // 胡子（饱满的一团）
  ctx.beginPath();
  ctx.moveTo(326, 182);
  ctx.bezierCurveTo(322, 222, 346, 252, 368, 246);
  ctx.bezierCurveTo(390, 240, 392, 206, 382, 180);
  ctx.closePath();
  ctx.fill();
  // 帽子：向后飘
  ctx.beginPath();
  ctx.moveTo(322, 162);
  ctx.bezierCurveTo(318, 120, 290, 106, 262, 116);
  ctx.bezierCurveTo(250, 120, 246, 132, 254, 138);
  ctx.bezierCurveTo(270, 132, 290, 136, 300, 150);
  ctx.lineTo(384, 160);
  ctx.bezierCurveTo(378, 132, 350, 124, 322, 132);
  ctx.closePath();
  ctx.fill();
  ellipse(ctx, 250, 136, 14, 14);
  ellipse(ctx, 352, 158, 36, 11, 0.05);
  // 手臂：向前拉缰绳
  ctx.strokeStyle = '#fff';
  limb(ctx, [[372, 236, 30], [414, 262, 24], [448, 254, 20]]);
  ellipse(ctx, 456, 252, 14, 12);

  // 雪橇车身：后背高高卷起，前端带涡卷
  ctx.beginPath();
  ctx.moveTo(152, 250);
  ctx.bezierCurveTo(122, 232, 100, 252, 112, 276);
  ctx.bezierCurveTo(120, 292, 138, 290, 140, 276);
  ctx.bezierCurveTo(140, 300, 136, 340, 156, 370);
  ctx.bezierCurveTo(176, 398, 214, 404, 252, 404);
  ctx.lineTo(470, 404);
  ctx.bezierCurveTo(520, 404, 556, 380, 566, 340);
  ctx.bezierCurveTo(574, 306, 556, 280, 532, 284);
  ctx.bezierCurveTo(512, 288, 512, 314, 530, 316);
  ctx.bezierCurveTo(526, 334, 500, 344, 470, 342);
  ctx.lineTo(300, 342);
  ctx.bezierCurveTo(250, 342, 214, 318, 196, 286);
  ctx.bezierCurveTo(186, 266, 172, 254, 152, 250);
  ctx.closePath();
  ctx.fill();
  // 滑板与支架
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(116, 452);
  ctx.lineTo(540, 452);
  ctx.bezierCurveTo(600, 452, 628, 418, 618, 386);
  ctx.bezierCurveTo(610, 362, 580, 364, 582, 386);
  ctx.bezierCurveTo(584, 400, 600, 400, 602, 390);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(116, 452);
  ctx.bezierCurveTo(96, 452, 92, 436, 104, 430);
  ctx.stroke();
  ctx.lineWidth = 9;
  for (const [x0, x1] of [[200, 186], [330, 322], [460, 456]]) {
    ctx.beginPath();
    ctx.moveTo(x0, 400);
    ctx.bezierCurveTo(x0 + 6, 420, x1 - 8, 432, x1, 452);
    ctx.stroke();
  }
}

function sleighDetail(ctx) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // 车身侧面的花纹涡卷
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(196, 372);
  ctx.bezierCurveTo(260, 386, 400, 384, 500, 366);
  ctx.stroke();
  for (const cx of [250, 360, 470]) {
    ctx.beginPath();
    ctx.moveTo(cx - 40, 370);
    ctx.bezierCurveTo(cx - 20, 350, cx + 10, 352, cx + 8, 366);
    ctx.bezierCurveTo(cx + 6, 376, cx - 8, 374, cx - 6, 366);
    ctx.stroke();
  }
  // 车沿
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(206, 300);
  ctx.bezierCurveTo(230, 330, 270, 346, 310, 348);
  ctx.lineTo(470, 348);
  ctx.stroke();
  // 帽檐毛边、袖口、衣襟、腰带
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(318, 160); ctx.lineTo(386, 162);
  ctx.moveTo(432, 244); ctx.lineTo(440, 266);
  ctx.stroke();
  // 腰带和带扣（被车沿挡住一半）
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(270, 318); ctx.bezierCurveTo(310, 326, 360, 326, 402, 316);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeRect(350, 310, 20, 18);
  // 眼睛、鼻子、八字胡
  ctx.beginPath();
  ctx.arc(364, 172, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(378, 184, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(378, 192); ctx.bezierCurveTo(366, 200, 352, 198, 344, 190);
  ctx.moveTo(378, 192); ctx.bezierCurveTo(388, 200, 396, 198, 400, 190);
  ctx.stroke();
  ctx.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(338 + k * 10, 196);
    ctx.bezierCurveTo(336 + k * 10, 214, 344 + k * 9, 232, 352 + k * 6, 240);
    ctx.stroke();
  }
  // 礼物袋上的束口和礼物丝带
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(176, 198); ctx.bezierCurveTo(196, 206, 220, 204, 236, 192);
  ctx.stroke();
  ctx.save();
  ctx.translate(196, 176);
  ctx.rotate(-0.25);
  ctx.beginPath();
  ctx.moveTo(-4, -40); ctx.lineTo(-4, 0);
  ctx.moveTo(-26, -20); ctx.lineTo(18, -20);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-12, -46, 9, 5, -0.4, 0, Math.PI * 2);
  ctx.ellipse(4, -46, 9, 5, 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export const DEER = [
  [800, 318, 1.0],
  [1110, 270, 1.02],
  [1420, 220, 1.05],
];

// 静态部分：雪橇、圣诞老人、驯鹿的躯干/头/角
export function drawStatic(ctx) {
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  sleighFill(ctx);
  DEER.forEach(([x, y, s]) => reindeerFill(ctx, x, y, s));
}

// 所有腿：返回 [{ draw(ctx), pivot: [x, y]（画布坐标）, deer, back, off }]
export function legParts() {
  const parts = [];
  DEER.forEach(([x, y, s], d) => {
    LEGS.forEach((leg) => {
      const m = new DOMMatrix().translate(x, y).scale(s, s).rotate((-0.08 * 180) / Math.PI);
      const p = m.transformPoint(new DOMPoint(leg.pivot[0], leg.pivot[1]));
      parts.push({
        deer: d,
        back: leg.back,
        off: leg.off,
        pivot: [p.x, p.y],
        draw(ctx) {
          ctx.save();
          ctx.fillStyle = '#fff';
          ctx.strokeStyle = '#fff';
          deerTransform(ctx, x, y, s);
          limb(ctx, leg.pts);
          ctx.restore();
        },
      });
    });
  });
  return parts;
}

export function drawDetail(ctx) {
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  sleighDetail(ctx);
  DEER.forEach(([x, y, s]) => reindeerDetail(ctx, x, y, s));
  // 缰绳：从手连到每只驯鹿的项圈
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const collar = ([x, y, s]) => [x + 62 * s, y - 34 * s];
  const [ax, ay] = collar(DEER[0]);
  const [bx, by] = collar(DEER[1]);
  const [cx, cy] = collar(DEER[2]);
  ctx.moveTo(462, 250);
  ctx.bezierCurveTo(560, 290, 700, 270, ax, ay);
  ctx.moveTo(ax, ay);
  ctx.bezierCurveTo(960, 220, 1060, 196, bx, by);
  ctx.moveTo(bx, by);
  ctx.bezierCurveTo(1270, 170, 1370, 146, cx, cy);
  ctx.stroke();
}
