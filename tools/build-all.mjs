// 构建三份圣诞树：dist/<slug>/ 各是一个完整的网站，部署后网址是 https://ayano-kk.github.io/christmas-tree/<slug>/
// 用法：node tools/build-all.mjs（npm run build）；只构建一份：node tools/build-all.mjs tuotuo
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SITES, getSite } from './sites.mjs';
import { prepareMedia } from './prepare-media.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const MEDIA = path.join(ROOT, 'public', 'media');
const only = process.argv[2];
const list = only ? [getSite(only)] : SITES;

// 清掉 public/media 里不属于任何一份的旧文件（早期版本直接放在 media/ 下）
if (fs.existsSync(MEDIA)) {
  for (const f of fs.readdirSync(MEDIA)) if (!SITES.some((s) => s.slug === f)) fs.rmSync(path.join(MEDIA, f), { recursive: true, force: true });
}
if (!only) fs.rmSync(DIST, { recursive: true, force: true });

const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
for (const site of list) {
  await prepareMedia(site.slug);
  const out = path.join(DIST, site.slug);
  console.log(`\n[build] ${site.folder} → dist/${site.slug}/`);
  execFileSync(process.execPath, [vite, 'build', '--mode', site.slug, '--outDir', out, '--emptyOutDir'], { cwd: ROOT, stdio: 'inherit' });
  // public/ 整个会被复制进去，删掉其他几份的照片视频，每个网站只带自己的
  for (const other of SITES) if (other.slug !== site.slug) fs.rmSync(path.join(out, 'media', other.slug), { recursive: true, force: true });
}

// 根目录：不列出三份的链接，只放一个简单的页面
fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'index.html'), `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Merry Christmas</title>
<style>html,body{margin:0;height:100%;background:#05040b;color:#ffd6e6;display:flex;align-items:center;justify-content:center;
font:300 28px/1.4 Georgia,serif;letter-spacing:.2em}</style></head>
<body>Merry Christmas</body></html>
`);
console.log('\n[build] 完成：' + list.map((s) => `${s.folder} → /${s.slug}/`).join('，'));
