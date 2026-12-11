import * as THREE from 'three';

const VERT = /* glsl */ `
  attribute vec4 aRand;
  uniform float uTime;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uPulse;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = uSize * (0.55 + aRand.x * 0.9) * (1.0 + uPulse * 0.3 * aRand.w);
    gl_PointSize = size * uPixelRatio * (12.0 / -mv.z);
    float tw = 0.6 + 0.4 * sin(uTime * (0.8 + aRand.y * 2.5) + aRand.z * 6.2831);
    vAlpha = tw;
    vColor = color;
  }
`;

const FRAG = /* glsl */ `
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    a = a * a;
    gl_FragColor = vec4(vColor * a * vAlpha * uIntensity, 1.0);
  }
`;

export function makePointsMaterial({ size = 1, intensity = 0.6 } = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: size },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uPulse: { value: 0 },
      uIntensity: { value: intensity },
    },
  });
}

// 主粒子系统：CPU 上做弹簧物理，每帧把位置上传到 GPU。
// 目标位置（targets）由导演模块按场景写入，粒子用弹簧追随，天然形成“聚合/散开”的变形效果。
export class ParticleSystem {
  constructor(N) {
    this.N = N;
    this.pos = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.targets = new Float32Array(N * 3);
    this.col = new Float32Array(N * 3);
    this.targetCol = new Float32Array(N * 3);
    this.rand = new Float32Array(N * 4);
    this.stiff = new Float32Array(N);
    this.dir = new Float32Array(N * 3); // 散开方向
    this.spin = new Uint8Array(N); // 是否参与绕 Y 轴旋转

    for (let i = 0; i < N; i++) {
      for (let k = 0; k < 4; k++) this.rand[i * 4 + k] = Math.random();
      this.stiff[i] = 0.012 + Math.random() * 0.03;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 2 - 1);
      const len = 4 + Math.pow(Math.random(), 0.6) * 12;
      this.dir[i * 3] = Math.cos(th) * Math.sin(ph) * len;
      this.dir[i * 3 + 1] = Math.cos(ph) * len * 0.7;
      this.dir[i * 3 + 2] = Math.sin(th) * Math.sin(ph) * len;
      // 初始：随机散布
      this.pos[i * 3] = (Math.random() - 0.5) * 60;
      this.pos[i * 3 + 1] = (Math.random() - 0.5) * 30 + 5;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * 40 - 5;
      this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setAttribute('aRand', new THREE.BufferAttribute(this.rand, 4));
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 0), 200);
    this.material = makePointsMaterial({ size: 1.0, intensity: 0.42 });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;

    // 每帧参数
    this.scatter = 0; // 0~1：张开手掌时散成星尘
    this.swirl = 0; // 转场时的旋涡能量
    this.spinAngle = 0;
    this.spinCenter = new THREE.Vector3();
    this.hand = new THREE.Vector3();
    this.handStrength = 0;
    this.colorSpeed = 0.035;
    this.stiffMul = 1;
  }

  setTargets(shape, { spin = false, from = 0, to = this.N } = {}) {
    for (let i = from; i < to; i++) {
      const j = i - from;
      this.targets[i * 3] = shape.pos[j * 3];
      this.targets[i * 3 + 1] = shape.pos[j * 3 + 1];
      this.targets[i * 3 + 2] = shape.pos[j * 3 + 2];
      this.targetCol[i * 3] = shape.col[j * 3];
      this.targetCol[i * 3 + 1] = shape.col[j * 3 + 1];
      this.targetCol[i * 3 + 2] = shape.col[j * 3 + 2];
      this.spin[i] = spin ? 1 : 0;
    }
  }

  update(dt, time) {
    const s = Math.min(dt * 60, 3);
    const { N, pos, vel, targets, col, targetCol, stiff, dir, spin, rand } = this;
    const scatter = this.scatter;
    const swirl = this.swirl;
    const ca = Math.cos(this.spinAngle), sa = Math.sin(this.spinAngle);
    const scx = this.spinCenter.x, scz = this.spinCenter.z;
    const hx = this.hand.x, hy = this.hand.y, hz = this.hand.z;
    const hs = this.handStrength;
    const HR2 = 2.8 * 2.8;
    const damp = Math.pow(0.86, s);
    const cs = 1 - Math.pow(1 - this.colorSpeed, s);
    const stiffMul = this.stiffMul;

    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      let tx = targets[i3], ty = targets[i3 + 1], tz = targets[i3 + 2];
      if (spin[i]) {
        const dx = tx - scx, dz = tz - scz;
        tx = scx + dx * ca - dz * sa;
        tz = scz + dx * sa + dz * ca;
      }
      if (scatter > 0.001) {
        const wob = Math.sin(time * 0.6 + rand[i * 4 + 2] * 6.28) * 0.6;
        tx += (dir[i3] + wob) * scatter;
        ty += (dir[i3 + 1] + wob) * scatter;
        tz += dir[i3 + 2] * scatter;
      }
      const px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
      const k = stiff[i] * stiffMul * (1 - scatter * 0.6);
      let ax = (tx - px) * k, ay = (ty - py) * k, az = (tz - pz) * k;
      if (swirl > 0.001) {
        // 绕 Y 轴的旋涡 + 一点上下翻涌
        const r = rand[i * 4 + 1];
        ax += (-(pz - scz)) * 0.004 * swirl * (0.5 + r);
        az += (px - scx) * 0.004 * swirl * (0.5 + r);
        ay += Math.sin(time * 2 + r * 12) * 0.02 * swirl;
      }
      if (hs > 0.001) {
        const dx = px - hx, dy = py - hy, dz = pz - hz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < HR2 && d2 > 0.0001) {
          const f = (1 - d2 / HR2) * 0.06 * hs / Math.sqrt(d2);
          ax += dx * f; ay += dy * f; az += dz * f;
        }
      }
      let vx = (vel[i3] + ax * s) * damp;
      let vy = (vel[i3 + 1] + ay * s) * damp;
      let vz = (vel[i3 + 2] + az * s) * damp;
      vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
      pos[i3] = px + vx * s;
      pos[i3 + 1] = py + vy * s;
      pos[i3 + 2] = pz + vz * s;
      col[i3] += (targetCol[i3] - col[i3]) * cs;
      col[i3 + 1] += (targetCol[i3 + 1] - col[i3 + 1]) * cs;
      col[i3 + 2] += (targetCol[i3 + 2] - col[i3 + 2]) * cs;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.material.uniforms.uTime.value = time;
  }
}
