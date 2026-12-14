# 交接文档 — dsh-winui3 皮肤插件

最后更新：2026-11-22。这份文档写给接手的人：现状是什么、哪些结论是实测的、哪些坑已经踩过、下一步该怎么走。

---

## 一、项目是什么

给 DeepSeek Harness（DSH）做一个插件，把整个页面替换成 WinUI 3 / Fluent 2 风格：

- 工作区与设置导航用 NavigationView 的**竖向选中指示条**（左缘 3×16px 小竖条，选中时移动）
- 侧栏 / 设置面板 / 弹出层用**毛玻璃（Acrylic）**
- 会话区用 **Mica** 基底
- 深色 / 浅色 + 跟随 Windows 主题色
- 尽量复用官方组件与官方数值

**包位置**：`E:\新建文件夹\deepseek-harness\project\pr-work\winui3-skin`
**安装形态**：bundle，装在 `desktop` profile。`D:\.dsh\profiles\desktop\node_modules\dsh-winui3` 是指向该目录的**符号链接**，所以改源码 = 改线上，不需要重装。
**Loader entry id**：`include:winui3`（`plugin_manager` 的 `set_plugin` 用它）

---

## 二、现在能用的功能

| 功能 | 状态 |
| --- | --- |
| 指示条（工作区 + 设置）只一条、会移动 | ✅ 实机验证 |
| 600ms 两段曲线动画（1/3 处阶跃 + 高度伸缩） | ✅ 实机轨迹采样验证 |
| 设置页「WinUI 3 外观」三档毛玻璃浓度 | ✅ 实机截图验证 |
| 深色 / 浅色切换 | ✅ 实机验证 |
| Windows 强调色（读注册表七级色阶） | ✅ 数值核对；❌ 未做「改系统色再看 UI」验证 |
| 发送框毛玻璃（浅色白条已修） | ✅ 实机验证 |
| 菜单毛玻璃 | ✅ 实机截图验证 |
| 选单（下拉）毛玻璃 | ✅ 实机 computed style 取证（模型选择器实为 menu 族，#2C2C2C@31%+blur30+r8）；select 段 tint 合并修复 |
| 工作区滚动口边缘渐隐 | ✅ 已修（nav-aware fadeFor）+ 140px 控制变量像素剖面取证 |
| 控件覆盖（复选/单选/滑块/数字/日期） | ✅ 已按官方资源值实装 + 7 测试双变异；滑块特写截图未抓（声明测试+checkbox computed style 已证） |
| 真 Mica（采样壁纸） | ❌ 做不到，原因见 5.3 |

---

## 三、文件结构

```
package.json        bundle 声明：dsh.bundle.patch + dsh.client(platform:web, immediately)
cordis.patch.yml    一行 insert（id: winui3）
index.js            Host 半边：读注册表 → 亮/暗 + 强调色七级；注册 /dsh-winui3/system
client.js           生成物（勿手改）
src/client-body.js  客户端装配：注入样式、取强调色、挂监听、注册设置页
src/selection-bar.js 指示条控制器（唯一真源，测试直接 import）
src/opacity.js      三档毛玻璃浓度：读写、发布、恢复默认（测试直接 import）
src/edge-fade.js    工作区滚动边缘渐隐（测试直接 import）
src/mica.js         可选真 Mica 基底开关（默认关，测试直接 import）
src/winui3.css      全部视觉：令牌 / 材质 / 导航 / 控件 / 焦点 / 降级
build.mjs           把 css 作为字符串常量前置；把 src 模块拼进同一个工厂体
optional/           可选壳层补丁（apply-mica-patch.mjs + README-mica.md），插件不依赖
tests/mini-dom.mjs  极简 DOM 桩（只实现控制器用到的那一小片）
tests/selection-bar.test.mjs / opacity.test.mjs / edge-fade.test.mjs / controls.test.mjs / mica.test.mjs
docs/DETAIL.md      插件详情页（用户能看到的说明）
locale/{zh,en}.json meta 三件套
icon.svg            原创图标
VERIFICATION.md     逐项取证记录（**接手先读这个**）
HANDOVER.md         本文件
```

**为什么拆成多个 src 模块**：DSH 的 module-loader 没有模块解析，`build.mjs` 把 `client-body.js` + `opacity.js` + `edge-fade.js` + `selection-bar.js` **拼进同一个工厂函数体**；拆开只是为了让 `tests/` 能直接 `import` 它们。拼接顺序无关紧要——跨文件只用函数声明，`const` 只在函数内部读。

