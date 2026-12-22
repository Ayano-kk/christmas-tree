// 第 2 幕的动作：驯鹿“腾空飞奔”的步态、圣诞老人挥手的节奏。只有数学，不依赖 three.js。
// 角度约定：弧度，正数 = 腿的下端往前摆，0 = 模型站立时的样子。

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
export const STRIDE = 1.1; // 一个完整的步子用多少秒：比真实奔跑慢，像在空中滑翔

const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const fold = (x) => { const v = (1 + Math.sin(x)) / 2; return v * v; };

// 相位 th = 0：最舒展的腾空，前腿向前探、后腿向后蹬直；th = π：四条腿收到肚子下面
export const phase = (t, offset = 0) => ((t / STRIDE + offset) % 1) * TAU;

// 前腿三段：上臂、小臂、蹄。往前收腿时手腕（前膝）弯起，探出去时伸开
export function frontLeg(th) {
  const upper = 18 + 38 * Math.cos(th);
  const lower = upper - (10 + 84 * fold(-th - 0.3));
  const hoof = lower - (6 + 52 * fold(-th - 0.7));
  return [upper * DEG, lower * DEG, hoof * DEG];
}

// 后腿四段：大腿、小腿、跖骨（飞节以下）、蹄。蹬出去时几段拉成一条斜线，往前收时折叠
export function hindLeg(th) {
  const c = Math.cos(th), f = fold(th - 0.3);
  const thigh = -8 - 40 * c;
  const shin = 14 - 16 * c - 26 * f;
  const cannon = -14 - 46 * c + 12 * f;
  const hoof = cannon - (10 + 38 * f + 24 * Math.max(0, c));
  return [thigh * DEG, shin * DEG, cannon * DEG, hoof * DEG];
}

// 躯干：前腿探出前先抬头，落下时低头；最舒展时飞得最高
export function bodyMotion(th) {
  return {
    pitch: 6 * DEG * Math.cos(th + 1.0),
    lift: 0.17 * Math.cos(th - 0.25),
    flex: 0.06 * Math.cos(th), // 脊柱：舒展时微微下凹，收拢时拱起
    tail: 0.25 * Math.cos(th - 1.2),
  };
}

// 整队沿着一条看不见的波浪飞：领头的先抬升，后面依次跟上。返回 [高度, 坡度]
export function teamWave(x, t) {
  const A = 0.26, k = 0.21, w = 1.35;
  const a = w * t + k * x;
  return [A * Math.sin(a), A * k * Math.cos(a)];
}

// 圣诞老人挥手：雪橇飞到画面中间后开始，挥几下放下，过一会儿再挥。返回 0~1
export function waveAmount(t) {
  if (t < 3.6) return 0;
  const p = (t - 3.6) % 8;
  return smooth(0, 0.8, p) * (1 - smooth(3.4, 4.3, p));
}
