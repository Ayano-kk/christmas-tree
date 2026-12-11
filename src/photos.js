import * as THREE from 'three';

// 照片卡片：拍立得风格，从树上的光点飞出，沿螺旋环绕圣诞树缓缓公转，可放大。
// 卡片和粒子在同一个场景里，有真实的前后遮挡：转到树后面的照片会被树挡住、变暗变小。

const CARD_W = 2.1, CARD_H = 2.51;

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function cardTexture(img, index) {
  const W = 512, H = 612, pad = 26, size = W - pad * 2;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fff3f7';
  g.fillRect(0, 0, W, H);
  if (img) {
    // 居中裁成正方形
    const s = Math.min(img.width, img.height);
    g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, pad, pad, size, size);
  } else {
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#ffc2d8');
    grad.addColorStop(1, '#c9a8ff');
    g.fillStyle = grad;
    g.fillRect(pad, pad, size, size);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.textAlign = 'center';
    g.font = '600 44px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(`照片 ${index + 1}`, W / 2, pad + size / 2);
    g.font = '24px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('放进 content/photos 即可替换', W / 2, pad + size / 2 + 50);
  }
  g.fillStyle = '#e88fb0';
  g.font = '40px "Great Vibes", cursive';
  g.textAlign = 'center';
  g.fillText('Merry Christmas', W / 2, H - 22);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const TREE_SCALE = 1.2, TREE_H = 11 * TREE_SCALE, TREE_R = 4.1 * TREE_SCALE;

