# WinUI 3 / Fluent 皮肤插件 — 已核实事实（第一轮勘察）

安装环境：`dsh-desktop-next 2.0.24-next`，内含 `@deepseek-ai/dsh*@0.2.2-rc.5`；Electron，页面 origin `dsh-app://app`；profile = `desktop`。

## 1. 宿主 token 层（唯一的换肤底座）

`dsh-client-ui-theme/src/styles/design-platform.css`（511 行，已通读）：

- **两处声明**：`body { --dsw-static-* … --dsw-alias-* … }` 与 `body[data-ds-dark-theme] { … }`，即所有语义 token 都挂在 `<body>` 上，暗色靠 body 属性切换。→ 插件换肤只要覆盖同名 custom property，且两套都要给。
- 命名族：`--dsw-static-<hue>-<step>`（原始色阶）、`--dsw-alias-*`（语义，UI 实际消费）、`--dsw-specific-*`（列/侧栏等专用）。
- 关键语义 token（皮肤必须重新映射的都在这）：
  - 背景：`--dsw-alias-bg-base`（应用底）、`bg-layer-1/2/3`、`bg-overlay`、`bg-module-platform`、`bg-mask-1/2/3`、`--dsw-specific-sidebar-fill`、`--dsw-specific-menu`
  - 描边：`border-l1..l4`、`border-inverted`、`border-selected`
  - 文字：`label-primary/secondary/tertiary/caption/dimmed/on-color`
  - 交互：`interactive-bg-hover/active`、`interactive-bg-hover-solid/accent`
  - 状态：`state-error/success/warn/idle/done/business-primary`
  - 品牌：`brand-primary`、`brand-primary-new-colorprimary-new-color`、`button-primary-fill/hover`
  - 滚动条：`scrollbar-bg-l1/l2`、`scrollbar-hover-l1/l2`
- `base.css`：`--ds-ease-in-out: cubic-bezier(0.4,0,0.2,1)`、`--ds-transition-duration{,-fast:0.1s,-slow:0.3s}`、`--dsw-radius-xs 4 / sm 8 / md 12 / lg 16 / xl 20 / panel 28`、字体栈（含 `Microsoft YaHei`）、`--dsw-font-family`、`--ds-font-family-code`。
- `focus.css`：`--dsw-focus-ring-width: 2px`，`outline-color: var(--dsw-alias-state-business-primary)`；`html[data-input-modality='pointer']` 时非可编辑控件隐去 ring。
- `scrollbar.css`：`--dsh-scrollbar-width: 5px`（WebKit 路径 + 标准路径二选一，靠 `@supports not selector(::-webkit-scrollbar)` 分流）；`--dsh-scrollbar-thumb{,-hover,-border,-track-margin}` 可由上层容器重绑。
- `corner-shape.css`：`@supports (corner-shape: superellipse(1.5))` 时全局 `corner-shape: superellipse(1.5)`（Chromium 已支持 → 实际生效）。

**自定义属性继承规则**：token 声明在 `body`，所以插件注入的 `<style>` 必须写在 `body`/`body[data-ds-dark-theme]` 选择器上（或 `:root` 会被 token 覆写？不 —— `:root` 优先级更低但继承方向是向下，`body` 上的声明会覆盖 `html` 继承值，故必须用 body 选择器）。

## 2. 主题服务 API（client 侧，已由 inspect 与源码双向确认）

- `ctx.theme.register(definition)` — `ThemeDefinition { id, colorScheme, tokens, icons? }`；`tokens` 是 alias 层覆盖，应用方式为 **body 内联 CSS 变量**（`ThemePresenter.apply` 逐条 `body.style.setProperty`）。→ 注册主题能让用户在「外观」里选到它，切换时由宿主负责写变量。
- `ctx.theme.overrideTokens(source, tokens)` — `tokens: Record<name, {light,dark}>`，**强制双模式**；按 seq 叠层，同 source 重调即替换该层；返回 disposer。→ 不注册新主题、只「附加」皮肤时用这个。
- `ctx.theme.getTheme()` → `ThemeSnapshot { preference, fontSizes, fontFamilies, active{tokens…}, themes, revision }`；`ctx.on('theme/change', snap => …)`。
- `preference` 取值 `light|dark|system`；`ThemePresenter` 把 `active.colorScheme` 映射成 `html.style.colorScheme` + `body[data-ds-dark-theme]`，并把 `preference==='system'` 写成 `html[data-ds-theme-source="system"]`（桌面 preload 会把它转发给 `nativeTheme.themeSource`）。
- 图标：`installIconSprite` 用 `<symbol id="dsw-icon-<glyph>-<weight>">` 渲染在 `body` 里的隐藏 `<svg data-dsh-icon-sprite>`；`ThemeDefinition.icons` 可按 `IconSymbolId` 替换整段 SVG。→ **图标替换是官方支持的通道**。

