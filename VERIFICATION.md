# WinUI 3 皮肤插件 — 交付与取证记录

包名 `dsh-winui3-refresh`（显示名 `WinUI 3 Refresh`），安装在 desktop profile，作为 bundle 挂载。源码在本目录，profile 里是指向这里的符号链接。

## 一、做了什么

| 层面 | 实现 |
| --- | --- |
| 令牌 | `src/winui3.css` 把 `--dsw-alias-*` / `--dsw-specific-*` 逐条重映射成 Fluent 语义色（浅深两套），取自 `Common_themeresources_any.xaml` 的真实 ARGB |
| 材质 | 侧栏与设置走 Acrylic（blur 30 + saturate 125 + tint + 1.6% 颗粒）；会话区走 Mica 基底（`SolidBackgroundFillColorBase` + 一层淡强调色 wash） |
| 导航 | 工作区会话列表 + 设置导航都用 NavigationView 行样式；选中态是圆角胶囊 + 加粗，强调色只在**指示条**上 |
| 指示条 | 3×16px、r2，`position: fixed`，每个列表**至多一条**，由 `src/selection-bar.js` 驱动 |
| 强调色 | Host 半读 `HKCU\…\Explorer\Accent\AccentPalette`（8×RGBA），解出 Light3…Dark3；按 WinUI 规则算 `AccentFillColorDefault`(`dark?Light2:Dark1`) / hover 90% / pressed 80%。**不是近似值** |
| 字体 | 只替换**默认栈**为 Segoe UI Variable + 微软雅黑 UI；用户自己选过的字体仍然优先 |
| 降级 | `EnableTransparency=0`、`prefers-reduced-transparency`、`prefers-reduced-motion`、`forced-colors` 都有落 |

## 二、指示条动画（这次的实测轨迹）

WinUI `NavigationView.cpp` 的 `AnimateSelectionChanged` 不是"滑过去"，而是 600ms 两条曲线：
位置在**前 1/3（200ms）不动**然后阶跃；高度在前 1/3 用 `cubic-bezier(0.9,0.1,1,0.2)` 拉长到 `16px + 位移`，
后 2/3 用 `cubic-bezier(0.1,0.9,0.2,1)` 收回。远边在 200–600ms 之间数值恒定，这才是"非线性"的来源。

**实机取证**（把 `TRAVEL_MS` 临时放大到 2400ms 才抓得到，抓完已恢复 600ms）：

```
[winui3-travel] 866->900  [866/16  866/18  866/22  880/36  895/21  898/18  899/17  900/16]
                 位置不变,高度拉长 --------^ 阶跃 ^  -------- 收回 -------- 到位
```

前 3 帧 `top` 恒为 866 而 `height` 16→18→22（拉长），第 4 帧位置阶跃到 880 且高度达 36（=16+20 位移），
随后高度 21→18→17→16 收回、`top` 稳定在 900。这正是 WinUI 的形状。

## 三、这轮修掉的四个缺陷（用户第二次纠正）

### 缺陷 3：我自己发的消息文字太小

**根因**（实测）：
- 官方 dist 里 `_bubble_` 这个类名被**两个不同模块共用**：`_bubble_1sgyj_1` 是消息气泡
  （`padding:10px 16px; font-size:var(--dsh-content-font-size, 14px)`），
  `_bubble_44yfq_1` 是 tooltip（`position:fixed; padding:3px 7px; font-size:13px`）。
- 我写的 `[class*='_bubble']:not([class*='_userMessage'])` 里的 `_userMessage` **在本版本根本不存在**，
  所以那条排除形同虚设，tooltip 的 `font-size:12px` 直接压到了消息气泡上。

**修法**：tooltip 规则改用真正的判别器 —— `[data-side]` / `[data-portal]` / `position:fixed`，
这些只出现在 tooltip 上。实测修后消息 `font-size:15px`（跟随用户设置里的「字号大小 15px」）。

### 缺陷 4：发送框是半透明遮罩，不是毛玻璃

**根因**（实测）：
- 发送框真实元素是 `DIV.QV5bUW_card`，实测 `background: rgba(255,255,255,0.06)`、`backdrop-filter: none`。
- 我原来的选择器 `[class*='_card']:has(> [class*='_scroll'])` 和 `[class*='_card'][class*='_inputMajor']`
  **一个都没匹配上**（`_inputMajor` 在官方 CSS 里根本不存在），发送框一次都没被覆盖到。
- 更根本的是：我的 Acrylic tint 是 `rgba(44,44,44,0.80)` / `rgba(252,252,252,0.85)`，
  **80~85% 不透明度把模糊完全盖住**，就算有 `backdrop-filter` 也看不出毛玻璃，只剩半透明遮罩。

**修法**：
- 发送框锚点改成 `[class*='_card']:has(textarea)`（实测发送框里就是 textarea）；
- Acrylic tint 按 `AcrylicBrush_themeresources.xaml` 改成 in-app 的真实值：
  深色 `#2C2C2C @ 0.15`、浅色 `#FCFCFC @ 0.0`；模糊保持 `blur(30px) saturate(125%)`。
- 实测修后：`bg=rgba(44,44,44,0.15) bf=blur(30px) saturate(1.25)`。

### 缺陷 5：设置导航看不到竖条

**根因**（实测 `bars=2`，`settings top=256 left=149`）：竖条**存在且位置正确**，但 `z-index: 40`
低于宿主 portal 到 `<body>` 的设置 modal，被面板整块盖住 —— 所以肉眼看成"没有竖条"。

**修法**：`z-index: 2147483000`。修后截图确认设置导航有竖条，且能在 cell 之间移动。

### 缺陷 6：工作区过渡不自然

**根因**：选中态改了 `font-weight: 600`，而字重是**唯一无法过渡**的属性，填充色在 83ms 里平滑变化、
字重却瞬间跳变，两者不同步 = "不自然"。

**修法**：按 WinUI `NavigationViewItem` 的真实做法——**选中不改字重**，
只用填充色 + 左竖条标记；颜色差异走 `TextFillColorPrimary`/`Secondary`，两者都能过渡。工作区与设置统一同一套参数。

## 四、已做到的"用官方组件"的部分

用户要求"尽量用官方文档里提供的组件，而不是自己写"。这轮把数值全部对齐到官方主题资源：

| 控件 | 官方来源 | 实装值 |
| --- | --- | --- |
| Acrylic（发送框/侧栏/设置） | `AcrylicBrush_themeresources.xaml` | tint `#2C2C2C@0.15` / `#FCFCFC@0.0`，`blur(30px) saturate(125%)` |
| NavigationView 指示条 | `NavigationView.cpp` / `NavigationView_themeresources.xaml` | 3×16 r2，600ms，1/3 处阶跃，两条 `curveAccelerateMax`/`curveDecelerateMax` |
| 选中态 | `NavigationViewItem` 主题 | 填充色 + 竖条，**不改字重** |
| Tooltip | `ToolTipTheme` | r4、padding 6/9、12px/16px、max-width 320 |
| 消息气泡字号 | 宿主自己的 `--dsh-content-font-size` | **不覆盖**，跟随用户设置（实测 15px） |

### 缺陷 1：左侧出现多个蓝色竖条

**根因**（实测 `containers=8`）：工作区的选中行同时嵌在 `[data-slot="sidebar.workspaces"]`（`display:contents`）、
`hba4ya_listArea`、以及每个 `hba4ya_groupSection` 里。原实现"给选中行最近的容器各放一条"，于是同一行被画了多条；
再加上插件 reload 时旧实例的节点会留在 DOM（实测 `bars=2`，其中一条 `parent=DIV` 无 list 键），每 reload 多一条。

**修法**（结构性，不是补丁）：
- 指示条改为 `position: fixed` 挂在 `<body>`，**不注入任何列表容器** → 嵌套层数再多也只能有一条；
- 列表从"容器集合"改成"逻辑列表 → 唯一选中行"，`Map` 以列表名为键，天然一对一；
- 激活时 `sweepOrphans()` 先清掉上一实例遗留的节点。

### 缺陷 2：动画不对 / 根本看不到动画

**根因**（实测 `delta=0`，且 `refresh(false)` 会 `cancel()` 在飞的动画）：
1. 宿主是 React，等 MutationObserver 回调跑时，新行**已经在 DOM 且已布局**。连续两次 refresh 量到的是同一个 box，
   `delta` 永远 0 —— 靠"比较两次量到的位置"判断有没有移动的分支**是死代码**，动画从来不触发。
2. 我加的滚动监听用 `refresh(false)`，而"不带动画"分支会 `cancel()` 正在跑的动画 → 点会话会触发滚动，动画被自己掐掉。
3. `CURVE_1` 被写成了 `cubic-bezier(0.9,0.1,1,0.2)` 之外的 `0.9,0.1,1,0.2`→ 这一条是我自己引入又改回的回归。

**修法**：
- 用**行身份**（`existing.row !== row`）判定"选中变了"，不用几何差分；位移取自"条当前实际位置"到新行；
- 在飞的动画期间，除非目标行真的换了，任何 refresh（滚动/重渲染）一律不打断；
- 曲线常量按 `NavigationView.cpp` 原值钉死，并用测试锁住。

## 五、测试（第二轮时 17 个；当前 35 个，见第八节）

| 守什么 | 怎么守 |
| --- | --- |
| 一条列表只有一个条 | 三层嵌套 fixture 下断言 `.winui3-indicator` 数量 === 1 |
| 重复 refresh 不累积 | 连刷 8 次仍为 1 |
| 条挂在 body 而非容器里 | 断言 `parentElement === document.body` |
| 组的 tab 不被当列表选中 | fixture 里塞 `aria-selected` 的 tab，断言只有 1 条 |
| 移动是**一条**两段动画 | 断言 1 个 Animation、`duration===600`、3 个关键帧、`offset===1/3`、起止 top、拉伸高度、两条 easing |
| 在飞期间不重启/不取消 | 再 refresh 两次：动画数仍 1 且 `cancelled===false` |
| 滚动不打断动画 | 滚动调 `refresh(false)` 后动画仍未被 cancel |
| 选中变化必须真的动 | 「选完再刷新」仍要产出动画，起点是旧位置（这条专治死代码分支） |
| 同一行重复刷新不动 | 动画数 0 |
| 向上移动用上边领先 | 断言中间帧 `top` 已是目标、高度承载拉伸 |
| 滚出视口不留条 | 断言 0 条 |
| reload 遗留条被清 | 先塞一条 orphan，`sweepOrphans()` 后只剩 1 条 |
| dispose 全清 | 2 → 0 |
| 设置导航同样会移动 | 断言起点 252 → 终点 340 且拉伸 88px |

### 变异测试（证明了这些测试真的会失败）

把缺陷逐个放回去，看测试是否报错；全部被拦：

| 放回去的缺陷 | 结果 |
| --- | --- |
| 条注入到行父节点（原 bug） | 8 个测试失败 |
| 去掉在飞守卫（取消/重启动画） | 2 个失败 |
| `delta` 改成比较同一位置（死代码分支） | 6 个失败 |
| `CURVE_1` 写错 | 1 个失败 |
| 阶跃点改成 1/2 | 1 个失败 |
| 去掉拉伸（变成平移） | 3 个失败 |
| `sweepOrphans` 变空操作 | 1 个失败 |

> 其中"去掉在飞守卫"第一次**没被拦住**——原测试只数动画个数，而缺陷是"取消动画直接跳位"。
> 补上 `cancelled === false` 断言后才拦住。这条记录留在测试注释里。

## 六、**没做到**的（必须说清楚）

**真 Mica / 真 Acrylic 背景模糊都拿不到。** 不是没实现，是链路上有硬阻断：

- 该窗口的 DWM 属性 `DWMWA_SYSTEMBACKDROP_TYPE` **已经是 `2`（Mica）**，系统层早开着了；
- 但 Electron 主进程给它设了**不透明** `backgroundColor`（`#202020`/`#f9fafb`），且 `windowMaterial()` 在非 darwin **恒返回 `"off"`**，
  `applyWindowMaterial()` 每次主题变化还会把不透明色重新写一遍；页面自己也不透明。

要真 Mica 得改壳层一行（`backgroundMaterial: 'mica'`，该 Electron 44.7.0 二进制里枚举确认存在），
再把 `html, body` 设透明。**我没有擅自改 Electron 壳层**，也没去写 `desktop-preferences.json`（会被 `parsePreferences` 强制改回 `off`，无效操作）。

其它未验证：
- **强调色跟随系统切换**：本机就是标准 Win11 蓝，解码七级与微软公开值逐个字节一致，但**没改系统强调色再验 UI 变色**。
- **侧栏 Acrylic 实际模糊**：背后是页面自身不透明底，`backdrop-filter` 采到同色，看不出模糊 —— 真 Mica 缺失的连带结果。
- 设置面板里第三方插件页（Magpie、皮肤市场等）没有逐个点开核对。

## 七、文件

```
package.json        bundle 声明：dsh.bundle.patch + dsh.client(platform:web, immediately)
cordis.patch.yml    一行 insert
index.js            Host：读注册表提供亮/暗 + 强调色阶，注册 /dsh-winui3/system（exact route）
client.js           生成物（勿手改）
src/client-body.js  客户端装配：注入样式、取强调色、挂监听
src/selection-bar.js 指示条控制器（唯一真源，被测试直接 import）
src/winui3.css      全部视觉：令牌 / 材质 / 导航 / 控件 / 焦点 / 降级
src/winui3.css
build.mjs           把 css 作为字符串常量前置 + 拼接两个源模块，包成 module-loader 信封
tests/mini-dom.mjs  极简 DOM 桩（只实现控制器用到的那一小片）
tests/selection-bar.test.mjs  17 个行为测试
locale/{zh,en}.json meta 三件套
docs/DETAIL.md      插件详情页
icon.svg            原创图标
```

改样式或指示条后：`node build.mjs` → `node --test tests/` → `set_plugin enabled:false` → `true` 让浏览器换新 rev。

**踩过的坑（留给下一个 agent）**：`build.mjs` 不能把 CSS 用文本替换塞进 body（body 注释里出现过同一个占位符，
替换后 `*/` 提前闭合注释）；`inject` 静态映射是「服务名→配置」，写 `{optional:[...]}` 会被当成等一个叫 `optional` 的服务；
`console.log` 不进宿主日志，要看渲染端信息只能 `throw`；诊断代码必须用 `throw` 抓完立刻删，否则未捕获异常会累积到画面全黑（这次真的把窗口搞白过一次，Ctrl+R 才恢复）。

## 八、第三轮：浅色白条 + 可调毛玻璃（用户第三次纠正）

### 缺陷 7：浅色模式发送框有条白带

**根因**（实测）：发送框真实元素是 `DIV.QV5bUW_card`。上一轮我把 in-app Acrylic 的 tint 设成
`rgba(252,252,252,0)`（照抄官方 `TintOpacity 0.0`），结果是**卡片只有模糊、没有任何底色**，
背后偏白的页面被直接透出来，形成一条没有层次的白色带子。实测链路：

```
^0 DIV.QV5bUW_input  BG=transparent
^2 DIV.QV5bUW_scroll BG=transparent
^3 DIV.QV5bUW_card   BG=rgba(252,252,252,0)  BF=blur(30px) saturate(1.25)   ← 无底色
```

**为什么不能真照抄 0.0**：WinUI 的 Acrylic 是「tint + 模糊 + **luminosity 图层** + 噪点」复合出来的；
Web 端 `backdrop-filter` 只有前两层，缺了 luminosity 那层，tint=0 就真的什么都没有。
所以默认值取得比官方 tint 高，让表面仍读得出是一层材质。

**修法**：tint 改为可组合的 `color-mix(in srgb, var(--winui-acrylic-base) var(--winui-alpha-*))`，
底色是官方色相（亮 `#FCFCFC` / 暗 `#2C2C2C`），浓度由变量控制；并把发送框内部的 `_input` / `_scroll`
显式设为透明，避免它们再各自画一条带。

### 新功能：设置页「WinUI 3 外观」

用官方 `settings.section` slot 注册（`ctx.slots.inject` + `ctx.slots.register`，`id: dsh-winui3`, `order: 96`），
提供菜单 / 选单 / 对话框三档毛玻璃浓度滑块，即时生效，存 localStorage，另有「恢复默认」。

数值是「官方 tint 色 × 百分比」：色相固定在样式表，滑块只能改浓度，改不坏配色。
未改动过的项不写行内变量，继续跟随各自主题的默认值；停用插件时行内变量一并撤回。

### 官方规范核对结论（子代理查证，含来源）

| 项 | 官方值 | 我的处理 |
|---|---|---|
| In-app Acrylic tint | 暗 `#2C2C2C@0.15`、亮 `#FCFCFC@0.0`（`AcrylicBrush_themeresources.xaml`） | 色相照抄；浓度默认取高，因为 Web 缺 luminosity 层 |
| Acrylic 模糊半径 | **官方未公布**，`AcrylicBrush` 没有可调的模糊属性 | 用微软设计团队 Web 复刻示例的 `blur(30px) saturate(125%)` |
| MenuFlyout | `DesktopAcrylicTransparentBrush` → 是 Acrylic | 已按 Acrylic 处理 |
| ComboBox 下拉 | `AcrylicInAppFillColorDefaultBrush` → 是 Acrylic | 已按 Acrylic 处理（`[role=listbox]` 与含 `[role=option]` 的弹层） |
| **ContentDialog** | **实色** `SolidBackgroundFillColorBase` + `#4D000000` smoke | **按用户要求做成 Acrylic**，默认拉到 93% 接近实色；`DETAIL.md` 已写明这处偏差与恢复办法 |

### 代码复核（子代理）发现并修掉的缺陷

| 严重度 | 问题 | 修法 |
|---|---|---|
| **严重** | 动画结束后 `fill:'forwards'` 仍压过行内样式、且 `animation` 字段不清空 ⇒ **选中条从此不再跟随滚动/缩放**，下一次动画起点也是错的 | `finished` 里把终值写回行内样式、`cancel()` 动画、清空字段，并用 token 防止旧动画回写 |
| 一般 | 停用插件时行内透明度变量不撤销，与「停用即恢复原样」矛盾 | effect 返回 cleanup 调 `unpublishOpacity()` |
| 一般 | 没有恢复默认的入口，动过的项永久钉死 | 新增「恢复默认」按钮 |
| 一般 | `effectiveOpacity` 把「读不到」和「读到 0」都返回 0（0% 是合法值） | 返回 `undefined`，界面显示 `—`；并加测试**从 winui3.css 校验每个 cssVar 真实存在** |
| 一般 | 主题切换后滑块仍显示另一主题的值 | 监听 `data-ds-dark-theme` 变化重读 |
| 一般 | `build.mjs` 的 `export` lookahead 只认 `function|const|let`，遇到 `async function`/`class` 会漏剥导致整块工厂不注册 | 正则扩展到 `(async )?function|const|let|class|default` |
| 一般 | 文档落后于代码（DETAIL 没写设置页；构建输入少了两个文件） | 已更新 `docs/DETAIL.md` 与 `build.mjs` 头注释 |
| 一般 | 设置页文案硬编码中文 | 改为中英双语，按 `<html lang>` 选择 |
| 低 | 删掉重复且不可达的分支、只写不读的 `target` 字段 | 已清理 |

### 测试

`node --test tests/` → **35 个全过**（上一轮 17 → 本轮 +18）。新增覆盖：

- 透明度：存取、损坏数据、存储抛错、越界钳制、非数字回退、`undefined` 不当 0、
  **每个 cssVar 必须在 winui3.css 里两套调色板都声明**、dispose 撤回、恢复默认
- 选中条：**动画结束后仍跟随滚动**、旧动画的完成不得回写新动画

变异验证（放回缺陷必须 FAILED）：
`sweepOrphans` 空操作 → 1 条失败；`delta` 比同位置 → 6 条；去掉拉伸 → 3 条；
`CURVE_1` 写错 → 1 条；阶跃点改 1/2 → 1 条；去掉在飞守卫 → 2 条；
**settle 不提交终值 → 1 条**；**cssVar 改名 → 5 条**。

### 仍未验证

- **选单（模型下拉）的毛玻璃**没有实机截图证据：几次点击都没稳定打开该弹层。规则已写
  （`[role=listbox]` + 含 `[role=option]` 的弹层），但没有截图确认它的实际观感。
- 菜单滑块对菜单的影响只用「对话框滑块 → 面板变透明」验证了机制同源，没有单独截菜单的前后对比。
- 英文界面下的双语文案没有实机切换验证（本机是中文）。

## 九、第四轮：边缘渐隐修复 + 选单取证 + 控件覆盖 + 审计修复（2026-11-22）

### 9.1 边缘渐隐挂错容器（HANDOVER 5.1，已修并实机取证）

探针实测：`scrollArea`（display:grid）里 `NAV.panelList`（h168，**position:static 随内容滚走**，内容是插件/自动化/任务/上下文/洞察/SSH/更多这排导航；**新会话按钮在固定头部，不在 nav 里**）+ `regionArea`（工作区列表，h=100% 视口）。无内层滚动容器。
旧 `fadeFor` 只要 `scrollTop>2` 就淡上端 → 导航排 + 工作区标题被一起淡掉。

**修法**（`src/edge-fade.js`）：按 nav 实时位置判断——`navAtTop = nav && nav.bottom > scroller.top + 1`；nav 还盖着顶边时上端不淡（被裁的是导航不是列表），nav 滚出后恢复。下端不变。**否掉了交接文档方案 2**（固定偏移 nav 高度）：nav 会滚走，固定偏移会在错误位置淡列表。

**测试**：`tests/edge-fade.test.mjs` +4 条（nav 盖顶不淡 / nav 滚出恢复 / 零高 nav 不抑制 / 随滚动跟随）。双变异验证：放回原缺陷 → 2 条 FAILED；忽略 nav 位置 → 另 2 条 FAILED。

**实机控制变量**（FADE_PX 临时 140，钉住 scrollTop=100，`docs/shots/analyze.py` 量亮度剖面）：

