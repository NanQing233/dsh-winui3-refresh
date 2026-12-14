<h1 align="center">WinUI 3 Refresh</h1>

<p align="center"><img src="icon.svg" width="96" height="96" alt="WinUI 3 Refresh icon"></p>

按 WinUI 3 与 Fluent 2 规范重绘 DeepSeek Harness 页面：标准 Mica 画布、统一的毛玻璃材质、跟随 Windows 主题色的强调色、选择指示条动画，以及可选的原生 DWM Mica 采样扩展。

<p align="center">简体中文 | <a href="README.en.md">English</a></p>

## 功能

- **系统主题色画布**：页面根为可感知明暗的固体背景，激活态叠加均匀的强调色 tint。禁止壁纸铺图与空间渐变，无需修改 DSH。
- **Mica（可选扩展）**：安装壳层补丁后，窗口直接采样桌面壁纸。此时 UI 自动回退为不透明表面——壁纸画在窗口层，网页里的 `backdrop-filter` 采不到它，半透明只会剩一层发灰的 tint；壁纸只在没有表面绘制的区域露出。
- **统一材质**：侧栏、会话头、设置弹窗、菜单、输入区一叠面板、悬浮卡、上下文压缩条等表面统一按 Fluent 层级取毛玻璃不透明度，可在设置中逐级调节。
- **强调色实时同步**：读取 Windows 注册表里的强调色阶梯（Host 路由下发），Windows 换强调色后无需重启即可跟随。
- **选择指示条**：侧栏与设置轨有 WinUI 原生的 3×16 滑动指示条（600ms 两段曲线），滚动、置顶、重排都跟得上。

## 要求

- Windows 11（本插件只针对 Windows 桌面壳层；Host 半读取注册表与 DWM 设置）
- Node.js（运行测试与构建脚本）
- Edge 或 Chrome（仅运行 `node --test tests/` 中的浏览器类用例时需要，缺失时自动跳过）

## 安装

