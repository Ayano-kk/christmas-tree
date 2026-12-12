# 3D 粒子圣诞树

一段约 90 秒、分 7 幕的 3D 粒子动画网页：星空 → Merry Christmas → 圣诞老人雪橇 → 流星坠落 → 圣诞树生长（树顶粉色爱心）→ 照片回忆 → 名字和祝福。支持摄像头手势、鼠标和键盘控制。

## 修改内容

所有内容都在 `content/` 文件夹里：

| 内容 | 位置 |
| --- | --- |
| 标题、名字、祝福语、是否自动播放 | `content/config.json` |
| 照片、视频、iPhone 实况照片（建议 10 个左右，按文件名排序） | `content/photos/` |
| 背景音乐（可选，mp3） | 放进 `content/music/`，并在 `config.json` 的 `music` 里写文件名 |

不放音乐时，网页会实时合成八音盒版的 Jingle Bells 和 We Wish You a Merry Christmas（公有领域曲目）。

也可以在本地预览时点左上角的“编辑内容”按钮，直接上传照片、改文字。这个按钮只在本地出现，线上网站没有。

> 注意：仓库是公开的，放进 `content/photos/` 的照片和视频任何人都能看到。

### 视频和实况照片

- **视频**：mp4 / mov / webm 都可以，直接放进 `content/photos/`。照片环节里视频会静音循环播放；放大后打开声音，背景音乐自动压低。
- **iPhone 实况照片**：一张实况照片其实是同名的一张图 + 一段 3 秒视频。在 Mac“照片”App 里选中后用“文件 → 导出 → 导出未修改的原件”，会得到 `IMG_1234.HEIC` 和 `IMG_1234.MOV`，两个一起放进 `content/photos/` 即可（文件名必须相同）。平时显示静态照片，鼠标或握拳停在上面、放大时，会像 iPhone 那样动起来播一遍，转到正面时偶尔也会自己动一下。
- HEIC、MOV（HEVC 编码）浏览器不一定能直接播放，构建时 `tools/prepare-media.mjs` 会自动转成 JPG 和 H.264 MP4、缩小尺寸，放到 `public/media/`（这个文件夹不进仓库）。GitHub Actions 会自动做这一步，你只需要提交原文件。
- 单个文件尽量小于 20 MB，视频建议 15 秒以内，网页打开会更快。

## 本地预览

需要 Node.js 20 以上。

```bash
npm install
npm run dev
```

打开终端里显示的地址（通常是 http://localhost:5173）。摄像头在 localhost 下可以直接用。

## 部署

推送到 `main` 分支后，GitHub Actions 会自动构建并发布到 GitHub Pages，一两分钟后生效。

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

Three.js 粒子 + UnrealBloom 辉光，MediaPipe Hand Landmarker 识别手势，Vite 打包。字体 Great Vibes 使用 SIL Open Font License（见 `public/fonts/OFL.txt`）。驯鹿模型是 Quaternius 的 Stag（CC0 公共领域），粒子跟随模型自带的奔跑动画。雪橇和圣诞老人是用距离场雕刻的点云，由 `tools/gen-sleigh.mjs` 离线生成 `public/models/sleigh.bin`，改造型后重新运行 `node tools/gen-sleigh.mjs` 即可。