## 3. 布局骨架（CSS 模块哈希，源码与产物一致核对过）

`dsh-client-ui-layout/src/client/AppFrame.module.css`：
- `.frame` 是 grid：`sidebarCol`(col1) / `centerCol`(col2) / `rightbarCol`(col3) + `bottomRow`；`.frame` 背景 `var(--dsw-alias-bg-base)`，`.sidebarCol` 背景 `var(--dsw-specific-sidebar-fill)`。
- **Windows 专属分支已存在**：`:global([data-windows-titlebar]) .frame { --dsh-windows-content-radius: 16px; padding-top: var(--dsh-windows-titlebar-height); background: var(--dsw-specific-sidebar-fill) }`，`.centerCol` 得到 `border-radius: 16px 0 0 0`，`.frame::before` 画 40px 拖拽带。→ 皮肤可以顺这条分支把「标题栏 + 圆角内容区」做成 WinUI 的窗体外观。
- macOS 走 `html[data-platform='darwin']` 的 vibrancy 分支（`.frame` 透明 + `.sidebarCol` 半透明 tint + 上下 wash）。→ **这正是 Windows 该有的 glass 分支的镜像**，皮肤可照抄结构改 `[data-windows-titlebar]`。

`dsh-client-ui-sidebar/src/client/SidebarRoot.module.css`：
- `.root` 背景 `--dsw-specific-sidebar-fill`；`.panelRow`（32px 高、`--dsw-radius-md`、`border-inline: 3px solid transparent` 做内缩）、`.projectRow`/`.sessionRow`（32px，`padding-inline-start` 用 `--dsh-workspace-indent`）、`.selected` 用 `--dsw-alias-interactive-bg-hover`。
- `--dsh-sidebar-inline-padding: 8px`、`--dsh-sidebar-row-padding: 12px`、`--dsh-sidebar-label-gap: 6px`、`--dsh-sidebar-paint-inset: 3px` 都是**上游可覆盖的变量**，皮肤可直接改这几个数值把行高/内缩调成 WinUI 的 32/8 节奏。
- **选中态目前只有一层灰底，没有指示条** → WinUI 的竖线指示器必须由皮肤新增（用 `::before` 挂在选中行上）。

`dsh-client-ui-settings-general/src/client/SettingsRoot.module.css`：
- 设置面板是 `.panel`（800×800、`grid-template-columns: 188px 1fr`、`grid-template-areas: "title header" "nav options"`、`border-radius: var(--dsw-radius-panel)`、`background: var(--dsw-alias-bg-layer-2)`、`box-shadow: var(--dsw-elevation-prominent)`）。
- `.navList`（`gap:4px`、纵向滚动）、`.navCell`（**40px 高、`padding: 9px 16px 9px 12px`、r12、14/400 lh22、选中态 `--dsw-specific-sidebar-nav-item-active`**）、`.navIcon`、`.navLabel`。→ 工作区的 `.panelRow` 与设置的 `.navCell` 就是用户要「左边非线性移动的小竖线」的那两处列表。
- `.overlay` + `.mask`（`var(--dsw-alias-bg-mask-1)` + `var(--dsw-mask-blur)`）→ 设置是模态、有遮罩，把它做成 WinUI 的 smoke/acrylic 对话框是自然的。
- 响应式：`max-width: 767px` 时改横向导航（且只在非 windows-titlebar / 非 darwin 下生效）。

`dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css`：
- `.root { background: var(--dsw-alias-bg-base) }`，`[data-phase='hero']` 才 `isolation: isolate`；`.header` 76px、`border-bottom: 0.5px solid var(--dsw-alias-border-l3)`。
- 滚动容器标记为 `data-conversation-scroll`（在产物 bundle 里出现 3 次）→ **会话区背景（Mica）的挂载点**：把 `.root` 背景换成 Mica 分层面板，内容卡与 composer 保持在上层。

## 4. 产物 CSS 命名规则（决定选择器写法）

CSS Modules 在产物里是 `<hash>_<name>` 形式（`utoszW_navCell`、`utoszW_navList`、`_root_1rdzk_1` 等），hash 每构建变化。社区插件（`dsh-ui-harmonizer`）的实际做法是 `[class$=_navCell]` / `[class*=_item_]` 这类**后缀匹配**。→ 皮肤一律用 `class$=` / `class*=` 后缀匹配 + `[data-slot]` 属性匹配，绝不写死完整哈希。