npm 包：[dsh-winui3-refresh](https://www.npmjs.com/package/dsh-winui3-refresh)

```powershell
dsh plugin --profile desktop add dsh-winui3-refresh
```

## 让 Agent 安装


### 不安装扩展

```text
请帮我安装这个 DSH 皮肤插件，不要安装 Mica 扩展：

仓库：https://github.com/NanQing233/dsh-winui3-refresh.git

安装步骤：
1. 在 desktop profile 下安装：dsh plugin --profile desktop add dsh-winui3-refresh。
2. 提醒我重启 DSH（或在 DSH 里按 Ctrl+R 重载页面）。
3. 运行 node --test tests/ 确认通过，并告诉我每个关键断言是否通过。

不要改 app.asar，不要动 optional/ 目录。
```

### 安装 Mica 扩展

```text
请帮我安装这个 DSH 皮肤插件，并在安装完成后额外安装 Mica 扩展：

仓库：https://github.com/NanQing233/dsh-winui3-refresh.git

插件安装步骤：
1. 在 desktop profile 下安装：dsh plugin --profile desktop add dsh-winui3-refresh。
2. 提醒我重启 DSH（或在 DSH 里按 Ctrl+R 重载页面）。

Mica 扩展步骤（先读仓库 optional/README-mica.md）：
1. Mica 补丁是针对 DSH 安装包 app.asar 的手动补丁，DSH 更新后会失效，需要重打；它影响该安装的所有窗口，不只是皮肤。
2. 用 optional/patch-live-asar.mjs extract 抽出 lib/main.js 与 system-proxy 到工作目录。
3. 运行 node optional/apply-mica-patch.mjs <工作目录>\lib 打补丁（每处替换必须恰好匹配一次，否则中止且不写文件）。
4. 用 optional/patch-live-asar.mjs repack 回包，生成 app.asar.new（校验 4 个标记，unpacked 目录不动）。
5. 把 app.asar.new 的 SHA256 写进 optional/install-mica-patch.ps1 的 ExpectedCandidateHash 和 optional/mica-patch-core.mjs 的 CANDIDATE_SHA256，否则安装器会拒绝。
6. 完全退出 DSH 后运行 optional/install-mica-patch.cmd 安装候选包；撤销用 install-mica-patch.cmd revert。
7. 在 desktop-preferences.json 里把 "windowsMaterial" 改为 "mica"，重启 DSH。
8. 在皮肤设置页打开「Mica 效果（需壳层补丁）」开关确认效果。开启后 UI 会回退为不透明表面，壁纸只在没有表面绘制的区域露出；Acrylic 模糊始终只模糊页面内容，不要指望补丁改变它。

最后运行 node --test tests/ 确认通过，并告诉我插件安装与扩展安装各自是否完成，未完成的部分原因是什么。
```

## 卸载

```powershell
# 1. 卸载插件
dsh plugin --profile desktop remove dsh-winui3-refresh
# 2. 重启 DSH

# 若装过 Mica 扩展，先撤销补丁：
optional\install-mica-patch.cmd revert
# 并把 desktop-preferences.json 的 "windowsMaterial" 改回 "off"，重启
```

## 使用

- 打开 **设置 → WinUI 3 Refresh**：
  - **毛玻璃不透明度**三档滑块（菜单 / 选单 / 发送框）；侧栏使用固定浓度，不在此调节。
  - **Mica 效果（需壳层补丁）** 开关：让窗口直接采样桌面壁纸。需要安装可选的壳层补丁，没有补丁时开启只会让窗口变透明、不显示壁纸。开启后不再叠加系统色 tint，UI 回退为不透明表面。
  - **主题色背景** 开关：可选额外功能。以 Windows 系统强调色为不透明基底淡着色，所有半透明层统一高斯模糊；无需修改 DSH。默认关闭，不影响普通 Acrylic 皮肤。
  - 两个 Mica 开关互斥：打开一个会自动关闭另一个。
  - **恢复默认**：清空保存过的不透明度。
- 主题切换、Windows 强调色变更、窗口失焦/恢复都会实时跟随，不需要重启。
- `prefers-reduced-transparency` 与强制色彩模式下，材质会自动退成不透明回退，请勿在该模式下期望毛玻璃。

## 可选扩展：Mica 效果，采样桌面壁纸

这是原生 DWM Mica 的手动补丁，**不是插件依赖**。两种背景效果的差别：

- **主题色背景**：皮肤在页面内绘制，不透明根 + 强调色 tint，毛玻璃正常。
- **Mica 效果**：窗口材质由 DWM 画在页面之外，能看到真实桌面壁纸；代价是 `backdrop-filter` 没有页面像素可采样，UI 只能回退成不透明表面（与关闭系统透明度时同一套降级）。

原理：DSH 壳层在非 macOS 恒返回 `"off"`，且把 `windowsMaterial` 的 `mica/acrylic` 强制改回 `off`。补丁改 `lib/main.js` 与 `lib/system-proxy-*.js` 三处，让 win32 调 `window.setBackgroundMaterial('mica')`。

生成并安装候选包（仓库里没有现成补丁包；**DSH 每次更新后** `app.asar` **都会被换掉，必须重新生成并更新哈希**）：

```powershell
# 1. 抽出要改的两个条目
node optional/patch-live-asar.mjs extract "E:\DSH Next\resources\app.asar" .\mica-work
# 2. 打补丁（fail-closed：每处替换必须恰好匹配一次）
node optional/apply-mica-patch.mjs .\mica-work\lib
# 3. 回包，校验 4 个标记后生成 app.asar.new（其余条目按原字节搬运）
node optional/patch-live-asar.mjs repack "E:\DSH Next\resources\app.asar" .\mica-work
# 4. 把 app.asar.new 的 SHA256 写进 install-mica-patch.ps1 的 ExpectedCandidateHash
#    （以及 mica-patch-core.mjs 的 CANDIDATE_SHA256），否则安装器拒绝
# 5. 完全退出 DSH 后：
optional\install-mica-patch.cmd
```

装好后在 **设置 → WinUI 3 Refresh** 打开「Mica 效果（需壳层补丁）」开关。撤销：`optional\install-mica-patch.cmd revert`，并把 `desktop-preferences.json` 的 `windowsMaterial` 改回 `off`。

### 校验发布者签名（装了 minisign 才校验）

候选包是可执行代码。GitHub release（https://github.com/NanQing233/dsh-winui3-refresh/releases）会附带 `app.asar.new.sha256`、它的 minisign 签名 `app.asar.new.sha256.minisig` 和公钥 `minisign.pub`。核对公钥指纹后可以这样装：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File optional\install-mica-patch.ps1 `
  -ChecksumFile app.asar.new.sha256 -SignatureFile app.asar.new.sha256.minisig -PublicKeyFile minisign.pub
```

- 本机**装了 minisign**：先验签，通过后使用校验文件里的 SHA256；验签失败、或该哈希与脚本内固定值不一致时拒绝安装，不改动任何文件。
- 本机**没装 minisign**：跳过验签并提示一句，按脚本内固定哈希校验（安装照常）。

详情与风险见 [optional/README-mica.md](optional/README-mica.md)。提醒：Windows 在 DSH 运行时锁定 `app.asar`，安装必须在完全退出后进行。

## 技术细节

### 架构

| 部分 | 文件 | 做什么 |
| --- | --- | --- |
| Host 半 | `index.js` | 只做一件事：读 Windows 注册表强调色阶梯与系统开关（`AccentPalette`、Personalize 的透明度/动画、DWM），经 loopback 路由 `/dsh-winui3-refresh/system` 下发给页面。必须声明 `export const inject = ['webServer']`，否则路由注册滞后会导致颜色不跟随。 |
| Client 半 | `client.js`（由 `build.mjs` 生成） | 注入样式表、用 `src/accent.js` 轮询 Host 路由（5s + 窗口聚焦重读）、驱动选择指示条、弹层滚动条与搜索框增强。 |
| 样式 | `src/winui3.css` | 全部 token 与表面材质。两套 palette 都显式映射 `--dsw-alias-button-primary-fill/hover/dimmed` 到皮肤强调色，否则设置页“充值”等宿主 primary 按钮会落回白色填充配白字。 |
| 选择指示条 | `src/selection-bar.js` | 每列表至多一条，挂在 `<body>` 上 `position: fixed`。选中变化用行身份判定（不是几何差分）；动画为一条 600ms 两段曲线。滚动时贴行跟随；宿主替换/重排导致的短暂消失保留最后几何 600ms。 |
| 设置页 | 皮肤设置页注册到 `settings.section` | 三档 Acrylic 不透明度（菜单/选单/发送框）、「Mica 效果（需壳层补丁）」、「主题色背景」两个互斥开关、「恢复默认」。 |

### 材质层级

不透明度以 Fluent 的真实层级映射（0 = 全透，100 = 全不透明），且某一级为 0 或 100 时去掉该级的高斯模糊：

- 侧栏本体：只画一层 `::before`，本体上**绝不**设 `backdrop-filter`（会劫持内部 `position: fixed` 元素）。菜单内层强制透明无模糊，防止双层叠暗；发送区必须清掉宿主的 `will-change`，否则 Chromium 152 浅色下会整条清成白色。
- 菜单：宿主自带的 `_material` 已经画了材质（`--dsw-menu-surface-fill`），皮肤只把这个 token 换成自己的 Acrylic 混合，不再重画一层；嵌套子菜单的材质仍被中和，避免叠层。模糊来自皮肤定义的 `--dsw-menu-backdrop-filter`（宿主主题里该值为空）。
- 弹层、悬浮卡、输入区一叠面板（任务面板、目标栏、队列面板、对话框）统一取各自的 Acrylic 族，画在 `::before` 上。
- 折叠态悬浮卡的文字在两种主题都是白色，所以它的毛玻璃必须保持深色基底（`--winui-hovercard-base`），跟随主题基色会在浅色下白字压浅底。
- 强调色文本在两种主题都是白色；凡是“强调色文字压在 `--dsw-alias-label-primary` 填充上”的宿主配对，必须用反相 token 中和，已知一处为提问卡片勾选框。
- Mica 有两种语义：`data-winui3-mica` 是页面内画布（不透明根 + tint）；`data-winui3-dwm-mica` 露出窗口壁纸，并与 `data-winui3-opaque` 共用降级（alpha 100% 且无模糊），因为页面无法模糊 DWM 材质。四个 alpha 覆写用 `!important`，压过设置页写在 `<body>` 上的内联值。
- 降级路径（关透明度、`prefers-reduced-transparency`、`forced-colors`）必须保持无模糊。

### 文本与行内控件

- 不给裸 `role` 容器（radio / checkbox / switch）强制尺寸与背景，宿主把这些 role 用在整行选项容器上，强制尺寸会挤坏排版。
- 对话页签等容器不做列表选择误判；上下文压缩条只改折叠态，展开摘要保留宿主实色吸顶头。

### 构建与测试

```powershell
node build.mjs          # 生成 client.js（样式内嵌为字符串常量，不手改生成物）
node --test tests/      # 170 个用例：真实浏览器计算样式、mini-DOM 行为、安装器、
                        # 清单校验（dsh.client.inject 必须对应当前安装真实存在的模块）
```

> 修改后记得重跑构建：`client.js` 与 `src/` 必须同步，有测试守住。

### 常见问题

- **颜色不跟随 Windows 强调色**：先确认 Host 路由注册（`export const inject = ['webServer']` 在），再重启页面；路由未注册时皮肤会落到库存蓝回退。
- **插件没生效**：检查 `dsh.client.inject` 里列的模块在当前 DSH 安装中真实存在；不存在的依赖会让整个插件静默跳过。Host 显示 ACTIVE 不代表 Browser 已激活。
## 目录结构

```text
dsh-winui3-refresh/
├─ index.js            Host 半（注册表读取 + 系统路由）
├─ client.js           Client 半（构建生成物，勿手改）
├─ src/
│  ├─ winui3.css       全部样式与材质
│  ├─ client-body.js   Client 入口（强调色轮询、选择条驱动）
│  ├─ selection-bar.js 选择指示条控制器
│  ├─ accent.js        强调色阶梯解析
│  ├─ popover-scrollbar.js / popover-search.js  弹层增强
│  └─ mica.js / opacity.js / edge-fade.js
├─ optional/           Mica 扩展（补丁脚本、安装器、说明）
├─ icon-candidates/    图标备选与对比图
├─ tests/              测试（170 个用例）
├─ docs/               fixture 与校验记录
├─ build.mjs           构建脚本
└─ icon.svg            插件图标
```

## 致谢

- 设计参照 Microsoft 的 WinUI 3 与 Fluent 2 规范。本项目只按其公开的设计规范重写了外观，没有打包或复制其代码、图标字体或资源。
- 测试夹具里的宿主 CSS 片段（`docs/fixtures`）来自 DeepSeek Harness，仅用于测试。

## 许可证

[Mozilla Public License 2.0](LICENSE)

---

<p align="center"><a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white" alt="powered by dsh"></a></p>