---

## 四、已实测的关键事实（别再重新猜）

### 4.1 DSH 侧

- 页面 origin 是 `dsh-app://app/`，不是 HTTP；Host 的 HTTP 服务在 `127.0.0.1:3080` 且要 cookie，**浏览器工具连不上**。
- 插件拿不到 WinUI/XAML 控件对象，只能用 DOM + CSS 复刻。
- `ctx.theme.overrideTokens` 写的是 `<body>` 内联样式 → 能压过样式表；必须同时给 light/dark。
- 客户端插件注册设置页：
  ```js
  ctx.slots.inject('settings.section', () => ctx.slots.register(
    { name: 'settings.section', id: 'dsh-winui3', order: 96, label: () => '…' },
    Component,
  ))
  ```
- `settings.section` 是 list 槽；已占用 id 见 `Slots.listSubTree`。用新 id 会**并列新增**，复用已有 id 会**替换**那一格。
- `require('react')` 在工厂体内可用（`build.mjs` 的 `factory(require)`），不需要在 `dsh.client.external` 声明。
- **`inject` 静态映射是「服务名→配置」**。写 `{ optional: [...] }` 会被当成"等一个叫 optional 的服务"，插件永远 pending。可选服务一律 `ctx.get('name')` + undefined 判断。

### 4.2 工作区 DOM（实测，2026-11）

```
OgAdAW_scrollArea     ← [data-sidebar-scrollport] 就在它身上；overflowY:auto；真正的滚动容器
├── NAV.OgAdAW_panelList        h≈168   ← 顶部导航（新会话等）
└── DIV.OgAdAW_regionArea       h≈864
    └── DIV (display:contents, h=0)      ← 里面才是 [data-slot="sidebar.workspaces"]
```

- 外层还有 `OgAdAW_scrollRegion` → `OgAdAW_root` → `vcssFG_sidebarCol`（`overflow:hidden`）。
- 会话行：`div.GZLnfW_sessionRow` + `GZLnfW_selected`，`role="treeitem"`，`aria-selected`
- 设置导航：`button.utoszW_navCell` + `utoszW_active`，`aria-current="true"`；列表 `utoszW_navList`，容器 `utoszW_nav`
- 设置面板：`[data-shortcut-modal="settings"]`，portal 到 `<body>`，层级很高
- 发送框：`DIV.QV5bUW_card`（内含 `QV5bUW_scroll` / `QV5bUW_grow` / `QV5bUW_input`），**输入框是 contenteditable 不是 textarea**
- 消息气泡：`._bubble_1sgyj_1`（官方 `font-size: var(--dsh-content-font-size, 14px)`）
- Tooltip：`._bubble_44yfq_1`（`position:fixed`、`padding:3px 7px`、13px）
  → **`_bubble_` 是两个模块共用**，`:not([class*='_userMessage'])` 无效（该 class 不存在），必须用 `[data-side]` / `[data-portal]` / `position:fixed` 区分。
- 其它稳定钩子：`[data-slot="sidebar.workspaces"|"conversation.session"|"main"|"sidebar"]`、`data-sidebar-collapsed`、`data-conversation-scroll`、`data-sidebar-scrollport`、`body[data-ds-dark-theme]`、`data-platform`、`data-windows-titlebar`

> ⚠️ **不要按哈希类名写选择器**：前端 CSS 里是 `_name_hash_n`，每次构建都变。用 `[class*='_name']`、`[class$='_name']`、`data-*`、`role`、`aria-*`。

### 4.3 官方数值（子代理查证，含出处）

