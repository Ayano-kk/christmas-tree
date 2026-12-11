import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const CONTENT = path.resolve('content');
const IMAGE_RE = /\.(jpe?g|png|webp)$/i;

// 本地预览专用：编辑面板通过这些接口写入 content/ 目录。线上网站没有这些接口。
function editorPlugin() {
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
    configureServer(server) {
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
            if (kind === 'photos' && !IMAGE_RE.test(name)) return send({ ok: false, error: '只支持 jpg/png/webp' });
            if (kind === 'music' && !/\.mp3$/i.test(name)) return send({ ok: false, error: '只支持 mp3' });
            fs.writeFileSync(path.join(CONTENT, kind, name), await readBody(req));
            return send({ ok: true, name });
          }
          if (req.method === 'POST' && url.pathname === '/delete') {
            const name = safeName(url.searchParams.get('name') || '');
            const file = path.join(CONTENT, 'photos', name);
            if (name && fs.existsSync(file)) fs.unlinkSync(file);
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

export default defineConfig({
  base: './',
  plugins: [editorPlugin()],
  build: { chunkSizeWarningLimit: 2000 },
});
