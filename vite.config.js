import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { prepareMedia } from './tools/prepare-media.mjs';
import { getSite } from './tools/sites.mjs';

const MEDIA_RE = /\.(jpe?g|png|webp|heic|heif|mp4|mov|m4v|webm)$/i;

// 本地预览专用：编辑面板通过这些接口写入 content/ 目录。线上网站没有这些接口。
function editorPlugin(site, CONTENT) {
  const readBody = (req) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  const safeName = (name) => path.basename(String(name)).replace(/[^\w.\-一-龥]/g, '_');

  return {
    name: 'christmas-editor',
    apply: 'serve',
    async configureServer(server) {
      await prepareMedia(site.slug);
      server.middlewares.use('/__editor', async (req, res) => {
        try {
          const url = new URL(req.url, 'http://x');
          const send = (obj) => {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(obj));
          };
          if (req.method === 'POST' && url.pathname === '/config') {
            const data = JSON.parse((await readBody(req)).toString('utf8'));
            fs.writeFileSync(path.join(CONTENT, 'config.json'), JSON.stringify(data, null, 2) + '\n');
            return send({ ok: true });
          }
          if (req.method === 'POST' && url.pathname === '/upload') {
            const kind = url.searchParams.get('kind') === 'music' ? 'music' : 'photos';
            const name = safeName(url.searchParams.get('name') || 'file');
            if (kind === 'photos' && !MEDIA_RE.test(name)) return send({ ok: false, error: '只支持 jpg/png/webp/heic 图片和 mp4/mov/webm 视频' });
            if (kind === 'music' && !/\.(mp3|m4a|wav|ogg)$/i.test(name)) return send({ ok: false, error: '只支持 mp3 / m4a / wav / ogg' });
            fs.writeFileSync(path.join(CONTENT, kind, name), await readBody(req));
            if (kind === 'photos' && url.searchParams.get('last') !== '0') await prepareMedia(site.slug);
            return send({ ok: true, name });
          }
          if (req.method === 'POST' && url.pathname === '/delete') {
            // 一个条目可能有两个文件（实况照片 = 图片 + 视频），用逗号分隔
            for (const raw of String(url.searchParams.get('name') || '').split(',')) {
              const name = safeName(raw);
              const file = path.join(CONTENT, 'photos', name);
              if (name && fs.existsSync(file)) fs.unlinkSync(file);
            }
            await prepareMedia(site.slug);
            return send({ ok: true });
          }
          res.statusCode = 404;
          res.end();
        } catch (e) {
          res.statusCode = 500;
          res.end(String(e));
        }
      });
    },
  };
}

// 用 --mode 选哪一份圣诞树：npm run dev:tuotuo / dev:nangua / dev:moxianbao（构建见 tools/build-all.mjs）
export default defineConfig(({ mode }) => {
  const site = getSite(mode);
  const CONTENT = path.resolve('content', site.folder);
  return {
    base: './',
    resolve: { alias: { '@content': CONTENT } },
    define: { __SITE__: JSON.stringify(site) },
    plugins: [editorPlugin(site, CONTENT)],
    build: { chunkSizeWarningLimit: 2000 },
  };
});
