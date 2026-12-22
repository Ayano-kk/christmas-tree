# 3D 粒子圣诞树

一段约 90 秒、分 7 幕的 3D 粒子动画网页：星空 → Merry Christmas → 圣诞老人雪橇 → 流星坠落 → 圣诞树生长（树顶粉色爱心）→ 照片回忆 → 名字和祝福。支持摄像头手势、鼠标和键盘控制。

## 三份圣诞树

同一套程序做成三份，各有自己的照片、音乐和祝福语，部署成三个网址：

| 文件夹 | 照片位 | 网址 |
| --- | --- | --- |
| `content/坨坨圣诞树/` | 10 | https://ayano-kk.github.io/christmas-tree/tuotuo/ |
| `content/南瓜圣诞树/` | 20 | https://ayano-kk.github.io/christmas-tree/nangua/ |
| `content/魔仙堡圣诞树/` | 30 | https://ayano-kk.github.io/christmas-tree/moxianbao/ |

根地址 https://ayano-kk.github.io/christmas-tree/ 只显示一行 Merry Christmas，不列出这三份的链接。照片位数量在 `tools/sites.mjs` 里。

## 修改内容

每个文件夹里都有一份 `说明.txt`，结构一样：

| 内容 | 位置 |
| --- | --- |
| 标题、名字、祝福语、是否自动播放 | `config.json` |
| 照片、视频、iPhone 实况照片（按文件名排序，超出照片位的不显示） | `photos/` |
| 背景音乐（mp3 / m4a / wav / ogg，可选） | `music/`：放一首就自动用它；多首时在 `config.json` 的 `music` 里写文件名 |

不放音乐时，网页会实时合成八音盒版的 Jingle Bells 和 We Wish You a Merry Christmas（公有领域曲目）。

也可以在本地预览时点左上角的“编辑内容”按钮，直接上传照片、视频、音乐，改文字。这个按钮只在本地出现，线上网站没有。

> 注意：仓库是公开的，放进 `content/` 的照片和视频任何人都能看到。

### 视频和实况照片

- **长宽比**：照片和视频按各自的比例显示，横拍是横卡片、竖拍是竖卡片，不裁切。
- **视频**：mp4 / mov / webm 都可以。照片环节里视频静音循环播放；放大后打开声音。
- **iPhone 实况照片**：同名的一张图 + 一段视频算一张实况照片，例如 `IMG_1234.JPG` + `IMG_1234.MOV`（HEIC + MOV 也可以），两个一起放进 `photos/`。平时显示静态照片，鼠标或握拳停在上面时静音动一下；放大后带原声播放；转到正面时偶尔也会自己动一下。
- **背景音乐自动调低**：放大视频或实况照片时，背景音乐降到约两成音量（不暂停），关掉放大后恢复。
- HEIC、MOV（HEVC 编码）浏览器不一定能直接播放，构建时 `tools/prepare-media.mjs` 会自动转成 JPG 和 H.264 MP4、缩小尺寸，放到 `public/media/<slug>/`（不进仓库）。GitHub Actions 会自动做这一步，你只需要提交原文件。
- 单个文件尽量小于 20 MB，视频建议 15 秒以内，网页打开会更快。

## 本地预览

需要 Node.js 20 以上。

```bash
npm install
npm run dev:tuotuo      # 坨坨圣诞树
npm run dev:nangua      # 南瓜圣诞树
npm run dev:moxianbao   # 魔仙堡圣诞树
```

打开终端里显示的地址（通常是 http://localhost:5173）。摄像头在 localhost 下可以直接用。

## 部署

推送到 `main` 分支后，GitHub Actions 会运行 `npm run build`（`tools/build-all.mjs`）依次构建三份，发布到 GitHub Pages，一两分钟后生效。

## 操作方式

| 动作 | 手势 | 鼠标 | 键盘 |
| --- | --- | --- | --- |
| 散开成星尘 | | 按住左键 | 按住 Shift |
| 第 1 幕 → 雪橇 | 张开手掌或握拳 | 单击 | 空格 |
| 第 2 幕 → 流星坠落 | 打响指 | 单击 | 空格 |
| 第 4 幕 → 照片（树长好后会自动展开，也可以提前） | 捏合（拇指碰食指） | 单击 | 空格 或 P |
| 第 5 幕 → 祝福 | 打响指 | 双击空白处 | 空格 或 P |
| 旋转视角 | 手往左右移动 | 拖动 | ← → |
| 放大照片 | 握拳把光标移到照片上（照片会微微放大高亮），再张开手掌 | 单击照片 | 1–9 |
| 关闭放大的照片 | 握拳 | 再单击 | Esc |
| 回到上一幕 | | 右键 | Backspace |
| 重新开始 | | 结尾按钮 | R |

手势是“触发”式的：识别到的那一刻就进入下一幕，不需要一直保持。默认是手势模式。

其他按键：A 切换手势模式/自动播放，M 静音，C 开关摄像头，F 全屏，H 隐藏界面。

## 技术

Three.js 粒子 + UnrealBloom 辉光，MediaPipe Hand Landmarker 识别手势，Vite 打包。字体 Great Vibes 使用 SIL Open Font License（见 `public/fonts/OFL.txt`）。驯鹿模型是 Quaternius 的 Stag（CC0 公共领域），飞奔的步态在 `src/gait.js` 里用算式生成。雪橇和圣诞老人是用距离场雕刻的点云，由 `tools/gen-sleigh.mjs` 离线生成 `public/models/sleigh.bin`，改造型后重新运行 `node tools/gen-sleigh.mjs` 即可。
