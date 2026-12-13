// 编辑面板：只在本地预览（npm run dev）时出现，用来改文字、换照片和音乐。
// 修改会直接写进 content/<这一份的文件夹>/，之后提交到 GitHub 就会自动更新网站。

const css = `
.ed-btn { position: fixed; top: 16px; left: 16px; z-index: 30; }
.ed { position: fixed; top: 56px; left: 16px; width: 340px; max-height: calc(100vh - 80px); overflow: auto;
  z-index: 30; padding: 16px; border-radius: 12px; background: rgba(20,12,30,.92);
  border: 1px solid rgba(255,170,205,.35); font-size: 13px; color: #ffe6ef; display: none; }
.ed.on { display: block; }
.ed h3 { margin: 0 0 10px; font-size: 15px; }
.ed label { display: block; margin: 10px 0 4px; color: rgba(255,220,235,.75); }
.ed input[type=text], .ed textarea, .ed select { width: 100%; padding: 6px 8px; border-radius: 6px;
  border: 1px solid rgba(255,170,205,.35); background: rgba(255,255,255,.06); color: #fff; font: inherit; }
.ed textarea { height: 60px; resize: vertical; }
.ed .photos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 6px; }
.ed .photos div { position: relative; }
.ed .photos img, .ed .photos video { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 4px; display: block; }
.ed .photos span { position: absolute; left: 3px; bottom: 3px; padding: 0 4px; border-radius: 3px; font-size: 10px; background: rgba(0,0,0,.55); }
.ed .photos button { position: absolute; top: 2px; right: 2px; padding: 0 6px; font-size: 11px; }
.ed .row { display: flex; gap: 8px; margin-top: 14px; }
.ed .note { margin-top: 10px; color: rgba(255,220,235,.55); font-size: 12px; line-height: 1.5; }
`;

async function post(url, body, type = 'application/json') {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': type }, body });
  return r.json();
}

// 上传前把大图缩到最长边 1600 像素，减小仓库体积
function shrink(file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => resolve(b), 'image/jpeg', 0.86);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  });
}

export function mountEditor(config, items, base, musicKeys, site) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.className = 'ed-btn';
  btn.textContent = '编辑内容';
  btn.style.cssText = 'font:inherit;font-size:12px;color:#ffe1ec;cursor:pointer;background:rgba(255,160,200,.12);border:1px solid rgba(255,170,205,.4);border-radius:14px;padding:5px 12px;';
  document.body.appendChild(btn);

  const musicNames = musicKeys.map((k) => k.split('/').pop());
  const panel = document.createElement('div');
  panel.className = 'ed';
  panel.innerHTML = `
    <h3>编辑「${site.folder}」（仅本地可见）</h3>
    <label>标题文字</label><input type="text" id="ed-title">
    <label>名字（第 6 幕 “To 名字”）</label><input type="text" id="ed-name">
    <label>祝福语</label><textarea id="ed-blessing"></textarea>
    <label>背景音乐</label>
    <select id="ed-music"><option value="">${musicNames.length ? '默认：music 文件夹里的第一首' : '默认：八音盒圣诞旋律'}</option>
      ${musicNames.map((n) => `<option value="${n}">${n}</option>`).join('')}</select>
    <div class="row"><button id="ed-music-up">上传音乐</button></div>
    <label><input type="checkbox" id="ed-auto"> 默认自动播放</label>
    <label>照片 / 视频 / 实况照片（${items.length} / ${site.max}）</label>
    <div class="photos" id="ed-photos"></div>
    <div class="row"><button id="ed-photo-up">添加照片或视频</button></div>
    <div class="note">实况照片：把同名的 HEIC（或 JPG）和 MOV 一起选上，例如 IMG_1234.HEIC + IMG_1234.MOV。视频放大后才有声音。</div>
    <div class="row"><button id="ed-save">保存并刷新</button></div>
    <div class="note">保存后内容写进 content/${site.folder} 文件夹。提交并推送到 GitHub 后，网站会在一两分钟内自动更新。</div>
  `;
  document.body.appendChild(panel);
  const $ = (id) => panel.querySelector('#' + id);
  $('ed-title').value = config.title || '';
  $('ed-name').value = config.name || '';
  $('ed-blessing').value = config.blessing || '';
  $('ed-music').value = config.music || '';
  $('ed-auto').checked = !!config.autoPlay;

  const grid = $('ed-photos');
  const TAG = { live: 'LIVE', video: '视频' };
  items.forEach((it) => {
    const d = document.createElement('div');
    const thumb = it.image
      ? `<img src="${base + it.image}">`
      : `<video src="${base + it.video}#t=0.1" muted playsinline preload="metadata"></video>`;
    d.innerHTML = `${thumb}${TAG[it.type] ? `<span>${TAG[it.type]}</span>` : ''}<button title="删除">×</button>`;
    d.querySelector('button').onclick = async () => {
      if (!confirm(`删除 ${it.files.join(' + ')}？`)) return;
      await post(`/__editor/delete?name=${encodeURIComponent(it.files.join(','))}`, '');
      location.reload();
    };
    grid.appendChild(d);
  });

  const pickFiles = (accept, multiple) =>
    new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = accept;
      inp.multiple = multiple;
      inp.onchange = () => resolve([...inp.files]);
      inp.click();
    });

  $('ed-photo-up').onclick = async () => {
    const files = await pickFiles('image/*,video/*,.heic,.heif,.mov', true);
    // 实况照片的图和视频算一项，按不带后缀的文件名估算会新增几项
    const bases = new Set(files.map((f) => f.name.replace(/\.[^.]+$/, '').toLowerCase()));
    if (items.length + bases.size > site.max && !confirm(`这一份最多 ${site.max} 项，现在 ${items.length} 项，再加 ${bases.size} 项会超出，超出的不会显示。继续上传？`)) return;
    for (let k = 0; k < files.length; k++) {
      const f = files[k];
      // 保留原文件名（实况照片靠同名配对）；普通 jpg/png/webp 先缩小再传，其他格式交给本地的整理脚本
      const small = /\.(jpe?g|png|webp)$/i.test(f.name);
      const blob = small ? await shrink(f) : f;
      const name = small ? f.name.replace(/\.[^.]+$/, '.jpg') : f.name;
      const last = k === files.length - 1 ? '1' : '0';
      const res = await post(`/__editor/upload?kind=photos&last=${last}&name=${encodeURIComponent(name)}`, blob, 'application/octet-stream');
      if (!res.ok) alert(`${f.name}：${res.error || '上传失败'}`);
    }
    if (files.length) location.reload();
  };
  $('ed-music-up').onclick = async () => {
    const [f] = await pickFiles('audio/*,.mp3,.m4a,.wav,.ogg', false);
    if (!f) return;
    const res = await post(`/__editor/upload?kind=music&name=${encodeURIComponent(f.name)}`, f, 'application/octet-stream');
    if (res.ok) {
      const opt = document.createElement('option');
      opt.value = opt.textContent = res.name;
      $('ed-music').appendChild(opt);
      $('ed-music').value = res.name;
      await save();
    }
  };
  async function save() {
    const data = {
      title: $('ed-title').value.trim() || 'Merry Christmas',
      name: $('ed-name').value.trim(),
      blessing: $('ed-blessing').value.trim(),
      music: $('ed-music').value,
      autoPlay: $('ed-auto').checked,
    };
    await post('/__editor/config', JSON.stringify(data));
    location.reload();
  }
  $('ed-save').onclick = save;
  btn.onclick = () => panel.classList.toggle('on');
  // 面板内点击不触发场景操作
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
}
