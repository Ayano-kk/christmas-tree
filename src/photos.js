import * as THREE from 'three';

// 照片卡片：拍立得风格，从树上的光点飞出，沿螺旋环绕圣诞树缓缓公转，可放大。
// 卡片和粒子在同一个场景里，有真实的前后遮挡：转到树后面的照片会被树挡住、变暗变小。

const CARD_H = 2.51; // 光丝相对螺旋中线的高度基准

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// 视频元素：静音、内联播放（静音才能自动播放）；等到能画出第一帧再返回
function loadVideo(url, loop) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const v = document.createElement('video');
    v.muted = true;
    v.loop = loop;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    let done = false;
    const ok = () => { if (!done) { done = true; resolve(v); } };
    v.addEventListener('loadeddata', ok, { once: true });
    v.addEventListener('error', () => { if (!done) { done = true; resolve(null); } }, { once: true });
    setTimeout(() => { if (!done) { done = true; resolve(v.readyState >= 2 ? v : null); } }, 15000);
    v.src = url;
    v.load();
  });
}

// 卡片画面按照片/视频自己的长宽比来：横的就是横卡片，竖的就是竖卡片，不裁切
const MEDIA_LONG = 700; // 画面长边的像素
const PAD = 34, BOTTOM = 128; // 拍立得白边、底部写字的留白
const CARD_LONG = 2.65; // 卡片长边在场景里的长度（未缩放前）

function mediaSize(source) {
  if (!source) return null;
  const w = source.videoWidth || source.naturalWidth || source.width;
  const h = source.videoHeight || source.naturalHeight || source.height;
  return w && h ? [w, h] : null;
}

function layoutCard(card, source) {
  const sz = mediaSize(source);
  const aspect = sz ? Math.min(2.4, Math.max(0.42, sz[0] / sz[1])) : 1; // 太极端的比例稍微收一下
  card.mw = Math.round(aspect >= 1 ? MEDIA_LONG : MEDIA_LONG * aspect);
  card.mh = Math.round(aspect >= 1 ? MEDIA_LONG / aspect : MEDIA_LONG);
  card.W = card.mw + PAD * 2;
  card.H = card.mh + PAD + BOTTOM;
  card.ctx.canvas.width = card.W;
  card.ctx.canvas.height = card.H;
  const k = CARD_LONG / Math.max(card.W, card.H);
  card.worldW = card.W * k;
  card.worldH = card.H * k;
}

// 拍立得卡片：白边 + 原比例画面 + 底部手写字；实况照片左上角有 LIVE 标记，视频有静音标记
function drawCard(card, source, index) {
  const g = card.ctx;
  const { W, H, mw, mh } = card;
  g.fillStyle = '#fff3f7';
  g.fillRect(0, 0, W, H);
  const sz = mediaSize(source);
  if (source && sz) {
    // 比例被收过的极端尺寸才会有一点点裁切，正常照片/视频完整显示
    const sa = sz[0] / sz[1], ta = mw / mh;
    let sw = sz[0], sh = sz[1], sx = 0, sy = 0;
    if (sa > ta) { sw = sh * ta; sx = (sz[0] - sw) / 2; } else if (sa < ta) { sh = sw / ta; sy = (sz[1] - sh) / 2; }
    g.drawImage(source, sx, sy, sw, sh, PAD, PAD, mw, mh);
  } else {
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#ffc2d8');
    grad.addColorStop(1, '#c9a8ff');
    g.fillStyle = grad;
    g.fillRect(PAD, PAD, mw, mh);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.textAlign = 'center';
    g.font = '600 66px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(`照片 ${index + 1}`, W / 2, PAD + mh / 2);
    g.font = '34px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('照片、视频、实况照片都可以', W / 2, PAD + mh / 2 + 70);
  }
  if (card.type === 'live') {
    // iPhone 相册里那种 LIVE 标记：同心圆 + 字
    const x = PAD + 22, y = PAD + 22, playing = card.livePlaying;
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.78)';
    g.beginPath();
    g.roundRect(x, y, 128, 44, 22);
    g.fill();
    g.strokeStyle = g.fillStyle = playing ? '#e0457f' : '#444';
    g.lineWidth = 3;
    g.beginPath(); g.arc(x + 24, y + 22, 12, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(x + 24, y + 22, 5, 0, Math.PI * 2); g.fill();
    g.setLineDash([2, 4]);
    g.beginPath(); g.arc(x + 24, y + 22, 17, 0, Math.PI * 2); g.stroke();
    g.setLineDash([]);
    g.font = '600 24px -apple-system,"Helvetica Neue",sans-serif';
    g.textAlign = 'left';
    g.fillText('LIVE', x + 50, y + 31);
    g.restore();
  } else if (card.type === 'video' && !card.zoomedAudio) {
    // 右下角一个小喇叭被划掉：提示放大后有声音
    const x = PAD + mw - 66, y = PAD + mh - 66;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.38)';
    g.beginPath(); g.arc(x + 22, y + 22, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(x + 10, y + 16); g.lineTo(x + 18, y + 16); g.lineTo(x + 27, y + 8);
    g.lineTo(x + 27, y + 36); g.lineTo(x + 18, y + 28); g.lineTo(x + 10, y + 28); g.closePath(); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x + 31, y + 15); g.lineTo(x + 39, y + 29); g.moveTo(x + 39, y + 15); g.lineTo(x + 31, y + 29); g.stroke();
    g.restore();
  }
  g.fillStyle = '#e88fb0';
  g.font = `${Math.round(Math.min(60, W * 0.13))}px "Great Vibes", cursive`;
  g.textAlign = 'center';
  g.fillText('Merry Christmas', W / 2, H - BOTTOM * 0.3);
  card.tex.needsUpdate = true;
}