| 元素（截图 y） | 修复前 p95 | 修复后 p95 | 结论 |
| --- | --- | --- | --- |
| SSH 图标 (218) | 69 | 160 | 淡出消失 |
| 更多 (260) | 102 | 179 | 淡出消失 |
| 工作区标题 (314/326) | 117/136 | 146/161 | 淡出消失 |
| 红队标题 (368，旧淡出 opaque 端) | 151 | 152 | 本就接近满亮，不变 |

截图：`docs/shots/fade-before-s100-140px.png` / `fade-after-s100-140px.png`（同滚动位置、同 140px，唯一变量是 fadeFor 逻辑）。验毕恢复 24（`fade-final-24px.png`）。

**踩坑**：① 早期误把固定头部的「新会话」按钮当滚动标记（它永远可见），以为探针没滚动；实测 `observedBeforeSet=[100,100,100]` 证明滚动保持住了。② get_window_state 默认把图缩到 1450×1568（物理 1928×2086，DPR1.8），CSS→截图 ≈×1.353。③ **开关插件不一定换 rev，Ctrl+R 重载才可靠**（见 9.5）。

### 9.2 选单毛玻璃（HANDOVER 5.2，已实机取证）

**关键发现**：模型选择器弹层是 `role=menu`+`role=menuitem`（含 slider=推理等级、switch），**不是 listbox/option** → 命中菜单族规则。select/listbox 规则覆盖设置页的真·组合框。

cua trusted click 反复 foreground_unavailable（别的窗口抢前台）、el.click() 打不开（触发器听 pointerdown）。有效取证：探针对 picker 派发完整指针序列 `pointerdown→mousedown→pointerup→mouseup→click`，弹层即开，读表面 computed style（两次独立测量一致）：

```
cls=_surface_1w4el_1 AIbcXa_menu  role=menu
bg=color(srgb 0.172549 0.172549 0.172549 / 0.31)  = #2C2C2C@31%（菜单 tint）
bf=blur(30px) saturate(1.25)  r=8px
```

即真实 Acrylic，不是白带。视觉截图难抓（合成事件开的菜单在截图前被焦点/外部点击守卫关闭），故以 computed style 为准。

**结构修复（审计 F2）**：select 段原把 blur 与 tint 拆两块、选择器不一致，`_selectSurface` 只有 blur 无底色 → 合并成一条规则（blur+tint+圆角+阴影同一选择器集）。

### 9.3 控件覆盖（HANDOVER 8.3）

研究：microsoft-ui-xaml raw XAML 本机网络反复超时/404，两个研究子代理（gemini-4-hydrogen、kimi-k3-free）均未产出（后者中途失败）。改用忠实复刻 Fluent 的开源实现交叉佐证官方资源名+值（teksilo-theme-fluent 0.9.5 逐条标注 WinUI 资源名；Uno.Themes 文档），写入 `docs/official-controls.md`，查不到的标「未查到/待核」。

实装（`src/winui3.css`，浅深两套）：
- CheckBox：原生 20×20+accent+4px 圆角；自定义 `[role='checkbox']` 20×20、1px strong stroke、alt fill、checked 强调色。
- RadioButton：原生 accent；自定义 `[role='radio']` 20px 外圆、checked 强调色 + 8dp 白内点（radial-gradient）。
- Slider：原生 `input[type=range]` appearance:none，4dp 轨道（SliderTrackThemeHeight）、22dp thumb 外盘（ControlSolidFillColorDefault）+12dp accent 内点；webkit 轨道用 `--winui-slider-val` 渐变画已填充段（设置页滑块内联写入该变量，补回 appearance:none 丢失的原生填充）；moz-range-progress accent；自定义 `[role='slider']` 的 track/rail/fill/thumb 钩子。
- NumberBox：tabular-nums + spinner 着色。
- DatePicker/time 族：tabular-nums + calendar-picker-indicator accent。
- 新增 `--winui-control-strong-fill/-solid-fill/-alt-fill/-stroke` 四令牌（两套调色板 + forced-colors 回退）。

**测试**：`tests/controls.test.mjs` +7 条（令牌双调色板声明 / 原生 checkbox+radio 跟随 accent / slider thumb 双引擎前缀含 accent+solid / 轨道 4dp strong-fill / 自定义 checked 取 accent / number+date 覆盖 / selected 令牌双声明且被消费）。双变异验证：轨道高改 8px → 1 FAILED；删深色 solid-fill 声明 → 1 FAILED。

**实机**：探针量得原生 checkbox `accentColor=rgb(76,194,255)`（=#4CC2FF 深色强调色）、`20×20`（样式确实生效）。设置面板实机截图 `docs/shots/settings-check.png`：Acrylic 面板 + Smoke 遮罩 + 导航选中竖条 + 「WinUI 3 外观」页已注册 + Fluent 按钮/卡片。**滑块本身的特写截图未抓到**（设置页导航点击在自动化下不稳定，前景点击会因焦点变化关掉模态）；滑块 CSS 已过声明测试+语法门禁，填充逻辑由 `--winui-slider-val` 保证。

### 9.4 审计修复（control-audit.md）

| 编号 | 修复 |
| --- | --- |
| F1 (P0) | 声明 `--dsw-alias-interactive-bg-selected`（两套，=SubtleFillColorSecondary，WinUI 选中与 hover 同填充、靠指示条区分）；sessionRow 选中规则补 `!important`（原先被宿主 0.08 覆盖） |
| F2 (P1) | select 段 blur+tint 合并（见 9.2） |
| F3 (P1) | 不透明回退改为在 `body` 上把共享 `--winui-acrylic-blur:none` + 各 alpha:100%，一次退掉所有表面玻璃；选择器列表补 menu/listbox/composer；reduced-transparency 与 forced-colors 同源 |
| F4 (P1) | tooltip 补 `[role='tooltip']` 稳定钩子 |
| F5 (P1) | 输入框 base/focus/dark-focus 统一选择器集（补 `[class*='_input']`、contenteditable 改 `:not([contenteditable='false'])`）；composer focus 补 contenteditable |
| F10/D6-D8 | 设置页「对话框」标签→「发送框」（与 Composer/提示对齐）；菜单提示补「模型选择器」；选单提示去掉误称；DETAIL 表格同步 |
| F11 (P1) | 所有临时探针已删，client.js 残留检查 0 |
| F18 (P2) | edge-fade effect 加 MutationObserver（childList+subtree，rAF 合并），列表重挂载即重挂 mask |
| D11 | accent effect cleanup 补 removeAttribute('data-winui3-opaque') |
| D1-D5/D9/D10/D12 | DETAIL.md 按实现重写（不改字重/32px/一条三关键帧动画/构建含 edge-fade.js/恢复默认回皮肤默认） |

### 9.5 测试与构建

`node --test tests/` → **53 全过**（上一轮 46 → +7 控件）。`node build.mjs` + `node --check client.js` 通过；client.js 探针残留 0。插件 `failed=0 pending=0`。

**重要 workflow 发现**：`set_plugin enabled:false→true` **不一定**让浏览器换新 rev（本轮多次开关后新代码未加载，Ctrl+R 才生效）。可靠做法：改码 → build → **Ctrl+R 重载页面**。已写进 HANDOVER §6.1。

### 9.6 本轮仍未验证

- 滑块/复选/单选/数字/日期的**实机特写截图**（设置页导航点击在自动化下不稳定；声明测试+checkbox computed style 已证生效）。
- 强调色「改系统色再看 UI」控制变量（仍未做）。
- 英文界面双语文案实机切换。
- 真 Mica（需改 Electron 壳层，超出插件边界，待用户授权）。

### 9.7 提问卡片竖排回归（用户纠正，已修）

本轮控件覆盖给自定义 `[role='checkbox']`/`[role='radio']` 加了 20×20 强制尺寸+强调色背景。但 DSH 把这两个 role 用在**整行选项容器**上（提问卡片单选项、选择器选项），强制尺寸把容器压成 20px 竖条、选项文字挤成竖排，用户「看不清选项」。

**控制变量确认**：`set_plugin enabled:false` 后皮肤 cleanup 实时移除样式，界面回宿主默认；结合用户截图（选中项呈蓝色竖条=被强制尺寸的 role 容器）定位到该规则。

**修法**：删除裸 role 的强制 width/height/背景（保留原生 `input[type=checkbox/radio]` 的真实_glyph_ 尺寸）；新增回归守卫 `tests/controls.test.mjs`「role-based option containers are never force-sized」（断言裸 role 规则不得设 width/height），变异验证：放回 `[role='radio']{width:20px}` → FAILED。规则已写入 AGENTS.md。修后重提问，用户可正常横排阅读并作答。

**教训**：ARIA role 是语义钩子不是几何钩子；宿主可能把 role 放在任意尺寸的容器上，皮肤不得对裸 role 强制几何。

### 9.8 真 Mica 做成可选额外补丁（用户授权，插件不依赖）

用户要求把真 Mica 做成额外补丁、保证插件本体不依赖它。

**壳层定位**（读 `app.asar/lib/main.js`、`system-proxy-*.js`，v2.0.24-next，只读）：`windowMaterial()` 非 darwin 恒 `"off"`；`applyWindowMaterial()` off 时写不透明背景；`parsePreferences()` `windowsMaterial` 仅 `["off"]` 且强制 acrylic/mica→off。证实「改一行」不成立，需三处协同。

**交付**：
- `optional/apply-mica-patch.mjs`：独立可逆补丁脚本，对**副本** lib 目录做三处替换（win32 返回 windowsMaterial / win32 `setBackgroundMaterial` / 解除强制 off+扩选项），每处要求恰好匹配一次否则中止（fail-closed），留 `.bak`，`--revert` 恢复。
- `optional/README-mica.md`：应用/撤销步骤、代价风险、独立性说明。
- 插件侧 `src/mica.js` + 设置页「真 Mica 基底」开关（默认关）+ `html[data-winui3-mica]`  scoped 透明规则；cleanup 恒清除属性。

**验证**：补丁脚本在副本上 apply→revert 全链路通过（替换=1、`.bak` 生成/清除、revert 后无残留）；`tests/mica.test.mjs` 4 条（默认 off/损坏值 off/apply 仅 on 设属性/CSS 仅 scoped 透明且回退 Mica 仍声明），变异验证（恒设属性→FAILED）。全量 **57 过**。**未对运行中 app.asar 应用**（避免弄挂宿主）；真 Mica 实机观感待用户应用后取证。

**独立性**：默认 off 属性缺席→无规则命中→渲染与打补丁前完全一致；不开开关时即使打了补丁也仍走回退（页面不透明）。插件不依赖补丁。

### 9.9 用户自报 bug 批修（2026-11-22 第二轮）

| bug | 根因（实机探针） | 修复 | 验证 |
| --- | --- | --- | --- |
| 对话框/发送框内一栏加深文本框 | 内层 contenteditable 聚焦时被通用 input :focus 填充 `rgba(30,30,30,0.7)`（探针实测） | `[class*='_card'] [contenteditable](:focus)` 等 `background:transparent !important`，压过 focus 填充 | CSS 守卫+修后截图均匀 |
| 不透明度调节不线性、最低仍太糊 | 旧映射 blur 恒在，0% 仍磨砂 | 真实映射 alpha=percent；0/100 设该族 `--winui-blur-*:none` 去高斯模糊省性能；中间恢复 | `opacity.test.mjs` 新增+变异 FAILED |
| 选单缺小竖条 | 菜单/下拉选中项无指示 | 选中 `menuitem/option` 加 `::before` 3×16 竖条（同导航） | CSS 实装；开弹层截图待补 |
| logo 与收起按钮重叠 | toggle `fixed left12` 与 logoRow `left8` 同 top46 重叠 | logoRow `padding-left:36px` 让位 | 修后截图不重叠 |
| 收起后展开键消失 | 探针：收起后 DOM 无「展开侧边栏」按钮（**宿主行为**） | 皮肤无法补宿主按钮；记录为宿主限制 | 探针证实 |
| 会话滑到底模糊截断 | 发送框叠在滚动口上（composer top1071 < scrollBody bottom1199），blur 边界对清晰消息成硬切 | 发送框 `::before` 顶部 24px 渐隐 scrim 软化边界 | 几何探针+修后截图 |
| 会话标题栏无毛玻璃 | header 槽为 display:contents，可见 bar 是其子 | `[data-slot='conversation.header'] > *` 加 Acrylic（menu 族） | 修后截图 |
| 左侧工作区下方颜色截断 | 边缘渐隐揭示 root 亚克力，与footer交界 | 复核渐隐与 scrim；若仍有截断属宿主 footer 交界，记录 | 截图复核 |

全量 **58 过**（+1 不透明度守卫）。探针均已删（残留 0）。

### 9.10 `/prove-it` 重查与真根治（2026-11-22，用户打回后）

上一轮交差被用户打回（多项实际未修或甩锅给宿主）。本轮先用实机探针 `[diag7]`/`[diag7b]`/`[diag7c]` 逐项量出真实根因，再全部根治并用 `[verify7]` + 压缩实机图 `docs/shots/prove7-after-s.jpg`（1116×1280, 184 KB）实证：

| # | 问题 | 实测真凶（修复前） | 修复后实机测量（`[verify7]`） |
|---|---|---|---|
| 1 | logo 与收起按钮重叠 + 收起后消失 | `_sidebarCol` 与 `OgAdAW_root` 本体设了 `backdrop-filter`，按规范劫持内部 `position:fixed` 的 `OgAdAW_toggle` 到 `top:46` 撞上 `logoRow`，收起时被裁掉消失（**不是宿主 bug，是我劫持的**） | `toggleAncestors=[]`，`toggleExpanded=[12,6,28,28]`、`toggleCollapsed=[12,6,28,28]`（稳回标题栏、零重叠、收起不消失） |
| 2 | 左侧工作区下方颜色截断 | 侧栏两层叠 Acrylic 导致底色与宿主溢出渐隐色差 | `_sidebarCol::before` 单层 Acrylic + `isolation:isolate` + 清 `_scrollRegion::before/::after` 宿主渐变；侧栏上下完全一致 |
| 3 | 选单缺少小竖条指示 | 宿主选单选中项靠 `[class*='_selected']`（`_item_70kcw_173 _selected_70kcw_308`），不是 `aria-checked`/`aria-selected` | `selBar`（`_selected::before`）实测 `2.99px × 16px` + 强调色 `rgb(0, 103, 192)` |
| 4 | 毛玻璃不透明度调节失真 | 菜单外层 `_surface` 与内层 `_material_1w4el_21` 同时命中规则，叠了两层 `color-mix` + 两层 `blur(30px)`（30%→51%，50%→75%） | `popSurface` 单层 blur，`innerMat`（`_material`）实测 `bg=rgba(0,0,0,0)`、`bf=none`；0%/100% 掉 blur 由 `opacity.test.mjs` 守卫 |
| 5 | 会话滑到底模糊截断 | 宿主 `KK6qrW_composerSeat` 自带不透明 `linear-gradient(transparent 0, rgb(243,243,243) 36px)` 把发送框背后涂实 | `seat.bg=rgba(0,0,0,0)`、`seat.bgi=none`，删多余 `card::before` scrim |
| 6 | 对话框/发送框内加深文本框 | `composerSeat` 渐变带 + 内层输入聚焦背景 | `editableFocusedBg=rgba(0,0,0,0)`，整卡均匀 |
| 7 | 会话标题栏毛玻璃 | `KK6qrW_header`（40..116）与 `KK6qrW_scrollBody`（116..1199）上下拼接，背后无消息穿过 | `header` `top:40 z:10 blur(30px)`、`scrollBody` `top:40`（负 margin 穿透 + padding-top 保持初始偏移） |

新增 `tests/surfaces.test.mjs` 5 项守卫，变异验证（放回 `_sidebarCol` 本体 `backdrop-filter` → 1 FAILED）。全量 `node --test tests/` **63 通过 0 失败**，构建产物 0 探针残留。

### 9.11 选单/弹层全面适配（2026-11-22，用户第三轮反馈）

用户反馈：按 `/` 的命令菜单无毛玻璃、小竖条跟随指针（与 WinUI3 不符）、模型选单与左下角头像菜单等所有选单适配有问题。实机探针 `[popover-dump]`/`[popover-hover]`/`[popover-final]`/`[bar-verify]` 逐项定位：

| 问题 | 实测真凶 | 修复 | 实证 |
|---|---|---|---|
| `/` 菜单双层叠色发闷 | 外层 `_surface…_0yahUa_menu`（menu 族）与内层 `role="listbox"` 的 `_0yahUa_viewport`（select 族）**同时**命中规则，叠两层 Acrylic | 菜单表面内的 `listbox`/`_viewport`/`_material` 全部压成 `transparent`+`backdrop-filter:none`，只留外层单层 | `[bar-verify]`：外层 `α=0.3+blur(30px)`、内层 viewport `bg=transparent bf=none`；截图背后消息真实透出模糊 |
| 小竖条跟随指针 | 宿主 listbox（`/` 列表 `role="option"`）**用指针翻 `aria-selected`**（实测悬停 option 2 把选中从 14→2），CSS `::before` 挂 `aria-selected` 必然跟指针 | 删掉 `option[aria-selected]`/`data-selected` 的 CSS 竖条；新增 `src/popover-bar.js` 模态感知静态竖条：仅键盘（ArrowUp/Down）或开菜单时移动，指针移动不移 | `[bar-verify]`：悬停翻 `aria-selected` 14→2 时竖条**不创建/不移**（`b1=null`）；键盘输入后竖条同步到选中项显示（`b2 o=1`）。变异验证：`decideIndex` 无视模态→指针测试 FAILED |
| 权限/头像菜单竖条 | `_selected` 类是**稳定选中信号**（实测悬停不移），保留 CSS `::before` 即可 | 保留 `_selected`/`aria-checked` 的 CSS 竖条（3×16） | `[popover-hover]`：悬停后 `_selected` 仍在「完全权限」不移动 |
| 模型选单/头像菜单毛玻璃 | 表面已命中菜单规则有毛玻璃，条目 32px/4px/14px 正常 | 无需改（单层化后统一生效） | `[popover-hover]`：`AIbcXa_menu`/`_list_70kcw` 均 `blur(30px)`、8px 圆角 |

新增 `src/popover-bar.js`（纯函数 `decideIndex`/`barGeometry`/`rowVisibleInView` + `mountPopoverBar`）与 `tests/popover-bar.test.mjs` 7 项守卫。全量 `node --test tests/` **70 通过 0 失败**，构建产物 0 探针残留。证据图 `docs/shots/slash-menu-after-s.jpg`（1280×886, 168 KB）：`/` 菜单单层毛玻璃 + 竖条稳定停在键盘选中项「计划」。

### 9.12 浅色模式缺陷 + 移除弹层竖条 + 设置页 Fluent 化（2026-11-22 第四轮）

用户反馈（浅色插件页截图）：模型选单小蓝条太靠近文字且无动画→**直接移除**；菜单多叠不透明层；部分按钮白字白底；部分页面色彩截断；评估更多 Fluent 控件。

| 问题 | 实测真凶 | 修复 | 实证 |
|---|---|---|---|
| 弹层小蓝条 | 用户要求移除（太近文字、无动画） | 删 `src/popover-bar.js`+挂载+CSS 菜单 `_selected`/`aria` 竖条；保留侧栏/设置轨 travelling 条 | `surfaces.test.mjs`「no skin-drawn selection bar」 |
| 按钮白字白底（浅色） | 通用 `_button` 默认填充 (0,3,0) 压过 accent (0,2,0)/ghost/newSession，浅色白底+白字 | 通用规则 `:not()` 排除全部意图变体；accent 规则补 `_primary`/`_accent`+白字 | `[plugins-verify]` 添加插件 `color=#fff bg=#0067c0`（可见）；变异去掉 `:not(_primary)`→FAILED |
| 页面色彩截断/不透明层 | 浅色页基 #f3f3f3、页签条 #f9f9f9、选择卡 #fff 三层实色 | 8b：页签条透明、`dshDesktopSettingsChoice` 半透明+Acrylic+8px | `[plugins-verify]` tabs `bg=transparent`、card `α=0.61+blur+8px` |

**调试方式遵守用户「不影响使用电脑」**：全程后台探针读计算样式+`get_window_state` 截图（不移动真实鼠标）；合成点击导航与用户实时操作冲突后**立即停止导航**，改用计算样式取证。

新增 `docs/fluent-control-assessment.md`：评估 SelectorBar/ProgressRing/Badge/InfoBar 为下一步低风险 Fluent 化。全量 **65 通过 0 失败**（移除 popover-bar 7 项、新增 surfaces 3 项），0 探针残留。

### 9.13 模型选单嵌套叠层（2026-11-22 第五轮）

用户反馈模型选单「还是叠层的」（截图：搜索框下方一个内嵌着色圆角面板）。根因：模型选单在外层 Acrylic `_surface…_menu` 内又嵌套一个自着色的 `_surface`/`_list`/`_panel`/滚动体，形成双层。

**修复**：把单层压制加宽到菜单表面内**所有嵌套着色容器**——`_surface` 嵌套 `_surface`、`menu` 嵌套 `menu`、内层 `_list_`/`_panel`/`_scroll`/`_body`/`listbox`/`_viewport`/`_material` 全部 `background:transparent!important; backdrop-filter:none!important`，只留最外层 Acrylic；搜索 TextBox 保留自身字段填充（它是控件不是表面）。

**验证口径**：合成事件只能开到推理子菜单（`AIbcXa`/ces 滑条），模型列表需真实点击、会打扰用户，故**停止实机点开**；改用 CSS 守卫 `tests/surfaces.test.mjs`「nested painted panels…neutralized」断言嵌套压制存在，变异（改坏嵌套选择器）→FAILED。已开到的菜单（slash/头像/权限/推理）实测内层均单层。全量 **66 通过 0 失败**，0 探针残留。

**没验证到的**：模型列表打开态的整页实图（合成点击开错弹层且打扰用户）；其内层透明由加宽规则+守卫保证，待用户真实打开时目视确认。

### 9.14 工作区底部颜色截断（2026-11-22 第六轮）

