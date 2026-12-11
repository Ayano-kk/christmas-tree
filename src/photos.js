import * as THREE from 'three';

// 照片卡片：拍立得风格，从树上的光点飞出，绕树公转，可点击放大。

const CARD_W = 2.3, CARD_H = 2.75;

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

export class Photos {
  constructor(scene, urls) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.cards = [];
    this.progress = 0; // 0 收在树里，1 展开
    this.goal = 0;
    this.zoomed = -1;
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
    imgs.forEach((img, i) => {
      const mat = new THREE.MeshBasicMaterial({
        map: cardTexture(img, i),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      mat.color.setScalar(0.82);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.index = i;
      // 从树上的一个点飞出
      const h = 0.15 + Math.random() * 0.65;
      const a = Math.random() * Math.PI * 2;
      const r = (1 - h) * 4.0;
      mesh.userData.origin = new THREE.Vector3(Math.cos(a) * r, h * 11 + 0.3, Math.sin(a) * r);
      mesh.userData.angle = (i / n) * Math.PI * 2;
      // 高低错开三层，内外错开两圈，10 张左右也不会挤在一起
      mesh.userData.height = 2.6 + (i % 3) * 2.6 + Math.sin(i * 2.1) * 0.5;
      mesh.userData.radius = 7.0 + (i % 2) * 1.2;
      mesh.userData.delay = (i / n) * 0.35;
      mesh.userData.zoom = 0;
      mesh.visible = false;
      this.group.add(mesh);
      this.cards.push(mesh);
    });
  }

  show(on) {
    this.goal = on ? 1 : 0;
    if (!on) this.zoomed = -1;
  }

  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.cards.filter((c) => c.visible), false);
    return hits.length ? hits[0].object.userData.index : -1;
  }

  toggleZoom(i) {
    this.zoomed = this.zoomed === i ? -1 : i;
  }

  update(dt, camera, center) {
    const speed = this.goal > this.progress ? 0.35 : 0.6;
    this.progress += Math.sign(this.goal - this.progress) * Math.min(Math.abs(this.goal - this.progress), dt * speed);
    this.orbit += dt * 0.12;
    const tmp = new THREE.Vector3();
    const origin = new THREE.Vector3();
    const front = new THREE.Vector3();
    camera.getWorldDirection(front);
    for (const m of this.cards) {
      const u = m.userData;
      const p = ease((this.progress - u.delay) / (1 - 0.35));
      m.visible = p > 0.001;
      if (!m.visible) continue;
      const a = u.angle + this.orbit;
      tmp.set(center.x + Math.cos(a) * u.radius, u.height + Math.sin(this.orbit * 2 + u.angle) * 0.3, center.z + Math.sin(a) * u.radius);
      origin.copy(u.origin).add(center);
      m.position.lerpVectors(origin, tmp, p);
      const z = this.zoomed === u.index ? 1 : 0;
      u.zoom += (z - u.zoom) * Math.min(1, dt * 4);
      if (u.zoom > 0.001) {
        const zp = camera.position.clone().addScaledVector(front, 6.5);
        m.position.lerp(zp, u.zoom);
      }
      m.scale.setScalar(p * (1 + u.zoom * 0.55));
      m.quaternion.copy(camera.quaternion);
      const dim = this.zoomed >= 0 && this.zoomed !== u.index ? 0.35 : 1;
      m.material.opacity = p * dim;
      m.renderOrder = u.zoom > 0.5 ? 10 : 1;
    }
  }
}