| 项 | 官方值 / 结论 | 出处 |
| --- | --- | --- |
| In-app Acrylic tint | 暗 `#2C2C2C@0.15`、亮 `#FCFCFC@0.0` | `AcrylicBrush_19h1_themeresources.xaml` |
| Acrylic 模糊半径 | **官方从未公布**，`AcrylicBrush` 无可调模糊属性 | `AcrylicBrush` API 文档 |
| Web 复刻推荐值 | `blur(30px) saturate(125%)` | 微软设计团队 *DIY: A Web Version of Fluent's Acrylic* |
| MenuFlyout | `DesktopAcrylicTransparentBrush` → **是**毛玻璃 | `MenuFlyout_themeresources.xaml` |
| ComboBox 下拉 | `AcrylicInAppFillColorDefaultBrush` → **是**毛玻璃 | `ComboBox_themeresources.xaml` |
| **ContentDialog** | **实色** `SolidBackgroundFillColorBase` + `#4D000000` smoke，**不是**毛玻璃 | `ContentDialog_themeresources.xaml` |
| `ControlFillColorDefault` | 亮 `#B3FFFFFF` / 暗 `#0FFFFFFF` | `Common_themeresources_any.xaml` |
| `ControlFillColorInputActive` | 亮 `#FFFFFF` / 暗 `#B31E1E1E` | 同上 |
| 指示条 | 3×16px、r2；600ms；1/3 处阶跃；曲线 `cubic-bezier(0.9,0.1,1,0.2)` / `cubic-bezier(0.1,0.9,0.2,1)` | `NavigationView.cpp` |

**重要**：`TintOpacity 0.0`（亮色）**不能照抄**。WinUI 的 Acrylic = tint + 模糊 + **luminosity 图层** + 噪点；Web 端 `backdrop-filter` 缺了 luminosity 层，tint 给 0 就等于"只有模糊没有底色"，表面会变成一条白带（已经犯过一次）。

### 4.4 强调色（本机实测）

```
HKCU\…\Explorer\Accent\AccentPalette  (8×RGBA, RGB 序)
  99EBFF 4CC2FF 0091F8 0078D4 0067C0 003E92 001A68 F7630C
  → Light3 Light2 Light1 accent Dark1 Dark2 Dark3 complement
HKCU\…\DWM\ColorizationColor  0xAARRGGBB
HKCU\…\DWM\AccentColor        0xAABBGGRR   ← 注意字节序不同
HKCU\…\Themes\Personalize: AppsUseLightTheme / EnableTransparency
```

`AccentFillColorDefault = dark ? Light2 : Dark1`；Secondary = 同色 90%；Tertiary = 80%。

---

## 五、未完成 / 已知问题（接手重点）

### 5.1 ✅ 边缘渐隐挂错容器（已修，2026-11-22）

**根因（探针实测）**：`[data-sidebar-scrollport]`（`OgAdAW_scrollArea`，display:grid）里同时含
`NAV.OgAdAW_panelList`（h≈168，**position:static，随内容滚走**，里面是「插件/自动化/任务/上下文/洞察/SSH/更多」这排导航，**新会话按钮在固定头部不在这里**）和 `regionArea`（工作区列表，h=100% 视口）。
旧 `fadeFor` 只要 `scrollTop>2` 就上端淡出，于是滚动时导航排 + 工作区标题被一起淡掉。

**为什么交接文档的方案 2（渐变起点下移 nav 高度）不对**：nav 是 static、会滚走。固定偏移会在 nav 滚走后把列表在错误的 y 处淡出。正确做法是**按 nav 的实时位置判断**：

```js
const nav = scroller.querySelector('nav') ?? scroller.querySelector("[class*='_panelList']")
const navAtTop = nav !== null && nav.getBoundingClientRect().bottom > scroller.getBoundingClientRect().top + 1
const top = !navAtTop && scroller.scrollTop > 2 ? FADE_PX : 0   // nav 还盖着顶边 => 不淡
```

nav 完全滚出后（bottom ≤ scroller.top），列表行才是被裁切的内容，上端淡出恢复。下端逻辑不变。
`findScroller` 未改（实测无内层滚动容器，scrollArea 是唯一 scroller；列表短时 regionArea 不溢出）。

**取证**：`tests/edge-fade.test.mjs` 新增 4 条回归（nav 盖顶不淡 / nav 滚出恢复 / 零高 nav 不抑制 / 随滚动跟随），双变异验证（放回原缺陷 2 条 FAILED；忽略 nav 位置另 2 条 FAILED）。
实机控制变量：FADE_PX 临时 140，钉住 scrollTop=100，修复前后各截图 + **像素亮度剖面**（`docs/shots/analyze.py`）：
导航图标 p95 69→160、更多 102→179、工作区标题 117→146（淡出消失）；红队标题在旧淡出 opaque 端本就接近满亮，前后不变。截图见 `docs/shots/fade-before-s100-140px.png` / `fade-after-s100-140px.png`。验毕恢复 24。

