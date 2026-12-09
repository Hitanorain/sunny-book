# SunnyBook · 开发与扩课衔接手册（DEV_NOTES）

本文件用于新会话快速衔接 **SunnyBook · 阳光绘本英语** 的全部工程规范、素材流水线与避坑要点。开新对话时请同时阅读 [CURRICULUM.md](CURRICULUM.md)。

---

## 1. 项目概况与部署

- **本地目录**：`C:\Users\GXY\Gemini\sunny-book`（严禁修改 `C:\Users\GXY\Projects`）
- **GitHub 仓库**：`https://github.com/Hitanorain/sunny-book`（分支 `main`）
- **线上地址**：`https://hitanorain.github.io/sunny-book/`
- **游戏大厅主页**：`C:\Users\GXY\Gemini\Hitanorain.github.io`（已集成 SunnyBook 卡片与 `thumbs/sunny-book.jpg`）
- **架构特点**：纯静态零构建（原生 HTML + CSS + ES Modules + WebAudio + Service Worker），可直接用 `python -m http.server 8765` 本地预览。
- **当前规模（23 单元 · `A1–A4`）**：`images/*.webp` 共 **138** 张（`768×768`），`audio/*.mp3` 共 **546** 条（含 12 条中英文随机完课语音）。

---

## 2. 扩充新单元的标准流程（必须按序执行）

### Step 1：先做语言学与内容人工审核（生成图片/语音前必做）
参考 [CURRICULUM.md](CURRICULUM.md) 的质量规范，新增每个单元前必须逐条检查：
1. **母语地道性与儿童视角**：符合 4–7 岁儿童自然表达（例如用 `This is my baby sister.` 而非 `This is my baby.`；表扬语保留地道的 `Super!` / `Great!` 等，不生硬直译）。
2. **图文严格一致**：每页核心动作、颜色、大小比例、**数量（如数数单元）** 必须与英文句 100% 对齐。
3. **数据字段一致**：`src/books.js` 中每页 `kw` 必须原样出现在 `en` 句子里，并与 `blank.answer`、`img` 文件名及音频 key 完全对应；同一单元的干扰项不重义、不产生歧义。

### Step 2：批量生成插画（Gemini Nano Banana 3）
- **参考脚本**：`tools/make-images-batch3.py`（支持单参考图与双主角参考图）
- **API 端点**：`https://generativelanguage.googleapis.com/v1beta/interactions`
- **模型**：`gemini-nano-banana-3`（已实测上线，与现有绘本画风及 Lulu/Leo 角色高度一致；Batch 3 全部 60 张均由其生成）。
- **密钥位置**：`C:\Users\GXY\.secrets\gemini-key.txt`
- **风格与角色一致性**：
  - 每次调用传入 1 张现有插画作为参考图（`type: "image", mime_type: "image/jpeg"`），确保全书保持统一的温暖水粉/水彩儿童绘本画风，且画面 **ZERO text / ZERO letters / ZERO numbers / ZERO watermarks**。
  - 固定主角参考图：
    - **Momo（橘猫）**：`images/momo_in_box.webp` 等
    - **Lulu（双丸子头红丝带小女孩，黄 T 恤 + 牛仔背带裤）**：`images/day_eat.webp`
    - **Leo（蓬松黑发小男孩，绿白条纹 T 恤 + 卡其短裤）**：`images/feel_happy.webp`
    - 通用画风参考：`images/size_elephant_big.webp` / `images/size_whale_big.webp`
  - 若引入新固定主角，先单独生成 1 张 Anchor 图确认满意后再批量生成同角色其余 5 页。
- **输出规格**：统一经 `ffmpeg` 转码为 `768×768` 的 WebP 存入 `images/`，原图暂存 `tools/_img_raw/`（已在 `.gitignore` 中忽略）。
- **成本参考**：标准价约 `$0.0336` / 张（1K），Batch API 半价约 `$0.0168` / 张。

### Step 3：批量生成双语语音（Gemini 3.8 Flash TTS）
- **参考脚本**：`tools/make-voice-batch2.py`
- **模型**：`gemini-3.8-flash-tts`（`v1beta/interactions`）
- **音色固定配置**：
  - **英文**：`Leda`（自然活泼儿童绘本语速，不刻意拖慢；慢速由界面小乌龟按钮和语速滑块控制）
  - **中文**：`voice_z9z7f74wfxnd`（风格 C · 温柔治愈绘本姐姐）