function makeCard(item, index) {
  const c = document.createElement('canvas');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = false; // 视频每帧都要更新，省掉生成 mipmap
  tex.minFilter = THREE.LinearFilter;
  return { type: item ? item.type : 'image', ctx: c.getContext('2d'), tex, index, still: null, video: null,
    livePlaying: false, zoomedAudio: false, frameT: 0, nextLive: 4 + Math.random() * 10, replayT: 0 };
}

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const TREE_SCALE = 1.4; // 和 main.js 里的一致
const CARD_S = 0.68; // 未放大时卡片的缩放（放大后固定为 ZOOM_S）
const ZOOM_S = 1.75;
// 树在某个高度的外轮廓半径（和 shapes.js 的树形一致：枝条从 yAt(h) 向外下垂，梢头比起点低一些）
function treeRadius(yWorld) {
  const y = yWorld / TREE_SCALE + 0.6;
  const h = Math.min(1, Math.max(0, (y - 1.3) / (11 - 1.3 + 0.35)));
  return TREE_SCALE * (4.0 * Math.pow(1 - h, 1.05) + 0.2);
}
const Y0 = 2.6, Y1 = 13.2; // 螺旋从树脚到接近树梢
const THREAD_OUT = 0.3; // 光丝贴着枝梢
const CARD_OUT = 0.85; // 照片挂在光丝外侧一点