**坑（实测踩到）**：① 宿主会在探针设 scrollTop 后保持住（observedBeforeSet=[100,100,100]，不是 React 重置），早期以为没滚是因为**误把固定头部的新会话按钮当成滚动标记**——它在 nav 之外的固定头部，永远可见。② 截图被 get_window_state 默认缩放到 1450×1568（真实物理 1928×2086，DPR=1.8），CSS→截图像素 ≈ ×1.353，别拿缩放图坐标当窗口坐标。

### 5.2 ✅ 选单（下拉）毛玻璃（已实机取证，2026-11-22）

**关键发现**：模型选择器弹层**不是 listbox/option，而是 `role=menu` + `role=menuitem`**（里面还含一个 slider=推理等级、一个 switch）。
所以它命中的是**菜单族**规则（`[role='menu']` / `[class*='_surface'][class*='_menu']`），不是 select/listbox 族。select/listbox 规则覆盖的是设置页里的真·组合框。

**取证方法（自动化点击不可靠，改用 in-page 探针）**：cua 的 trusted click 在本机反复 foreground_unavailable（有别的窗口抢前台），el.click() 又打不开（触发器听 pointerdown）。
有效做法：探针里对 picker 按钮**派发完整指针序列** `pointerdown→mousedown→pointerup→mouseup→click`（带 clientX/Y），弹层即开。读其表面 computed style：

```
cls=_surface_1w4el_1 AIbcXa_menu  role=menu
bg=color(srgb 0.172549 0.172549 0.172549 / 0.31)   ← #2C2C2C @ 31%（菜单族 tint）
bf=blur(30px) saturate(1.25)   r=8px
```

即真实 Acrylic（tint+模糊+圆角），**不是白带**。两次独立测量一致。视觉截图难抓：合成事件打开的菜单会在截图前关闭（焦点/外部点击守卫），故以 computed style 为准（符合「先量几何再看图」纪律）。

**顺手修的结构缺陷（审计 F2）**：原 select 段把 blur 和 tint 拆成两块、选择器列表不一致，`_selectSurface` 只有 blur 没有底色（会重现发送框白带）。已**合并成一条规则**（blur+tint+圆角+阴影同一选择器集），结构性消除不对称。

**设置页文案修正（审计 F10/D6-D8）**：原「对话框」滑块实际控制的是**发送框**（`--winui-alpha-dialog` 用在 composer 卡片），设置面板读的是菜单浓度。已把中文标签「对话框」→「发送框」与英文 Composer/提示对齐；菜单提示补上「模型选择器」（它确属菜单族）；选单提示去掉「模型选择器」误称。DETAIL.md 表格同步改正。

### 5.3 原生 DWM Mica 与壁纸渲染 Mica

- 该窗口 `DWMWA_SYSTEMBACKDROP_TYPE` **已经是 2（Mica）**，系统层早开了；
- 但 Electron 主进程设了**不透明** `backgroundColor`（`#202020`/`#f9fafb`），`windowMaterial()` 在非 darwin 恒返回 `"off"`，主题变化时还会写回不透明色；
- 页面自身也不透明。

纯客户端插件改不到主进程。要做需改 Electron 壳层（实测不止一行：`windowMaterial()` 非 darwin 恒 off、`applyWindowMaterial()` 写不透明背景、`parsePreferences()` 强制 off，三处协同）+ 把 `html,body` 设透明。
写 `desktop-preferences.json` 无效——`parsePreferences` 会强制改回 `off`。

**2026-11-27 定档为系统色 Mica**：`src/mica.js` 用 Host 读到的 Windows 系统强调色（`AccentPalette` / `ColorizationColor`，与控件同源）按 亮 8% / 暗 14% 混入 `SolidBackgroundFillColorBase`，以均匀纯色画在 `html::before`；不读壁纸、不铺壁纸图（用户明确定档：取色跟系统色，不跟壁纸；换强调色的实机对照已证明取色源）。失焦/降级退中性色。旧 `optional/apply-mica-patch.mjs` 保留为独立、可逆的原生 DWM 选项，插件不依赖它。详见 VERIFICATION §9.45–9.46。

### 5.4 其它未验证