- **打包与切分规范**：
  - 每批 5–8 句，用 `<long pause> <long pause>` 分隔，经 PCM RMS 静音谷底检测切分，再用 `ffmpeg` 转 64 kbps 单声道 MP3 存入 `audio/`，批次原始 WAV 缓存在 `tools/_tts_batches/`（已忽略）。
  - **防串轨强制护栏**（已写入 `make-voice-batch2.py`，复用时务必保留）：
    1. Prompt 必须明确要求 `Read ONLY the exact sentences verbatim ... do NOT add any extra sighs, yawns, hums, gasps, or filler sounds`（避免像曾经 `I am sleepy.` 那样多读一声叹气导致切片错位）。
    2. 切分后保留**片段数校验 + 异常短片段检测**（若检测出 <0.45s 的异常段或数量不符，自动二分重试或人工检查）。
    3. 新音频生成后务必**抽检或逐批核验时长**，确认没有串轨，并同步更新 `audio/manifest.js`。
- **历史语速归一化说明**：[src/audio.js](src/audio.js) 中仅对最早 3 个旧单元（`momo` / `sunny_day` / `big_little`）保留了 `1.12×` 基础倍速归一化；**所有新增单元均按自然轻快语速录制，不需要加入 `LEGACY_PREFIXES`**。

### Step 4：更新数据与版本号（两层增量缓存规范）
SunnyBook 已采用**两层增量缓存**（[sw.js](sw.js) + [src/offline.js](src/offline.js)）：
- **`APP_CACHE = 'sunny-book-app-v<版本号>'`**：仅存 10 个 HTML / CSS / JS 外壳文件（~80 KB）。
- **`MEDIA_CACHE = 'sunny-book-media-v1'`**：永久素材桶，以纯净 URL（无 `?v=`）存所有 `images/*.webp` 和 `audio/*.mp3`。

**每次发版 / 扩课只需做 3 件事：**
1. 更新 `src/books.js`（新增单元）和 `audio/manifest.js`（新增音频 key 列表）。
2. 将 `APP_VERSION` 递增（例如 `20261208d` → `20261209a`），同步更新以下 4 处的 `?v=` 与 `APP_CACHE`：
   - `index.html`（`style.css?v=...`、`audio/manifest.js?v=...`、`src/app.js?v=...`）
   - `sw.js`（仅改 `APP_CACHE`，**千万不要改 `MEDIA_CACHE`**）
   - `src/offline.js`（`APP_VERSION` 和顶部 `books.js?v=...`）
   - `src/app.js`（顶部的模块 import `?v=...`）
3. **不要修改 `MEDIA_CACHE` 名称**！这样已缓存的老单元图片和语音 100% 保留，用户设备只会增量下载新单元素材。
   - 若未来**单独重录某一条已有 MP3**，只需在 `src/audio.js` 的 `CLIP_REV` 里登记该 key（例如 `{ en_fam_baby: 2 }`），`sw.js` 会自动按精确 URL 绕过旧缓存拉取新音频。

---

## 3. UI / 交互与音画既定共识（请勿随意破坏）

- **iPad 横屏 & 桌面宽屏均衡布局**（[style.css](style.css)）：
  - `📖 听绘本`：居中双页绘本摊开（左大图 `~520px`，右文案/朗读/翻页点，外侧 `<` `>` 箭头，支持触控/鼠标横向滑动翻页与键盘方向键，`#lFoot` 隐藏）。
  - `🎧 听音找图` / `🧩 绘本测验`：居中 `1×4` 横排 4 张大插画卡片，下方紧贴居中浮起的 `640px` 圆角检查栏（`#lFoot`），不沉底。
  - `🖼️ 看图选句` / `✨ 词卡填空`：居中双栏紧贴对齐（左 `~490px` 主图，右选项与检查栏紧凑成组）。
  - `🌟 绘本总览` 与 `#finish` 庆祝页：按钮紧贴内容下方居中浮起，在 `1180×820` 与 `1280×800` 下均做到一屏无滚动。
- **BGM**：[src/audio.js](src/audio.js) 中的 `makeBgmSamples()`（F 大调 32 小节、118 BPM、约 65 秒无缝循环），用户已试听定版，无明确需求勿改。
- **完课语音**：`WIN_LINES` 共 12 条中英文随机播放（6 英 + 6 中），不要改回单条固定台词。
- **语速调节**：设置面板内置 `0.80×–1.25×` 语速滑块（默认 `1.00×`）。

---

## 4. 额度与预算备忘

- 用户 Google Cloud 账单已激活：
  - **GCP Free Credit `$300`**（有效期 `2026-12-07` 至 `2027-03-08`）
  - **Google Developer Program（Google AI Pro）每月 `$10` 赠金**（按月发放、单笔有效期 12 个月）
- 按官方价格估算：每扩充 **10 个完整 RAZ Level A 单元**（60 张插画 + ~230 条双语语音），标准模式约 **`$2.6`**，Batch API 模式约 **`$1.1`**。扩充到 60–80 单元预算完全充裕。
- 每次发版前建议起本地静态服务并通过浏览器验证：0 Console 报错、0 失败请求、图文/音频正常播放、横屏 iPad（`1180×820`）与桌面（`1280×800`）一屏均衡显示。