用户反馈侧栏工作区下方仍有色差截断。无点击探针 `[seam]` 量出真凶：宿主子元素 `OgAdAW_scrollFade` 带 `linear-gradient(transparent, #202020)` 渐隐到**实色**，与半透明亚克力底色调不一致 → 硬切；且与我的 edge-fade 掩码叠加成带。

**修复**：`[class*='_scrollFade'] { display:none !important }` 移除宿主实色渐变，只留 edge-fade.js 的真 alpha 掩码（渐隐到透明、覆盖统一底色，无色差）。

**验证**：守卫 `surfaces.test.mjs`「host solid-colour scrollFade…removed」，变异（改回 display:block）→FAILED。修后实图 `docs/shots/sidebar-seam-after-s.jpg`（520×758, 27 KB）：工作区列表→footer 色调连续、无截断。全量 **67 通过 0 失败**，0 探针残留。

### 9.15 开关颜色 + `/` 引导面板毛玻璃（2026-11-22 第七轮）

用户澄清：紫色滑条是其自装插件（**不动**）；要修的是「启用智能体团队协作」**开关**颜色；另 `/` 列表仍缺毛玻璃。

| 问题 | 根因 | 修复 |
|---|---|---|
| 暗色开关颜色不对 | ① off-knob 恒 `rgba(0,0,0,.6)` 黑、暗色 off-track 黑半透 → 黑钮黑轨；② **暗色 off-track 带 `body[…]` 前缀特异性压过 on-state** → checked=true 仍显示 off 轨/黑钮 | 暗色 off-track 改浅半透 `rgba(255,255,255,.0605)`、off-knob 浅灰 `rgba(255,255,255,.78)`；新增暗色 **on-state 高特异性覆盖**（accent 轨 + TextOnAccent 钮） |
| `/` 列表无毛玻璃 | `/` 打开的是右侧引导面板 `_surface_123xe_127`（`_4OA7bW_entry` 行），无 `_menu`/`_list_`/role，毛玻璃规则全没命中 | 菜单 Acrylic 选择器加 `[class*='_surface']:has([class*='_entry'])` 与 `[class*='_guide'][class*='_surface']`；并收紧嵌套 `_surface` 压制（`:not(_menu/_popover/_guide)`）防误伤 |

**验证**：守卫「dark-mode off ToggleSwitch…」（含暗色 on-state 覆盖断言）+「the `/` command guide surface gets Acrylic」；变异（off-knob 改黑 / 改坏暗色 on-track 选择器）→FAILED。全量 **69 通过 0 失败**，0 探针残留。

**没验证到的**：开关与 `/` 引导面板只在菜单打开时渲染，合成事件打开不稳定且打扰用户，未拿到打开态实图；颜色/毛玻璃由计算样式规则+守卫保证，待用户目视确认。

### 9.16 `/` 面板毛玻璃真根因：嵌套 backdrop-filter（2026-11-22 第八轮）

用户再次反馈 `/` 仍缺毛玻璃。真实按键打开 + 祖先链探针 `[slash-chain2]` 量出：面板 `_surface_1w4el_1 _0yahUa_menu` **本身已有 tint(0.3)+blur**，但它是 `QV5bUW_card`（发送框，自身带 backdrop-filter）的 DOM 后代。按规范祖先的 backdrop-filter 构成 backdrop root，后代面板的 blur 采样不到页面 → 视觉全透（计算样式 bf=blur 但画面文字清晰透出）。

**修复**：把发送框卡片、菜单表面、设置对话框的 blur 全部移到 `::before` 层（本体 `backdrop-filter:none` + `isolation:isolate`，tint 保留），本体不再成 backdrop root，内部弹层/子菜单的 blur 才能采样页面。同类隐患（设置框内下拉、菜单内子菜单）一并消除。

**验证**：修前实图 `slash-open-after-s.jpg`（面板背后文字清晰）vs 修后 `slash-frost-after-s.jpg`（面板为均匀磨砂、背后文字不再透出）。守卫「composer card frost is on ::before…」+「guide ::before carries blur」；变异（把 blur 放回卡片本体）→FAILED。全量 **70 通过 0 失败**，0 探针残留。真实按键打开截图后已清空发送框恢复原状。

### 9.17 右侧灰罩：常驻 dock 被误涂 Acrylic（2026-11-22 第九轮）

用户反馈 conversation 右侧一条灰色遮罩。无点击扫描探针 `[gray-band]` 量出：常驻右侧 dock `_6dqGca_panel`/`_6dqGca_panelBody`（[680,40,366,1159]，未打开也挂载）被上一轮加宽的钩子（`_6dqGca_panel`/`_surface:has(_entry)`/`_guide_surface`）涂上 tint+::before blur → 灰罩。

**修复**：从 Acrylic 规则与 ::before 规则移除这三个 dock 钩子，只保留真正浮动、仅打开时挂载的 `/` 面板 `_0yahUa_menu`。dock 交还宿主样式。

**验证**：守卫「floating palette gets Acrylic but always-present right dock does NOT」；变异（加回 dock 钩子）→FAILED。修后实图 `gray-gone-after-s.jpg`：右侧恢复均匀底色、无灰带。全量 **70 通过 0 失败**，0 探针残留。

### 9.18 模型列表滚动条消失（2026-11-22 第十轮）

用户反馈模型列表滚动条消失。两步探针（trigger→「模型」行）量得模型列表滚动容器 `AIbcXa_groups scrollable`（scrollHeight 10135 / clientHeight 322），原生滚动条 width=10px、thumb 计算色 rgb(84,85,87) 理论上可见；但宿主 overlay 滚动条在磨砂表面内可能自动隐藏/收宽，读作"消失"。合成点击在用户切换会话时不稳定，未拿到模型列表打开态实图。

**修复**：给弹层表面（`[role=menu]`/`_surface`/`[role=listbox]`/`[role=dialog]`）**显式强制可见**的 WinUI 滚动条：track 10px、thumb 用 `--dsh-scrollbar-thumb` 对比色 + 3px 透明边 + content-box 圆角 pill、hover 用 hover 色、track 透明。覆盖宿主可能的自动隐藏。

**验证**：守卫「popover scrollbars are forced visible」；变异（track 宽改 0）→FAILED。全量 **71 通过 0 失败**，0 探针残留。

**没验证到的**：模型列表打开态实图（合成点击不稳定+用户切换会话）；滚动条可见性由强制规则+守卫保证，待用户目视确认。

### 9.19 滚动条仍未出现 + 手机端无毛玻璃（2026-11-23）

用户复测：模型列表仍看不到滚动条；手机浏览器访问没有毛玻璃。

**滚动条真因**：上一轮只加了 `::-webkit-scrollbar` 伪元素规则。Chromium 的 Windows "fluent overlay scrollbar"（本机 Electron 44.7 / Chromium **152.0.7977.130**）**完全忽略该伪元素并空闲后淡出**，所以规则形同不存在。改用标准属性 `scrollbar-width: thin` + `scrollbar-color: <thumb> transparent`（Chromium 121+ 支持；指定任一即退出 overlay 滚动条、绘制常驻经典滚动条），并设在弹层表面上——这两个属性**可继承**，列表自己的滚动容器无需再点名哈希类。

**手机无毛玻璃**：Chromium 移动端对"整屏尺寸"的 `backdrop-filter` 层更保守（不合成模糊层，只剩平涂色）。新增 `@media (pointer: coarse), (max-width: 900px)`：把唯一模糊源 `--winui-acrylic-blur` 从 30px 降到 `blur(16px) saturate(120%)`（各家族变量都派生自它，一处改动全生效），并给所有霜层（侧栏 ::before、菜单 ::before、发送框 ::before、标题栏）加 `translateZ(0)` 促使其独立合成。

**过程中发现并修掉的自身缺陷**：用宽泛文本替换做变异验证时，把三处本该是 `none` 的降级值（`data-winui3-opaque` 关闭透明、`prefers-reduced-transparency`、`forced-colors`）误改成模糊半径，等于让"关透明/省电"降级重新开模糊。已全部恢复，并新增守卫「the opaque / reduced-transparency fallbacks still DEFROST」把这类全局替换的破坏拦住（变异：把 opaque 值改回 blur → FAILED）。

**验证**：全量 **73 通过 0 失败**；0 探针残留。Chromium 版本取自本机 Electron（`process.versions.chrome=152.0.7977.130`），即 `scrollbar-color/width` 确实可用。

**没验证到的**：本轮**未能自行重载宿主**——`foreground_unavailable`（窗口不在前台，`actual foreground HWND 0x0`，用户当时在用手机），为避免抢焦点没有强行 bring_to_front。新产物已在磁盘，桌面端 **Ctrl+R**、手机端下拉刷新后生效；滚动条与手机毛玻璃的最终观感待用户刷新后目视确认（手机端模糊能否合成取决于其 GPU，作为"尽力修复"如实标注）。

### 9.20 小蓝条的可打断连贯动画（2026-11-23）

用户要求：切换选单时若上一次动画未跑完，动画不能"丢失"，要有连贯的打断处理。

**根因**：`place()` 在打断时用 `existing.top`（= 上一次动画的**目标**位置）作为新动画的起点。上一次动画被打断时蓝条其实正画在中间某个位置（且已被拉伸），新动画却从"还没到过的目标点"起跑 → 视觉上先瞬移再滑，读作动画丢失。

**修复**：新增 `paintedBoxOf(bar, fallback)` 读取元素**当前绘制**的矩形（`getBoundingClientRect`，条是 `position:fixed`，正是关键帧的坐标系）；打断时以它作为起点（top + 当前高度）。关键帧生成抽成纯函数 `travelFrames(from, startHeight, to)`：第一帧严格等于当前视觉状态，且在 1/3 步进点之后**主导边缘（下移看底边、上移看顶边）焊死在目标边缘**——因此中途被打断时，剩余行程仍在同一套"拉伸—步进—收回"几何里，长度按当前高度重算而不是按固定 16px。

非打断路径行为完全不变（`startHeight = 16` 时与原公式逐帧相同），既有 19 条测试原样通过。

**验证**：新增 2 条测试——`travelFrames` 连续性与边焊死（上/下两向）；「an interrupt mid-flight continues from the painted bar, not the cancelled destination」（模拟条正画在 150px、高 60px 时再次切换，断言新动画第一帧 = 150px/60px、绝非被取消动画的目标 188px、且 1/3 后主导边焊到目标 148px、末帧回到 16px）。变异：把起点改回 `existing.top` → 该测试 FAILED。全量 **75 通过 0 失败**，0 探针残留。

**没验证到的**：仍未自行重载（窗口不在前台，同 §9.19）；真实观感待用户 Ctrl+R 后连点几次侧栏项确认。

### 9.21 模型列表滚动条不可见 + 浅色会话发送框灰→白截断（2026-11-23）

用户重启后反馈：模型列表滚动条仍然不可见，浅色会话页发送框上方仍有灰→白截断。本轮**零打扰离线排查**：直接读宿主 `app.asar` 内 `scrollbar.css` / `ModelSelect.module.css` / `ConversationRoot.module.css` / `design-platform.css` 原码，配合后台只读截图 `docs/shots/seam-check.png` 像素采样定位真因：

1. **模型列表滚动条（双重真因）**：
   - 宿主 `scrollbar.css` 源码注释白纸黑字实测过：**在 Chromium/Safari 里一旦设置非 `auto` 的 `scrollbar-width` 或 `scrollbar-color`（含继承！），引擎会直接丢弃全部 `::-webkit-scrollbar*` 规则**。§9.19 在 `_surface` 上写 `scrollbar-width: thin; scrollbar-color: ...` 反而杀死了常驻 WebKit 滚动条，退回 Windows 自动隐藏 overlay 条。
   - 同时 `ModelSelect.module.css` 在 `.menu` 上把 `--dsh-scrollbar-thumb` 重绑定为 `var(--dsw-alias-scrollbar-bg-l2)`，宿主浅色原值是 `#e5e7eb`，叠在 `#fcfcfc` 浅色毛玻璃上几乎隐身。
   - **修复**：删掉非 `auto` 的 `scrollbar-width`/`scrollbar-color`（在 `@supports selector(::-webkit-scrollbar)` 下显式归 `auto`）；亮/暗两套调色板完整映射 `--dsw-alias-scrollbar-bg-l1/l2` 和 `-hover-l1/l2` 到高对比色；弹层 `::-webkit-scrollbar` 改为 8px 轨 + 2px 透明边 + `min-height: 24px` 实心滑块。

2. **浅色会话页灰→白截断（像素定位）**：
   - `seam-check.png` 逐列采样：`css y=115.6..1071.1` 为 `#f3f3f3`，`css y=1071.1..1199.0`（精确对齐 `KK6qrW_composerSeat` 顶边，跨全列 `x=510..1860`）1px 硬跳为 `#ffffff`；而 Turn 12 的 `prove7-after.png`（发送框尚无 `::before + isolation: isolate`）同一位置全程均匀 `#f3f3f3`。
   - 宿主 `.composerSeat` 带 `will-change: transform`；Turn 27 把发送框毛玻璃改到 `::before + isolation: isolate` 后，Chromium 152 把这个 sticky 透明合成层底色清成了 `#ffffff`。
   - **修复**：`[class*='_composerSeat'], [data-composer-seat]` 增加 `will-change: auto !important`，连带 `_composerStack` 与内层 `_root` 全清透明；同时补上 `[class*='_root']:has(> [data-slot='conversation.header'])` 修正 Mica 漏匹配。

**验证**：全量 `node --test tests/` **75 通过 0 失败**；两条新守卫（禁非 `auto` 的 `scrollbar-width/color` + 亮暗 l2 令牌映射；`composerSeat` 清 `will-change`）均在去注释 CSS 上断言，且双双通过单点变异验证（改坏 → 2 FAILED）。产物 0 探针残留。

**没验证到的**：为遵守「不影响正常使用 DSH」未强行切前台重载；产物已在磁盘，待用户桌面按 **Ctrl+R** 后实机确认两处效果。

### 9.22 模型菜单搜索框消失 + 滚动条仍不可见（2026-11-23，用户猜对了一半）

用户反馈模型菜单里**搜索框没了**、滚动条仍不可见，并猜测与之前的"弹层不透明叠层"修复有关。离线读宿主源码后确认：**搜索框确实是那一系列改动的连带伤害，滚动条则是上一轮修反了方向。**

1. **搜索框消失（用户猜对）**：`ModelSelect.tsx` 的搜索框是 `Input` 原语，其可见外观来自 `Input.module.css` 的 `.wrap { border: .5px solid …; background: var(--dsw-alias-bg-layer-1) }`；而宿主 `ModelSelect.module.css` 的 `.searchRow .search` 又用更高特异性把它清成 `background: transparent; border: 0 solid transparent`——它原本能看见，正是因为更早的"嵌套叠层压制"规则之外还有一层填充兜着。§9.13 把菜单内层彻底压平后，这块就彻底空了。
   **修复**：按 WinUI 搜索框（TextBox）标准补回 `[class*='_searchRow'] > *` 的 `ControlFillColorDefault` 填充 + 1px 描边 + 4px 圆角，并单独让内层 `role="searchbox"` 保持透明、placeholder 用三级文本色。

2. **滚动条仍不可见（上一轮方向反了）**：§9.21 依据宿主注释"Chromium 一旦设非 auto 的 `scrollbar-width/color` 就丢弃全部 `::-webkit-scrollbar*`"，得出"只能靠 `::-webkit-scrollbar`"的结论，于是把它归回 `auto`。但宿主注释的后半句才是关键：**丢弃 WebKit 规则后，Chromium 会用 `scrollbar-color` 画出自己的常驻标准滚动条**。归 `auto` 等于两条路都不要，只剩 Windows 空闲自动隐藏的 overlay 条 → 依旧看不见。
   **修复**：改回**标准常驻路径**——弹层与 `.scrollable` 设 `scrollbar-width: thin` + `scrollbar-color: var(--dsh-scrollbar-thumb) transparent`（沿用每表面重绑的 `--dsh-scrollbar-thumb`，`ModelSelect` 绑的是 `--dsw-alias-scrollbar-bg-l2`，§9.21 已把亮/暗两套该令牌映射为高对比色）；`::-webkit-scrollbar` 规则保留作兜底，不再作为主路径。

**验证**：全量 `node --test tests/` **76 通过 0 失败**；新/改两条守卫（「persistent standard path + l1/l2 双调色板映射」与「search field 有填充+描边」）均做单点变异验证：把标准属性改回 `auto`、把搜索框填充改回 transparent → **2 FAILED**。产物 0 探针残留。

**没验证到的**：仍未自行重载（同 §9.21，不抢前台）。两条改动都只作用于"菜单/弹层"内部，不触及正文；若刷新后搜索框恢复但滚动条仍无，则需要改为在该列表自身上再显式声明一次（届时以实机截图为证）。

### 9.23 滚动条第三次仍不见 → 改为自绘（2026-11-23，不再依赖引擎）

前两轮都假设"能靠 CSS 让引擎画出常驻滚动条"，第三次仍失败后改为查运行时前提：离线 grep 宿主 `lib/main.js`，**没有任何 `--enable-features` / `OverlayScrollbar` 开关**，说明走的是 Chromium 152 在 Windows 11 上的**默认 overlay（floating）滚动条**。该模式的两个后果正好解释三次失败：

- `::-webkit-scrollbar*` 规则被整体忽略（§9.19 的尝试）；
- `scrollbar-width` / `scrollbar-color` 在 overlay 模式下同样不生效，且 `scrollbar-width` 本就不继承，写在 `_surface` 上到不了内层 `.groups`（§9.22 的尝试）；
- overlay 条只在指针移动/滚动的瞬间绘制，静止截图里就是"看不见"。

**结论：CSS 无法解决，改由皮肤自绘。**

新增 `src/popover-scrollbar.js`：沿用已在侧栏指示条上验证过的 `position: fixed` 叠加层模式，为弹层内的滚动容器画一条 WinUI 药丸（3px 宽、4px 内缩、最小 24px 高）：
- 纯函数 `thumbMetrics(clientHeight, scrollHeight, scrollTop)` 计算高度=可视比例（下限 24px）与位移=滚动进度；`isScrollable(style, clientH, scrollH)` 判定候选；
- 运行时查找最后一个可见且溢出的弹层滚动容器（`role=menu|listbox|dialog`、`_surface`、`_scrollable`），跟随 `scroll`/`resize`/DOM 变更重绘；`pointer-events: none`，弹层关闭即隐藏；插件重载前先清孤儿节点。

**验证**：全量 `node --test tests/` **81 通过 0 失败**（新增 `tests/popover-scrollbar.test.mjs` 5 条：无非溢出不出条、高度取比例+24px 下限、位移映射与双向 clamp、容器判定、药丸尺寸）。变异验证：去掉 24px 下限与置 `top: 0` → **2 FAILED**。产物 `client.js` 已含 `mountPopoverScrollbar`，0 探针残留。

**代价（如实说明）**：这是显示用的指示条，**不可拖动**——原生 overlay 条在静止时本来也不可见，所以观感一致；若需要可拖拽，唯一正路是壳层关掉 overlay 滚动条（属 `optional/` 那类需要改 app.asar 的额外补丁）。

### 9.24 自绘滚动条补悬浮态 + 搜索框改 WinUI TextBox（2026-11-23）

用户确认 §9.23 的自绘条已可见，但指出两点：悬浮时没有原生那种加粗/加深反应；模型菜单搜索框依旧看不见，希望直接做成 WinUI3 原生样式。

1. **悬浮态**：原生 overlay 条在**指针位于列表范围内**时加粗变深（不只是压在条上）。自绘条是 `pointer-events: none`，收不到自身 hover，于是改为在 `document` 捕获阶段监听 `pointermove`，用列表矩形判定（纯函数 `isPointerOver(rect, x, y)`），命中即把宽度 3px→6px、颜色切到 `--dsh-scrollbar-thumb-hover`，离开恢复；宽度/颜色带 100ms 过渡，位移按新宽度重新右对齐。
2. **搜索框**：上一版用 `[class*='_searchRow'] > *` 没生效（宿主 `.searchRow .search` 把 Input 原语的填充和描边都清成了 transparent/0）。改为**以稳定的 `role="searchbox"` 为锚**，用 `:has(> [role='searchbox'])` 上溯到包装层，按 WinUI 3 TextBox 规格重画：ControlFillColorDefault 填充、1px ControlStroke 描边、4px ControlCornerRadius、32px 控件高度、14px/20px 文字、聚焦时 accent 下划线（`inset 0 -1px 0`）+ accent 描边；输入框本体保持透明、placeholder 用三级文本色。锚点用 role 而非哈希类名，宿主编译换哈希也不会再掉。

**验证**：全量 `node --test tests/` **82 通过 0 失败**；新增「hover widens the pill like the native overlay bar」（含列表外/下方/未测量/NaN 指针的负例）与重写「popover search field is styled as a WinUI TextBox」（填充、描边、32px、4px 圆角、聚焦下划线逐项断言）。变异验证：`pillWidth` 恒返回 3px → FAILED；把搜索框填充改回 transparent → FAILED。产物 CSS 63952 bytes，0 探针残留。

**没验证到的**：仍不抢前台重载；刷新后需目视确认悬浮加粗与搜索框外观。

### 9.25 悬浮范围收窄 + 搜索框改内联 `!important`（2026-11-23）

用户反馈两点：① 指针在列表内**任何**移动都加粗，太吵；② 搜索框仍然看不见，要求交付前确认真的会生效。

