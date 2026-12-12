// 整理 content/photos 里的照片、视频和 iPhone 实况照片，输出到 public/media/（不进仓库，构建时自动生成）。
// - 同名的图片 + 视频（如 IMG_1234.HEIC + IMG_1234.MOV）视为一张实况照片
// - HEIC/HEIF 转成 JPG（浏览器大多不认 HEIC）
// - 有 ffmpeg 时：视频转成网页通用的 H.264 MP4、缩到 1280，实况照片去掉声音；图片缩到 1600
//   （GitHub Actions 的构建机自带 ffmpeg；本地没有 ffmpeg 也能用，只是原样复制）
// 运行：node tools/prepare-media.mjs（npm run dev / build 会自动先跑）
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'content', 'photos');
const OUT = path.join(ROOT, 'public', 'media');
const IMG = /\.(jpe?g|png|webp|avif|heic|heif)$/i;
const VID = /\.(mp4|mov|m4v|webm)$/i;

const hasFfmpeg = (() => {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
})();
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const fresh = (src, out) => fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs;
const safe = (s) => s.replace(/[^\w\-一-龥]/g, '_');

async function convertImage(src, base) {
  const isHeic = /\.(heic|heif)$/i.test(src);
  const ext = isHeic ? '.jpg' : path.extname(src).toLowerCase().replace('jpeg', 'jpg');
  const out = path.join(OUT, base + ext);
  if (fresh(src, out)) return path.basename(out);
  let input = src;
  if (isHeic) {
    const { default: convert } = await import('heic-convert');
    const buf = await convert({ buffer: fs.readFileSync(src), format: 'JPEG', quality: 0.88 });
    input = out + '.tmp.jpg';
    fs.writeFileSync(input, Buffer.from(buf));
  }
  if (hasFfmpeg && ext !== '.avif') {
    // 最长边缩到 1600
    ff(['-i', input, '-vf', "scale='if(gt(iw,ih),min(1600,iw),-2)':'if(gt(iw,ih),-2,min(1600,ih))'", '-q:v', '3', out]);
  } else {
    fs.copyFileSync(input, out);
  }
  if (input !== src) fs.unlinkSync(input);
  return path.basename(out);
}

function convertVideo(src, base, live) {
  if (!hasFfmpeg) {
    const out = path.join(OUT, base + path.extname(src).toLowerCase());
    if (!fresh(src, out)) fs.copyFileSync(src, out);
    return path.basename(out);
  }
  const out = path.join(OUT, base + '.mp4');
  if (fresh(src, out)) return path.basename(out);
  const audio = live ? ['-an'] : ['-c:a', 'aac', '-b:a', '128k'];
  ff(['-i', src, '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))',fps=30",
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', ...audio, '-movflags', '+faststart', out]);
  return path.basename(out);
}

export async function prepareMedia({ quiet = false } = {}) {
  fs.mkdirSync(OUT, { recursive: true });
  const files = fs.existsSync(SRC) ? fs.readdirSync(SRC).filter((f) => IMG.test(f) || VID.test(f)).sort() : [];
  const groups = new Map();
  for (const f of files) {
    const key = path.parse(f).name.toLowerCase();
    if (!groups.has(key)) groups.set(key, { image: null, video: null });
    const g = groups.get(key);
    if (IMG.test(f)) g.image = f; else g.video = f;
  }
  const items = [];
  const keep = new Set(['manifest.json']);
  for (const [key, g] of groups) {
    const base = safe(key);
    const type = g.image && g.video ? 'live' : g.video ? 'video' : 'image';
    const item = { type, name: key, files: [g.image, g.video].filter(Boolean) };
    if (g.image) item.image = 'media/' + (await convertImage(path.join(SRC, g.image), base));
    if (g.video) item.video = 'media/' + convertVideo(path.join(SRC, g.video), base, type === 'live');
    for (const k of ['image', 'video']) if (item[k]) keep.add(item[k].slice(6));
    items.push(item);
  }
  for (const f of fs.readdirSync(OUT)) if (!keep.has(f)) fs.rmSync(path.join(OUT, f), { force: true });
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(items, null, 2));
  if (!quiet) console.log(`[media] ${items.length} 项（${items.filter((i) => i.type === 'live').length} 张实况、${items.filter((i) => i.type === 'video').length} 段视频）${hasFfmpeg ? '' : '，未找到 ffmpeg，视频按原样使用'}`);
  return items;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await prepareMedia();