已知的宿主 DOM 钩子（来自 harmonizer 的实测选择器表，可作交叉验证）：
- `data-slot` 值：`sidebar`、`sidebar.workspaces`、`sidebar.settings`、`settings.section`、`conversation.header`、`conversation.session`、`shell.overlay`、`conversation.input.overlay`、`root`
- `data-*`：`data-sidebar-collapsed`、`data-composer-seat`、`data-conversation-scroll`、`data-ds-dark-theme`、`data-input-modality`、`data-nav-room`、`data-rightbar-*`、`data-width-handle`
- 类名后缀：`_navCell`(推断)、`_panelRow`、`_panelEntry`、`_sessionRow`、`_projectRow`、`_newSession`、`_iconButton`、`_trigger`、`_crumb`、`_titleRow`、`_scrollBody`、`_viewArea`、`_tabs`

## 5. 原生层（窗口材质）现状：Windows 上被显式关掉

- `lib/main.js` 的 `window-material.ts`：`windowMaterial(preferences, platform)` → **darwin 返回 `preferences.macosMaterial`，其余平台一律 `"off"`**。`applyWindowMaterial` 只对 darwin 调 `setVibrancy`；`setBackgroundColor` 在 `off` 时给 `#1b1b1c`/`#f9fafb`，否则 `#00000000`。
- 主窗 BrowserWindow（win32）：`backgroundColor: dark ? '#1b1b1c' : '#f9fafb'`、`titleBarStyle: 'hidden'`、`titleBarOverlay: { height: 40, color: '#00000000', symbolColor }`、**没有 `transparent`、没有 `backgroundMaterial`、没有 `vibrancy`**。
- `desktop-preferences.json` 里有 `"windowsMaterial": "off"` 这个字段（和 `macosMaterial: "transparent"` 并列），但当前代码的 `windowMaterial()` 在 win32 分支直接返回 `"off"` —— 字段是预留的，读它但不实现。
- preload 会 `document.documentElement.dataset.windowsTitlebar = ''` + `--dsh-windows-titlebar-height: 40px`（`syncWindowsAppearance`），并把 `--dsw-specific-sidebar-fill` 的实际颜色用 canvas 采出来发给主进程去设 `setTitleBarOverlay({ symbolColor })`（`IPC.windowsAppearance`）。→ **皮肤改 `--dsw-specific-sidebar-fill` 会自动改变窗口标题栏按钮的颜色**，这是已接通的联动。
- `koffi`（3.1.1）是 desktop 包依赖，`main.js` 里已用它绑 `kernel32/advapi32/user32` 做提权检测。→ 进程内能用 koffi，**但那是 Electron 主进程**；插件跑在独立的 host 进程里，不能直接拿 DWM。
- 结论：**真正的 Mica（窗口系统 backdrop）在 Windows 上当前不可用**，需要主进程改动（`backgroundMaterial: 'mica'` 或 koffi 调 `DwmSetWindowAttribute(DWMWA_SYSTEMBACKDROP_TYPE=38)`），属于 Electron 壳层改动，不是纯插件能做到的。插件能做到的是**高质量 CSS 近似**（分层 tint + 噪点 + backdrop-filter），并在窗口已 `titleBarStyle:hidden` + 透明 caption 的前提下做到像素级一致。

## 6. 插件形态（官方模板与社区实例一致）

- 包必须 `type: module`，`exports` 至少 `.`、`./client`、`./locale/*.json`、`./icon`（或 `package.json` 顶层 `icon`），`dsh.bundle.patch` 指向 `cordis.patch.yml`，`dsh.client = { platform: 'web', immediately, inject: [...] }`。
- `cordis.patch.yml` 就是 `- insert: [ { id, name, config? } ]`。
- client 半必须是 `window.__ModuleLoader__.load({ id: '<包名>', factory(require) { … return { inject: [...], apply(ctx) } } })` 形式；`require('react')` 从浏览器模块表取，**不要**自带 React。
- 样式注入：`styles.insert(css)`（包私有 style 标签，随 Client run 清理）或自建 `<style data-plugin>`；社区实例（harmonizer）用的是后者的去重写法。
- 可用 builtin：`ctx`（`get/on/provide/effect`）、`React`、`host.call(method, args)`、`styles.insert`、`console`。
- `ctx.slots.inject(ownerKey, () => ctx.slots.register(...))` 注册；slot 清单已完整拿到（root/sidebar/main/conversation.*/settings.*…）。

## 7. 待验证（等子代理/后续实测）

- 设置导航每项是否带 `aria-current`（源码里只有 1 处字符串，需确认它挂在 navCell 上）→ 决定指示条选择器。
- `_navCell` 是否真的是 CSS Modules 产物名（`lib/client.js` 内联样式表里是 `utoszW_navCell`，即产物按 `<hash>_<name>`，所以 `[class$=_navCell]` 成立）。
- WinUI 3 官方导航指示器的精确几何与缓动（等 `winui-spec` 报告）。
- 纯插件能否把 `--dsh-windows-content-radius`、`--dsh-windows-titlebar-height` 之外的窗口级参数改掉（不能，需壳层）。