1. **悬浮范围**：§9.24 按"原生在列表范围内就反应"实现，实测判定过宽。改为只认**右侧条槽**（`SB_HOVER_GUTTER = 14px`）：`isPointerOver(rect, x, y, gutter)` 现在要求 `x ∈ [right-gutter, right]` 且 `y` 在列表内，列表中键移动不再触发加粗。
2. **搜索框（换成内联样式，绕开所有特异性战争）**：离线读 `ModelSelect.tsx` 确认 `showSearch = choices.length > 4`（用户模型数远超 4，**该行一定会渲染**），所以问题只可能是"画不出来"。两轮样式表都输给了宿主的 `.searchRow .search { background: transparent; border: 0 }` 与未知特异性的 `!important`，且宿主调色板里白色填充 + 9% 黑描边在近白毛玻璃菜单上本来就等于看不见。
   新增 `src/popover-search.js`：对弹层内每个 `[role="searchbox"]`，把 WinUI TextBox 外观以 **inline `!important`** 写到它和它的包装层（`element.style.setProperty(prop, value, 'important')`，优先级高于任何样式表规则，包括 `!important`），并用 `MutationObserver` 在菜单反复挂载时重贴；聚焦时补 accent 下划线，失焦还原；卸载时逐条清掉。
   配色改为**有对比**的令牌：亮色 `rgba(0,0,0,0.058)` 填充 + `rgba(0,0,0,0.200)` 描边；暗色 `rgba(255,255,255,0.058)` / `0.200`。

**验证**：全量 `node --test tests/` **86 通过 0 失败**。新增 `tests/popover-search.test.mjs` 4 条（包装层填充/描边/4px 圆角/32px、输入框仅文字度量、聚焦下划线、标记属性）与重写「hover only reacts in the bar's gutter」（含 `right-gutter-1` 必须为 false、列表中键、上下越界、NaN 等负例）。三处变异验证：悬浮改回整矩形、填充改回透明、去掉下划线 → **3 FAILED**。产物含 `decoratePopoverSearch` / `SB_HOVER_GUTTER` / `winui-search-fill`，0 探针残留。

**保证范围（如实）**：只要那行搜索框被渲染（已由宿主源码条件确认成立），内联 `!important` 必然覆盖宿主样式——这是 CSS 优先级体系里最高的一档，不再依赖选择器博弈。仍未由我这边重载宿主，需你按 Ctrl+R。

### 9.26 搜索框真凶：内联里的 `var()` 失效（2026-11-23，实机探针定案）

§9.25 之后搜索框仍然不可见。这次不再猜，装了一次性探针（用户刷新 + 打开模型菜单触发），拿到真实 DOM 与计算样式：

```
found: true, decorated: true          ← 内联样式确实写进去了
chain[1] = _wrap_14sgc_1 AIbcXa_search
  bg  = rgba(255, 255, 255, 0.06)     ← 不是我们写的 0.058
  bw  = 0.555556px                    ← 不是我们写的 1px，而是宿主 .wrap 的 0.5px
  inline = "background-color: var(--winui-search-fill) !important; border: 1px solid var(--winui-searc…"
chain[0] = _input_14sgc_25
  color = rgb(249, 250, 251)          ← 不是我们写的 --dsw-alias-label-primary
  inline 里的 height: 30px 生效了      ← 字面值全部生效
```

**结论**：`decorated` 为真、字面值（`height: 30px`）全部生效，但凡是用 `var()` 的声明**整体失效**——`var()` 取不到值时整条声明被丢弃（invalid at computed-value time），于是填充退回宿主的 6% 白、描边退回 0.5px、文字色退回宿主值。所以问题既不是"图层挡住"也不是"没命中"，而是**自定义属性在这个元素上取不到值**。同时探针顺带确认了一个此前未记录的宿主事实：模型列表那一层 `MenuSurface` 的 role 是 **`group`**（`role={pane === 'model' ? 'group' : 'menu'}`），不是 `menu`。

**修复**：
1. `src/popover-search.js` 改为**纯字面色**（新增纯函数 `searchPalette(dark)` / `isDarkTheme(body, prefersDark)`）：暗色 `rgba(255,255,255,.10)` 填充 / `.28` 描边 / `.90` 文字；亮色 `rgba(0,0,0,.06)` / `.22` / `.90`。聚焦强调色也取实际值（读 `--winui-accent-fill`，读不到就按主题给字面 fallback）。
2. 占位文字是内联样式够不到的部分（`::placeholder`），用**属性钩子** `[data-winui3-searchbox]::placeholder` 写两条字面色规则（亮/暗各一）。

**验证**：全量 `node --test tests/` **88 通过 0 失败**。新增守卫含一条「凡值不得含 `var(`」的字面性检查（正是这次的根因），以及亮色填充必须比表面更暗、暗色必须更亮、占位规则必须是字面色等断言。变异验证：亮色填充改回白色、占位色改回 `var()` → **2 FAILED**。探针已删除（`search-probe` 在产物中出现 0 次）。

### 9.27 占位文字改为真实元素 + 实机取证（2026-11-23）

用户批准操作电脑后做了实机排查（截图与像素测量，见 `docs/shots/live-*.png` / `desk-*.png`）：

- **确认菜单里那块空白就是搜索行**：按探针记录的几何（wrapper 294×41 CSS、菜单 302 宽）对齐像素后，搜索行区域只有一层极淡填充，**没有任何文字像素**（该区域最大亮度 <120，而下一行分组标题有大量 >150 的笔画）。
- 结论：填充其实已经画上了（§9.26 的字面色生效），真正缺失的是**占位文字**。宿主/我们的 `::placeholder` 规则在这块亚克力面板上都不可靠——这是伪元素，内联样式根本管不到，样式表里又与宿主的 caption 色互相覆盖。
- **修复**：`src/popover-search.js` 不再依赖 `::placeholder`，改为在包装层里插入一个**真实的 span 标签**（`data-winui3-searchhint`）显示占位文字，颜色用字面主题色、`pointer-events: none`、输入有内容即隐藏、失焦/聚焦与 `input` 事件同步；同时用样式表把宿主原生 placeholder 设为 `transparent` 避免双份文字。

**顺手记录的两个宿主事实**：① 模型列表那层 `MenuSurface` 的 `role` 是 `group`；② `Input` 原语的包装层是 `<span>`，`role="searchbox"` 在内层 `<input>` 上。

**验证**：全量 **90 通过 0 失败**；新增一条**行为测试**（用 `mini-dom` 搭出真实结构，断言装饰器真的写了填充、真的插入了占位标签、`dispose` 真的移除），并做了变异验证（把 `appendChild(hint)` 去掉 → 该测试 FAILED）。`mini-dom` 补了 `addEventListener/removeEventListener/dispatch/hasAttribute`，否则行为测试根本跑不起来（原先只测纯函数，正好漏掉"标签没被插入"这类缺陷）。

**没做到的（如实说明）**：无法自己触发界面重载——`Ctrl+R` / `F5` / `Alt+A` 均无效，`应用` 菜单在我的合成点击下会立即自行关闭（`编辑` 菜单能正常打开，说明点击本身没问题）；而强杀进程会连当前这条对话的宿主一起杀掉，所以没有那样做。**需要你在 `应用 → 重新加载界面` 点一次**，再打开模型菜单确认占位文字「搜索模型…」出现。

### 9.28 占位文字改由样式表绘制（2026-11-23，最终形态）

§9.27 的「脚本插入 span 标签」在实机上仍然看不到文字。复审后判定两个原因叠加：

1. **标签放在宿主的 React 托管容器里不可靠**：我们 `appendChild` 到 `.searchRow > span.wrap`，而该 span 的子节点由 React 管理，任何一次重渲染都可能把外部节点删掉。
2. 若脚本因任何原因没跑到（或跑到了另一个菜单实例），`::placeholder` 那条路本来就不可靠。

**定稿做法（全部在 `src/winui3.css`，不依赖脚本）**：

- 底色与描边：`[class*='_searchRow'] > *` 等选择器，**字面色**（亮 `rgba(0,0,0,.06)` / 描边 `.22`；暗 `rgba(255,255,255,.10)` / `.28`），`!important`，并给包装层加 `position: relative`。
- 占位文字：同一包装层上的 `::before`，`content: '搜索模型…'`，字面色（亮 `.55` 黑 / 暗 `.58` 白），`pointer-events: none`，`:not(:has([data-winui3-searchhint]))` 守卫避免将来重复。
- 输入框本体：透明、无描边、`30px` 高、`14px/20px`，文字色字面值按主题二选一。
- 原生 `::placeholder` 统一设为 `transparent`，杜绝双份文字。

脚本 `src/popover-search.js` 退化为「补强」：仍然用 inline 重要级写字面色（幂等，与样式表一致），**不再插入任何节点**，因此不会被 React 重渲染打掉。

**验证**：全量 **90 通过 0 失败**。`tests/surfaces.test.mjs` 断言：底色/描边必须是 `rgba()` 字面值、基础规则里不得出现 `var(`、暗色变体存在、`::before` 标签存在且亮暗各一色；`tests/popover-search.test.mjs` 断言装饰器确实写了字面填充、加了 `position: relative`、`dispose` 能清干净，并显式断言模块**不再**导出任何标签辅助（防止有人把标签逻辑加回脚本）。变异验证：把填充改回 `transparent` → 2 条 FAILED；把 `::before` 的 `content` 清空 → FAILED。

**这次为什么有底**：文字和底色都不再走「脚本注入节点」或「伪元素占位色」这两条已经连败三次的路径，而是宿主自己元素上的 `::before` + 字面色。这是 CSS 里最朴素、也无法被 React 重渲染影响的做法。

### 9.29 放弃改造宿主，整块换掉搜索栏（2026-11-23，用户要求「手动重写一套」）

§9.28 的 `::before` 标签在实机上仍然没出现。至此对宿主那个搜索框的**五次**改造全部失败（样式表规则 / 内联 var() / 内联字面色 / CSS 伪元素标签 / 注入子节点），不再在它身上加码，改为**整块替换**：

- **隐藏**：`hostInput.closest('[class*="_searchRow"]')` 拿到宿主那一行，行内 `display: none !important`，并打 `data-winui3-host-searchrow` 便于回滚。
- **自建**：在原来那一行的位置插入皮肤自己的搜索栏（`data-winui3-searchbar`）：`display:flex`、`32px` 高、`4px` 圆角、`0 10px` 内边距、放大镜字形、内部真实 `<input type="search">`（`data-winui3-searchinput`）。**所有声明都用行内 `!important` + 字面色**（暗 `rgba(255,255,255,.10)` / 描边 `.28`；亮 `rgba(0,0,0,.06)` / `.22`）——行内字面值是唯一被实测证明一定生效的通道（早期探针里 `height:30px` 永远生效）。
- **接线**：在皮肤输入框里打字时，用原生 `HTMLInputElement.prototype` 的 value setter 写回宿主 input 再派发冒泡 `input` 事件，宿主自己的过滤逻辑照常运行；Esc 清空；方向键/回车转发给宿主，键盘导航不断。
- **自愈**：搜索栏与 React 管理的兄弟节点相邻，重渲染可能把它挤掉，`MutationObserver` 每次回调先检查它是否还在文档里，不在就重新插回原位。
- 皮肤输入框**不声明** `role="searchbox"`，否则所有 `[role="searchbox"]` 查询（包括我们自己的扫描）会命中替身而不是原件。

**验证**：全量 **88 通过 0 失败**。新增的行为测试用 `mini-dom` 搭出与实机一致的结构，断言：宿主行被行内隐藏并打标记、皮肤栏被插在原位置、占位文字是真实 `placeholder`（不再是伪元素）、栏的填充是行内 `rgba()`、**在皮肤框里打字真的写回了宿主 input**、`dispose` 后栏移除且宿主行 `display` 恢复。变异验证：把写回改成空函数 → FAILED。

**顺带修好的测试基础设施**（不修就测不出这类缺陷）：`mini-dom` 补了 `matches` / `closest`（真语义，`[class*=]` 走属性表）、`insertBefore`、`dispatchEvent`、`addEventListener` / `removeEventListener`、`hasAttribute`，并修了 `setAttribute('class')` 不同步到属性表导致 `[class*=…]` 永不匹配的问题。

**没做到的**：仍无法自己触发界面重载（`Ctrl+R`/`F5` 无效、`应用` 菜单对合成点击会立即自关、强杀会连带杀掉本对话宿主），需你 `应用 → 重新加载界面` 一次。

### 9.30 整行 `display:none` 会让模型页一打开就关（2026-11-23）

用户反馈 §9.29 之后「点开模型页会直接关闭」。真因不是渲染，是**焦点**：

- 宿主在钻进模型面板时会主动聚焦它自己的搜索框（`ModelSelect.tsx` 里 `searchRef.current?.focus()`）；
- 我把那一行设成 `display: none`，**对不可见元素调用 `focus()` 是静默失败**；
- 于是焦点仍停在被点击的「模型」行上，紧接着这段焦点变化触发了菜单的失焦/外部关闭逻辑，菜单当场关闭。

**教训（已写进规则）**：改造宿主的焦点目标时，**不能把它变成不可聚焦**。

**修法**：宿主那行保留在 DOM 里、**仍然可聚焦**，只是移出布局——`position: absolute` + `1px × 1px` + `opacity: 0` + `pointer-events: none`。空出来的位置放皮肤自己的栏，但栏改成**镜像**而不是驱动器：

- 显示：空时显示真实占位文字「搜索模型…」，有内容时显示输入的文字（`input` 事件同步）；
- 点击栏 → `hostInput.focus()`，所以光标、输入法、Esc 清空、方向键导航全部仍归宿主原生处理；
- 不再需要 `HTMLInputElement.prototype` 的 value 写回，也就没有 React 受控值被外部改写的风险。

**验证**：全量 **89 通过 0 失败**。守卫直接盯住这次的回归：`hostRowStyles()` **不得**含 `display: none`，必须是 `position: absolute` + `opacity: 0`；行为测试断言宿主行被打标记且可聚焦、栏里显示占位文字、宿主输入后栏内文字同步、`dispose` 恢复。变异验证：把 `position: absolute` 改回 `display: none` → 2 条 FAILED；把镜像改成恒显示占位文字 → FAILED。

**仍未验证**：实机重载（同上，需你点一次）。

### 9.31 改用「固定覆盖层」画搜索栏；并修掉让测试集体失效的选择器 bug（2026-11-23）

§9.30 之后搜索栏仍然不可见。这次先怀疑工具链，结果真挖到一个**让一类测试全部形同虚设**的 bug：

- `tests/mini-dom.mjs` 的属性选择器只认 `op === '*'`，而解析器产出的是 `'*='`——于是 **`[class*=…]` 永远匹配任何元素**。所有依赖 `[class*=…]` 的测试断言实际上什么都没验；`closest('[class*="_searchRow"]')` 也永远返回自身，矩形读到 0×0，于是覆盖层认定「没有搜索框」直接隐藏。

**修法（两层）**：

1. **工具层**：`attr.op === '*'` 改成 `'*='`。
2. **实现层**：不再把栏塞进 React 管理的菜单里（那条路连是否被渲染都无从保证），改成**固定覆盖层**——与用户已确认可见的自绘滚动条药丸同一套技术：
   - 宿主那行只设 `opacity: 0` + `pointer-events: none`，**保留布局槽位、仍可聚焦**（因此不会再触发 §9.30 的「菜单自关」）；
   - 在 `<body>` 上挂一个 `position: fixed` 的层（`z-index: 1201`，在菜单之上），用 `getBoundingClientRect()` 把 Wini3 TextBox 精确盖在那一行的位置上，随滚动/缩放/DOM 变动重定位；
   - 栏内文字是**镜像**：空时显示「搜索模型…」，有内容显示输入值；点它把焦点交还宿主输入框，键盘/输入法/过滤全部原生。

**验证**：全量 **91 通过 0 失败**。新增/更新守卫：宿主行不得 `display:none` 且必须 `opacity:0`；覆盖层必须 `position: fixed` 且 `pointer-events:none`；`barBox()` 在矩形过窄/塌陷/不可测时返回 `null`，高度钳在 32–44px；行为测试断言层挂在 `body`、宽度等于宿主行、占位文字正确、宿主输入后栏内文字同步、`dispose` 移除层并恢复行。变异验证：把 `opacity:0` 改成 `1` → 2 条 FAILED；把层挂进菜单而不是 `body` → FAILED。

**这一轮真正的收获**：前几轮"测试全绿但实机无效"，相当一部分原因就是那个 `*=` 拼写——它让「元素有没有被插入/隐藏」这类断言永远为真。

### 9.32 覆盖层能显示，但一点击菜单就关（2026-11-23）

用户确认 §9.31 之后搜索栏**已经能显示**，但点一下就闪退——日志里没有任何渲染端异常，所以不是崩溃，是**菜单被关掉**。

**原因**：栏挂在 `<body>` 上，位于宿主菜单之外。宿主的关闭逻辑是 `document.addEventListener('mousedown', closeOutside)`，判断点击目标是否在 `menuRef` 内；我们的栏不在里面，于是**任何一次点击都被当成"点了外面"**，菜单当场关闭。

**修法**：在栏上吞掉指针事件——`mousedown` 与 `pointerdown` 都 `preventDefault()` + `stopPropagation()`（+ `stopImmediatePropagation()`），事件在冒泡到 `document` 之前被截断，宿主那个外部点击监听器收不到；随后手动 `bound.focus()` 把焦点交给宿主输入框，所以打字、输入法、过滤仍然走宿主原生逻辑。

**验证**：全量 **91 通过 0 失败**。行为测试用假事件驱动真实的 `mousedown` 监听器，断言 `stopPropagation` 真的被调用、默认焦点行为被阻止、焦点落到宿主输入框。变异验证：注释掉 `stopPropagation()` → 该测试 FAILED（第一次变异没抓住，因为测试把 `stopImmediatePropagation` 也算进了同一个计数器，已拆开分别计数——这正是"断言不针对具体行为"的典型漏法）。

### 9.33 搜索框对齐 WinUI 3 TextBox 规范（2026-11-23）

用户要求「对照原生 WinUI3 再改」。按 WinUI 3 `Common_themeresources_any.xaml` 的令牌逐项对齐：

| 项 | 之前 | 现在（WinUI 令牌） |
|---|---|---|
| 高度 / 圆角 | 32px / 4px | 32px / `ControlCornerRadius` 4px（不变，已对齐） |
| 底色 | 亮 6% 黑、暗 10% 白（自定） | `ControlFillColorDefault`：亮 `rgba(255,255,255,.70)`、暗 `rgba(255,255,255,.0605)` |
| 悬浮 | 无 | `ControlFillColorSecondary`：亮 `rgba(249,249,249,.50)`、暗 `rgba(255,255,255,.0824)` |
| 描边 | 亮 22% 黑、暗 28% 白（自定） | `ControlStrokeColorSecondary`：亮 `rgba(0,0,0,.1608)`、暗 `rgba(255,255,255,.0938)` |
| 聚焦 | 无 | WinUI 的**底部 accent 下划线**（`inset 0 -1px 0 0`），亮 `rgb(0,103,192)` / 暗 `rgb(76,194,255)` |
| 文字 | 92% 自定 | `TextFillColorPrimary`：亮 `rgba(0,0,0,.8956)`、暗 `#fff` |
| 占位文字 | 55%/58% 自定 | `TextFillColorSecondary`：亮 `rgba(0,0,0,.6180)`、暗 `rgba(255,255,255,.7725)` |
| 放大镜 | 14px | 16px（AutoSuggestBox 规格） |
| 清除按钮 | 无 | 有文字时出现的 20px `✕`，悬浮才有底（AutoSuggestBox 行为） |

**一处有意偏差**：亮色描边用 `ControlStrokeColorSecondary` 而不是近乎不可见的 `Default`（`#0F000000`），因为本皮肤的菜单是浅色亚克力面板，不是 WinUI 假设的不透明面；沿用 Default 会重演"看不见"的老问题。这一点已写进注释与规则。

**验证**：全量 **92 通过 0 失败**。守卫逐项断言两套主题的令牌字面值（底色、悬浮色、文字色、占位色、accent 下划线的 inner shadow 形式）、放大镜 16px、清除按钮只在有文字时出现。变异验证：把聚焦下划线短路 → FAILED；让 `showsClear()` 恒真 → 2 条 FAILED。上一轮的「吞事件 + 聚焦」守卫同时保留并通过。

### 9.34 补上插入光标与聚焦指示（2026-11-23）

用户指出：点进搜索框后**看不到选中指示、也看不到输入光标条**。原因很直白——前几版把焦点交给的是宿主那个被设为 `opacity: 0` 的输入框，**光标画在一个完全透明的元素里**，所以既没有光标也没有选区；而镜像文字是静态 `span`，天然不会闪烁。

**改法**：栏内换成**我们自己的真实 `<input>`**（`data-winui3-searchinput`）。

- 光标：`caret-color` 用 accent（亮 `rgb(0,103,192)` / 暗 `rgb(76,194,255)`），因此在任何底色上都可见；选区、双击选词、输入法候选窗全部恢复原生行为；
- 聚焦指示：WinUI 的底部 accent 下划线由**这个真实 input 的 focus/blur** 驱动，不再依赖宿主那个看不见的输入框；
- 打字仍写回宿主（原生 value setter + 冒泡 `input`），所以宿主的过滤逻辑照旧；
- 占位文字仍由栏内 label 承担（位置在 input 之下、`pointer-events: none`，有内容即隐藏），因为 `::placeholder` 无法用内联样式上色；
- 宿主自己改查询（例如它内部的清空）时，`input` 事件会把值同步回我们的 input。

**验证**：全量 **93 通过 0 失败**。新增守卫：真实 input 必须存在且带 `caret-color`；聚焦时 bar 的 `box-shadow` 必须出现 `inset 0 -1px 0 0`；在皮肤输入框里打字必须写回宿主、占位文字随之隐藏、清除按钮随之出现。变异验证：删掉 `caret-color` → 2 条 FAILED；把聚焦态从状态机里去掉 → FAILED。

### 9.35 换用真实输入框后菜单又被关掉——焦点必须留在菜单内（2026-11-23）

§9.34 换成真实 `<input>` 后用户反馈「点了会闪退」。日志无异常，仍是**菜单被关闭**，而不是崩溃。

**原因**：真实输入框让我们第一次真正拿到了焦点——但它是我们挂在 `<body>` 上的覆盖层里的元素。焦点一离开菜单子树，宿主判定「焦点已离开」并关闭菜单；而 §9.32 之所以没关，是因为当时我们只是把焦点交还给菜单里那个（不可见的）宿主输入框，焦点始终没出菜单。

