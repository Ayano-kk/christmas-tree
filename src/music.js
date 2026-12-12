// 背景音乐：默认用 Web Audio 实时合成八音盒版的圣诞旋律（Jingle Bells、We Wish You a Merry Christmas，
// 均为公有领域曲目，无版权问题）。如果 content/music 里放了 mp3 并在配置里指定，就改为播放 mp3。
// pulse 值随音符/鼓点跳动，用来让粒子轻微脉动。

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function freq(n) {
  // 例如 'E5'、'F#4'
  const m = /^([A-G])(#|b)?(\d)$/.exec(n);
  let semi = NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (Number(m[3]) + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// [音符, 拍数]
const JINGLE = {
  bpm: 112,
  melody: [
    ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2],
    ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
    ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
    ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
    ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2],
    ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
    ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
    ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4],
  ],
  // 每小节 4 拍的和弦根音
  bass: ['C3', 'C3', 'C3', 'C3', 'F3', 'C3', 'D3', 'G2', 'C3', 'C3', 'C3', 'C3', 'F3', 'C3', 'G2', 'C3'],
  beatsPerBar: 4,
};

const WISH = {
  bpm: 132,
  pickup: 1,
  melody: [
    ['D5', 1],
    ['G5', 1], ['G5', 0.5], ['A5', 0.5], ['G5', 0.5], ['F#5', 0.5],
    ['E5', 1], ['E5', 1], ['E5', 1],
    ['A5', 1], ['A5', 0.5], ['B5', 0.5], ['A5', 0.5], ['G5', 0.5],
    ['F#5', 1], ['D5', 1], ['D5', 1],
    ['B5', 1], ['B5', 0.5], ['C6', 0.5], ['B5', 0.5], ['A5', 0.5],
    ['G5', 1], ['E5', 1], ['D5', 0.5], ['D5', 0.5],
    ['E5', 1], ['A5', 1], ['F#5', 1],
    ['G5', 3],
  ],
  bass: ['G2', 'C3', 'A2', 'D3', 'E3', 'C3', 'D3', 'G2'],
  beatsPerBar: 3,
};

const SONGS = [JINGLE, WISH];

export class Music {
  constructor(mp3Url) {
    this.mp3Url = mp3Url;
    this.pulse = 0;
    this.muted = false;
    this.started = false;
    this.noteTimes = [];
  }

  start() {
    if (this.started) return;
    this.started = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);
    this.master.gain.linearRampToValueAtTime(0.9, this.ctx.currentTime + 2);

    if (this.mp3Url) {
      this.audio = new Audio(this.mp3Url);
      this.audio.loop = true;
      this.audio.crossOrigin = 'anonymous';
      const src = this.ctx.createMediaElementSource(this.audio);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      src.connect(this.analyser);
      this.analyser.connect(this.master);
      this.audio.play().catch(() => {});
      this.lastEnergy = 0;
      return;
    }

    // 合成器：混响
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.8);
    const wet = this.ctx.createGain();
    wet.gain.value = 0.35;
    this.reverb.connect(wet).connect(this.master);
    this.dry = this.ctx.createGain();
    this.dry.gain.value = 0.55;
    this.dry.connect(this.master);
    this.dry.connect(this.reverb);

    this.songIndex = 0;
    this.noteIndex = 0;
    this.nextTime = this.ctx.currentTime + 0.4;
    this.beatPos = 0;
    this.timer = setInterval(() => this.schedule(), 50);
  }

  impulse(sec) {
    const rate = this.ctx.sampleRate;
    const len = rate * sec;
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  bell(f, t, vel = 1) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 1.8);
    g.connect(this.dry);
    // 八音盒音色：基音 + 几个泛音
    [[1, 1], [2, 0.32], [3.01, 0.12], [4.2, 0.06]].forEach(([m, a]) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * m;
      const og = ctx.createGain();
      og.gain.value = a;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + 1.9);
    });
  }

  bassNote(f, t, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.dry);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  schedule() {
    if (!this.ctx) return;
    const ahead = this.ctx.currentTime + 0.25;
    while (this.nextTime < ahead) {
      const song = SONGS[this.songIndex];
      const beat = 60 / song.bpm;
      const [n, beats] = song.melody[this.noteIndex];
      // 每小节开头加低音
      const pick = song.pickup || 0;
      const barPos = this.beatPos - pick;
      if (barPos >= 0 && Math.abs(barPos % song.beatsPerBar) < 1e-6) {
        const bar = Math.round(barPos / song.beatsPerBar);
        const root = song.bass[bar % song.bass.length];
        this.bassNote(freq(root), this.nextTime, beat * song.beatsPerBar * 0.9);
        this.bell(freq(root) * 4, this.nextTime, 0.25);
      }
      this.bell(freq(n), this.nextTime, 1);
      this.noteTimes.push(this.nextTime);
      this.nextTime += beats * beat;
      this.beatPos += beats;
      this.noteIndex++;
      if (this.noteIndex >= song.melody.length) {
        this.noteIndex = 0;
        this.beatPos = 0;
        this.songIndex = (this.songIndex + 1) % SONGS.length;
        this.nextTime += beat * 2; // 两首之间留一点空
      }
    }
  }

  setMuted(m) {
    this.muted = m;
    this.applyGain();
  }

  // 放大的视频有声音时，背景音乐压低
  duck(on) {
    this.ducked = on;
    this.applyGain();
  }

  applyGain() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : this.ducked ? 0.12 : 0.9, t + 0.5);
  }

  update(dt) {
    this.pulse *= Math.pow(0.05, dt); // 快速衰减
    if (!this.ctx || this.muted) return this.pulse;
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.freqData);
      let e = 0;
      for (let i = 1; i < 12; i++) e += this.freqData[i];
      e /= 11 * 255;
      if (e - this.lastEnergy > 0.06) this.pulse = Math.min(1, this.pulse + (e - this.lastEnergy) * 4);
      this.lastEnergy = this.lastEnergy * 0.8 + e * 0.2;
    } else {
      const now = this.ctx.currentTime;
      while (this.noteTimes.length && this.noteTimes[0] <= now) {
        this.noteTimes.shift();
        this.pulse = 1;
      }
    }
    return this.pulse;
  }
}