export class Photos {
  constructor(scene, urls) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.cards = [];
    this.progress = 0; // 0 收在树里，1 展开
    this.goal = 0;
    this.zoomed = -1;
    this.hover = -1; // 握拳时手停在哪张照片上
    this.orbit = 0;
    this.urls = urls;
    this.ready = this.build();
  }

  async build() {
    // 没放照片时显示 10 个占位卡片
    const list = this.urls.length ? this.urls : new Array(10).fill(null);
    const imgs = await Promise.all(list.map((u) => (u ? loadImage(u) : null)));
    const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
    const n = list.length;
    // 螺旋：从树脚绕到树梢，大约 1.7 圈，半径跟着树形往上收
    const turns = Math.max(1.2, Math.min(2.2, n / 6));
    imgs.forEach((img, i) => {
      const mat = new THREE.MeshBasicMaterial({
        map: cardTexture(img, i),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: true,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = -1; // 先画照片，再叠粒子：树挡在照片前面时能看到树
      const u = mesh.userData;
      u.index = i;
      const f = n > 1 ? i / (n - 1) : 0.5;
      const y = 1.8 + f * 9.3;
      const treeR = TREE_R * Math.pow(Math.max(0, 1 - (y - 0.35 * TREE_SCALE) / TREE_H), 1.12);
      u.height = y;
      u.radius = treeR + 2.9;
      u.angle = f * turns * Math.PI * 2;
      u.bobPhase = i * 1.3;
      // 从树上的一个点飞出
      const a = u.angle - 0.6;
      u.origin = new THREE.Vector3(Math.cos(a) * treeR * 0.6, y, Math.sin(a) * treeR * 0.6);
      u.delay = f * 0.35;
      u.zoom = 0;
      u.hover = 0;
      mesh.visible = false;
      this.group.add(mesh);
      this.cards.push(mesh);
    });
    // 一条串起所有照片的螺旋光丝，让“环绕”看得更清楚
    const M = 900;
    const pos = new Float32Array(M * 3);
    const seed = new Float32Array(M);
    const f0 = -0.06, f1 = 1.06;
    for (let k = 0; k < M; k++) {
      const f = f0 + (f1 - f0) * (k / (M - 1));
      const y = 1.8 + f * 9.3;
      const treeR = TREE_R * Math.pow(Math.max(0, 1 - (y - 0.35 * TREE_SCALE) / TREE_H), 1.12);
      const r = treeR + 2.9;
      const a = f * turns * Math.PI * 2;
      pos[k * 3] = Math.cos(a) * r; pos[k * 3 + 1] = y + CARD_H * 0.55; pos[k * 3 + 2] = Math.sin(a) * r;
      seed[k] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.thread = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      vertexShader: `attribute float seed; uniform float uTime; uniform float uPixelRatio; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          vA = 0.55 + 0.45 * sin(uTime * 2.0 + seed * 40.0);
          gl_PointSize = (1.4 + seed * 1.6) * uPixelRatio * (22.0 / -mv.z); }`,
      fragmentShader: `uniform float uOpacity; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          gl_FragColor = vec4(vec3(1.0, 0.72, 0.86) * (1.0 - d * 2.0) * vA * uOpacity * 0.5, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.thread.visible = false;
    this.group.add(this.thread);
  }

  show(on) {
    this.goal = on ? 1 : 0;
    if (!on) { this.zoomed = -1; this.hover = -1; }
  }

  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.cards.filter((c) => c.visible), false);
    if (!hits.length) return -1;
    // 放大的照片优先
    const z = hits.find((h) => h.object.userData.index === this.zoomed);
    return (z || hits[0]).object.userData.index;
  }

  toggleZoom(i) {
    this.zoomed = this.zoomed === i ? -1 : i;
  }

  // 辉光那一遍把照片画成黑色：照片照样挡住后面的粒子，但自己不会泛白光
  setDark(dark) {
    for (const m of this.cards) {
      if (dark) m.material.color.setScalar(0);
      else m.material.color.setScalar(m.userData.bright || 1);
    }
  }

  update(dt, camera, center, spin = 0) {
    const speed = this.goal > this.progress ? 0.35 : 0.6;
    this.progress += Math.sign(this.goal - this.progress) * Math.min(Math.abs(this.goal - this.progress), dt * speed);
    this.orbit += dt * 0.1;
    const tmp = new THREE.Vector3();
    const origin = new THREE.Vector3();
    const front = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    camera.getWorldDirection(front);
    if (this.thread) {
      this.thread.visible = this.progress > 0.01;
      this.thread.rotation.y = -(this.orbit + spin);
      this.thread.position.set(center.x, 0, center.z);
      this.thread.material.uniforms.uTime.value += dt;
      this.thread.material.uniforms.uOpacity.value = ease((this.progress - 0.3) / 0.7);
    }
    const camYaw = Math.atan2(camera.position.x - center.x, camera.position.z - center.z);
    for (const m of this.cards) {
      const u = m.userData;
      const p = ease((this.progress - u.delay) / (1 - 0.35));
      m.visible = p > 0.001;
      if (!m.visible) continue;
      const a = u.angle + this.orbit + spin;
      tmp.set(center.x + Math.cos(a) * u.radius, u.height + Math.sin(this.orbit * 3 + u.bobPhase) * 0.06, center.z + Math.sin(a) * u.radius);
      origin.copy(u.origin).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -spin).add(center);
      m.position.lerpVectors(origin, tmp, p);

      // 朝向：基本面向镜头，但跟着所在方位侧转一些，转到两侧时能看出纸片的透视
      const rel = Math.atan2(Math.sin(-a + Math.PI / 2 - camYaw), Math.cos(-a + Math.PI / 2 - camYaw)); // 卡片相对镜头的方位
      const yaw = camYaw + Math.sin(rel) * 0.55;
      // 前后：在树前面的亮，转到树后面的暗
      toCam.set(camera.position.x - center.x, 0, camera.position.z - center.z).normalize();
      const facing = Math.cos(a) * toCam.x + Math.sin(a) * toCam.z; // 1 = 正对镜头一侧
      const depthB = 0.42 + 0.58 * (facing * 0.5 + 0.5);

      const z = this.zoomed === u.index ? 1 : 0;
      u.zoom += (z - u.zoom) * Math.min(1, dt * 4);
      const h = this.hover === u.index && this.zoomed < 0 ? 1 : 0;
      u.hover += (h - u.hover) * Math.min(1, dt * 8);

      m.rotation.set(0, yaw, 0);
      if (u.zoom > 0.001) {
        const zp = camera.position.clone().addScaledVector(front, 7);
        m.position.lerp(zp, u.zoom);
        m.quaternion.slerp(camera.quaternion, u.zoom);
      }
      m.scale.setScalar(p * (1 + u.hover * 0.14 + u.zoom * 0.75));
      const others = this.zoomed >= 0 && this.zoomed !== u.index ? 0.3 : 1;
      u.bright = Math.min(1, (depthB + u.hover * 0.25 + u.zoom) * 0.86);
      m.material.color.setScalar(u.bright);
      m.material.opacity = p * others;
      // 放大的照片压在一切之上
      const top = u.zoom > 0.5;
      m.renderOrder = top ? 10 : -1;
      m.material.depthTest = !top;
    }
  }
}
