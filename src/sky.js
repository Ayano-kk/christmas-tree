import * as THREE from 'three';

// 背景：远山剪影 + 极光帘幕。都画在包住整个场景的大圆筒内壁上，转动视角时会跟着有视差。

const VERT = `
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// 山脊高度：几组整数频率的正弦叠加，绕一圈首尾相接
const RIDGE = `
float ridge(float th, float base, float ph) {
  return base + 3.2 * sin(3.0 * th + ph) + 2.1 * sin(7.0 * th + 2.3 + ph) + 1.1 * sin(13.0 * th + 0.4 + ph * 2.0)
    + 0.55 * sin(29.0 * th + 1.7 + ph) + 0.25 * sin(61.0 * th + ph * 3.0) + 0.12 * sin(127.0 * th);
}`;

function mountainLayer(radius, base, phase, color, rim) {
  const geo = new THREE.CylinderGeometry(radius, radius, 90, 512, 1, true);
  geo.translate(0, 45 - 40, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uBase: { value: base }, uPhase: { value: phase }, uColor: { value: new THREE.Color(...color) }, uRim: { value: new THREE.Color(...rim) } },
    vertexShader: VERT,
    fragmentShader: `
      uniform float uBase, uPhase; uniform vec3 uColor, uRim; varying vec3 vPos;
      ${RIDGE}
      void main() {
        float th = atan(vPos.x, -vPos.z);
        float r = ridge(th, uBase, uPhase);
        if (vPos.y > r) discard;
        float k = exp(-(r - vPos.y) * 0.5);
        gl_FragColor = vec4(uColor + uRim * k * 0.6, 1.0);
      }`,
    side: THREE.BackSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -20;
  return m;
}

export class Sky {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    // 极光
    const geo = new THREE.CylinderGeometry(72, 72, 110, 512, 1, true);
    geo.translate(0, 35, 0);
    this.aurora = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: `
        uniform float uTime, uIntensity; varying vec3 vPos;
        float curtain(float th, float y, float base, float t, float seed) {
          float b = base + 4.0 * sin(2.0 * th + t * 0.07 + seed) + 2.4 * sin(5.0 * th - t * 0.11 + 1.3 + seed)
            + 1.1 * sin(11.0 * th + t * 0.19 + seed * 2.0);
          float d = y - b;
          // 竖直的光柱：高频条纹缓慢漂移
          float rays = 0.5 + 0.5 * sin(th * 95.0 + 3.0 * sin(th * 7.0 + t * 0.25 + seed) + t * 0.35);
          rays *= 0.55 + 0.45 * sin(th * 41.0 - t * 0.21 + 1.7 + seed);
          rays = 0.25 + 0.75 * rays * rays;
          float lower = smoothstep(-1.2, 0.6, d);
          float fall = exp(-max(d, 0.0) / 10.0);
          float edge = 0.55 + 0.9 * exp(-max(d, 0.0) / 2.2);
          return lower * fall * edge * rays;
        }
        void main() {
          float th = atan(vPos.x, -vPos.z);
          float t = uTime;
          float a1 = curtain(th, vPos.y, 17.0, t, 0.0);
          float a2 = curtain(th + 0.6, vPos.y, 24.0, t * 0.8, 2.1) * 0.55;
          float d = vPos.y - 17.0;
          vec3 green = vec3(0.22, 1.0, 0.62);
          vec3 purple = vec3(0.62, 0.32, 0.95);
          vec3 col = mix(green, purple, smoothstep(4.0, 22.0, d)) * a1 + mix(vec3(0.3, 0.9, 0.8), purple, smoothstep(4.0, 16.0, vPos.y - 24.0)) * a2;
          // 主要在树的后方，两侧渐弱
          float env = 0.25 + 0.75 * smoothstep(-0.3, 0.85, cos(th));
          // 地平线上的天光：让远山成为更暗的剪影
          float glow = smoothstep(-4.0, 6.0, vPos.y) * exp(-max(vPos.y - 6.0, 0.0) / 11.0);
          vec3 sky = mix(vec3(0.012, 0.045, 0.05), vec3(0.03, 0.02, 0.06), smoothstep(6.0, 22.0, vPos.y)) * glow;
          gl_FragColor = vec4((col * uIntensity + sky * (0.2 + 1.6 * uIntensity)) * env, 1.0);
        }`,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.aurora.renderOrder = -15;
    this.group.add(this.aurora);
    // 远山：远处一层略亮带极光的绿色反光，近处一层更暗
    this.group.add(mountainLayer(64, 6.5, 0.0, [0.0018, 0.0019, 0.0042], [0.002, 0.008, 0.007]));
    this.group.add(mountainLayer(56, 1.5, 2.4, [0.0006, 0.0005, 0.0013], [0.0012, 0.0012, 0.003]));
    this.goal = 0.35;
  }
  update(dt, time) {
    const u = this.aurora.material.uniforms;
    u.uTime.value = time;
    u.uIntensity.value += (this.goal - u.uIntensity.value) * Math.min(1, dt * 0.6);
  }
}
