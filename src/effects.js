import * as THREE from 'three';
import { makePointsMaterial } from './particles.js';

function pointsFrom(pos, col, rand, size, intensity) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
  const pts = new THREE.Points(geo, makePointsMaterial({ size, intensity }));
  pts.frustumCulled = false;
  return pts;
}

function randArr(n) {
  const r = new Float32Array(n * 4);
  for (let i = 0; i < r.length; i++) r[i] = Math.random();
  return r;
}

// 背景星空：远处的静态星点
export function backgroundStars(n = 2600) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 70 + Math.random() * 50;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(Math.random() * 1.9 - 0.9);
    pos[i * 3] = Math.cos(th) * Math.sin(ph) * r;
    pos[i * 3 + 1] = Math.cos(ph) * r * 0.8 + 5;
    pos[i * 3 + 2] = Math.sin(th) * Math.sin(ph) * r;
    const w = 0.7 + Math.random() * 0.3;
    col[i * 3] = w; col[i * 3 + 1] = w * 0.88; col[i * 3 + 2] = w * 0.95;
  }
  return pointsFrom(pos, col, randArr(n), 16, 0.9);
}

// 飘雪
export class Snow {
  constructor(n = 900) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.reset(i, true);
      this.col[i * 3] = 1; this.col[i * 3 + 1] = 0.9; this.col[i * 3 + 2] = 0.95;
    }
    this.points = pointsFrom(this.pos, this.col, randArr(n), 9, 0);
    this.level = 0;
    this.goal = 0;
  }
  reset(i, anyY) {
    this.pos[i * 3] = (Math.random() - 0.5) * 44;
    this.pos[i * 3 + 1] = anyY ? Math.random() * 24 : 22 + Math.random() * 3;
    this.pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    this.speed[i] = 0.5 + Math.random() * 1.0;
  }
  update(dt, t) {
    this.level += (this.goal - this.level) * Math.min(1, dt * 0.8);
    this.points.material.uniforms.uIntensity.value = this.level * 0.7;
    this.points.material.uniforms.uTime.value = t;
    if (this.level < 0.01) return;
    for (let i = 0; i < this.n; i++) {
      this.pos[i * 3 + 1] -= this.speed[i] * dt;
      this.pos[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.3;
      if (this.pos[i * 3 + 1] < -0.5) this.reset(i, false);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// 流星：偶尔从天空划过
export class ShootingStars {
  constructor(n = 70) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.points = pointsFrom(this.pos, this.col, randArr(n), 7, 1.0);
    this.active = false;
    this.enabled = false;
    this.wait = 3;
    this.head = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.life = 0;
  }
  spawn() {
    this.active = true;
    this.life = 0;
    this.head.set(-6 + Math.random() * 18, 15 + Math.random() * 4, -8 - Math.random() * 6);
    this.dir.set(-(0.6 + Math.random() * 0.4), -0.45, 0.1).normalize();
  }
  update(dt, t) {
    this.points.material.uniforms.uTime.value = t;
    if (!this.active) {
      this.col.fill(0);
      this.points.geometry.attributes.color.needsUpdate = true;
      if (this.enabled && (this.wait -= dt) < 0) {
        this.spawn();
        this.wait = 5 + Math.random() * 5;
      }
      return;
    }
    this.life += dt;
    const L = 1.4;
    const fade = Math.sin(Math.min(1, this.life / L) * Math.PI);
    this.head.addScaledVector(this.dir, dt * 16);
    for (let i = 0; i < this.n; i++) {
      const k = i / this.n;
      this.pos[i * 3] = this.head.x - this.dir.x * k * 4;
      this.pos[i * 3 + 1] = this.head.y - this.dir.y * k * 4;
      this.pos[i * 3 + 2] = this.head.z - this.dir.z * k * 4;
      const b = Math.pow(1 - k, 2) * fade;
      this.col[i * 3] = b; this.col[i * 3 + 1] = b * 0.85; this.col[i * 3 + 2] = b * 0.92;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    if (this.life > L) this.active = false;
  }
}

// 烟花：第 6 幕的光点绽放
export class Fireworks {
  constructor(n = 3600) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.base = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.points = pointsFrom(this.pos, this.col, randArr(n), 6, 1.0);
    this.cursor = 0;
  }
  burst(center, count = 900) {
    const palette = [[1, 0.6, 0.8], [1, 0.85, 0.6], [1, 0.95, 0.97], [0.85, 0.68, 1]];
    const c = palette[(Math.random() * palette.length) | 0];
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.n;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 2 - 1);
      const sp = 3 + Math.random() * 2.5;
      this.pos[i * 3] = center.x; this.pos[i * 3 + 1] = center.y; this.pos[i * 3 + 2] = center.z;
      this.vel[i * 3] = Math.cos(th) * Math.sin(ph) * sp;
      this.vel[i * 3 + 1] = Math.cos(ph) * sp;
      this.vel[i * 3 + 2] = Math.sin(th) * Math.sin(ph) * sp;
      this.base[i * 3] = c[0]; this.base[i * 3 + 1] = c[1]; this.base[i * 3 + 2] = c[2];
      this.life[i] = 1.6 + Math.random() * 0.8;
    }
  }
  update(dt, t) {
    this.points.material.uniforms.uTime.value = t;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const i3 = i * 3;
      this.vel[i3] *= 0.97; this.vel[i3 + 1] = this.vel[i3 + 1] * 0.97 - 1.6 * dt; this.vel[i3 + 2] *= 0.97;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const b = Math.min(1, this.life[i]);
      this.col[i3] = this.base[i3] * b; this.col[i3 + 1] = this.base[i3 + 1] * b; this.col[i3 + 2] = this.base[i3 + 2] * b;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// 落地光环
export class Ripples {
  constructor(scene) {
    this.items = [];
    this.scene = scene;
    this.geo = new THREE.RingGeometry(0.96, 1, 128);
  }
  spawn(center, delay = 0) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1, 0.7, 0.85),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(this.geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(center);
    m.position.y = 0.05;
    m.userData.t = -delay;
    this.scene.add(m);
    this.items.push(m);
  }
  update(dt) {
    this.items = this.items.filter((m) => {
      m.userData.t += dt;
      const t = m.userData.t;
      if (t < 0) return true;
      const L = 2.6;
      // 从较大的半径开始、慢慢淡入，避免落点出现一个刺眼的小亮圈
      m.scale.setScalar(1.6 + t * 3.6);
      m.material.opacity = Math.min(1, t / 0.4) * Math.max(0, 1 - t / L) * 0.22;
      if (t > L) {
        this.scene.remove(m);
        m.material.dispose();
        return false;
      }
      return true;
    });
  }
}