- 强调色跟随：没做"改系统强调色 → 看 UI 变色"的控制变量。
- 英文界面：设置页文案已中英双语（按 `<html lang>` 选），没实机切换验证。
- 设置面板里第三方插件页（Magpie、皮肤市场…）没逐个点开核对。
- 控件覆盖不全：按钮 / 开关 / 输入框 / 菜单 / tooltip / 滚动条 / 焦点环 / 导航已做；复选 / 单选 / 滑块 / 数字框 / 日期未逐个对官方 XAML 核校。

---

## 六、怎么改、怎么验（照着做）

### 6.1 改代码 → 上线的完整循环

```powershell
cd "E:\新建文件夹\deepseek-harness\project\pr-work\winui3-skin"
node build.mjs          # 生成 client.js
node --check client.js  # 语法门禁
node --test tests/      # 57 个行为测试必须全过
```

然后用 `plugin_manager` 把插件**关一次再开一次**，浏览器会换新 rev：

```
set_plugin { target: "include:winui3", enabled: false }
set_plugin { target: "include:winui3", enabled: true }
```

> ⚠️ **实测（2026-11-22）：开关插件不一定换 rev**。本轮多次 `set_plugin` 开关后新代码并未加载（探针没触发、旧渲染仍在），**Ctrl+R 重载页面才可靠生效**。改码后的稳妥循环：`node build.mjs` → `node --check client.js` → `node --test tests/` → **对 DSH 窗口 Ctrl+R**（cua hotkey foreground）→ 读日志确认。开关插件可作为辅助，但别只凭 `application: applied` 就认定新代码上线。

确认干净的办法（不要只看 `application: applied`）：

```powershell
Get-Content "D:\.dsh\logs\desktop-next.log" | Select-String 'plugins.summary' | Select-Object -Last 1
# 期望 failed == 0, pending == 0
```

**注意**：`enabled` 的数字可能比上次少 1 —— 那是别人在开关自己的插件，不是你弄坏的。

### 6.2 拿页面真实数据（唯一观察通道）

`console.log` **不会**进宿主日志，只有**未捕获异常**会。取证要这样：

```js
// 临时插进 apply()，一次性 setTimeout(…, 4000) 里 throw new Error('[probe] ' + 数据)
```

- **必须一次性**（`setTimeout` 而非 `setInterval`）。循环抛未捕获异常会累积，之前把整个窗口搞白过一次，只能 Ctrl+R 恢复。
- 取完立刻删，重建后确认 `client.js` 里搜不到 `[probe]`。
- 读日志：搜 `D:\.dsh\logs\desktop-next.log` 里的 `renderer.client uncaught-error`。

### 6.3 截图/点击坐标的坑（浪费过很多轮）

- `get_window_state` 的 `max_dimension` 会缩放图片；缩放后的坐标**不能**当窗口坐标用。
- 可靠组合：先 `bring_to_front` 调前台 → `get_window_state` **不带 `max_dimension`**（原生尺寸），此时图片像素 = 窗口像素。
- `zoom` 的坐标是"上一次 `get_window_state` 返回那张图"的空间；**中间别再调 get_window_state**，否则空间变了。
- 桌面被别的窗口挡住时，用 `get_desktop_state` 看真实屏幕坐标，或先 `bring_to_front`。

### 6.4 测试怎么写（现有 57 个可照抄）

`tests/mini-dom.mjs` 是**无依赖**的极简 DOM（选择器、rect、style、classList、animate、scrollTop/scrollHeight/clientHeight）。它不是浏览器：几何全靠 `data-test-*` 属性声明。

- 断言写在**渲染结果**上（style 值、动画 keyframes、元素数量），不要断言内部字段。
- **每个修掉的 bug 都要配一条会失败的测试**，且用**变异验证**过：缺陷放回去 → 必须 FAILED；改回来 → 必须 PASS。已验证过的变异：条注入容器、去掉在飞守卫、`delta` 比同位置、拉伸归零、曲线写错、阶跃点改 1/2、`sweepOrphans` 空转、`cssVar` 改名、`settle` 不提交终值。
- 有一条测试**直接读 `src/winui3.css`** 校验每个 `--winui-alpha-*` 在两套调色板里都声明了——因为变量名在 JS 和 CSS 各写一遍，改一边会静默失效。

---

## 七、已经踩过的坑（省你时间）