export class Photos {
  // items：media/manifest.json 里的条目（或其 Promise）：{ type: 'image'|'video'|'live', image, video }
  constructor(scene, items, { base = '', max = 10, onAudio = null } = {}) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.cards = [];
    this.progress = 0; // 0 收在树里，1 展开
    this.goal = 0;
    this.zoomed = -1;
    this.hover = -1; // 握拳时手停在哪张照片上
    this.orbit = 0;
    this.base = base;
    this.max = max;
    this.cardS = CARD_S;
    this.onAudio = onAudio;
    this.audioOn = false;
    this.ready = this.build(items);
  }

  async build(itemsP) {
    let items = [];
    try { items = (await itemsP) || []; } catch { items = []; }
    // 没放照片时显示占位卡片（数量 = 这一份的照片位上限）
    const list = items.length ? items.slice(0, this.max) : new Array(this.max).fill(null);
    const url = (p) => (p ? this.base + p : '');
    const cards = await Promise.all(list.map(async (it, i) => {
      const card = makeCard(it, i);
      if (it) {
        const [still, video] = await Promise.all([loadImage(url(it.image)), loadVideo(url(it.video), it.type === 'video')]);
        card.still = still;
        card.video = video;
        if (!video) card.type = 'image';
        if (card.type === 'live') {
          video.addEventListener('ended', () => {
            card.livePlaying = false;
            card.replayT = 0;
            drawCard(card, card.still || video, i);
          });
        }
      }
      layoutCard(card, card.still || card.video);
      drawCard(card, card.still || card.video, i);
      return card;
    }));
    const n = list.length;
    // 照片多于 15 张时卡片稍微缩小、螺旋多绕几圈，避免挤在一起（15 张以内和原来一样）
    this.cardS = CARD_S * (n > 15 ? Math.pow(15 / n, 0.4) : 1);
    // 螺旋：从树脚绕到树梢，半径跟着树形往上收
    const turns = Math.max(1.2, Math.min(n > 15 ? 3.6 : 2.6, n / 6));
    cards.forEach((card, i) => {
      const mat = new THREE.MeshBasicMaterial({
        map: card.tex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: true,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(card.worldW, card.worldH), mat);
      mesh.renderOrder = -1; // 先画照片，再叠粒子：树挡在照片前面时能看到树
      const u = mesh.userData;
      u.index = i;
      u.card = card;
      u.live = 0;
      const f = n > 1 ? i / (n - 1) : 0.5;
      const y = Y0 + f * (Y1 - Y0);
      const treeR = treeRadius(y);
      // 卡片顶边挂在光丝上：高矮不同的卡片顶边对齐
      u.height = y + (CARD_H - card.worldH) * this.cardS * 0.5;
      u.radius = treeR + CARD_OUT;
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
      // 光丝从照片顶边穿过，半径按光丝自己所在高度贴着树的轮廓
      const y = Y0 + f * (Y1 - Y0) + CARD_H * this.cardS * 0.5;
      const r = treeRadius(y) + THREAD_OUT;
      const a = f * turns * Math.PI * 2;
      pos[k * 3] = Math.cos(a) * r; pos[k * 3 + 1] = y; pos[k * 3 + 2] = Math.sin(a) * r;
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

  playLive(card) {
    const v = card.video;
    if (!v || card.livePlaying) return;
    card.livePlaying = true;
    try { v.currentTime = 0; } catch { /* 还没加载好 */ }
    v.play().catch(() => {
      // 带声音播放被浏览器拦下时，改成静音再播
      if (!v.muted) { v.muted = true; v.play().catch(() => { card.livePlaying = false; }); } else card.livePlaying = false;
    });
  }

  // 视频：展开时静音循环播放，放大后打开声音（背景音乐自动压低）
  // 实况照片：平时是静态照片；鼠标/握拳停在上面、放大、或者偶尔转到正面时，像 iPhone 一样动起来播一遍
  updateMedia(m, u, dt, facing) {
    const card = u.card;
    const v = card.video;
    if (!v) return;
    const active = m.visible && this.progress > 0.3;
    const zoomed = this.zoomed === u.index;
    if (card.type === 'video') {
      if (active && v.paused) v.play().catch(() => {});
      else if (!active && !v.paused) v.pause();
      const wantAudio = active && zoomed && u.zoom > 0.5;
      if (wantAudio !== card.zoomedAudio) {
        card.zoomedAudio = wantAudio;
        v.muted = !wantAudio;
        if (wantAudio) {
          v.play().catch(() => { v.muted = true; card.zoomedAudio = false; });
        }
        if (!v.paused || !wantAudio) drawCard(card, v, u.index);
      }
    } else {
      if (!active) {
        if (card.livePlaying) { v.pause(); card.livePlaying = false; drawCard(card, card.still || v, u.index); }
        if (card.zoomedAudio) { card.zoomedAudio = false; v.muted = true; }
        u.hoverWas = false;
        return;
      }
      // 放大时实况照片带原声播放（背景音乐压低）；悬停、自动播放时保持静音
      const wantAudio = zoomed;
      if (wantAudio !== card.zoomedAudio) {
        card.zoomedAudio = wantAudio;
        v.muted = !wantAudio;
      }
      const hovered = this.hover === u.index;
      if (hovered && !u.hoverWas) this.playLive(card);
      u.hoverWas = hovered;
      if (zoomed && !u.zoomWas) this.playLive(card);
      u.zoomWas = zoomed;
      if (!card.livePlaying) {
        card.replayT += dt;
        // 放大时播完停 2.5 秒再播；平时转到正面的照片偶尔自己动一下
        if (zoomed && card.replayT > 2.5) this.playLive(card);
        card.nextLive -= dt;
        if (card.nextLive <= 0) {
          card.nextLive = 9 + Math.random() * 12;
          if (this.progress >= 1 && this.zoomed < 0 && facing > 0.35) this.playLive(card);
        }
      }
      u.live += ((card.livePlaying ? 1 : 0) - u.live) * Math.min(1, dt * 5);
    }
    // 播放中把视频帧画到卡片上（放大时 30 帧，平时 20 帧）
    const playing = card.type === 'video' ? !v.paused : card.livePlaying;
    if (!playing || v.readyState < 2) return;
    card.frameT += dt;
    if (card.frameT >= 1 / (u.zoom > 0.3 ? 30 : 20)) {
      card.frameT = 0;
      drawCard(card, v, u.index);
    }
  }

  setAudio() {
    const on = this.cards.some((m) => m.userData.card.zoomedAudio);
    if (on !== this.audioOn) {
      this.audioOn = on;
      if (this.onAudio) this.onAudio(on);
    }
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
      if (!m.visible) { this.updateMedia(m, u, dt, 0); continue; }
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
      this.updateMedia(m, u, dt, facing);
      // 实况照片动起来时像 iPhone 那样微微放大一点
      m.scale.setScalar(p * (this.cardS * (1 + u.hover * 0.18) * (1 - u.zoom) + ZOOM_S * u.zoom) * (1 + u.live * 0.035));
      const others = this.zoomed >= 0 && this.zoomed !== u.index ? 0.3 : 1;
      u.bright = Math.min(1, (depthB + u.hover * 0.25 + u.zoom) * 0.86);
      m.material.color.setScalar(u.bright);
      m.material.opacity = p * others;
      // 放大的照片压在一切之上
      const top = u.zoom > 0.5;
      m.renderOrder = top ? 10 : -1;
      m.material.depthTest = !top;
    }
    this.setAudio();
  }
}
