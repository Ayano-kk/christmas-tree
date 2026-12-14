// 摄像头手势识别：MediaPipe HandLandmarker 给出手上 21 个关键点，这里只判断几种简单手势。
// 事件：palm（张开手掌）、fist（握拳）、pinch（拇指碰食指）、snap（打响指：拇指和中指捏住后快速弹开）
// 事件在识别到的那一刻触发一次，不需要一直保持手势
// 连续状态：palm（张开手掌）、point（只伸食指）、x/y（手在画面中的位置，已做镜像，0~1）

import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { SnapDetector } from './snap.js';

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
    this.snap = new SnapDetector();
    this.lastVideoTime = -1;
    this.lastDetect = 0;
  }

  async start() {
    if (this.enabled) return true;
    try {
      this.setStatus('正在打开摄像头…');
      this.stream = await navigator.mediaDevices.getUserMedia({
        // 帧率越高，响指那一下越不容易被拍糊；摄像头不支持 60 帧时会自动用 30 帧
        video: { width: 640, height: 480, facingMode: 'user', frameRate: { ideal: 60 } },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      if (!this.landmarker) {
        this.setStatus('正在加载手势模型…');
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
      this.setStatus('把手举到摄像头前');
      return true;
    } catch (e) {
      console.warn('手势不可用', e);
      this.setStatus('摄像头不可用，可以用鼠标和键盘');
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

  setStatus(t) {
    if (this.status) this.status.textContent = t;
  }

  update(now) {
    if (!this.enabled || !this.landmarker || this.video.readyState < 2) return this.state;
    if (now - this.lastDetect < 14) return this.state; // 跟着摄像头帧率走，最多约 60 帧/秒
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
      this.snap.update(now, null); // 丢帧不清空响指的预备状态（弹指那一下画面常常是糊的）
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

    // 打响指：见 snap.js
    const midExt = d(lm[0], lm[12]) / Math.max(1e-4, d(lm[0], lm[10]));
    if (this.snap.update(now, { tm: thumbMiddle, ti: thumbIndex, mid: midExt, fist: rawFist })) this.onEvent('snap');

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
