// 摄像头手势识别：MediaPipe HandLandmarker 给出手上 21 个关键点，这里只判断几种简单手势。
// 事件：palm（张开手掌）、fist（握拳）、pinch（拇指碰食指）、snap（打响指：拇指和中指捏住后快速弹开）
// 事件在识别到的那一刻触发一次，不需要一直保持手势
// 连续状态：palm（张开手掌）、point（只伸食指）、x/y（手在画面中的位置，已做镜像，0~1）

import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// 手势模型和运行文件放在自己网站的 public/mediapipe/ 里（不从谷歌 / jsDelivr 下载，国内不用 VPN 也能用）
// 版本要和 package.json 里的 @mediapipe/tasks-vision（1.3.0）对应
const LOCAL = new URL('mediapipe/', document.baseURI).href;
const WASM_URL = LOCAL.replace(/\/$/, '');
const MODEL_URL = LOCAL + 'hand_landmarker.task';

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);

export class Gestures {
  constructor({ video, overlay, status, onEvent }) {
    this.video = video;
    this.overlay = overlay;
    this.octx = overlay.getContext('2d');
    this.status = status;
    this.onEvent = onEvent;
    this.enabled = false;
    this.state = { present: false, palm: false, fist: false, pinch: false, point: false, x: 0.5, y: 0.5 };
    this.hold = { palm: 0, fist: 0, pinch: 0, point: 0 };
    this.snapArmed = 0;
    this.snapArmTime = 0;
    this.lastVideoTime = -1;
    this.lastDetect = 0;
  }

  async start() {
    if (this.enabled) return true;
    try {
      this.setStatus('正在打开摄像头…', true);
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      if (!this.landmarker) {
        this.setStatus('正在加载手势模型…', true);
        const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
        this.landmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.5,
        });
      }
      this.overlay.width = 320;
      this.overlay.height = 240;
      this.enabled = true;
      this.setStatus('把手举到摄像头前', true);
      return true;
    } catch (e) {
      console.warn('手势不可用', e);
      this.setStatus('摄像头不可用，可以用鼠标和键盘', true);
      this.stop();
      return false;
    }
  }

  stop() {
    this.enabled = false;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.state.present = false;
    this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }

  // 摄像头画面不显示（只在后台识别手势）。只有打开过程和出错这类提示会在右上角淡入淡出，
  // “握拳”“张开手掌”这类实时状态不再显示，手势反馈交给画面里的光标
  setStatus(t, important = false) {
    if (!this.status || !important) return;
    this.status.textContent = t;
    this.status.classList.add('show');
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => this.status.classList.remove('show'), 2800);
  }

  update(now) {
    if (!this.enabled || !this.landmarker || this.video.readyState < 2) return this.state;
    if (now - this.lastDetect < 30) return this.state; // 约 30 帧/秒
    if (this.video.currentTime === this.lastVideoTime) return this.state;
    this.lastDetect = now;
    this.lastVideoTime = this.video.currentTime;
    let res;
    try {
      res = this.landmarker.detectForVideo(this.video, now);
    } catch (e) {
      return this.state;
    }
    const lm = res.landmarks && res.landmarks[0];
    this.draw(lm);
    if (!lm) {
      this.state.present = false;
      this.state.palm = this.state.fist = this.state.pinch = this.state.point = false;
      this.hold.palm = this.hold.fist = this.hold.pinch = this.hold.point = 0;
      this.snapArmed = 0;
      this.setStatus('未检测到手');
      return this.state;
    }
    this.classify(lm, now);
    return this.state;
  }

  classify(lm, now) {
    const s = this.state;
    const size = d(lm[0], lm[9]) || 0.1;
    const ext = (tip, pip) => d(lm[0], lm[tip]) / Math.max(1e-4, d(lm[0], lm[pip])) > 1.18;
    const curled = (tip, pip) => d(lm[0], lm[tip]) / Math.max(1e-4, d(lm[0], lm[pip])) < 1.0;
    const idx = ext(8, 6), mid = ext(12, 10), ring = ext(16, 14), pinky = ext(20, 18);
    const thumbIndex = d(lm[4], lm[8]) / size;
    const thumbMiddle = d(lm[4], lm[12]) / size;

    const rawPalm = idx && mid && ring && pinky && thumbIndex > 0.45;
    const rawFist = curled(8, 6) && curled(12, 10) && curled(16, 14) && curled(20, 18);
    const rawPinch = thumbIndex < 0.3 && (mid || ring) && !rawFist;
    const rawPoint = idx && !mid && !ring && !pinky;

    // 状态需要连续保持几帧才算数，避免抖动误触发
    const stable = (key, raw, frames = 3) => {
      this.hold[key] = raw ? this.hold[key] + 1 : 0;
      return this.hold[key] >= frames;
    };
    const palm = stable('palm', rawPalm, 2);
    const fist = stable('fist', rawFist, 2);
    const pinch = stable('pinch', rawPinch, 2);
    const point = stable('point', rawPoint, 3);

    if (fist && !s.fist) this.onEvent('fist');
    if (palm && !s.palm) this.onEvent('palm');
    if (pinch && !s.pinch) this.onEvent('pinch');

    // 打响指：拇指和中指先捏住（至少 2 帧），然后 0.4 秒内快速分开
    if (thumbMiddle < 0.32 && !rawFist) {
      this.snapArmed++;
      this.snapArmTime = now;
    } else if (this.snapArmed >= 2 && thumbMiddle > 0.7 && now - this.snapArmTime < 400) {
      this.snapArmed = 0;
      this.onEvent('snap');
    } else if (now - this.snapArmTime > 400) {
      this.snapArmed = 0;
    }

    s.present = true;
    s.palm = palm;
    s.fist = fist;
    s.pinch = pinch;
    s.point = point;
    // 位置：掌心（0、5、9、13、17 的平均），镜像
    const cx = (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
    const cy = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;
    const tx = point ? lm[8].x : cx;
    const ty = point ? lm[8].y : cy;
    s.x += (1 - tx - s.x) * 0.5;
    s.y += (ty - s.y) * 0.5;
    this.setStatus(palm ? '张开手掌' : fist ? '握拳' : pinch ? '捏合' : point ? '指向' : '已检测到手');
  }

  draw(lm) {
    if (!this.showPreview) return; // 预览画面隐藏时不画手部骨架
    const c = this.octx;
    const W = this.overlay.width, H = this.overlay.height;
    c.clearRect(0, 0, W, H);
    if (!lm) return;
    c.strokeStyle = 'rgba(255,180,210,0.9)';
    c.lineWidth = 2;
    c.beginPath();
    for (const [a, b] of CONNECTIONS) {
      c.moveTo(lm[a].x * W, lm[a].y * H);
      c.lineTo(lm[b].x * W, lm[b].y * H);
    }
    c.stroke();
    c.fillStyle = '#fff';
    for (const p of lm) {
      c.beginPath();
      c.arc(p.x * W, p.y * H, 2.5, 0, Math.PI * 2);
      c.fill();
    }
  }
}