| 坑 | 表现 | 正解 |
| --- | --- | --- |
| `inject: { optional: [...] }` | 插件永远 `pending (waiting for service: optional)` | 静态 `inject` 只放硬依赖；可选服务用 `ctx.get()` |
| CSS 用文本替换塞进 body（占位符也出现在注释里） | `client.js` 语法错，`*/` 提前闭合注释 | CSS 走 `JSON.stringify` 生成的常量 |
| `WeakMap` 当 `Map` 用 | `bars.keys is not a function`，渲染端刷错 | 需要遍历就用 `Map` |
| 指示条 `position: absolute` 注入列表容器 | 三层嵌套容器 → **三根竖条** | `position: fixed` 挂 `<body>`，每个列表只一条 |
| 用「两次量到的位置差」判断选中变没变 | 宿主是 React，回调时新行已布局 → `delta` 恒 0 → **动画分支是死码** | 用**行身份**（`existing.row !== row`）判断 |
| 滚动监听里调 `refresh(false)` | 取消在飞动画 → 点会话时动画被自己掐掉 | 在飞期间一律不打断，除非目标行真的换了 |
| `fill:'forwards'` 后不清理动画 | 动画永久压过行内样式 → **条不再跟随滚动**，下次动画起点也错 | `finished` 里提交终值 + `cancel()` + 清字段 |
| 指示条 `z-index: 40` | 设置面板 portal 到 body，层级更高 → 设置竖条**存在但看不见** | `z-index: 2147483000` |
| 选中态加 `font-weight: 600` | 字重无法过渡，填充色在渐变、字重瞬间跳 → "过渡不自然" | 选中**不改字重**，只用填充色 + 竖条 |
| `[class*='_bubble']` 统一改 tooltip | 消息气泡被压成 12px（"文字太小"） | `_bubble_` 是共用类名，用 `[data-side]`/`position:fixed` 区分 |
| Acrylic tint 设成官方 `0.0` | 表面没有底色，只剩模糊 → 浅色下一条白带 | tint 要给真实 alpha；官方 0.0 依赖 luminosity 层，Web 没有 |
| Acrylic tint 0.80~0.85 | 模糊被完全盖住 → 看着像"半透明遮罩"不是毛玻璃 | `color-mix` 把色相与浓度分开，浓度 54%~74% |
| 给裸 `[role='radio']`/`[role='checkbox']` 强制 20×20 | 宿主把 role 用在整行选项容器 → 提问卡片选项被挤成竖排、看不清 | 只对原生 `input[type=…]` 真实 glyph 定尺寸；裸 role 不定几何（`controls.test.mjs` 守卫） |
| `[role='listbox'] *` 加滤镜 | 每行一层 backdrop-filter → 叠加、卡 | 只给弹层表面加，行内保持 transparent |

---

## 八、下一步建议顺序

已完成（2026-11-22，见 VERIFICATION §九）：5.1 边缘渐隐、5.2 选单取证、控件覆盖（复选/单选/滑块/数字/日期）、审计 P0/P1 修复、DETAIL 校正。

剩余：
1. **控件实机特写取证**：设置页「WinUI 3 外观」的三个滑块、模型选择器推理等级 slider 的截图。难点是设置页导航点击在自动化下不稳定（前景点击因焦点变化关掉模态）；可让用户手动点开截图，或用 in-page 探针派发指针序列点开设置 nav cell。
2. **强调色跟随**：改系统强调色 → 看 UI 变色的控制变量（仍未做）。
3. **英文界面**：双语文案实机切换验证。
4. **真 Mica**：已做成可选额外补丁（`optional/`），插件不依赖；是否应用到运行安装由用户决定（需重启、有全局影响，见 README-mica.md 风险）。
5. 官方值待核：`ControlSolidFillColorDefault` 的 dark 精确值、NumberBox/DatePicker 独立尺寸资源（本机网络下 raw XAML 反复超时，用了开源 Fluent 复刻交叉佐证，见 docs/official-controls.md 标注）。

---

## 九、验证纪律（项目 AGENTS.md 已收录）

- 改动用户看得见的界面 → 交差必须给**测试结果 + 截图**；单张"改完之后"的截图不算证据，要**控制变量**。
- 断言"某元素现在如何"之前，先量真实数量/几何（临时探针），不要看截图猜。
- 修 bug 必须配一条**会失败的**回归测试，并用变异验证过。
- 诊断代码永不留在产物里。