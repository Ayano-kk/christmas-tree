import * as THREE from 'three';
import { makePointsMaterial } from './particles.js';
import { GIFT_SPOTS, GIFT_COLORS, snowHeight } from './shapes.js';

// 树的光：枝梢上一闪一闪的小灯、树身和礼物盒的柔和底色、树和爱心背后的光晕、雪地上映出的一圈暖光。
// 这些不参与粒子的弹簧运动，只是跟着树一起转、一起亮起和熄灭。
const DITHER = 'float n = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 700.0;'; // 加一点噪点，避免暗处渐变出现色带

const LIGHT_COLORS = [[1.0, 0.72, 0.36], [1.0, 0.72, 0.36], [1.0, 0.86, 0.62], [1.0, 0.45, 0.62], [0.8, 0.62, 1.0]];
const WORLD = 1.4; // 雪地和礼物是按大树（TREE_SCALE）的尺寸摆的

// 一块渐变光斑：power 越大越集中，color 可以是随距离变化的表达式（a 从边缘 0 到中心 1）
function glowMesh(size, power, color) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK; varying vec2 vUv; void main(){ ${DITHER} float a = pow(max(0.0, 1.0 - length(vUv)), ${power}); gl_FragColor = vec4(${color} * a * uK + n * a * uK, 1.0); }`,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  m.renderOrder = -10;
  return m;
}

// list：[{ p: [x, y, z], c: [r, g, b], h: 高度（长到这里才亮）, r: 闪烁参数 }]
function glowPoints(list, size, intensity) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list.flatMap((o) => o.p)), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(list.length * 3), 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(new Float32Array(list.flatMap((o) => o.r)), 4));
  const pts = new THREE.Points(geo, makePointsMaterial({ size, intensity }));
  pts.frustumCulled = false;
  pts.userData = { base: new Float32Array(list.flatMap((o) => o.c)), h: new Float32Array(list.map((o) => o.h)), size };
  return pts;
}

function paint(pts, growth, level) {
  const C = pts.geometry.attributes.color, { base, h } = pts.userData;
  for (let i = 0; i < h.length; i++) {
    const on = Math.min(1, Math.max(0, (growth - h[i]) * 9)) * level;
    for (let k = 0; k < 3; k++) C.array[i * 3 + k] = base[i * 3 + k] * on;
  }
  C.needsUpdate = true;
}

const R = Math.random;

export class TreeLight {
  // tree：christmasTree() 的结果；offset、scale 和生成那棵树时一致
  constructor(tree, { offset = [0, 0, 0], scale = 1, count = 300 } = {}) {
    const k = scale / WORLD; // 相对大树的比例
    this.group = new THREE.Group();
    this.group.position.set(...offset);
    this.group.visible = false;
    this.level = 0;
    this.heartOn = 0;
    this.goal = 0;

    const tips = tree.tips.slice().sort(() => R() - 0.5).slice(0, count);
    this.lights = glowPoints(tips.map((t) => {
      const q = 0.86 + R() * 0.14; // 稍微往里收一点，挂在枝上
      return { p: [t.x * q * scale, (t.y + (1 - q) * 2.2) * scale, t.z * q * scale], c: LIGHT_COLORS[(R() * LIGHT_COLORS.length) | 0], h: t.h, r: [0.35 + R() * 0.65, R(), R(), R()] };
    }), 13 * Math.pow(k, 0.7), 0.95);
    this.body = glowPoints(tree.mids.map((t) => {
      const c = R() < 0.25 ? [0.5, 0.2, 0.8] : t.t > 0.8 ? [1.0, 0.36, 0.6] : [0.8, 0.12, 0.42];
      return { p: [t.x * scale, t.y * scale, t.z * scale], c: c.map((v) => v * (0.5 + 0.85 * t.w)), h: t.h, r: [0.4 + R() * 0.6, R() * 0.2, R(), R()] };
    }), 95 * k, 0.035);
    const gifts = [];
    for (const [x, z, w, hgt, , ci] of GIFT_SPOTS) {
      for (let j = 0; j < 14; j++) {
        gifts.push({ p: [(x + (R() - 0.5) * w * 0.7) * k, (snowHeight(x, z) + R() * hgt * 0.95) * k, (z + (R() - 0.5) * w * 0.7) * k], c: GIFT_COLORS[ci], h: 0, r: [0.6, 0.1, R(), R()] });
      }
    }
    this.gifts = glowPoints(gifts, 80 * k, 0.05);
    this.heart = glowMesh(9 * k, '2.4', 'vec3(0.16, 0.03, 0.08)');
    this.heart.position.set(...tree.heartCenter).sub(this.group.position);
    this.halo = glowMesh(32 * k, '2.2', 'vec3(0.02, 0.0045, 0.014)');
    this.halo.position.y = 7.5 * k;
    this.pool = glowMesh(34 * k, '2.6', 'mix(vec3(0.05, 0.022, 0.06), vec3(0.13, 0.05, 0.05), a)');
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.y = -0.3 * k;
    this.group.add(this.halo, this.pool, this.heart, this.body, this.gifts, this.lights);
  }

  // angle：树转到的角度；growth：树长到多高，灯就亮到多高；dim：张开手掌把树打散时，灯跟着暗下去
  update(dt, time, camera, { angle = 0, growth = 1, dim = 0 } = {}) {
    const goal = this.goal * (1 - dim);
    this.level += (goal - this.level) * Math.min(1, dt * (goal < this.level ? 4 : 1.6));
    this.group.visible = this.level > 0.004;
    if (!this.group.visible) return;
    this.lights.rotation.y = this.body.rotation.y = -angle;
    if (Math.abs(growth - this.lastG) > 1e-4 || Math.abs(this.level - this.lastL) > 5e-4 || this.lastG === undefined) {
      this.lastG = growth;
      this.lastL = this.level;
      for (const p of [this.lights, this.body, this.gifts]) paint(p, growth, this.level);
    }
    this.lights.material.uniforms.uTime.value = time * 1.5;
    this.body.material.uniforms.uTime.value = this.gifts.material.uniforms.uTime.value = time;
    // 大柔光点的大小跟着窗口高度走，全屏和小窗口里看起来一样厚实
    const f = window.innerHeight / 900;
    for (const p of [this.body, this.gifts]) p.material.uniforms.uSize.value = p.userData.size * f;
    this.halo.quaternion.copy(camera.quaternion);
    this.heart.quaternion.copy(camera.quaternion);
    // 树长到顶、爱心拼好之后，光晕才慢慢亮起来
    this.heartOn += ((growth >= 1 ? 1 : 0) - this.heartOn) * Math.min(1, dt * 0.9);
    this.heart.material.uniforms.uK.value = this.level * this.heartOn;
    this.halo.material.uniforms.uK.value = this.level * Math.min(1, growth);
    this.pool.material.uniforms.uK.value = this.level * Math.min(1, 0.4 + growth);
  }
}
