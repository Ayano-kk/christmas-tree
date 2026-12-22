// 整理 content/<文件夹>/photos 里的照片、视频和 iPhone 实况照片，输出到 public/media/<slug>/（不进仓库，构建时自动生成）。
// - 同名的图片 + 视频（如 IMG_1234.JPG + IMG_1234.MOV，或 HEIC + MOV）视为一张实况照片
// - HEIC/HEIF 转成 JPG（浏览器大多不认 HEIC）
// - 有 ffmpeg 时：视频转成网页通用的 H.264 MP4、缩到 960；图片缩到 1600
//   另外给每段视频截一张封面，网页先显示封面、视频下载好再动起来
//   （GitHub Actions 的构建机自带 ffmpeg；本地没有 ffmpeg 也能用，只是原样复制）
// - 每份最多取前 max 个（按文件名排序），多出来的会提示并跳过
// 运行：node tools/prepare-media.mjs [slug]（不带参数就整理全部三份；npm run dev / build 会自动跑）
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { SITES, getSite } from './sites.mjs';
const IMG = /\.(jpe?g|png|webp|avif|heic|heif)$/i;
const VID = /\.(mp4|mov|m4v|webm)$/i;

const hasFfmpeg = (() => {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
})();
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
// 已经转换过、而且原文件和这个脚本都没再改过，就不用重做
const SELF = fs.statSync(fileURLToPath(import.meta.url)).mtimeMs;
const fresh = (src, out) => fs.existsSync(out) && fs.statSync(out).mtimeMs >= Math.max(SELF, fs.statSync(src).mtimeMs);
const VIDEO_LONG = 960; // 视频长边：网页上放大后也就这么大，再大只是浪费流量
const safe = (s) => s.replace(/[^\w\-一-龥]/g, '_');

// 缩放：长边不超过 long，另一边取偶数
const fit = (long) => `scale='if(gt(iw,ih),min(${long},iw),-2)':'if(gt(iw,ih),-2,min(${long},ih))'`;

async function convertImage(OUT, src, base) {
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
    ff(['-i', input, '-vf', fit(1600), '-q:v', '3', out]);
  } else {
    fs.copyFileSync(input, out);
  }
  if (input !== src) fs.unlinkSync(input);
  return path.basename(out);
}

function convertVideo(OUT, src, base) {
  if (!hasFfmpeg) {
    const out = path.join(OUT, base + path.extname(src).toLowerCase());
    if (!fresh(src, out)) fs.copyFileSync(src, out);
    return path.basename(out);
  }
  const out = path.join(OUT, base + '.mp4');
  if (fresh(src, out)) return path.basename(out);
  // 实况照片也保留原声：放大播放时能听到（背景音乐会自动压低）
  // 原声音量统一降到 70%：直接写进文件，iPhone 上也生效（iOS 不支持网页里改 video.volume）
  const audio = ['-af', 'volume=0.7', '-c:a', 'aac', '-b:a', '128k'];
  ff(['-i', src, '-vf', `${fit(VIDEO_LONG)},fps=30`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p', ...audio, '-movflags', '+faststart', out]);
  return path.basename(out);
}

// 视频封面：第一帧
function makePoster(OUT, src, base) {
  if (!hasFfmpeg) return null;
  const out = path.join(OUT, base + '.poster.jpg');
  if (!fresh(src, out)) ff(['-i', src, '-frames:v', '1', '-vf', fit(VIDEO_LONG), '-q:v', '4', out]);
  return path.basename(out);
}

export async function prepareMedia(siteKey, { quiet = false } = {}) {
  const site = getSite(siteKey);
  const SRC = path.join(ROOT, 'content', site.folder, 'photos');
  const OUT = path.join(ROOT, 'public', 'media', site.slug);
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
  const all = [...groups];
  if (all.length > site.max && !quiet) {
    console.warn(`[media] ${site.folder} 有 ${all.length} 项，只用前 ${site.max} 项，跳过：${all.slice(site.max).map(([, g]) => [g.image, g.video].filter(Boolean).join('+')).join('、')}`);
  }
  for (const [key, g] of all.slice(0, site.max)) {
    const base = safe(key);
    const type = g.image && g.video ? 'live' : g.video ? 'video' : 'image';
    const item = { type, name: key, files: [g.image, g.video].filter(Boolean) };
    if (g.image) item.image = `media/${site.slug}/` + (await convertImage(OUT, path.join(SRC, g.image), base));
    if (g.video) item.video = `media/${site.slug}/` + convertVideo(OUT, path.join(SRC, g.video), base);
    if (type === 'video') {
      const poster = makePoster(OUT, path.join(SRC, g.video), base);
      if (poster) item.poster = `media/${site.slug}/` + poster;
    }
    for (const k of ['image', 'video', 'poster']) if (item[k]) keep.add(path.basename(item[k]));
    items.push(item);
  }
  for (const f of fs.readdirSync(OUT)) if (!keep.has(f)) fs.rmSync(path.join(OUT, f), { force: true });
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(items, null, 2));
  if (!quiet) console.log(`[media] ${site.folder}：${items.length} 项（${items.filter((i) => i.type === 'live').length} 张实况、${items.filter((i) => i.type === 'video').length} 段视频）${hasFfmpeg ? '' : '，未找到 ffmpeg，视频按原样使用'}`);
  return items;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  for (const s of arg ? [getSite(arg)] : SITES) await prepareMedia(s.slug);
}
