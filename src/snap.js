// 打响指识别。真实的响指分两步：
//   1. 预备：拇指指尖压住中指指尖（拇指离中指比离食指更近）
//   2. 弹出：极短时间内（约 0.1 秒）中指猛地甩向掌心、拇指滑开，两指距离突然变大
// 弹出那一下手动得很快，摄像头画面常常是糊的，模型会丢掉 1~3 帧的手。
// 所以这里：丢帧不清空“预备”状态；只要在预备后很短的时间里看到两指已经明显分开，就算一次响指。
// 慢慢松开拇指、捏合后张开手掌、握拳后张开都不算（速度不够，或者不是拇指对中指的预备姿势）。

const ARM_TM = 0.42; // 预备：拇指—中指距离（以手掌大小为单位）小于这个值
const ARM_FRAMES = 2; // 预备姿势至少保持几帧
const FAST_MS = 260; // 手一直在画面里时：从最后一个预备帧到弹开要在这个时间内
const LOST_MS = 650; // 中间丢了帧（手太快画面糊了）时放宽到这个时间
const OPEN_TM = 0.58; // 弹开：拇指—中指距离至少这么大……
const OPEN_JUMP = 0.22; // ……并且比预备时至少大这么多
const CURL_DROP = 0.18; // 或者：中指明显往掌心收（中指伸直程度下降）且两指分开一些
const COOLDOWN_MS = 700; // 两次响指之间至少隔多久

export class SnapDetector {
  constructor() {
    this.reset();
    this.lastSnap = -1e9;
  }

  reset() {
    this.armFrames = 0;
    this.armTime = -1e9; // 最后一个预备帧的时间
    this.armTM = 0; // 预备时的拇指—中指距离
    this.armMid = 0; // 预备时中指的伸直程度
    this.lost = false; // 预备后是否丢过帧
  }

  // f：这一帧的手部特征，没检测到手时传 null
  //   tm：拇指尖—中指尖距离 / 手掌大小
  //   ti：拇指尖—食指尖距离 / 手掌大小
  //   mid：中指伸直程度（腕—中指尖 / 腕—中指第二关节，伸直约 1.3，蜷起 < 1）
  //   fist：是否握拳
  // 返回 true 表示这一帧识别到一次响指
  update(now, f) {
    const since = now - this.armTime;
    if (!f) {
      if (this.armFrames >= ARM_FRAMES && since < LOST_MS) this.lost = true;
      else this.reset();
      return false;
    }
    // 中指要基本伸着（半握拳时拇指也会碰到中指，那不算）
    const armedPose = f.tm < ARM_TM && f.tm <= f.ti * 1.05 && f.mid > 0.95 && !f.fist;
    if (armedPose) {
      // 预备中：记录最紧的那一下
      if (this.armFrames === 0 || since > FAST_MS) { this.armTM = f.tm; this.armMid = f.mid; }
      this.armFrames++;
      this.armTime = now;
      this.armTM = Math.min(this.armTM, f.tm);
      this.armMid = Math.max(this.armMid, f.mid);
      this.lost = false;
      return false;
    }
    if (this.armFrames < ARM_FRAMES) {
      this.armFrames = 0;
      return false;
    }
    const window = this.lost ? LOST_MS : FAST_MS;
    if (since > window) {
      this.reset();
      return false;
    }
    const opened = f.tm > OPEN_TM && f.tm - this.armTM > OPEN_JUMP;
    const flicked = this.armMid - f.mid > CURL_DROP && f.tm - this.armTM > OPEN_JUMP * 0.6;
    if ((opened || flicked) && now - this.lastSnap > COOLDOWN_MS) {
      this.lastSnap = now;
      this.reset();
      return true;
    }
    return false;
  }
}