**修法（两处）**：

1. **覆盖层改为挂进弹层内部**：仍然是 `position: fixed`（所以照样画在菜单之上），但 DOM 上属于菜单子树，聚焦它不再让菜单失去焦点。`place()` 每次发现挂载点变了就重新挂进当前弹层。
2. **重定向宿主的聚焦调用**：宿主钻进模型面板时会 `searchRef.current?.focus()` 它自己那个不可见输入框。现在把该元素的 `focus` 方法临时改写成「聚焦皮肤输入框」，于是宿主想要的焦点落到用户看得见的地方、光标也在那里；`dispose` 时按原引用还原。

**验证**：全量 **93 通过 0 失败**。重写的行为测试断言：层必须挂在弹层元素内（不是 `body`）且仍 `position: fixed`；调用宿主 `focus()` 会被重定向到皮肤输入框；打字写回宿主、占位与清除钮联动、聚焦下划线出现、`mousedown` 仍被吞、`dispose` 后宿主 `focus` 补丁被移除。变异验证：把挂载点改回 `body` → FAILED；去掉焦点重定向 → FAILED。

### 9.36 改名 WinUI 3 Refresh + 真 Mica 壳层补丁（2026-11-24）

**改名**（用户要求）：显示名 `WinUI 3 Refresh`，包名 `dsh-winui3-refresh`，描述「按 WinUI 3 与 Fluent 2 规范重绘DSH页面，可通过专用扩展实现 Mica 效果。」。同步改动：`package.json`（name/description）、`locale/zh|en.json`（meta.title/description）、`cordis.patch.yml`（bundle entry `name`）、客户端模块 id 与宿主路由（`/dsh-winui3-refresh/system`）、`build.mjs` banner、profile 的 `dependencies` 与 patch 列表、`node_modules` 链接（junction 改名）。全量 **93 通过**，产物 `client.js` 内模块 id 已是新名。

**真 Mica 补丁**：新增 `optional/patch-live-asar.mjs` —— 直接在 `app.asar` 内替换 `lib/main.js` 与 `lib/system-proxy-*.js`，其余条目按原字节搬运、`unpacked` 标记原样保留（`asar extract` + `pack` 的整包往返需要精确复现 `--unpack-dir`，否则原生模块失效）。流程：备份 → 抽取两个文件 → `apply-mica-patch.mjs`（fail-closed，三处替换各恰好一次）→ 重建为 `app.asar.new`。

**验证**：新归档条目数与原件一致（33646 = 33646）；从新归档抽出的 `main.js` 含 `setBackgroundMaterial`（补丁标记）；`windowsMaterial` 已置为 `"mica"`。
**未完成（需要用户操作）**：Windows 在 DSH 运行期间锁定 `app.asar`，替换失败（`Move-Item` 报文件已存在）；强杀进程会连带杀掉本对话的宿主，所以留了 `optional/install-mica-patch.cmd`：退出 DSH → 双击该脚本（自动备份并换上 `.new`）→ 启动 DSH → 在皮肤设置打开「真 Mica 基底」。撤销用 `install-mica-patch.cmd revert`。

### 9.37 修复可选 Mica 候选的部分补丁与归档校验（2026-11-24）

**根因**：旧 `apply-mica-patch.mjs` 的 `patch()` 每次从磁盘重读源文，第二次替换验证的是未修改原文；第一次 `windowMaterial` 修改留在内存但随后被重读覆盖。因此旧 `app.asar.new` 只有 2/4 个 marker：`main.js` 有 DWM setter、缺 win32 选择；`system-proxy` 有选项扩展、缺移除 force-off。旧包两个替换条目的 `integrity` 也仍是原内容哈希。`patch-live-asar.mjs` 另缺少完整 marker 门禁、替换条目 integrity 重算、短读写保护、源 header 快照和失败候选清理，且 payload 顺序假设与 header 遍历顺序一致。

**修复**：

- `optional/apply-mica-patch.mjs`：所有替换在内存中连续进行，支持 tab/space 两种布局，全部成功后才写 `.bak` 与目标；system-proxy 必须恰好一个；revert 先检查所有备份。
- `optional/mica-patch-core.mjs`：共享 4 个 marker 的完整校验、计数与替换条目 SHA256/4 MiB block integrity 重算。
- `optional/patch-live-asar.mjs`：只生成候选、不提供覆盖原包分支；按原物理 offset 升序处理 packed 条目；header 两遍定宽 offset；1 MiB 流式复制与逐字节比较；保留 unpacked/link 元数据；写后重开候选校验 marker、size、integrity 与全部未补丁 packed 字节；任何失败删除候选，原 `app.asar` 全程只读。
- `tests/mica-patch.test.mjs`：8 条真实脚本/fixture 回归，覆盖历史部分补丁、tab/space、重复 marker、fail-closed、物理 payload 顺序错位、integrity、unpacked 和原包不变。

**实测**：

- 旧 `app.asar.new`：274,069,575 B；main marker 1/2、proxy marker 1/2，判定不完整并作废。
- 新候选由原 `app.asar` 在唯一临时目录 `optional/_mica-repair/real/fresh` 重新 extract→apply→repack：274,095,879 B；mtime UTC 2026-11-24T10:08:31.3173117Z；SHA256 `3461E96BE4BE22843B7748FDDC19F4799843FB69B6AFAD98727354D30E4031A6`。
- 原 `app.asar`：273,991,626 B；SHA256 `3BCCF05A97AEB6BED3C3CC7EBE958533C0E6E4AFA6C902D274776B572411AEFA`，重跑前后未变。
- 新候选四组 marker 各 1：main win32 选择、main DWM setter、proxy 去 force-off、proxy 选项扩展；三处协同补丁全部存在。
- 28,922 个 file entries 全保留，2,635 个 `unpacked=true` 全保留；未补丁 packed 26,285 条 / 266,081,153 B 逐字节一致；header magic/pickle payload/JSON 长度可解析。
- 两目标 `size` 与 `integrity.hash/blocks` 均按新字节重算并通过候选内校验。
- `node --check optional/apply-mica-patch.mjs`、`node --check optional/patch-live-asar.mjs`、`node --check optional/mica-patch-core.mjs`、`node --check tests/mica-patch.test.mjs`：全部通过。
- `node --test tests/mica-patch.test.mjs`：8 通过 0 失败；`node --test tests/`：101 通过 0 失败。
- 变异验证：历史“只有 main win32 分支 / proxy 未补”的候选被拒绝且不生成 `.new`；重复 marker 被拒绝；损坏的 payload 顺序fixture 在旧实现下自校验失败，按 offset 排序后通过。

**未验证**：未安装到运行中的 DSH，未启停/杀死 DSH，未操作 GUI 或云端；外部 `app.asar.unpacked` 实体未逐个校验（脚本按设计不碰该目录）；真 Mica 实机壁纸采样观感需用户退出 DSH 后自行安装并重启取证。

### 9.38 设置项缺失：不存在的 Client 模块依赖（2026-11-24）

**现象**：Host 的 `include:winui3` 一直 `enabled:true / fiberPhase:active`，系统状态路由也返回 200，但设置导航没有 `WinUI 3 Refresh`，皮肤样式与设置组件均未注册。

**取证**：临时 Host 诊断直接读取 `ctx.clientModules.graph()`，确认 graph 和 application batch 都含 `dsh-winui3-refresh`；但其 `inject` 含 `@deepseek-ai/dsh-client-ui-slots`，而当前安装版本 graph 中没有这个模块。浏览器启动因此跳过整个可选客户端入口。此前仅凭被截断的 renderer `sourceId` 判断“模块未下发”是不准确的。

**修复**：从 `package.json` 的 `dsh.client.inject` 删除不存在的 `@deepseek-ai/dsh-client-ui-slots`，保留 `client-body.js` 对 `slots` 服务的可选 `ctx.get`。恢复 bundle 的正常裸包名 `dsh-winui3-refresh`，不做绝对 path/file URL override。

**回归守卫**：新增 `tests/manifest.test.mjs`，直接读当前安装的 asar header，校验每个 `dsh.client.inject` 都对应真实 Client 包；把历史错误依赖加回时必须失败。另断言生成物 loader id 与包名一致。

**验证**：`node --test tests/manifest.test.mjs` 3/3；`node --test tests/` 104/104；`node build.mjs` 与 `node --check client.js/index.js` 通过。Mica 候选仍为 §9.37 的完整包，未安装。

**安装脚本**：`optional/install-mica-patch.cmd` 统一所有退出路径到 `:done`，增加进度提示与 `pause`，避免 running guard 拒绝后窗口立即关闭造成“无输出”。ASCII/CRLF/无 BOM；running guard 实测输出拒绝原因并暂停，原 `app.asar` 与候选时间戳未变。

**待验证**：诊断期间曾临时加入绝对 file URL override，当前 Host registry 残留该旧 source 的重复记录；需用户再完整重启一次，待新 graph 无重复 source 后，用 live `Slots.listSubTree` 与实际设置导航确认 `dsh-winui3-refresh / order:96` 注册。

### 9.39 安装器退出检测与原子安装（2026-11-24）

**现象**：用户从菜单退出后，安装器仍报 DSH 运行。实机核对发现当前主进程 84184 与 Host 61920 确实仍在运行；同时存在 11-22 启动遗留的 crashpad 67400。旧脚本用 `tasklist /fi "imagename eq DSH NEXT.exe"`，会把所有 Electron 子进程和旧 crashpad 都算作运行。

**修复**：

- `optional/check-dsh-closed.ps1`：按 `ExecutablePath` 精确匹配当前安装；只认可无参主进程，或 `--expose-internals` + `lib\host.js` + 当前 `app.asar` 的 Host；忽略 `--type=*` 与 `dsh-subprocess-local\lib\runner.js`；未知形态/读取失败 fail closed（`[Console]::Error.WriteLine` + exit 2）。
- `optional/install-mica-patch.ps1`：负责候选固定 SHA256、备份哈希、独占 `FileShare.None` 探测；用 `[IO.File]::Replace(staged,dest,临时backup)` 做原子替换（不用会先删目标文件的 `Move-Item -Force`）；安装/撤销后哈希复核；按备份文件名中的 `yyyyMMdd-HHmmss` 选择最新备份，避免 `Copy-Item` 继承旧归档 mtime；兼容 Windows PowerShell 5.1 与 PowerShell Core；`-NoPause/-NoStart` 供自动化测试。
- `optional/install-mica-patch.cmd`：仅保留 ASCII/CRLF 包装，调用 `.ps1` 并原样传递退出码；三个文件必须一起保留。
- `optional/mica-patch-core.mjs`：补回 `updateIntegrity` 导出，按替换字节重算 SHA256/4MiB block hashes。

**验证**：`tests/installer.test.mjs` 11/11，覆盖 8 个进程 fixture、真正 `FileShare.None` 锁、候选哈希不符、检查脚本缺失/存在但 exit 2、临时文件 install→revert、原子 Replace 失败保留目标与 staged、备份文件名优先于 mtime、CMD 编码/换行/退出码；全量 `node --test tests/` **115/115**。真实运行态检测从 8 个 `DSH NEXT.exe` 中只列出 84184/61920，crashpad 67400 与当前 tool-runner 均排除。实机安装候选 SHA256 仍为 `3461E96B…`，原 `app.asar` 时间戳/大小未变。独立复核确认 PS5.1/Core 原子替换成功与锁失败语义符合预期。

**未验证**：未在真实 DSH 完全退出后执行安装；fixture 安装/撤销仅使用隔离临时目录与真实哈希/锁/替换逻辑。用户完全退出后再双击 `.cmd`，若仍拒绝，应以脚本列出的主进程/Host PID 为准，不再用 crashpad 残留判断。

### 9.40 Mica 安装后仍无效果的实机定位（2026-11-24）

**实机状态**：用户已运行一键安装器并完整重启。`E:\DSH Next\resources\app.asar` 已变为 274,095,879 B，SHA256 `3461E96B…E4031A6`，与完整候选一致；新备份 `app.asar.bak-mica-20261124-215652` 为原包 273,991,626 B。`desktop-preferences.json` 的 `windowsMaterial` 为 `mica`。已安装归档内 main.js 的 win32 material 返回与 DWM setter、system-proxy 的去 force-off 与选项扩展 marker 均存在。

**浏览器实机取证**（临时诊断，抓完已删除）：Host graph 含 `dsh-winui3-refresh`，四个 inject 依赖均存在；真实 Cordis `apply` 成功，`data-winui3-typeface` 已设置，皮肤 style 已注入；延迟 1.5 秒后的 `settings.section` entries 含 `{id:'dsh-winui3-refresh', hasComponent:true}`，与 account/general/models/plugins 等内置分区并列。重载瞬间 entries 为空是设置壳尚未挂载，延迟快照即恢复。

**用户未看到壁纸的直接原因**：实时诊断中 `localStorage['dsh-winui3/real-mica']` 为 `null`，`html[data-winui3-mica]` 不存在。真 Mica 是刻意默认关闭的可选项；只有设置页勾选「真 Mica 基底（需壳层补丁）」后，CSS 才把 body/会话根改为透明，让已安装的 DWM Mica 显示出来。插件本体与 Acrylic 皮肤不依赖该开关。

**清理与验证**：删除 Host/Client 临时诊断路由、`.postinstall-*` 文件与 `_audit-modules`，重新 `node build.mjs`；`node --check client.js/index.js` 通过；全量 `node --test tests/` **115/115**。候选包与原安装归档哈希未变。

### 9.41 真 Mica 透明列链与发送区底部白带复发（2026-11-25）

**现象**：用户勾选真 Mica 后仍看不到壁纸，且会话底部再次出现颜色截断。修复前截图中，消息区为 `#f3f3f3`，发送区上沿骤变为 `#ffffff`，底部又有 `#fdfdfd`/纯白条。

**根因**：

- 真 Mica 只清了 `html/body` 与 `--winui-mica-surface`，宿主 `AppFrame._centerCol` 等列壳层仍可画实色，`header` 也仍画 50% tint，壁纸被局部不透明层盖住。
- `composerSeat` 虽已清自身 `will-change`，其内部合成提示/伪元素仍可能把 Chromium 层 backing 清成 `#ffffff`，重新产生发送区上沿硬切。

**修复**：

- `src/winui3.css`：`composerSeat` 同时清 `background-color`、`background-image`、`backdrop-filter`、`transform`；所有后代 `will-change:auto`；seat 伪元素 `content:none`。
- `html[data-winui3-mica]` 显式透明 `frame/centerCol/bottomRow/conversationRoot/scrollBody/viewArea/composerSeat` 等整条列链，并清背景渐变；header 透明但保留 blur；composer card 本体透明，`::before` 只留 blur、不加 tint。
- 新增回归：`tests/surfaces.test.mjs` 守护发送区合成提示与伪 fill；`tests/mica.test.mjs` 守护真 Mica 列链与 header 透明。

**实机证据**：DWM 查询当前 HWND `DWMWA_SYSTEMBACKDROP_TYPE=2`，系统 `EnableTransparency=1`；LevelDB 中 Mica opt-in 值为 `1`。手动重载后计算样式：`micaAttr=''`，html/body/frame/centerCol/scrollBody/seat/card 全部 `rgba(0,0,0,0)`、`backgroundImage:none`，seat/card `willChange:auto`；header 保留 `blur(30px) saturate(1.25)`。

**控制变量截图与像素**：修复前 `docs/shots/mica-regression-20261125.png`；修复后 `docs/shots/mica-seam-fixed-20261125.png`。压缩对比：`mica-seam-before-crop-s.jpg` / `mica-seam-after-crop-s.jpg`。发送区上沿修复前主色 `#f3f3f3 → #ffffff`，修复后为连续壁纸色 `(241,243,249)`，硬切消失。

**清理与测试**：临时 `visual-diagnostic` 路由、`__reportSurfaces` 与报告文件已删除；`node build.mjs` 重建，`node --check client.js/index.js` 通过；全量 `node --test tests/` **117/117**。Mica 候选/原安装归档未改。

### 9.42 真 Mica 控件 Acrylic 材质被透明规则误清（2026-11-25）

**现象**：用户反馈“毛玻璃效果有缺失”。发送框与表头在真 Mica 下呈平淡白/灰面，只有模糊、没有 Acrylic 材质底色。

**根因**：§9.41 为修底部白带，把 `html[data-winui3-mica]` 下 header 与 composer `::before` 的 `background` 也清成 `transparent`，只保留 `backdrop-filter`。这混淆了两个职责：**窗口/列壳层应透明以显示 DWM Mica；Fluent 控件自身应保留 tint + blur**。侧栏与菜单的 Acrylic 没有缺失。

**修复**：

- 保留 frame/centerCol/conversationRoot/scrollBody/composerSeat 全链透明，继续抑制 Chromium `#ffffff` backing。
- 真 Mica 下恢复 header 的 menu `color-mix` tint + `--winui-blur-menu`。
- 真 Mica 下恢复 composer `card::before` 的 dialog `color-mix` tint + `--winui-blur-dialog`；card 本体仍透明且不是 backdrop root。
- `tests/mica.test.mjs` 改为同时断言列链透明与 header/composer tint+blur；`tests/surfaces.test.mjs` 增加 composer frost 必须有 tint 的守卫。
- `tests/manifest.test.mjs` 新增生成 CSS 与源文件逐字一致、Host/Client 无临时诊断守卫。

**证据**：修复前 `docs/shots/acrylic-missing-before-20261125.png`，修复后稳定帧 `acrylic-restored-stable-20261125.png`；压缩对比 `acrylic-composer-before-crop-s.jpg` / `acrylic-composer-after-crop-s.jpg` 与 header 两张 crop。发送框恢复 Fluent 浅色材质，表头颜色分布更丰富；没有重新引入 §9.41 的底部整列 `#ffffff` 带。LevelDB 中 Mica opt-in 仍为 `1`，本次未改用户设置。

**验证**：`node --test tests/` **119/119**；`node build.mjs` 后内嵌 CSS 与 `src/winui3.css` 完全一致（67,389 字符）；语法检查通过。变异验证：source CSS 改而未重建 → FAILED；生成物加 `__diag` → FAILED；恢复后通过。临时 `acrylic-diagnostic` 路由、`__acrylicReport` 与报告文件已清理。

**未验证**：最后一次伪元素探针未捕获有效报告，因此不把伪元素 `getComputedStyle` 当作已取得证据；本轮实机证据是稳定截图、像素统计、源码/产物一致性与回归测试。深色模式未重新截图。

### 9.43 透明 Electron 根丢失纯文字 backdrop tile（2026-11-26）

**现象**：用户明确反馈“高斯模糊只在背景里有组件时生效，只有文字时不生效”。普通 Chromium 对照中，静态文字、`transform`、`will-change`、`opacity: .999` 都能被 `backdrop-filter` 正确模糊；DSH 的真 Mica 路径却让纯文字保持清晰。由此排除“Chromium 天生不采样文字”和普通正文行被虚拟化的假设。

**控制变量**：在真实 GPU Chromium 中用同一页面、同一 scrollTop=135、同一段黑字与同一壁纸背景，仅改根背景：

- `transparent`：文字清晰，只有 painted component 进入 blur。
- 纯 `rgba(255,255,255,.001)`：仍清晰。
- 合法小数 `rgba(255,255,255,.0039215686)`（1/255）：仍清晰。
- 纯 `rgba(255,255,255,.01)`：文字正确进入 blur，壁纸仍可见。
- 1%/2%/5%/10% 渐变 tint：均能模糊文字，确认不是壁纸或滚动位置差异。

