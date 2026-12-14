# DSH WinUI 3 皮肤插件 — 构建计划

## 目标
把 DSH Web GUI 换成严格按 WinUI 3 / Fluent 2 规范实现的界面：
- 工作区（侧栏 workspace/session 列表）与设置导航使用 WinUI NavigationView 的**竖向选中指示条**（3×16px，600ms 双段缓动，位置在 200ms 阶跃、缩放连续）。
- 面板（侧栏、设置对话框、菜单）用 Acrylic；会话区整体用 Mica。
- 深/浅色 + Windows 强调色全部跟随系统。

## 已确认的技术底座
| 项 | 事实 | 影响 |
|---|---|---|
| 主题 token | 全部声明在 `body` / `body[data-ds-dark-theme]` | 覆盖必须用 body 选择器，两套都给 |
| 主题 API | `ctx.theme.register` / `ctx.theme.overrideTokens(source, {name:{light,dark}})` | 用 register 让它在「外观」里可选；用 overrideTokens 叠运行期层 |
| 强调色 | `HKCU\...\Explorer\Accent\AccentPalette` = 8×RGBA，索引 0..6 正是 MS 的 Light1..Dark3 | **无需近似**：直接算出 AccentFillColorDefault 等 |
| 强调色读取 | 桌面端页面是 `dsh-app://app`，无 Node；`ctx.webServer.register` 只在 Host 进程 | Host 半读注册表 → `host.call('accent')` 给 Client |
| 指示条位置 | 设置导航 navCell 有 `aria-current`；侧栏 session 行有 `aria-selected='true'` | 两个可靠的选中锚点，不依赖哈希类名 |
| CSS 产物命名 | `<hash>_<name>`（如 `utoszW_navCell`） | 一律 `[class$=xxx]` 后缀匹配 |
| 窗口圆角/标题栏 | 桌面已设 `titleBarStyle:'hidden'` + `titleBarOverlay{height:40,color:transparent}`，且 preload 设 `html[data-windows-titlebar]` + `--dsh-windows-titlebar-height:40px` | 皮肤只要接管这条分支即可得到 WinUI 窗体外观 |
| Mica | 原生 DWM 需改 Electron 壳层；插件可用构建时壁纸快照作为不透明页面根 | **壁纸渲染 Mica 无需补丁**；所有半透明层统一 `blur(30px) saturate(125%)`。旧壳层补丁保留为可选原生方案 |
| koffi | 在 Electron 主进程可用，插件在 host 进程 | 插件层不能调 DWM |

## 交付物（包 `dsh-winui3`）
```
pr-work/winui3-skin/
  package.json          dsh.bundle.patch + dsh.client{platform:web,immediately,inject}
  cordis.patch.yml      insert 行（含 config 默认值）
  index.js              Host：Config schema + webServer 读系统主题/强调色
  client.js             Client：注入样式 + 注册主题 + 读 host 强调色
  locale/{zh,en}.json   meta.title / meta.description / meta.detail
  docs/DETAIL.md        详情页
  icon.svg              原创图标
  src/                  （可选）分片的 CSS 源，便于维护，最终内联进 client.js
```

## Client 半的分层
1. **Token 层** — 把 Fluent 2 语义色映射到 `--dsw-alias-*`：`bg-base`←Mica 底、`bg-layer-1/2/3`←Card/Layer、`border-l1..l4`←ControlStroke/Divider、`label-*`←TextFill、`interactive-bg-hover/active`←Subtle、`state-*`←SystemFill、`brand-primary`←AccentFill。同时重绑圆角/动效/字体变量（`--dsw-radius-*`、`--ds-transition-*`、`--dsw-font-family`→Segoe UI Variable）。
2. **材质层** — `--dsw-alias-bg-base` 改为 Mica 分层（静心中性 + 强调色 wash + 可选噪点）；侧栏 `[class$=_root]`（sidebar root）与设置 `.panel` 走 Acrylic（blur+saturate+tint+噪点）；`prefers-reduced-transparency` 与「未聚焦」回落为实色。
3. **控件层** — 按钮/开关/复选框/输入/菜单/工具提示/对话框/滚动条逐项按 WinUI 规范重绘，状态齐全（rest/hover/pressed/selected/disabled/focus）。
4. **导航指示条层** — 用 JS（requestAnimationFrame 读 `getBoundingClientRect`）+ 一个绝对定位 traveler，实现 3×16px、`cubic-bezier(0.9,0.1,1,0.2)`→`cubic-bezier(0.1,0.9,0.2,1)`、600ms、位置 1/3 处阶跃、缩放连续的动画；首次渲染无动画（与原生一致）。挂在设置 navCell 与侧栏 session 行两处。
5. **强调色同步** — Host 读注册表 → Client 收到后计算 Light1..3/Dark1..3 与 AccentFill 系列，写进 CSS 变量；监听 `prefers-color-scheme` 与 aria 变化。

## 验证口径（必须做，不能只看一张图）
- 控制变量：**同一窗口、同一会话**，分别截「皮肤关闭」与「皮肤开启」；再分别截 light / dark。
- 指示条动画：录屏或连续三帧（t=0 / 330ms / 700ms）证明位置阶跃 + 高度伸缩，而不是纯位移动画。
- 材质：截 light/dark 各一张，肉眼核对分层（Mica 底 → 层 → 卡）。真 Mica 不可用要写明。
- 强调色：改系统强调色后重载，确认 UI 主色变化（控制变量：改前改后各一张）。
- 失焦/`prefers-reduced-transparency` 回落各一张。

## 待办顺序
1. 起包骨架 + 能被 `plugin_manager` 装上并出现在 Plugins 列表（最小可运行）。
2. Token 层（深/浅色先做对，界面立刻变）。
3. 材质层（Mica/Acrylic）。
4. 导航指示条（设置 + 侧栏）。
5. 控件层细化（按钮/开关/输入/菜单/对话框/滚动条）。
6. 强调色 + 系统主题联动。
7. 验收截图（控制变量）+ 详情页 + 图标。