**根因与修复**：透明浏览器/Electron 窗口根在 Chromium 152 的 backdrop readback 中会丢掉 text-only tile，对应 Chromium issue [380416865](https://issues.chromium.org/issues/380416865) 的非透明 backdrop root 行为。`src/winui3.css` 仅在 `html[data-winui3-mica]` 下把 html/body 根改为 `rgba(255,255,255,.01)`；frame/centerCol/conversationRoot/scrollBody/composerSeat 全链仍完全透明，header/composer 的 tint+blur 与底部防白带规则均不变。代价是极亮/纯白壁纸区域可能有约 1% 的轻微提亮。

**实机证据**：修复后 `docs/shots/text-blur-tint-after-20261126.png`；同主题表头裁图 `text-blur-real-before-header-s.jpg` / `text-blur-real-after-header-s.jpg`。表头覆盖区文字已明显变糊；底部没有重新出现整列 `#ffffff` 硬切。修复前另一张 `text-blur-current-20261125.png` 是深色主题，未用于跨主题像素断言。

**测试与清理**：`tests/mica.test.mjs` 新增根 1% tint 精确守卫；`tests/manifest.test.mjs` 扩展诊断残留扫描。`node build.mjs` 重建（CSS 67,861 字符），语法检查通过，全量 `node --test tests/` **120/120**。独立子代理复核无 P0/P1，并确认默认 Mica off 不匹配这些规则。所有网络/Host 探针、本地报告文件、临时 Edge 进程与 profile 已清理；未改 Mica 候选/原安装归档，未改用户 opt-in。

**未验证**：深色模式文字 blur 未重新截图；没有把未成功捕获的 DOM/伪元素报告当作证据。

### 9.44 改为壁纸渲染 Mica + 统一高斯模糊（2026-11-26）

**用户要求**：所有半透明部分统一高斯模糊，或在渲染层直接下刀。此前透明 Electron 根的 1% tint 仍未解决实机文字采样问题，因此停止继续调根透明度。

**决策与实现**：

- Host 端 `index.js` 新增 `readWallpaperDataUrl()`：优先读 `TranscodedWallpaper`（处理后的桌面壁纸），回退注册表 `Wallpaper` 路径；返回 base64 data URL 加入 `readSystem()` 响应。**每次页面加载重新读取**，更换壁纸后刷新即生效、无需重建。
- `src/mica.js` 仅在用户开启 Mica 时插入 style，把壁纸画到**不透明 `html` 根**（带 6% 中性色调让画面有 Mica 质感），`body` 与 frame/centerCol/conversation/scroll/composer 列壳层保持透明。
- `build.mjs` 不再嵌入壁纸；`src/wallpaper.json` 已删除。
- 所有半透明材质统一使用 `--winui-acrylic-blur: blur(30px) saturate(125%)`。smoke mask 从特殊 2px 改为共享材质；窄屏不再降到 16px，只保留 `translateZ(0)` 合成提示。
- 设置页改名「壁纸渲染 Mica（无需壳层补丁）」。默认关闭；关闭/停用会删除壁纸 style 与根属性。旧 `optional/` 壳层补丁保留为独立原生 DWM 方案，不是运行依赖。
- `tests/mica.test.mjs` 守护不透明 html、透明 body、壁纸插入/清理；`tests/manifest.test.mjs` 增加生成壁纸与快照逐字一致；`tests/surfaces.test.mjs` 改为守护统一 blur，禁止窄屏/烟雾遮罩另起半径。

**真实 Chromium 控制变量**：同一壁纸、同一段纯文字、同一 scrollTop=135，仅切换统一 blur。开：文字与组件一起进入 30px 高斯模糊；关：相同文字清晰。对照图 `docs/shots/wallpaper-blur-control-s.jpg`。普通 DOM 克隆镜像与 SVG foreignObject 试验未采用，相关临时文件/进程已删除。

**实机证据**：`docs/shots/wallpaper-mica-after-20261126.png` 首次只显示纯色，原因是 body 不透明底色盖住壁纸；把壁纸改到 html 根并透明 body 后，`wallpaper-mica-root-fixed-20261126.png` 显示真实壁纸、表头文字模糊，发送区底部没有重新出现整列白带。压缩图 `wallpaper-mica-before-s.jpg` / `wallpaper-mica-after-s.jpg`。

**验证**：`node --test tests/` **122/122**；`node build.mjs` 后 CSS 与壁纸常量分别和源文件逐字一致；`node --check client.js/index.js/build.mjs` 通过。独立子代理复核无 P0，P1 设置 checkbox 可见性由现有 20×20 native checkbox 规则覆盖，开关事件直连 `onMica`。

**已知限制**：Mica 色调跟随系统强调色（改强调色后需重载生效）；该方案是页面渲染 Mica，不是实时 DWM 像素采样。深色模式未重新截图；设置页开关未做自动化点击测试。

### 9.46 取色源定档为系统强调色（2026-11-27，用户拍板）

**用户决定**：Mica 取色跟 Windows 系统色，不跟壁纸（规范原文虽写 desktop background color，但用户作为产品方定档系统色；已记录偏差）。

**实现**：Host 删除整条壁纸读取链路（`readWallpaperDataUrl`、`wallpaper` 字段、`readFile`/`join` 导入）；Client 用 `system.accent.accent`（与控件同一强调色阶）经 `mixTint` 按 亮 4% / 暗 8% 混入基色（用户要求再淡一档：亮色贴近默认白、暗色贴近默认灰），均匀纯色画在 `html::before`。`extractWallpaperSample` 与壁纸 canvas 采样一并删除。

**取色源对照实验**（控制变量：只改系统强调色，壁纸不动）：蓝色强调色时 Mica 基底蓝偏 **+16.6**；改橙/红强调色后翻为暖偏 **+9.9**（均值 `(232,219,222)`）。壁纸全程未变而底色色相翻转，证明取色源是系统色。图：`docs/shots/accent-mica-blue-20261127.png` / `accent-mica-orange-20261127.png`（压缩版 `accent-mica-orange-s.jpg`）。

**测试**：`tests/mica.test.mjs` 的 mixTint 数学与 applyMicaBase 断言更新为新比例（`#e5e8ed` / `#30343e`）；`tests/manifest.test.mjs` 新增守卫：Host 源码不得再出现 `wallpaper` / `TranscodedWallpaper`。全量 **123/123**。

**2026-11-27 下午追加：严格对齐 Windows 设置暗色**。用户附设置暗色两态截图要求复刻：暗色基底由 `#2c2c2c` 改为 `SolidBackgroundFillColorBase` 暗值 `#202020`，暗色 tint 比例由 8% 降到与亮色同级 4%。暗色实机控制变量（同窗口仅切焦点）：激活态空背景块 `(31,36,39)`（= `#202020` + 4% 蓝强调，蓝偏 +8），失焦态 `(32,32,32)`（纯 `#202020`，蓝偏 0）。对照图 `docs/shots/dark-mica-states-s.jpg`，原图 `dark-mica-focused-20261127.png` / `dark-mica-inactive-20261127.png`。注意：失焦取证必须在页面加载完成后截（重载瞬间会截到宿主自身 `#313131` 底，曾产生一次无效对照）。

### 9.47 逐像素对齐 Windows 设置（2026-11-27 晚）

**方法**：同会话内双窗口双焦点对照。Pass A 聚焦 DSH（DSH 激活 + 设置失焦），Pass B 聚焦设置（设置激活 + DSH 失焦），四张截图同块采样。设置窗口暗色四块实测 `(32.1,37.0,57.3)/(27.6,33.1,43.6)/(45.4,50.1,64.6)/(26.9,32.7,42.9)`——**块间差异证明 Mica 色随窗口后方壁纸区域变化**，故"两个不同位置窗口逐像素全等"在物理上不成立；可对齐的是**取色公式与数值区间**。

**发现与定档**：
- 设置暗色基底的 R 低于 `#202020`、B 高出 16–25 → 其 tint 源是**暗饱和蓝**；用强调色 `accent` 阶（G 偏高）拟合 G 通道超差 8–12。
- 改用强调色阶的 **dark2 阶**（WinUI 自身用于暗背景的暗阶）按 11% 混入 `#202020`：预测 `(28,35,45)`，实机空背景块实测 `(28.0,35.0,45.0)`，对设置两块基底 `(27.6,33.1,43.6)/(26.9,32.7,42.9)` 的 **max Δ = 2.3**（测量噪声级）。
- 亮色保持 accent 阶 4%（此前已按用户认可的"贴近默认白"定档，蓝偏 8.2 与设置亮色激活同量级）。
- 壁纸取色路线（§9.46 的 DWM 同源尝试）在运行中 Host 不重启就拿不到 `wallpaper` 字段，且用户已定档系统色，故最终不采用；Host 保持精简（不读壁纸文件）。

**证据**：`docs/shots/dark2-parity-active.png`（压缩 `dark2-parity-active-s.jpg`）+ 设置四块参考值（本节省录）；`tests/mica.test.mjs` 新增标定锚点 `mixTint('#202020','#003e92',0.11) === '#1c232d'` 与 ladder 完整性守卫；全量 **123/123**。

**未验证**：亮色未与设置亮色做同会话双窗口对照（沿用此前用户目视认可）；非蓝色强调色下的暗色观感未实机看。

### 9.48 三个回归修复：Mica 消失 + 设置页蓝条浮顶 + 跨工作区蓝条不跟（2026-11-28）

**用户报告**：①Mica 效果消失；②切设置页面小蓝条不消失还显示在顶层；③给不在对应工作区顶层的会话发消息时蓝条不跟着移动到工作区顶部。

**根因与修复**：

1. **Mica 消失**：DSH 重启后 Host 的 accent route 注册滞后于页面加载，`system.accent` fetch 失败 → `runtimeMicaSample` 恒 null → tint 不插入。修复：`applyMicaBase` 内置 stock-blue fallback ladder（`accent:#0078d4` + `dark2:#003e92`），ladder 为 null 或缺 rung 时自动补齐，与 Host 自身 accent fallback 同策略。
2. **设置页蓝条浮顶层**：workspace 蓝条 z-index `2147483000` 在设置 modal 之上。修复：CSS `body:has([data-shortcut-modal="settings"]) .winui3-indicator[data-winui3-list="workspace"] { display: none; }`，侧栏树未挂载时也隐藏。
3. **跨工作区蓝条不跟**：`place()` 中在飞动画 + 行未变时直接 return，即使行被宿主重排到新位置（group 重排）也不更新。修复：行位置变化 > 2px 时 cancel 旧动画并跳到新位置；守卫条件改为 `Math.abs(box.top - existing.top) <= 2`。

**实机验证**：重载 + 聚焦后 Mica 恢复：暗色基底 `(28,35,45)`（蓝偏 17），与 §9.47 定档一致。截图 `docs/shots/all-fix-verify-20261128.png`（压缩 `all-fix-verify-s.jpg`）。

**测试**：新增 `tests/mica.test.mjs` fallback 断言 + `tests/surfaces.test.mjs` 两条（设置 modal 隐藏 + >2px 重排跟随）。全量 **125/125**。

**未验证**：设置页蓝条隐藏的截图（需用户在设置页面中验证）；跨工作区发消息的动画截图（需用户复现操作）。

### 9.56 强调色不实时同步主题色——第一轮修复（2026-11-30）

**用户反馈**：“小蓝条和各种控件的颜色不会实时同步主题色来变化”。

**第一轮诊断**：
1. 强调色只在插件激活时读一次。`client-body.js` 的 accent effect 里是 `void load()` 拉一次 `/dsh-winui3-refresh/system` 就完了——Windows 里改强调色之后，小蓝条（`--winui-nav-indicator`）、开关 on 轨、滑块、focus 下划线全部停在旧色，直到重载。
2. 弹层搜索框把强调色写死了库存蓝（`searchPalette` 里 `rgb(0,103,192)` / `rgb(76,194,255)` 字面量），连重载都不跟随真实强调色。

**第一轮修复**：
- 新 `src/accent.js`：`startAccentWatch({read, apply, every, timer, windowLike})`——启动读一次，然后 5s 轮询 + 窗口 focus 重读；答案 painting 上没变（`sameSystem` 只比 accent 阶梯 + transparency/appsLight 两开关）就跳过、不碰 style tag；读失败保上一次。
- `searchPalette` 的 `accent` 改为 `var(--winui-accent-fill, <库存蓝>)`。
- `client-body.js` 里 channelsOf/withAlpha/accentCss 与 accent.js 各有一份（loader 拼接同一作用域），build 时只留一份，并由测试锁住两份字节一致。

**第一轮测试**：`tests/accent.test.mjs` +9，全量 **142/142**；变异三项（sameSystem 恒真 / 去掉 interval 重读 / 写死蓝）全部如期失败。

**第一轮遗漏**：这套测试证明“Client 会轮询”，却没有证明“Host 路由真的存在”。用户随后指出窗口颜色仍没变，复查发现路由一直是 404，详见 §9.57。另：第一轮临时诊断脚本误把注册表字节按 BGR 交换，曾误记本机强调色为暖棕；Host 的正式解码器按 RGBA 字节读取是正确的，本机当前阶梯为 `#cae6ef / #a8c5da / #6d8cb4 / #5676a6 / #435c8b / #2b3c6a / #0f1743`。

### 9.75 Mica 补丁的签名校验（minisign）（2026-12-14）

**用户提出**：补丁是可执行代码，是否应在安装流程里校验 release 给出的带签名 SHA256，以确认来自原始发布者。

**判断**：值得做，但前提是公钥指纹从仓库之外核对；否则攻击者可以同时替换公钥与签名。已有的固定哈希仍保留，它挡住的是“磁盘上的候选包被换掉”这类最常见风险。

**实现**：`install-mica-patch.ps1` 新增 `-ChecksumFile`、`-SignatureFile`、`-PublicKeyFile`、`-MinisignPath`。三者同时给出时：本机有 minisign 就 `minisign -Vm` 验签并使用校验文件里的哈希（验签失败、或哈希与固定值不一致则中止）；没有 minisign 只提示一句，按固定哈希继续（用户要求“有就签，没有就算了”，2026-12-14）。不给签名参数时行为不变。

**测试（+4，共 170）**：`tests/installer.test.mjs` 用桩 minisign（`minisign.cmd` 返回 0/1）覆盖：验签失败不装、验签通过正常安装、工具缺失时跳过验签并安装、签名哈希与固定值不一致拒绝安装。真实 Ed25519 验签由 minisign 自己完成。

**未验证**：本机没有安装 minisign，未做真实密钥对端到端；release 也还没有签名产物。

### 9.74 设置导航图标：注册 settings.section.icon（2026-12-14）

**用户反馈**：要改的是设置页导航里这一项的图标（黑白风），不是插件图标。

**核对**：设置导航的图标来自 settings.section.icon 插槽（SettingsRoot.tsx 里 enderSlot('settings.section.icon', { size: 16, active }, { only: row.id, fallback: navIcon(row.id) })），注册 id 必须等于分区 id；没有注册时宿主用自己的默认字形。我们此前只注册了 settings.section。

**修复**：新增内联单色字形 SettingsNavIcon（16×16：窗体描边 + 标题线 + 选择条 + 内容面，全部 currentColor），注册到 settings.section.icon，id 为 dsh-winui3-refresh。插件图标 icon.svg 恢复为用户选定的彩色 09。

**测试（+1，共 166）**：	ests/manifest.test.mjs「the settings navigation glyph is registered for this section」断言生成物里有该注册、字形组件与 currentColor。另用明暗两种底色渲染 16px 与 4× 预览确认可辨认。

**未验证**：没有在真窗口的设置导航里确认（需用户 Ctrl+R 后查看）。
### 9.73 菜单材质改由宿主绘制 + 会话区 Mica 加载后消失（2026-12-13）

**背景**：用户发现当前 DSH 版本自带原生毛玻璃，指出毛玻璃不必再由皮肤实现。

**核对**：宿主的 `MenuSurface.module.css` 里 `.material` 自己画 `--dsw-menu-surface-fill`（亮 `rgba(252,253,254,.7)` / 暗 `rgba(48,49,54,.64)`）并读 `--dsw-menu-backdrop-filter`；弹窗与设置遮罩也有模糊。但宿主主题里 `--dsw-menu-backdrop-filter` 是**空值**，`blur(30px) saturate(125%)` 是皮肤定义的——所以底色是原生、模糊仍是皮肤给的。

**改动 1（菜单）**：不再把宿主 `_material` 压成透明、也不再在菜单表面重画一层；改为给菜单族重设 `--dsw-menu-surface-fill` 为皮肤的 Acrylic 混合（滑块仍有效），删掉菜单的 `::before` 模糊层（材质自带模糊，否则双层）。嵌套表面里的材质仍被中和，避免叠层。

**改动 2（会话区 Mica）**：用户反馈 Mica 只在加载未完成时可见，加载完成后消失。根因是 `ConversationRoot.module.css` 的 `.root` 画 `--dsw-alias-bg-base`，而现有清理规则只覆盖 `:has(> [data-slot='conversation.header'])`（直接子元素）；实际头部不在直接子级，规则漏掉。新增 `:has([data-slot='conversation.header'])`（任意后代）。

**测试（不变 165）**：`tests/mica.test.mjs` 的 DWM 真浏览器探针新增会话根元素（头部包一层、且不直接挂在 `[data-slot='main']` 下），断言其背景被清成透明。删掉新选择器即 FAILED（前两轮 fixture 分别被 `>` 规则和 `[data-slot='main'] > *` 规则兜住，所以刻意把结构放深了一层）。

**第二轮（用户反馈 Mica 仍然没有）**：类名钩子仍不可靠。新增结构性规则 `html[data-winui3-mica] body *:has([data-conversation-scroll])`：会话滚动容器之上的所有外壳都只是布局盒，不是内容表面，整体清底即可，不依赖哈希类名。探针再加一个只含 `[data-conversation-scroll]`、没有任何会话头的外壳，断言其背景同样透明；删掉该选择器即 FAILED。

### 9.72 设置页两条滚动条叠加（2026-12-13）

**用户反馈**：设置页出现两条滚动条叠在一起，要求去掉自绘的那条、只留原生。

**根因**：`popover-scrollbar.js` 的自绘药丸挂在所有「弹层滚动容器」上（`POPOVER_QUERY` 含 `[role=dialog]`、`_surface`、`_scrollable`），而设置对话框本身是普通滚动框，原生滚动条可见，于是两条并排。

**修复**：新增纯谓词 `isSettingsSurface(element)`（`closest('[data-shortcut-modal="settings"]')`），`findScroller` 跳过设置范围内的根。菜单等弹层不受影响。

**测试（+1，共 165）**：`tests/popover-scrollbar.test.mjs`「the settings surface is excluded: its native bar is already visible」断言设置弹窗本身与其后代为真、菜单元素为假，并钉住调用点。把调用改成 `if (false)` 即 FAILED。

### 9.71 DSH 升级到 2.0.27-next 后重打 Mica 补丁（2026-12-13）

**用户反馈**：更新宿主版本后壳层补丁没了，问是更新还是重启导致。

**结论**：是更新。补丁只存在于 `resources/app.asar`，更新会整包替换它（现为 378,731,833 B、`2.0.27-next`、无任何补丁标记、`bak-mica-*` 备份也被清掉）；单纯重启不改磁盘文件。

**重打**：用 optional/patch-live-asar.mjs 从新安装抽出 `lib/main.js` 与 `system-proxy-*.js`，`apply-mica-patch.mjs` 一次命中并校验 4 个标记（新版本壳层仍是同一形状），repack 生成候选 `app.asar.new`：378,891,578 B，SHA256 `E0A1063D36A5F875B481B283148D081AD4A74E500B6708C1A4A4EFE8C8D2DF8A`。安装器默认哈希、`mica-patch-core.mjs` 与 installer 测试的固定值同步更新；`installer` + `mica-patch` 测试 **19/19**。

**未完成**：安装需要完全退出 DSH（本会话运行在 DSH 内），留给用户执行。`check-dsh-closed.ps1` 对当前运行的 `connector.js serve` 子进程返回 exit 2（fail-closed）；完全退出后若该进程仍残留，需要先结束它。

### 9.70 设置开关旋钮是方块 + 插件图标改黑白（2026-12-12）

**用户反馈**：设置里的开关不对（截图：旋钮是方块）；设置列表里这个插件的图标要改成黑白风。

**根因（开关）**：设置页的开关复用了宿主的 `[role='switch'][class*='_switch']` / `[class*='_thumb']` 钩子，但宿主旋钮的圆角写在它自己的类里，我们的 `<span>` 没有那个类，于是拿到 12px 的方块。

**修复**：开关改用皮肤自有类 `.winui3-toggle` / `.winui3-toggle-knob`，自带完整 WinUI 几何（40×20 轨道、2px 内边距、圆形 12px 旋钮、开态强调色、暗色 on/off 颜色各自显式声明，避免 body 前缀规则的优先级陷阱）。

**图标**：`icon.svg` 改为黑白版（白色窗体 + 墨色描线 + 墨色选择条），在明暗两种底色和 16–96px 下逐一渲染检查，均可辨认。

**测试**：`tests/accent-browser.test.mjs` 增加旋钮圆角断言（必须 999px/50%）；去掉圆角即 FAILED。全量 **164/164**。

### 9.69 Mica 设置项改为互斥开关 + 新文案（2026-12-12）

**用户要求**：设置项改成开关（不是勾选框），文案改为「Mica 效果（需壳层补丁）」与「系统色背景」，并且两者开启一项自动关闭另一项。

**修复**：
- `src/mica.js` 新增纯函数 `micaModes(mode)` 与单一入口 `applyMicaMode(mode, ladder)`：一次写完两个存储键、设好两个属性，再刷新 tint，保证开关与属性永远一致。
- 设置页两行改成 WinUI ToggleSwitch（复用皮肤自己的 `[role='switch'][class*='_switch']` 样式，40×20 轨道、12px 旋钮），文案按用户给的文本。加载时也走 `applyMicaMode`，旧的“两个键都为真”状态会被归一。

**测试（+1，共 164）**：
- `tests/mica.test.mjs`「the two Mica modes are exclusive: enabling one disables the other」：开系统色 → 开 Mica 效果后系统色被关；反向同理；两者都关时属性清除。把 `micaModes` 改成 `system: mode !== null` 即 FAILED。
- `tests/accent-browser.test.mjs` 增加开关外观断言：真浏览器里轨道 40×20、开启时为强调色、旋钮 12×12 且已位移。fixture 关闭过渡，否则同步读取拿到的是过渡起始值。

**未验证**：没有在真窗口点这两个开关（需要用户操作）。

### 9.68 真 Mica 开关：让 DWM 壁纸真的透出来（2026-12-12）

**用户反馈**：勾上 Mica 开关看到的是“系统色 mica，不是壁纸 mica”。

**根因**：设置页只有一个开关（「系统色 Mica」），`data-winui3-mica` 下 `html` 根是不透明中性画布（`#f3f3f3` / `#202020`），再由 `html::before` 叠一层不透明 accent tint。壳层补丁装好、DWM 已经在后面画壁纸，也被这两层完全盖住。

**修复**：
- 新增独立的 DWM 开关（存储键 `dsh-winui3/dwm-mica`，属性 `data-winui3-dwm-mica`）。开启时同时施加 `data-winui3-mica`（复用整套透明/清列链规则），并把 tint 变量压成 `transparent`。
- CSS 在 `html[data-winui3-mica]` 的画布规则之后新增 `html[data-winui3-dwm-mica] { background: transparent !important }`（同为 `!important`，后者胜）。
- 设置页新增一行「真 Mica 基底（需壳层补丁）」，说���无补丁时只会透明、不显示壁纸。

**测试（+2，共 162）**：`tests/mica.test.mjs`「the DWM opt-in reveals the backdrop: both attributes, no tint」+「the DWM rule clears the neutral canvas it would otherwise sit on」。变异：把 `const dwm = root.hasAttribute(...)` 改成 `false` → 前者 FAILED。

### 9.68b 真 Mica 下毛玻璃消失：这是合成器限制，用薄纱补偿（2026-12-12）

**用户反馈**：开了真 Mica 之后“UI 上的毛玻璃全没了”。

**根因**：DWM Mica 把壁纸画在**窗口**上，不在页面里。页面全透明时，`backdrop-filter` 没有任何页面像素可采样，Acrylic 只剩一层很淡的 tint。侧栏、会话头这类背后没有页面内容的表面尤其明显。Chromium/Electron 无法模糊窗口材质，这是合成器边界，不是皮肤规则丢失。

**取证**：用真实壁纸垫底的样机（皮肤真实 CSS + 关掉 blur 模拟“无可模糊内容”）渲染 6 种方案并对比：现状、45% 薄纱、只加面板不透明度、25%/35% 薄纱+面板、25% 薄纱。现状最灰；薄纱能同时保住壁纸与面板层次。

**最终方案（用户拍板）**：用户选择「Mica 下回退原生的不透明效果」。`html[data-winui3-dwm-mica]` 与 `data-winui3-opaque` 共用同一套降级：alpha 全 100%、`--winui-acrylic-blur: none`，侧栏/头部/菜单/输入卡等直接取实色 `--winui-mica-tint`（`_material`/`_menuSurface` 取 `--dsw-alias-bg-layer-2`）。壁纸只在没有任何表面绘制的区域（如会话正文）可见。中间试过的 30% 薄纱方案已撤掉。

**测试（+1，共 163）**：`tests/mica.test.mjs`「DWM Mica falls back to the native opaque surfaces in a real browser」在真浏览器里断言：DWM 下侧栏 `::before` 完全不透明、blur 为 none、`--winui-alpha-sidebar` 为 100%；普通 Acrylic 路径仍半透明且有 blur；浅色同样不透明。两条变异（去掉 `html[data-winui3-dwm-mica] body` 规则、去掉选择器清单里的 `_sidebarCol`）各自 FAILED。`tests/surfaces.test.mjs` 的降级守卫正则同步接受选择器列表。

**后续实机反馈（2026-12-12）**：热重载后仍半透明。原因是设置页的不透明度滑块把值作为**内联**自定义属性写在 `<body>` 上，内联声明压过任何选择器。四个 alpha 覆写改为 `!important`，并把「body 上有内联 56%」写进上面的浏览器 fixture；去掉 `!important` 该测试 FAILED。

**未验证**：没有在真窗口确认观感（需用户勾选后看）。若希望壁纸连正文区也不透，直接关掉「真 Mica 基底」即可。

**未验证**：没有在真窗口确认勾选后壁纸可见（需要用户在窗口里勾选）。

### 9.67 插件图标换成 09 + 滚动时竖条贴行跟随（2026-12-11）

**用户反馈**：图标选 09（窗框描边）；同时滑动左侧工作区时，竖条跟不上会话选项。

**根因（跟随）**：滚动中的每一次刷新都会把在飞的 600ms travel 从绘制位置重新开始，竖条永远停在拉伸阶段，只能等滚动停下后才慢慢追上。静止时本来就直接跟随，问题只在“动画在飞 + 连续滚动”。

**修复**：scroll 处理程序调 `noteScroll()`，150ms 窗口内 `place()` 直接把竖条贴到会话行当前位置（取消在飞 travel），窗口外的单次滚动仍走原来的重定向 travel。`disposeBars` 复位滚动时间戳。

**测试（+1，共 160）**：`tests/selection-bar.test.mjs`「while scrolling, the bar glues to the selected row instead of trailing it」——滚动 tick 后竖条立即到行位置且不新增 travel；关掉贴行分支该测试 FAILED。既有「scroll during a travel retargets」仍通过（无 `noteScroll` 时单次滚动仍重定向）。

**图标**：正式 [icon.svg](<E:/新建文件夹/deepseek-harness/project/pr-work/winui3-skin/icon.svg>) 已替换为 09 窗框描边版。备选与对比图仍在 [icon-candidates/](<E:/新建文件夹/deepseek-harness/project/pr-work/winui3-skin/icon-candidates>)。

**未验证**：没有在真窗口连续滚动左侧工作区看竖条贴行。重载后拖动/滚轮滑一下工作区即可看到。

### 9.66 发消息置顶时竖条跟着行滑，不再等鼠标（2026-12-05）

**用户反馈**：给之前的会话发消息，该会话会移到对应工作区文件夹的顶部，小竖条停在原位；只有鼠标移进工作区，竖条才刷新跟上去。

**根因**：宿主 `AnimatedRows`（`dsh-client-ui-primitives`）在行顺序变化时做 200ms 的 WAAPI 滑动（`translate(旧位置) → translate(0)`）。DOM 重排的 `childList` 在提交当下就到了，此时行还画在旧位置。皮肤只按这一次刷新量位置，量到“没动”，于是竖条不动。滑动本身不改属性，观察器不再响。鼠标移进工作区会挂上悬浮卡（又一次 `childList`），这时滑动已经结束，竖条才跳到新位置。

**修复**：工作区子树里的突变如果碰上正在播放的行动画，就在滑行的约 280ms 里逐帧把静止竖条贴到该行的视觉位置（`glueWorkspaceBar`）。不另开 600ms travel——行自己已经在滑，竖条跟着走。没有动画的瞬间跳动仍走原来的 travel。已经在飞的选中切换不被这条跟随打断。

**测试（+1，共 159）**：`tests/selection-bar.test.mjs`「a gliding workspace row carries the resting bar with it, without a travel」——滑行中竖条从 108 → 88 → 68，且不新增 travel；滑行结束后再改位置，竖条停住，等真正的 refresh。去掉 `glueWorkspaceBar()` 该测试 FAILED（实际停在 `108px`）。

**未验证**：没有在真窗口里发一条消息看竖条跟着滑。重载后给旧会话发一条消息即可看到。

### 9.65 悬浮卡白底白字 + TextOnAccent 全量审计（2026-12-04）

**用户反馈**：把鼠标悬浮在左侧工作区会话上，弹出的窗口白底白字几乎无法阅读；并要求排查同类问题。

**取证（数值，不是看图）**：PrintWindow 截当前窗口的侧栏像素直方图，主色 `rgb(243,243,245)` —— **当前窗口是浅色模式**。宿主 `Rows.module.css` 注释写明悬浮卡是 “dark surface in both themes”，其文字 token（`--dsw-alias-hovercard-label-*`）在两种主题都是白色；皮肤却让它的毛玻璃跟随 `--winui-acrylic-base`（浅色 `#fcfcfc`）。浅色下就合成出白字压浅色亚克力。

**修复 1（悬浮卡）**：新增 `--winui-hovercard-base`（亮 `#1f1f1f` / 暗 `#2c2c2c`），只给**折叠态**卡片用：
`[style*='--dsh-hover-preview-fade']:not([class*='_preview'])::before`。preview 变体的文字读 `--dsw-alias-label-primary`（随主题），继续用主题 acrylic base。

**修复 2（同类问题审计）**：扫描已安装宿主 258 个 CSS 文件，找出所有“TextOnAccent 文字压在 `--dsw-alias-label-primary` 填充上”的反相配对：
- 命中 **1** 处：`QuestionComposer.module.css` 的 `.checkboxChecked`（勾选框）。此前把暗色 TextOnAccent 改成白色后，暗色下变成白勾压白框。新增 `--winui-on-label-primary`（= `--dsw-alias-label-primary-inverted`）并用 `[class*='_checkboxChecked'] { color: … !important }` 中和。
- `--dsw-alias-label-on-color` 文字配 primary 填充：**0** 处。
- 两种主题都白字的表面家族（hovercard / tooltip / toast）：tooltip 与 toast 皮肤没有做毛玻璃、token 保持深色；只有 hovercard 折叠态被主题跟随的 frost 命中，已在修复 1 处理。

**测试（+8，共 158）**：
- `tests/hovercard.test.mjs` 新增「两套 palette 都可读」：把 `::before` 的 frost 与页面底色混合后算 WCAG 对比度，折叠态与 preview 态都必须 ≥ 4.5；并新增对照测试——去掉折叠态覆盖后浅色对比度必须 < 4.5（实测控制组通过）。
- 新增 `tests/on-accent.test.mjs`：宿主同形勾选框的真浏览器对比度（两套 palette ≥ 3）+ 去掉中和规则的对照；**已安装宿主 CSS 审计**（每个反相配对必须有 `--winui-on-label-primary` 中和）；白字表面 token 必须保持深色且皮肤不得给 tooltip/toast 上 frost。
- 变异：删掉 `[class*='_checkboxChecked']` 规则 → 审计与对比度测试 FAILED；删掉折叠态 frost 覆盖 → 浅色可读性测试 FAILED。
- 全量 **158/158**；`client.js` 已构建并同步（CSS 80840 bytes）。

**未验证**：没有在真窗口截到悬浮卡——AI 光标覆盖层与投递的 `WM_MOUSEMOVE` 都不会触发宿主的 hover（不动真实鼠标的前提下无法复现）；证据是宿主真实 CSS + 皮肤的真实浏览器计算样式与对比度测量。修完后请把鼠标移到会话上看一眼。

### 9.64 让皮肤在移动页面模块里可禁用（2026-12-04）

**用户反馈**：设置 → 移动访问 → 移动页面模块里，winui3 refresh 在“启动必需项”里，勾选框受保护；移动设备本来也无法正常显示，希望可以取消加载。

**根因**：`dsh-mobile` 的 `requiredClientModule()` 判定是：

```
MOBILE_BOOT_CORE_MODULES.has(id) || entry.immediately === true || phase !== "application"
```

本插件 manifest 写了 `dsh.client.immediately: true`，所以被当成启动必需项。它的模块批次仍是 `application`（不在 parser preload 列表），去掉该字段后桌面的同一批仍会加载。

**修复**：`package.json` 的 `dsh.client` 删除 `"immediately": true`。不改 `platform: "web"`、`inject` 或任何运行时逻辑。

**证据**：
- `tests/manifest.test.mjs` 新增断言：`dsh.client.immediately !== true`；把该字段加回去测试 FAILED。
- 去掉后重载插件 + 页面，桌面皮肤仍正常挂载（实机截图确认），说明没有把桌面加载一起关掉。
- 全量 **151/151**。

**未验证**：没有在移动设备页面实际打开“移动页面模块”重新勾选；移动端 catalog 由 Host 重建，重新打开设置即可看到它从“启动必需项”移到可选组（若仍显示旧分组，重启 DSH 一次重建 boot catalog）。

### 9.63 上下文压缩指示条改为毛玻璃圆角条（2026-12-04）

**用户反馈**：截图里“上下文已压缩 · 已压缩 399 条历史记录”这条没有毛玻璃，希望只改这条，并改成更协调的圆角矩形。

**宿主结构**：`dsh-client-ui-chat` 的 `CompactionItem` 渲染 `[class*='_compactionRow'] > button[class*='_compactionButton']`；默认按钮透明、4px 圆角、无边框。展开摘要时同一按钮会变成 `position:sticky` + 实色 `--dsw-alias-bg-base` 的宿主头部。

**修复**：
- 只匹配 **未展开** 的 `[class*='_compactionRow']:not(:has([class*='_compactionBody']))`，展开状态完全留给宿主。
- 按钮改为 28px 高、8px 圆角、`.5px` 边框，背景 `color-mix(base, alpha-select)`，`backdrop-filter: var(--winui-blur-select)`，文字 secondary；hover 用 inset 填充提亮。
- 不动上方标题/页签条，也不动消息列表其它行。

**测试**：
- 新增 `tests/compaction.test.mjs`（真浏览器 fixture，宿主同形 DOM）：collapsed 底色 alpha 0.46、backdrop 非 none、半径 8px；expanded 仍是宿主 `radius 0` + `backdrop none`。
- 变异：同时去掉 `-webkit-backdrop-filter` 和 `backdrop-filter` 的 blur，测试 FAILED。
- 全量 **150/150**；`client.js` 已构建并同步（CSS 78837 bytes）。

**未验证**：实机截图没截到——该条在会话最上方，当前窗口滚动位置在下方；真浏览器 computed 与变异已验证，滚到会话顶部即可看。

### 9.62 设置页“充值”白底白字——宿主 primary token 未映射（2026-12-03）

**用户反馈**：设置 → 账号与余额里，“充值”按钮几乎看不见文字；问“这个按钮不应该跟随 WinUI3 的取色逻辑吗”。

**根因**：宿主这个按钮不是 `<button>`，而是 `<a class="p79kja_linkButton p79kja_primary">`。它的底色读宿主 token `--dsw-alias-button-primary-fill`、hover 读 `--dsw-alias-button-primary-hover`，**皮肤没有定义这两个 token**，于是用了宿主默认的白色 primary 填充；文字又读 `--dsw-alias-label-primary-foreground`（TextOnAccent，白色）。白底白字。

**修复**：
- 两个 palette 都定义宿主 primary token：
  - `--dsw-alias-button-primary-fill: var(--winui-accent-fill)`
  - `--dsw-alias-button-primary-hover: var(--winui-accent-hover)`
  - `--dsw-alias-button-primary-dimmed: color-mix(in srgb, var(--winui-accent-fill) 40%, transparent)`
- 这样宿主 `linkButton + primary`、以及其它读同一组 token 的 primary 控件都会走 WinUI accent，而不是宿主白色。

**证据**：
- `tests/accent-browser.test.mjs` 真浏览器 fixture 加入宿主同形的 `linkButton + primary`：注入 Windows 强调色前后，底色必须是 accent（`rgb(76,194,255)` → `rgb(168,197,218)`），文字必须是 `rgb(255,255,255)`。
- 变异：把 `--dsw-alias-button-primary-fill` 改回 `#ffffff`，该测试 FAILED。
- 全量 **149/149**；`client.js` 已构建并同步（CSS 77533 bytes）。

**未验证**：设置页当前没打开，没截到实机“充值”按钮；真浏览器计算样式与变异已验证，打开设置即可核对。

### 9.61 深色模式“新会话”按钮文字仍是黑色（2026-12-03）

**用户反馈**：深色模式下强调色的“新会话”按钮，文字仍是黑色，蓝底黑字不可读；“会话文字颜色逻辑是不是有点问题”。

**根因**：暗色 palette 把 `--dsw-alias-label-primary-foreground` 写成了 `#000000`。这个 token 是 WinUI 的 `TextOnAccentFillColorPrimary`，强调按钮的 `color` 和 ToggleSwitch 的 on 旋钮都读它；亮色 palette 是 `#ffffff`，暗色却错成黑色，所以只有暗色下的强调按钮黑字。

**修复**：
- 暗色 `--dsw-alias-label-primary-foreground` 改为 `#ffffff`，亮/暗统一为 TextOnAccent 白。
- 该 token 同时用于强调按钮文字和 on 态开关旋钮，修复后两处都回到白。

**证据**：
- 真浏览器 fixture（`tests/accent-browser.test.mjs`）读取暗色强调按钮的 computed `color`，注入 Windows 强调色前后都必须是 `rgb(255, 255, 255)`；把暗色 token 改回 `#000000` 该断言 FAILED。
- 全量 **149/149**；`client.js` 已构建并同步（CSS 76764 bytes）。
- 实机截图 `docs/shots/accent-button-s.jpg`：暗色蓝底“新会话”文字为白色。

### 9.60 “竖条错位”其实是悬停与选中同色（2026-12-02）

**用户反馈**：截图中“DSH 压缩命令模型复用问题修…”带灰底，“网易云音乐 WinUI3 界…”左侧有竖条，看起来竖条错位。

**取证**：窗口标题是“网易云音乐WinUI3界面重绘插件 — DeepSeek Harness”，与竖条所在行一致；带灰底的那行是鼠标悬停，不是选中。竖条本身没有错位。

**根因**：悬停与选中共用同一个 `--dsw-alias-interactive-bg-selected`/`--dsw-alias-interactive-bg-hover` 值（暗色都是 `rgba(255,255,255,0.0605)`），视觉上无法区分“悬停行”和“选中行”；用户自然把带灰底的悬停行当成选中行。

**修复**：
- 新增 skin 自有 `--winui-nav-selected-fill`：亮色 `rgba(0,0,0,0.0513)`，暗色 `rgba(255,255,255,0.0837)`，比 hover 深一档（Fluent SubtleFill 的下一阶）。
- 侧栏会话与设置轨选中态使用该值；选中行同时用 `[role='treeitem'][aria-selected='true']` 兜底，避免宿主类名变化时选中底色丢失。
- 非选中行的 hover 保持较轻的 `--dsw-alias-interactive-bg-hover`，并加 `:not([aria-selected='true'])` 防止盖过选中态。

**测试**：
- `tests/accent-browser.test.mjs` 真浏览器 fixture 读取选中行 `backgroundColor` 与 hover token 的 alpha，断言选中 alpha 更大。
- 变异：把 `--winui-nav-selected-fill` 改回 hover 的 `0.0605`，该测试 FAILED。
- 全量 **149/149**；`client.js` 已构建并同步（CSS 76570 bytes）。

**未验证**：本轮窗口重载没有确认成功（截图里客户端一度没有竖条），需要用户按一次 `Ctrl+R` 让 Client 重新挂载；代码、真浏览器计算样式与变异均已验证。

### 9.59 新建会话时竖条先跑到别处再闪现（2026-12-01）

**用户反馈**：“创建新对话时小竖条会移动到其它位置，然后再闪现到新对话的实际位置”。

**根因**：新建会话走 `ui-workspace` 的 `connectBlank`/`createInWorkspace`，会**复用已有的 blank session**；随后 `activeSessionOrders` 把 `currentBlank` 同步到列表首位。这个过程里，被选中的行会短暂被卸载/重排，插件侧 `row === null` 或 `box === undefined`，旧 `clear()` 立刻删掉蓝条并丢掉几何。等新行落位后，`place()` 看到 `existing === undefined`，走“首次出现：不播动画”的分支，于是直接从旧位置闪到新位置——看起来就是“先跑别处，再闪现”。

**修复**：
- `clear()` 增加 `keepGeometry`：选中行短暂缺失（`row === null` 或 `box === undefined`）时，把最后绘制几何保留 **600ms**；真正的清除（弹层覆盖、列表卸载、插件 dispose）仍然立即丢弃。
- 重新出现时用保留的旧几何建条，并从旧位置启动 travel 到新行；这条路径不看 `animate`，因为行身份已经变了，scroll 刷新先到也不能把它瞬移。
- 抽出 `startTravel()`，让“替换而不是 cancel+snap”的契约只实现一处。

**测试**（+1，`tests/selection-bar.test.mjs`）：
- 「a transient missing selected row reappears with a travel, not a flash」——选中行消失后重新出现，必须出现 108→188 的 travel；把 `keepGeometry` 去掉即 FAILED。
- 全量 **149/149**；`client.js` 已构建并同步。

**未验证**：没有在真窗口实际新建一次会话复现录屏；代码路径和回归测试已覆盖，用户可直接点“新会话”验证。

### 9.58 竖条动画偶发丢失——滚动刷新的两条竞态（2026-12-01）

**用户反馈**：“竖条好像又是动画还是会缺失，不确定是由于掉帧还是实际动画丢失导致的”。

**取证结果**：找到了两条**确定性**的动画丢失路径，不是掉帧，也不依赖机器负载。

1. **滚动抢在观察器之前，把选中变化消费掉。**
   `client-body.js` 的 scroll 监听直接调用 `refresh(false)`。选中一个同时会滚动列表的会话时，scroll 事件可能先于 MutationObserver 的 rAF 触发。旧 `place()` 在 `rowChanged` 分支里把 `animate=false` 当成“直接定位”，于是把蓝条瞬移到新行并更新了 `existing.row`；等观察器真正跑来时，行身份已经一致，动画分支永远不会再执行。表现就是“这次点了，完全没动画”。
2. **动画途中滚动，cancel 后没有替代动画。**
   travel 在飞时，如果宿主滚动列表使目标行移动 >2px，scroll 刷新会进入 `!rowChanged` 分支，先 `animation.cancel()`，又因为 `animate=false` 不启动新动画，直接写 `style.top`。蓝条把剩余距离瞬移掉，表现就是“动画播到一半没了”。

这两条都是实际动画丢失；掉帧只会让 600ms 变卡，不会让整段消失。

**修复**：
- `rowChanged` 分支不再接受 `animate=false` 作为“瞬移”理由：**行身份变化永远是动画事件**，只有 reduced-motion 或没有 WAAPI 才回落 snap。
- `!rowChanged` 分支的新规则：滚动在**静止**时可以即时跟随；只要已有 travel 在飞，滚动必须**替换**成一条从当前绘制位置出发、指向滚动后新目标的新 travel，禁止 `cancel` 后瞬移。

**测试**（+2，`tests/selection-bar.test.mjs`）：
- 「a scroll that arrives before the observer does not consume the selection travel」——先 scroll refresh 再 observer，仍必须出现 108→188 的 travel。
- 「a scroll during a travel retargets it instead of cancelling to a snap」——travel 途中目标行 188→220，必须出现第二条从 188 出发到 228 的 travel，而不是 cancel 后无动画。
- 变异：把 `!animate` 加回 rowChanged 分支、把 `(animate || traveling)` 改回 `animate`，两条测试分别 FAILED。
- 全量 **148/148**；`client.js` 构建并同步到安装目录。

**未验证**：没有在真窗口录屏统计帧率；这次证明的是“动画被代码取消/跳过”，不是“帧率不足”。如果修复后仍看到卡顿而非整段消失，那才是主线程掉帧，需要下一步把 top/height 动画改成合成层 transform。

### 9.57 强调色仍不同步——Host 路由从未注册（2026-11-30 复查）

**用户反馈**：“但显然现在的竖条颜色没有同步Windows系统的啊”。

**根因**：Desktop Host 的插件行 `winui3` 比 `desktop-next-webserver` 先激活。旧 `index.js` 用可选 `ctx.get?.('webServer')`，此时服务尚不存在，于是 `apply()` **静默 return**，`/dsh-winui3-refresh/system` 路由从未注册。Client 虽然每 5 秒轮询，但每次都是 404，始终使用皮肤表里的默认深色 Light2 `#4cc2ff`。这就是“单测全绿、真窗口完全没变”的原因。

**修复**：
- Host 导出 `export const inject = ['webServer']`，让 Loader 等真实服务就绪后再激活。
- `apply()` 在服务仍缺失时直接抛错，不再静默跳过；路由注册成功后返回 disposer。
- 保留 §9.56 的 5s 轮询、focus 重读和搜索框变量修复。

**实机证据**：
- 修复前：`GET http://127.0.0.1:3080/dsh-winui3-refresh/system` → **404**。
- 修复后：同一请求 → **200**，返回本机 Windows 阶梯 `light2=#a8c5da`、`dark1=#435c8b`、`appsLight=false`。
- DSH 真窗口像素：修复前默认色 `#4cc2ff` 共 **24447** 像素；UIA `Ctrl+R` 重载后默认色 **0** 像素，主题色 `#a8c5da` 共 **24447** 像素。局部截图：[accent-dsh-after-s.jpg](docs/shots/accent-dsh-after-s.jpg)。

**测试与变异**：
- `tests/host-route.test.mjs` +3：Host inject 含 webServer、apply 注册 exact 路由、服务缺失必须抛错。
- `tests/accent-browser.test.mjs` +1：Edge 真渲染皮肤 CSS，先读默认色，再注入 Windows 阶梯，按钮与竖条的 `getComputedStyle` 都从 `rgb(76,194,255)` 变为 `rgb(168,197,218)`。
- 变异：删掉 Host inject / 恢复可选静默 return / 把 accentCss 的 Light2 写死回 `#4cc2ff`，三项均 FAILED。
- 全量 **146/146**；`client.js` 与 `index.js` 源码、安装目录哈希一致。

**重载注意**：普通窗口消息 `Ctrl+R` 没被 Electron 处理；最终用 UIA 投递 `Ctrl+R` 后真窗口才重载。用户手动按 `Ctrl+R` 同样可靠。

### 9.55 跟随会话置顶缺动画——静止条也必须 travel（2026-11-29）

**用户反馈**（引自 11-28 的追问，置顶路径复查后仍缺）：会话置顶时小蓝条没有动画。

**根因**：`place()` 的“行没变但位置移 >2px”分支里，travel 的门控是 **`existing.animation !== undefined`**——即“必须已有动画在飞”才播新 travel。但置顶恰恰是**静止**场景：选中行没变、没有 travel 在飞、只是行的位置跳了 >2px。门控不成立 → 掉进 snap 分支直接写 `style.top`，蓝条瞬移。之前修的“重排跟随”（§9.49）测的也是**在飞**场景（先 select(2) 再 move），所以这条静止路径一直没被覆盖。

**修复**：门控去掉对在飞动画的要求。合并后的单一分支：
- 位移 >2px 时，若有旧 travel 在飞则先 cancel（它要去的目标已过时）；
- 只要是 observer 触发的刷新（animate=true）、非 reduced-motion，就**从当前绘制位置**起播一条新 travel——静止条和在飞条同一条契约，不允许 cancel+snap。

**测试**：新增「a resting bar whose row is pinned to the top still travels, never snaps」——静止条（无任何在飞动画）→ 行位置 108→60 → 断言起了 1 条 travel、起点 108、终点 68、无中断。3 项变异全部失败：门控加回 `existing.animation !== undefined` / 静止 travel 分支删掉 / cancel+snap 放回。全量 **133/133**。

**未实机取证**：无头动画帧序列的实机录屏未做（WAAPI 时间轴在 mini-dom 是同步 mock，帧序列断言已覆盖起止点与不中断契约）；置顶动作本身在宿主 UI 里触发，留给用户实机验证。

### 9.54 小蓝条浮在图片查看器上——层级与判定一起改（2026-11-29）

**用户反馈**：打开图片时小蓝条不会消失。

**两个根因**（都是结构性的，不是漏了个选择器）：

1. **层级错**。`z-index: 2147483000` 高于宿主整个浮层刻度（弹窗 1000 / 菜单·Toast 1100 / 皮肤自己的浮层 1200–1201），任何弹层都盖不住它。
2. **判定错**。隐藏靠点名：`body:has([data-shortcut-modal="settings"][role="dialog"]) … { display:none }`。宿主新上线的图片查看器（`ImageLightbox`，`role="dialog" aria-modal="true"`，backdrop `z-index:1000`，portal 到 body）没进名单，于是漏了。名单天然追不上宿主发版。

**改法（三层）**：

1. **判定改成行为判定**：新增 `isCoveredByOverlay(row)`——问浏览器“这一行底下此刻画的是什么”，用 `document.elementFromPoint` 取该点最上层元素，命中 `[aria-modal="true"] / [role="dialog"] / [role="alertdialog"] / [role="menu"]` 即算被盖住。今后任何标记为对话框/菜单的新弹层自动生效，无需改 CSS。
2. **层级跟着列表走**：默认 `z-index: 900`（低于宿主弹窗 1000，弹层天然盖住它，即使判定万一漏了也不会画到照片上）；设置轨那条在弹层**内部**（`.overlay { z-index: 1000 }`），单独 `data-winui3-layer="overlay"` → `1300`。单一全局层级满足不了两条相反的需求：四位数会把侧栏条顶到所有弹窗上，而平坦 900 会让设置条被自己所在的弹窗埋掉。
3. **刷新时机**：MutationObserver 增加 `childList`（portal 增删）与 `role`/`aria-modal` 属性观察。原先只观察 `aria-selected`/`aria-current`，而开关弹层不改这两个属性 → 即使判定对了也不会重新跑。

**控制变量截图**（同一 fixture，唯一变量=是否插入弹层）：

| 状态 | 图 |
|---|---|
| 静止（无弹层） | `docs/shots/selbar-resting-s.jpg` —— 蓝条在选中行左侧 |
| 打开图片（修复前） | `docs/shots/selbar-before-fix-s.jpg` —— **蓝条浮在照片上方**（缺陷复现） |
| 打开图片（修复后） | `docs/shots/selbar-after-fix-s.jpg` —— 蓝条消失 |

**测试**：

- 新增 `tests/selection-bar-overlay.test.mjs`：无头 Chromium 真渲染，**把 `src/selection-bar.js` 里 `isCoveredByOverlay` 的函数体原样注入页面**（不是复制逻辑，防止漂移），断言：静止可见 → 弹层出现即被判定为 covered 且蓝条被清 → 弹层关闭后恢复 → 普通元素不算覆盖。另一条断言默认层 <1000、overlay 层 >1201。
- `tests/selection-bar.test.mjs` 新增「a covered row clears the bar, and the check runs on every refresh」——守**接线**：删掉 refresh() 里那次调用，浏览器测试仍会绿（它直接驱动规则），这条会红。
- `tests/surfaces.test.mjs` 把旧的「点名设置弹层」字符串断言换成层级契约断言。

**变异验证**：7 项全部如期失败——复位到 2147483000 / 删掉 refresh 里的调用 / 判定不再认 `aria-modal` / 默认层抬到 1300 / 删掉 overlay 层规则 / 不把 layer 写进元素 / 判定恒真。全量 **132/132**。

### 9.53 悬浮卡被我改成 `position:relative` 导致消失——当日修复（2026-11-28）

**用户反馈**：悬停菜单显示不出来了。

**根因**：§9.52 的规则体里写了 `position: relative`。宿主 `.card` 是 **`position: fixed`**（卡片靠内联 left/top 定位到鼠标旁）；皮肤样式表在宿主样式表**之后**注入，同等特异性下后注入者赢 → `relative` 覆盖了 `fixed` → 卡片脱流、掉到页面末端再加内联偏移，滚出可视区，"消失"。

`position: relative` 本来就不该写：`::before` 需要的定位上下文和堆叠上下文，`position: fixed` 本身就提供。

**为什么测试没拦住**：fixture 里样式表顺序写反了（皮肤在前、宿主在后），变异 `position:relative` 后宿主的 `fixed` 反而赢，探针读到 `fixed`，测试照样绿。真实应用的顺序是宿主在前（模块加载时注入）、皮肤在后（插件激活时注入）。

**修复**（`src/winui3.css`）：

1. 规则体去掉 `position: relative`，只保留 `isolation: isolate` + 清实色 + 清 blur，注释写明为什么禁止设 position。
2. **`tests/hovercard.test.mjs` 的 fixture 样式表顺序改为宿主在前、皮肤在后**（还原真实级联），并新增断言 `position === 'fixed'`（两个变体都查）。

**变异验证**：`position:relative` 放回去 → FAILED（由 position 守卫抓住）；其余 4 项（桥钩子、media 钩子、isolation 去掉、族换 select）依旧全部 FAILED。全量 **129/129**。

**教训入 AGENTS.md**：皮肤 fixture 必须还原样式表注入顺序（宿主在前、皮肤在后），否则同特异性冲突在 fixture 里被反向掩盖；position 守卫是唯一能拦住"元素消失"类回归的形态。

### 9.52 悬浮卡毛玻璃——第一次做错了，这次带真浏览器证据（2026-11-28）

**第一次的做法是错的，没生效**。用的两个选择器在纸面上都讲得通，在真实组件里**匹配空集**：

1. `[data-hovercard-bridge] + div` —— 桥 span 只在 `pos.bridge !== void 0` 时渲染，即只在 `variant === 'preview'`；工作区悬浮卡走 compact 分支 `setPos({ left: r.right + ANCHOR_GAP, top })`，**从不设 bridge**。
2. `[class*='_media'][style*='position: fixed']` —— `position: fixed` 来自 `.card` 类规则，**不在 style 属性里**。

第一次的「验证」是字符串断言（规则文本存在 → 通过），属于**自己考自己**：选择器命不命中，字符串断言看不见。

**正确钩子**：card div 上唯一**无条件**写入的属性是内联 `--dsh-hover-preview-fade`（渐隐时长）。全库检索：该自定义属性在发布的 bundle 里只出现一次，就在 card 的 style 对象上，两个变体都写。→ `[style*='--dsh-hover-preview-fade']`。

**修复**（`src/winui3.css`）：元素清实色 + `isolation: isolate`，材质画在 `::before`（`--winui-alpha-menu` / `--winui-blur-menu`），卡内 `_feedback` 强制透明。材质不画在元素上：卡靠 `@starting-style` 渐入且内部有复制反馈层，元素级 backdrop-filter 会让它成为 backdrop root。

**真浏览器控制变量**（本机 Edge headless，fixture 用宿主**真实的** `HoverCard.module.css` + 真实 DOM 形状：portal span > card div，以及带 bridge 的 preview 变体和一个无 fade 属性的对照）：

| 变体 | 改前 | 改后 |
|---|---|---|
| A compact（工作区悬浮卡，无 bridge） | `bg=rgb(44,44,44)`，`::before content=none` | `bg=rgba(0,0,0,0)`，`::before blur(30px) saturate(1.25)` |
| B preview（有 bridge） | `bg=rgb(44,44,44)` | `bg=rgba(0,0,0,0)` + blur |
| C 对照（同 `.card` 类，无 fade 属性） | `rgb(44,44,44)` | `rgb(44,44,44)` 未受影响 |

图：`docs/shots/hovfixture-before-s.jpg`、`docs/shots/hovfixture-after-s.jpg`。

**测试**：`tests/hovercard.test.mjs` 用 Edge headless 渲染 fixture 并读 `getComputedStyle`，断言两个变体都有 ::before frost + 实色被清 + `isolation:isolate`，对照未被污染；另有一条同文件控制实验断言「去掉皮肤规则后 compact 卡就是实色板」。5 项变异全部如期失败——包括**把旧的两个错误钩子分别放回去**（这是本条的回归守卫）、宿主实色未清、isolation 去掉、族从 menu 换成 select。旧的字符串断言测试已删除（被本条取代）。

全量 **129/129**。

### 9.51 工作区悬浮卡改为毛玻璃（2026-11-28）

> **本条的钩子在 §9.52 被证伪并替换，现已失效。** 保留记录是因为它说明了「看着对的选择器在真实组件里可能匹配空集」。以 §9.52 为准。

**用户反馈**：鼠标悬浮在工作区对话上的悬浮框也要改成毛玻璃效果。

**取证**（宿主 `dsh-client-ui-primitives/HoverCard.module.css`，从 app.asar 逐字提取）：`.card` 的填充是**实色** `var(--dsw-alias-hovercard-bg)`（亮 `#1f1f1f` / 暗 `#2c2c2c`），**无任何 backdrop-filter**；内联 `.media` 变体才有 `--dsw-specific-menu` + blur。所以悬浮卡一直是块实心板，和周围所有 Acrylic 表面格格不入。

**钩子选择**（类名哈希随构建变，须无哈希）：卡 div 的类哈希不稳定，但 JSX（`lib/index.js` 逐字核对）在 portal span 里**先渲染 `[data-hovercard-bridge]` 桥 span、紧跟卡 div**——`[data-hovercard-bridge] + div` 即卡本体；内联 `.media` 变体用 `[style*='position: fixed']` 锚定。

**修复**（`src/winui3.css` §8c）：
- 卡元素：`background: transparent !important` + `isolation: isolate`，宿主实色抹掉；
- 材质画在 `::before`（`--winui-alpha-menu` / `--winui-blur-menu`），`border-radius: inherit` 跟随卡的 16px 圆角——为什么不画在元素上：卡是 `position: fixed`，元素级 backdrop-filter 会让它成为 backdrop root，宿主的 `@starting-style` 渐入动画、内部复制反馈层都会采样不到背景；
- 卡内 `_feedback` 复制反馈层强制透明无 blur，防双层叠暗。

**测试**：新增 `tests/surfaces.test.mjs`「the workspace hovercard is Acrylic, not the host solid SmokeFill slab」；4 项变异全部如期失败（宿主实色未清 / 族换错 / ::before 删掉 / feedback 未中和）。全量 **128/128**。

### 9.50 任务面板 / 目标栏 / 对话框统一为同一层毛玻璃（2026-11-28）

**用户反馈**：对话框上方的「任务」一栏毛玻璃效果，与目标任务栏、对话框三者不一致，要求统一。

**实机取证（暗色，采样各表面众数色）**：

| 表面 | 改前 | 改后 |
|---|---|---|
| 任务面板 | `rgb(32,32,32)`（与 Mica 逐字节相同 = 根本没有 tint） | `rgb(36,36,36)` |
| 目标栏 | `rgb(42,42,42)`（宿主 `--dsw-specific-menu`） | `rgb(36,36,36)` |
| 对话框 | `rgb(40,40,40)` | `rgb(36,36,36)` |

**两个根因**：

1. **皮肤自己的规则误伤任务面板**。`[data-composer-seat] [class*='_root'] { background: transparent !important }` 是为清宿主发送区渐变而写的，但 TodoPanel 的类名 `hx7X5G_root` 以 `_root` 结尾 → 被这条规则命中，tint 被抹掉。它的 blur 还在，但 Mica 在这一片是均匀色场，模糊均匀色场等于没模糊，于是面板读作「完全没有毛玻璃」。
2. **目标栏 / 队列面板绕过了皮肤的 Acrylic 变量**。宿主在这两个表面上直接画 `--dsw-specific-menu`（宿主自己的令牌），不读 `--winui-alpha-*`；设置页的「输入区」不透明度滑块根本够不到它们，所以它们永远无法和对话框一致。

**修复**（`src/winui3.css` §8b）：

- 任务面板：宿主在元素本身画材质 → 改为 `background: transparent !important` + `isolation: isolate`，材质搬到 `::before`（`--winui-alpha-dialog` / `--winui-blur-dialog`）。**用 `::before` 而不是元素本身，是因为 backdrop-filter 打在元素上会让它成为 backdrop root**，其后代（如 `/` 面板）将采样不到背景而全透明——这条已在发送框处踩过并记录。
- 目标栏 `[data-goal-bar] > [class*='_bar']::before`、队列面板 `[data-queue-dock] > [class*='_panel']::before`：宿主已在 `::before` 上做 frost，只替换材质。
- 四个表面（任务面板 / 目标栏 / 队列面板 / 对话框）现在统一读「输入区」这一族（`--winui-alpha-dialog` / `--winui-blur-dialog`）→ 一叠材料、一个滑块。

**控制变量验证**（同一 fixture，只换皮肤 CSS）：改前 任务面板/目标栏 `rgb(41,41,41)` vs 对话框 `rgb(36,36,36)`；改后三者全部 `rgb(36,36,36)`。fixture 用的是宿主真实类名哈希（`hx7X5G_root` / `pdxKBa_bar` / `QV5bUW_card`）+ 宿主真实 CSS（从 `app.asar` 提取）+ 皮肤真实 CSS，产物在 `docs/fixtures/`。

**实机验证**：目标栏与对话框在真实窗口内重载后逐像素一致（`rgb(38,41,46)` 双双 100%）；任务面板因当前会话 todo 列表为空（`todos.val: null`，宿主对空列表不渲染）而未出现在该次截图里——这是**内容状态**而非样式问题，已用磁盘上的会话投影状态证实，且皮肤没有任何规则会隐藏它（`display:none` 扫描为 0 命中）。任务面板的实际效果由上面的 fixture 控制变量验证覆盖。

**测试**：新增 `tests/surfaces.test.mjs`「the composer stack (任务 panel, 目标 bar, queue dock) shares ONE Acrylic material」——断言任务面板有真 tint + `isolation: isolate`、目标栏/队列面板材质被替换、四个表面落在同一族（`--winui-alpha-dialog`）。全量 **127/127**。

**图**：`docs/shots/fixture-before-stack.png`（改前，三者分明）、`docs/shots/fixture-after-stack.png`（改后，三者同色）、`docs/shots/glue-after-full.png`（实机重载后）。

### 9.49 Mica 聚焦渐变 + 指示条不允许 cancel+snap（2026-11-28）

**用户反馈**：①Mica 聚焦↔失焦没有原生渐变过渡（瞬间切换）；②小蓝条动画有部分丢失，包括跨工作区置顶跟随机制，需要更强规则：动画一定不会中断，而是替换为打断动画继续播放。

**修复**：

1. **Mica 渐变**：`applyMicaBase` 改为 CSS 变量方案——`::before` 始终存在（不再增删 style 元素），聚焦/失焦只切 `--winui-mica-tint-light/dark` 的值（tint 色 ↔ transparent），CSS `transition: background 0.35s cubic-bezier(0.1,0.9,0.2,1)` 让渐变自动发生。结构与 WinUI 原生的 Mica focus fade 一致。
2. **指示条不中断**：`place()` 中行没变但位置移 >2px 且 animate=true（observer 触发）时，cancel 旧动画后**从绘制位置向新目标播放 travel 动画**（不再 cancel+snap）。规则：任何位置更新都不允许 cancel+snap；scroll 触发（animate=false）允许即时跟随。

**实机验证**：Mica 激活态 `(30,37,47)` 蓝偏 16.8 ✓（CSS 变量生效）；渐变为 CSS transition（浏览器保证）。指示条新规则有行为测试覆盖。

**测试**：新增 `tests/selection-bar.test.mjs`「workspace-group re-order mid-flight travels, never snaps」断言第二个 travel 从绘制位置向新目标播放。`tests/mica.test.mjs` 更新为 CSS 变量契约（tint 变量 + transition + dispose 清理）。全量 **126/126**。

**未验证**：指示条 travel 替换动画的实机截图（需用户跨工作区发消息时观察）。

### 9.45 按微软规范重做 Mica 基底（2026-11-27）

**规范依据**（[Mica material — Microsoft Learn](https://learn.microsoft.com/en-us/windows/apps/design/style/mica)、[Fluent 2 Material](https://fluent2.microsoft.design/material)）：Mica 是**不透明**材质，采样桌面壁纸**一次**，激活窗口呈现"壁纸微色调"，失焦退**中性色**（`SolidBackgroundFillColorBase`）；关透明/省电/低端硬件/高对比同样退中性色；Mica 作基础层，其上的内容层/浮层才用半透明材质。

**之前两版为什么不达标**：§9.44 的壁纸版把壁纸几乎原样透出且无模糊（用户两次纠正）；随后的纯色版只是规范的"回退态"，缺激活态的壁纸色调。

**本版实现**：

- `html` 根 = 模式感知的中性画布（亮 `#f3f3f3` / 暗 `#2c2c2c`，即 `SolidBackgroundFillColorBase`），同时是失焦/降级态的最终外观；
- 激活态由 `src/mica.js` 先**采样壁纸一次**（`extractWallpaperSample`：4×4 canvas 均值取主色），再用 `mixTint` 把主色按 **亮 14% / 暗 18%** 混入 `SolidBackgroundFillColorBase`，以**均匀纯色**画在 `html::before`（`position:fixed; inset:0; z-index:-1`）。不铺壁纸图、无空间渐变——这正是 OS Mica"取桌面背景色"的行为；用户提议的"按主题强调色取色"不符合规范（强调色只管控件），已记录为可一行切换的变体；
- 失焦（`window blur`）直接移除该 style，露出中性画布 = 规范的 inactive 行为；
- 关透明（`data-winui3-opaque`）、`prefers-reduced-transparency: reduce`、`forced-colors: active` 三条路径用 `content:none !important` 杀死壁纸层；
- 壁纸仍为 Host 运行时读取，换壁纸刷新即生效，无需重建。

**实机控制变量**（同一窗口、同一会话，仅切焦点/仅调换色源）：铺模糊壁纸图版激活态蓝偏 83→13.6（仍有空间渐变，用户指出取色逻辑问题）；**主色均匀 tint 定档后激活态蓝偏 10.3**（均值 `(206,210,216)`，四角背景块色相一致、无空间渐变），失焦态蓝偏 3.2（中性 `(234,235,237)`），与用户提供的 Windows 设置激活/失焦对照同一量级。图：`docs/shots/dominant-tint-active-s.jpg`（激活）、`std-mica-states-s.jpg`（旧两态对照）、原图 `dominant-tint-active-20261127.png` / `std-mica-inactive-20261127.png`。

**测试**：`tests/mica.test.mjs` 三条新守卫（中性根模式感知、三条降级路径杀壁纸层、wash 的 blur/tint/overscan 与失焦移除）；全量 `node --test tests/` **122/122**；`node build.mjs` 后源 CSS 与产物逐字一致。

**未验证**：暗色模式激活态截图；壁纸更换后的刷新链路未实机走一遍（Host 读取逻辑有单测覆盖的仅为注册表/文件存在性分支）。

