# winui3-skin 控件覆盖与代码审计

> 审计方式：纯静态通读（未修改任何源码，未运行构建/测试，未做运行时取证）。
> 所有断言都带「文件:行号」。行号对第 0 节钉住的快照有效。

## 0. 审计快照

| 文件 | 行数 | SHA-256（前 16） | mtime |
| --- | --- | --- | --- |
| `src/winui3.css` | 915 | `373CAC89D197D391` | 2026-11-21 22:07:01 |
| `src/client-body.js` | 471 | `49A3498B1A3D3D5A` | 2026-11-21 23:35:10 |
| `src/edge-fade.js` | 106 | `FE6BE7CC0CC52C01` | 2026-11-21 23:17:55 |
| `index.js` | 180 | `259B0F68A9679C20` | — |
| `docs/DETAIL.md` | 71 | `C9AB66A17564443D` | — |
| `package.json` | 42 | `5A24966ABBFAB517` | — |

**并发修改提醒（重要）**：`src/client-body.js` 在本次审计进行中被其他进程改了两次（453 → 476 → 471 行；23:32:03、23:35:10）。当前版本在 `apply()` 开头（`client-body.js:319-336`）留有一段 `// [probe] TEMP one-shot geometry capture — delete after reading the log.` 的临时诊断代码（`setTimeout` + `throw`，第二次修订把 `[probe]` 换成了 `[probe3]`）。本报告所有行号以 **471 行版本（SHA 前 16 `49A3498B…`）** 为准；若该 probe 块被删除（18 行），则 `client-body.js` 中 **337 行之后**的所有行号需 **减 18**（`winui3.css` 不含该改动，行号不受影响）。见 §6 的 F11。

---

## 1. 控件覆盖清单

### 1.1 总览

| 类别 | 覆盖状态 | 依据（winui3.css 行号） |
| --- | --- | --- |
| button | ✅ 有实际规则（基础/强调/幽灵/图标） | 617-672 |
| toggle / switch | ✅ 有实际规则（轨道/滑块/开关两态） | 677-718 |
| checkbox | ⚠️ 部分：只有 `accent-color` + 3px 圆角 | 748-752 |
| radio | ⚠️ 部分：同上（且圆角对原生 radio 无意义） | 748-752 |
| slider / range | ❌ **无覆盖**（且被显式排除） | 723、733、741 |
| number input | ⚠️ 部分：仅继承通用 input 规则，无 spinner | 723-731 |
| date picker | ❌ **无覆盖** | 无任何选择器 |
| text input / textarea / contenteditable | ✅ 有实际规则（含 focus / 深色 focus / 发送框卡片） | 720-744、762-788 |
| menu | ✅ 有实际规则（表面 + 行 + 遮罩） | 447-467、791-799 |
| select / listbox | ✅ 有实际规则（表面 + 选项透明），但两块选择器列表不一致 | 474-506 |
| tooltip | ✅ 有实际规则（气泡几何），但钩子脆弱 | 811-820 |
| scrollbar | ✅ 有实际规则（thumb 形状）+ 宿主 token | 124-127、273-274、823-826 |
| focus ring | ✅ 有实际规则（单环） | 150-151、832-839 |
| 导航行（NavigationView 行） | ✅ 有实际规则（几何/状态/指示条） | 520-609、875-887 |

9 类有实际规则，3 类部分覆盖，2 类完全无覆盖。

### 1.2 逐类明细

#### button

- 基础：`[class*='_button']:not([class*='_iconButton']):not([class*='_icon'])`（617-626）
  - `border-radius: 4px`（618）、`font-size: 14px / line-height: 20px`（619-620）
  - `border: 1px solid var(--dsw-alias-border-l3)`（621）→ 浅 `rgba(0,0,0,0.0930)`（46）/ 深 `rgba(255,255,255,0.0930)`（203）
  - `background-color: var(--dsw-alias-button-elevated-fill)`（622）→ 浅 `rgba(255,255,255,0.70)`（73）/ 深 `rgba(255,255,255,0.0605)`（227）
  - 过渡 `background-color + border-color`，时长 `--ds-transition-duration-fast` = 0.083s（148），曲线 `cubic-bezier(0,0,0,1)`（146）
- 强调（accent）：`[class*='_buttonPrimary']`、`[class*='_primary'][class*='_button']`、`[data-slot='sidebar'] button[class*='_newSession']`（631-637）
  - 底 `var(--winui-accent-fill)`（634）→ 浅 `#0067c0`（176）/ 深 `#4cc2ff`（298）
  - 字 `var(--dsw-alias-label-primary-foreground)`（635）→ 浅 `#ffffff`（59）/ 深 `#000000`（215）；边框透明（636）
  - hover `--winui-accent-hover`（639-644）、active `--winui-accent-pressed`（646-649）——两者静态值与 fill 完全相同（177-178 / 299-300），见 F6
- 幽灵：`[class*='_ghost']`（652-655）rest 全透明；hover `--dsw-alias-interactive-bg-hover`（657-662）→ 浅 `rgba(0,0,0,0.0373)`（66）/ 深 `rgba(255,255,255,0.0605)`（221）；active `--dsw-alias-interactive-bg-active`（664-666）→ 浅 `rgba(0,0,0,0.0241)`（67）/ 深 `rgba(255,255,255,0.0419)`（222）
- 图标按钮：`[class*='_iconButton']`（669-672）→ 4px 圆角 + 83ms 背景过渡
- 缺口：注释声称 WinUI 的 32px 高度（615），但规则里没有 `height`/`min-height`（617-626）；无 `:disabled` 规则

#### toggle / switch

- 轨道 `[role='switch'][class*='_switch']`（677-688）：`width: 40px; height: 20px`（678-679），`padding: 2px`（680），`border-radius: 999px`（681），off 底 `rgba(0,0,0,0.20)`（682），`border: 1px solid var(--dsw-alias-border-l4)`（683）→ 浅 `rgba(0,0,0,0.1614)`（47）/ 深 `rgba(255,255,255,0.5442)`（204），`box-sizing: border-box`（684）
- 深色 off：`rgba(0,0,0,0.19)`（690-692）
- on：`[aria-checked='true']` 底 `var(--winui-accent-fill)`、边框透明（694-697）
- 滑块 `[class*='_thumb']`（699-708）：12×12（700-701），底 `rgba(0,0,0,0.6063)`（702），过渡 transform/bg/width/height（703-707）
- on 滑块（710-714）：底 `var(--dsw-alias-label-primary-foreground)`（711），`transform: translateX(20px)`（713）
- off 滑块（716-718）：`translateX(0)`
- 注：`--dsw-alias-switch-thumb`（142/286）就此声明，但滑块写的是字面量 `rgba(0,0,0,0.6063)`（702），该 token 无人使用（见 F7）

#### checkbox

- `input[type='checkbox']`（748-749）：`accent-color: var(--winui-accent-fill)`（750）+ `border-radius: 3px`（751）
- 无尺寸、无 `:checked`、无 hover/focus、无勾选标记规则；WinUI 的 CheckBox 是 20×20 自绘 + 1px 描边，本表只改了系统原生控件的强调色 → **部分覆盖**

#### radio

- 与 checkbox 同一条规则（748-752）：`accent-color: var(--winui-accent-fill)` + `border-radius: 3px`（751 对原生 radio 无效，原生 radio 由 UA 绘制圆形）
- 无 `appearance`、无内点尺寸、无状态规则 → **部分覆盖**

#### slider / range

- **无覆盖。** 证据：`winui3.css` 中 `range` 只出现在三处排除式 `:not([type='range'])`（723、733、741）；全表没有 `input[type='range']`、没有 `::-webkit-slider-thumb` / `::-webkit-slider-runnable-track`、没有 `[role='slider']`
- 设置页的滑块只靠内联 `accentColor: 'var(--winui-accent-fill)'`（`client-body.js:189`）取色，与样式表无关

#### number input

- 无专用规则；仅继承 `input:not([type='checkbox']):not([type='radio']):not([type='range'])`（723）→ 4px 圆角 + 83ms 过渡 + `:focus` 边框强调色（733-739）
- `::-webkit-inner-spin-button` / `::-webkit-outer-spin-button` 无规则；无 `font-variant-numeric: tabular-nums`、无右对齐 → **部分覆盖**

#### date picker

- **无覆盖。** 全表无 `input[type='date'|'time'|'datetime-local'|'month'|'week']`、无 `::-webkit-calendar-picker-indicator`、无 `::-webkit-datetime-edit*`（grep 无命中）
- 实际表现：日期框只继承通用 input 规则（723）的圆角与 focus 边框，弹出日历是 UA 原生外观

#### text input / textarea / contenteditable

- 选择器（723-726）：`input:not([type='checkbox']):not([type='radio']):not([type='range'])`、`textarea`、`[class*='_input']:not([class*='_inputTrigger'])`、`[contenteditable='true']`
- `border-radius: 4px`（727）+ 83ms bg/border 过渡（728-730）
- focus（733-739）：`border-color: var(--winui-accent-fill)`（736）、`background-color: var(--dsw-alias-bg-layer-1)`（737）→ 浅 `#ffffff`（31）/ 深 `#2c2c2c`（189）、`outline: none`（738）
- 深色 focus（741-744）：`background-color: rgba(30,30,30,0.70)`（743）
- 发送框卡片（762-772）：`border-radius: 8px`（765）、`background: color-mix(in srgb, var(--winui-acrylic-base) var(--winui-alpha-dialog), transparent)`（766）、`backdrop-filter: var(--winui-acrylic-blur)` = `blur(30px) saturate(125%)`（175、767-768）、`box-shadow: 0 0 0 1px var(--dsw-alias-border-l2), 0 2px 4px rgba(0,0,0,0.04)`（769-771）
- 卡片内输入行/滚动区透明（777-780）；聚焦时改阴影（784-788）
- 缺陷：
  - focus 规则（733-735）**漏掉** `[class*='_input']` —— 与 723 行的选择器集合不一致，div 型输入获得圆角却没有 focus 强调
  - `[contenteditable='true']`（726/735）只匹配精确值 `"true"`；宿主若写 `contenteditable=""` 或 `contenteditable="plaintext-only"` 则不命中

#### menu

- 表面（457-467）：`[role='menu']`、`[class*='_material']`、`[class*='_surface'][class*='_menu']`
  - 底 `color-mix(in srgb, var(--winui-acrylic-base) var(--winui-alpha-menu), transparent)`（460）→ 浅 base `#fcfcfc`（170）× 72%（172）/ 深 `#2c2c2c`（293）× 62%（295）
  - `backdrop-filter: blur(30px) saturate(125%)`（461-462）、`border-radius: 8px`（463）
  - `box-shadow: 0 0 0 1px var(--dsw-alias-border-l3), 0 8px 16px rgba(0,0,0,0.14)`（464-466）
- 行（791-799）：`[class*='_list_'] [class*='_item_']`、`[class*='_menuRow']`、`[role='menuitem']` → `border-radius: 4px`（794）、`min-height: 32px`（795）、`14px/20px`（796-797）、83ms 过渡（798）
- 设置面板遮罩（447-452）：SmokeFill `rgba(0,0,0,0.30)` + `blur(2px)`
- 注：`[role='menuitem']`（793）本身没有 hover 底色规则——菜单行的状态色完全交给宿主

#### select / listbox

- 模糊（474-484，8 个选择器）：`[role='listbox']`、`[class*='_popover']:has([role='option'])`、`[class*='_menu']:has([role='option'])`、`[class*='_dropdown']:has([role='option'])`、`[class*='_listbox']`、`[class*='_dropdownList']`、`[class*='_optionsList']`、`[class*='_selectSurface']:has([role='option'])` → `backdrop-filter: blur(30px) saturate(125%)`（482-483）
- 选项透明（488-492，3 个选择器）：`[role='listbox'] [role='option']`、`[class*='_popover']:has([role='option']) [role='option']`、`[class*='_listbox'] [role='option']` → `background-color: transparent`
- 表面填充/圆角/阴影（494-506，**7 个**选择器，比模糊块少了 `_selectSurface`）：底 `color-mix(..., var(--winui-alpha-select), transparent)`（501）→ 浅 74%（173）/ 深 66%（296）；`border-radius: 8px`（502）；同款 `0 0 0 1px border-l3 + 0 8px 16px`（503-505）
- 缺陷：
  - `_selectSurface` 只拿到 blur，没有底色/圆角/阴影（481 有、501-505 无）→ 玻璃里透出宿主自己的方角实底
  - 选项透明只覆盖 3 个父容器，`_dropdown` / `_optionsList` / `_selectSurface` 内的 option 未被覆盖

#### tooltip

- `[class*='_bubble'][style*='position: fixed']`、`[class*='_bubble'][data-side]`、`[class*='_bubble'][data-portal]`（811-813）
  - `border-radius: 4px`（814）、`padding: 6px 9px`（815）、`font-size: 12px / line-height: 16px`（816-817）、`max-width: 320px`（818）、`box-shadow: 0 0 0 1px rgba(0,0,0,0.14)`（819）
- 颜色由 token 承担：`--dsw-alias-tooltip-bg` 浅 `#1f1f1f`（131）/ 深 `#2c2c2c`（276），`--dsw-alias-tooltip-label` `#ffffff`（132/277）
- 缺陷：没有 `[role='tooltip']` 这个最稳的钩子；一个选择器依赖内联 `style` 属性子串，另两个依赖推测的 `data-side` / `data-portal`；箭头、偏移无规则；注释写 padding「9,6,9,8」（802）与代码 `6px 9px`（815）不符（F8）

#### scrollbar

- token（124-127）：`--dsh-scrollbar-width: 10px`、thumb 浅 `rgba(0,0,0,0.3614)`（125）/ 深 `rgba(255,255,255,0.4458)`（273）、hover 浅 `rgba(0,0,0,0.4458)`（126）/ 深 `rgba(255,255,255,0.5442)`（274）、`--dsh-scrollbar-thumb-border: 3px`（127）
- 规则（823-826）：`::-webkit-scrollbar-thumb { border-radius: 999px; background-clip: content-box }`
- 无 `::-webkit-scrollbar` / `::-webkit-scrollbar-track` 规则；宽度/内缩依赖宿主 `ui-theme` 的 scrollbar.css 读 `--dsh-scrollbar-*`（注释 122-123）
- 注释写「12px track / 8px thumb / 2px inset」（122），实际 token 是 10px / 3px（124、127）→ 文字与值不符（F8）

#### focus ring

- `:focus-visible { outline: 2px solid var(--dsw-focus-ring-color); outline-offset: 1px }`（832-835）
- `--dsw-focus-ring-color` 浅 `rgba(0,0,0,0.8956)`（151）/ 深 `#ffffff`（288），深色另有一条重复覆盖（837-839）
- 输入框在 738 行 `outline: none`，所以输入类控件的「焦点环」实际是边框变色（736），与其余控件的 outline 路径不统一
- `--dsw-focus-ring-width: 2px`（150）声明后无人引用，规则里硬编码 `2px`（833）→ 死变量（F7）
- 注释声称「2px 外环 + 1px 内环双环」（829-830），实现只有单条 2px outline（832-835）→ 注释与代码不符（F8）

#### 导航行（NavigationView 行 + 选中指示条）

- 行胶囊：`[class*='_navCell']`、`[data-slot='sidebar.workspaces'] [class*='_sessionRow'] / [class*='_projectRow'] / [class*='_searchResultRow']`（520-525）→ `border-radius: 8px`
- 项几何：`nav [class*='_navCell']`、`[data-shortcut-modal='settings'] nav button`（526-540）
  - `margin-inline: 4px`（528）、`border-radius: 8px !important`（529）、`padding: 6px 12px 6px 10px`（530）、`font-size: 14px / line-height: 20px / font-weight: 400`（531-533）、`color: var(--dsw-alias-label-primary)`（534）、`position: relative` + `isolation: isolate`（535-536）、83ms bg/color 过渡（537-539）
  - 实际项高 = 6 + 20 + 6 = 32px（无 `min-height`）
- hover（542-546）：`background-color: var(--dsw-alias-interactive-bg-hover) !important`；active（548-550）：`-bg-active`
- 选中：`nav [class*='_navCell'][aria-current='true']`（561-569）与 `[data-slot='sidebar.workspaces'] [class*='_sessionRow'][aria-selected='true']`（586-590）
  - 底 `var(--dsw-alias-interactive-bg-selected, var(--dsw-alias-interactive-bg-hover))`（562/568/587）、字 `--dsw-alias-label-primary`、`font-weight: inherit`（564/589）
  - **`--dsw-alias-interactive-bg-selected` 全表没有声明**（grep 仅 562/568/587 三处引用）→ 选中态填充恒等于 hover 填充（F1）
- 行几何（574-584）：`min-height: 32px`（578）、`border-radius: 8px`（577）、相对定位 + isolation（579-580）
- 指示条 `.winui3-indicator`（600-609）：`position: fixed`（601）、`width: 3px; height: 16px`（602-603）、`border-radius: 2px`（604）、`background: var(--winui-nav-indicator)`（605）→ 浅 `#0067c0`（180）/ 深 `#4cc2ff`（302）、`z-index: 2147483000`（607）、`will-change: top, height`（608）
- reduced motion（875-887）：指示条与 nav/session/button/switch/thumb 的过渡全部 `none !important`
- 缺口：无 36px 项（DETAIL 的说法），无 `aria-current='page'` 支持（只认 `'true'`）

---

## 2. `--winui-*` 自定义属性（两套调色板）

### 2.1 调色板内声明（浅色在 `body` 块，深色在 `body[data-ds-dark-theme]` 块）

| 属性 | 浅色值（行号） | 深色值（行号） | 被谁消费 |
| --- | --- | --- | --- |
| `--winui-mica-tint` | `#f3f3f3`（165） | `#202020`（291） | 348、370、854（titlebar 底、Mica 基底、不透明回退） |
| `--winui-mica-wash` | `rgba(0, 95, 184, 0.06)`（166） | `rgba(96, 205, 255, 0.055)`（292） | 369（Mica 径向渐变） |
| `--winui-acrylic-base` | `#fcfcfc`（170） | `#2c2c2c`（293） | 412、437、460、501、766（全部 `color-mix` 的色相基） |
| `--winui-alpha-sidebar` | `66%`（171） | `56%`（294） | 412 |
| `--winui-alpha-menu` | `72%`（172） | `62%`（295） | 437、460 |
| `--winui-alpha-select` | `74%`（173） | `66%`（296） | 501 |
| `--winui-alpha-dialog` | `64%`（174） | `54%`（297） | 766（发送框；**不是**设置面板） |
| `--winui-acrylic-blur` | `blur(30px) saturate(125%)`（175） | 未覆盖，继承浅色同值 | 413-414、438-439、461-462、482-483、767-768 |
| `--winui-accent-fill` | `#0067c0`（176） | `#4cc2ff`（298） | 634、695、736、750、905 |
| `--winui-accent-hover` | `#0067c0`（177） | `#4cc2ff`（299） | 642 |
| `--winui-accent-pressed` | `#0067c0`（178） | `#4cc2ff`（300） | 648 |
| `--winui-accent-text` | `#003e92`（179） | `#99ebff`（301） | **无消费方**（F6） |
| `--winui-nav-indicator` | `#0067c0`（180） | `#4cc2ff`（302） | 605、904 |
| `--winui-no-surface` | `0`（181） | 未覆盖 | **无消费方**（F7） |

### 2.2 调色板外声明（派生 / 分支）

| 属性 | 值（行号） | 作用域 | 被谁消费 |
| --- | --- | --- | --- |
| `--winui-content-radius` | `8px`（343） | `html[data-windows-titlebar] body` | 354（`_centerCol` 左上圆角） |
| `--winui-mica-surface` | `radial-gradient(120% 80% at 18% 0%, var(--winui-mica-wash), transparent 62%), var(--winui-mica-tint)`（368-370） | `body` | 378 |
| `--winui-dialog-radius` | `8px`（435） | `[data-shortcut-modal='settings'], [role='dialog']` | 436 |
| `--winui-fade-top` | 无 CSS 声明；内联写入 `0px`…`24px` | 滚动容器 inline style | `edge-fade.js:83`、渐变回退值 `0px`（`edge-fade.js:28`） |
| `--winui-fade-bottom` | 无 CSS 声明；内联写入 | 同上 | `edge-fade.js:84`、回退值 `0px`（`edge-fade.js:29`） |

### 2.3 运行期覆盖（不属于样式表）

- `accentCss()` 在 `client-body.js:60-79` 生成两条规则（`body` / `body[data-ds-dark-theme]`），把注册表色阶写成 `--winui-accent-fill` / `-hover`（同色 90% alpha）/ `-pressed`（80% alpha）/ `-text` / `--winui-nav-indicator`；Host 路由不可用时保留样式表静态值（`client-body.js:347-368`）
- 高对比度分支把 `--winui-nav-indicator`、`--winui-accent-fill` 改成 `Highlight`（904-905）

---

## 3. 哈希类名检查（项目规则禁止项）

### 3.1 结论

**违规数 = 0。** `winui3.css` 的 68 个规则块里，没有出现形如 `.GZLnfW_sessionRow` / `._bubble_1sgyj_1` 的构建哈希完整类名（对 `\.[A-Za-z][A-Za-z0-9]{2,}_[A-Za-z0-9]*`、含大写字母的类名 token 两种模式的全表扫描均无命中）。

### 3.2 实际使用的钩子（合规）

- `[class*=…]` 子串钩子：101 处（如 521-523、574-576、617、631、677、723、762-764、791-793、811-813）
- `data-*` 钩子：`[data-slot=…]` 24 处（375、389、409、411、521、574、814 等）、`[data-shortcut-modal=…]`（433、447、527、866）、`[data-ds-dark-theme]`（187、690、741、837、892）
- `role=` 25 处（434、457、474、488、677、793 等）、`aria-*` 8 处（561、567、586、694、710、716、723、733）

### 3.3 唯一的例外：裸类名（不是哈希，但违反「只用稳定钩子」的口径）

| 行号 | 选择器 | 说明 |
| --- | --- | --- |
| 346 | `html[data-windows-titlebar] .frame,` | 裸类名 `.frame`。宿主若走 CSS Modules，真实类名是 `_frame_<hash>`，该分支永不匹配；同一行下方 347 的 `[class*='_frame']` 才是有效钩子 → 建议删掉 `.frame` 或统一为 `[class*='_frame']`（F17） |
| 600 | `.winui3-indicator` | 插件自建元素的稳定类名（创建于 `selection-bar.js:145`，清扫于 `selection-bar.js:313`），合规 |
| 876 | `.winui3-indicator` | 同上（reduced-motion 分支） |

另有 1 处并非类名、但同属「易失锚点」：tooltip 选择器依赖内联 `style` 属性子串 `[style*='position: fixed']`（811），已在 §1.2 与 F4 记录。

---

## 4. edge-fade 现状

### 4.1 mask 挂在哪

**不挂在任何选择器上**——样式表里没有 edge-fade 的规则，`edge-fade.js` 把 mask 以内联样式写到被测元素上：

- `scroller.style.setProperty('-webkit-mask-image', FADE_MASK)`、`scroller.style.setProperty('mask-image', FADE_MASK)`（`edge-fade.js:87-88`），两种拼写都写，清理时两种都删（99-100）
- 目标元素的判定（`edge-fade.js:40-53`）：优先 `[data-sidebar-scrollport]`（42-43）；否则从 `[data-slot="sidebar.workspaces"]`（44）向上遍历父节点，取第一个 `getComputedStyle().overflowY` 为 `auto`/`scroll` 的祖先（46-51）；两者都没有则返回 `undefined` → 清空遮罩（74-77）

### 4.2 渐变形状

`FADE_MASK`（`edge-fade.js:25-31`）：

```
linear-gradient(to bottom,
  transparent 0,
  #000 var(--winui-fade-top, 0px),
  #000 calc(100% - var(--winui-fade-bottom, 0px)),
  transparent 100%)
```

- 上端：`0 → fade-top` 由全透明过渡到不透明（淡出上边缘）
- 下端：`100% - fade-bottom → 100%` 由不透明过渡到全透明（淡出下边缘）
- 两侧高度写在自定义属性里（83-84），CSS 里没有声明，靠 `var(..., 0px)` 兜底；某侧为 `0px` 时该段渐变长度为 0，边缘保持完全不透明（注释 21-24 说明了这一机制）

### 4.3 FADE_PX

`const FADE_PX = 24`（`edge-fade.js:19`），导出（105）供测试与未来设置页使用。

判定阈值（`edge-fade.js:60-66`）：`scrollTop > 2` → 上端 24px；`scrollTop + clientHeight < scrollHeight - 2` → 下端 24px；否则该端 0。

### 4.4 调用时机（`client-body.js:431-449`）

| 时机 | 证据 |
| --- | --- |
| effect 建立时立刻执行一次 | `applyEdgeFade()`（440） |
| 文档滚动（捕获阶段，passive），经 rAF 合并 | 441 + 433-439 |
| 窗口 resize，同一 rAF 调度器 | 442 |
| dispose：解绑两个监听、取消未执行的 rAF、`clearEdgeFade()` | 443-448 |
| **没有** MutationObserver 驱动 edge-fade | 全文无相关 observer；选择指示条的 observer（386-396）只观察 `aria-selected`/`aria-current`/`data-sidebar-collapsed`，不调用 `applyEdgeFade` |
| 内部自愈：目标消失或换了元素时先清 | `edge-fade.js:74-81` |

风险（F18）：侧栏/列表被 React 重挂载后，`applyEdgeFade` 不会自动重跑，新的滚动容器要等到**下一次滚动或缩放**才挂上遮罩；同时旧的 `attached` 元素被移除时属性随元素消失（无泄漏），但新元素在下次滚动前没有淡出。

---

## 5. DETAIL.md 与实际代码不一致处

| # | DETAIL 位置 | 文档说法 | 代码实际 | 证据行号 |
| --- | --- | --- | --- | --- |
| D1 | DETAIL:9 | 工作区会话列表「选中态文字加粗」 | `font-weight: inherit`，且样式表注释明确写「Windows 的 NavigationViewItem 不把选中项加粗」 | winui3.css:564、589，注释 552-560 |
| D2 | DETAIL:10 | 设置导航「几何取自 WinUI 的 36px 项 + 4px 内缩」 | 只有 4px 内缩（528）；会话行 `min-height: 32px`（578）；nav 项无高度，靠 padding 6+6+行高 20 = 32px | winui3.css:528、530、578 |
| D3 | DETAIL:21 | 「600ms 的**四条**动画」 | 实现是**一条** Web Animations 动画 + 3 个关键帧（位置与高度同时关键帧化），`CenterPoint.Y` 与 `Opacity` 两条根本没实现 | selection-bar.js:244-258；TRAVEL_MS=600（36） |
| D4 | DETAIL:23 | 位置「在前 200ms 保持不变，然后**阶跃**（StepEasingFunction）」 | 1/3 处 top 仍是旧值，1/3→1 段 top 以 `cubic-bezier(0.1,0.9,0.2,1)` **连续**移到新值；没有单帧阶跃 | selection-bar.js:247-250、32-33 |
| D5 | DETAIL:25、27 | 「中心点固定在旧项底部，所以拉伸是**向下生长**」「条的底边在 200–600ms 数值上不变」 | 仅向下移动成立。向上移动时 1/3 关键帧是 `top: to`（254），200–600ms 恒定的是**顶边**、底边在收缩 | selection-bar.js:252-256 |
| D6 | DETAIL:50 | 设置页「对话框」滑块 →「设置面板等对话框」 | 设置面板读的是 `--winui-alpha-menu`；`--winui-alpha-dialog` 用在发送框卡片 | winui3.css:437 vs 766 |
| D7 | DETAIL:56 | 「侧栏与发送框使用固定浓度，不在此页调节」 | 发送框恰恰是「对话框」滑块的消费者，可调；真正没有 family 的是侧栏 | winui3.css:766；opacity.js:46-53 |
| D8 | DETAIL:58 | 「把『对话框』的默认值取高以接近实色的可读性」 | 设置面板不受该滑块影响（读菜单浓度 72%/62%），拉满对话框滑块也不会让设置面板变实色 | winui3.css:437、172、295 |
| D9 | DETAIL:16 | 「按钮 / 开关 / 输入框 / 复选 / 菜单 / 工具提示 / 滚动条 / 焦点环按 WinUI 重绘」 | 滑块（range）与日期框完全无覆盖；数字框只继承通用 input；复选/单选只有 `accent-color` | 见 §1.1（723、733、741、748-752） |
| D10 | DETAIL:66 | 「`client.js` 由 client-body.js、selection-bar.js、opacity.js 与 winui3.css 生成」 | 漏了 `src/edge-fade.js`，它确实被内联进同一 factory body | build.mjs:29、50、56、62 |
| D11 | DETAIL:62 | 停用插件「移除样式、移除指示条、把行内透明度变量一并撤回，界面恢复原样」 | `data-winui3-opaque` 属性没有 cleanup（只在 accent effect 里设置/清除，而清理路径只移除 style 标签），停用后残留在 `<html>` 上；`data-winui3-typeface` 有 cleanup | client-body.js:307-310、342-345 |
| D12 | DETAIL:52 | 「恢复默认」按钮「把三项一起交还给**主题自带**的默认值」 | 实际是删保存值 + 摘内联 → 回到**本皮肤样式表**的每主题默认（72%/74%/64% 等），不是宿主主题默认 | opacity.js:166-172 |
| D13 | DETAIL:46-50 + opacity.js:49-51 | 中文标签「对话框」 | 同一族的英文 `labelEn` 是 `Composer`、hint 是「会话区下方的消息输入框」——中文标签与中英提示指向两个不同对象 | opacity.js:49-52 |

补充（不算不一致，但值得知道）：DETAIL:39 说强调色「是真实值而不是近似」，仅在 `AccentPalette` 可读时成立；registry 不可读时 `FALLBACK` 只把单个 accent rung 换成 `ColorizationColor`，其余 6 级仍是硬编码的出厂蓝（`index.js:42-45、128`）。

---

## 6. 代码级问题清单

严重度：P0 = 视觉语义错误；P1 = 明显的规则缺口/不一致；P2 = 死代码或注释误导；P3 = 低风险瑕疵。

| # | 级别 | 问题 | 证据 |
| --- | --- | --- | --- |
| F1 | **P0** | 选中态填充 token `--dsw-alias-interactive-bg-selected` 从未在样式表里声明，三处引用都带 fallback → 选中填充恒等于 hover 填充，选中与悬停只剩「无变化」的区别。（宿主 bundle 位于 `E:\DSH Next\resources\app.asar`，二进制内未检索到该字面量；未能做实机确认，因此标为「本表未定义 + 宿主未见」） | winui3.css:562、568、587（声明：无） |
| F2 | P1 | select/listbox 两组选择器不对称：`_selectSurface` 有 blur 但没有底色/圆角/阴影 | winui3.css:481 vs 494-506 |
| F3 | P1 | 不透明回退不完整：`html[data-winui3-opaque]` 与 `prefers-reduced-transparency` 只覆盖侧栏/设置面板/`_material`/`_menuSurface`，未覆盖 `[role='listbox']` 系列、菜单 `[role='menu']` 与发送框卡片 → 关掉透明后仍有元素在模糊 | winui3.css:847-872 vs 457-506、762-772 |
| F4 | P1 | tooltip 缺 `[role='tooltip']` 钩子，靠内联 `style` 子串 + 推测的 `data-side`/`data-portal` | winui3.css:811-813 |
| F5 | P1 | 输入框 focus 规则（733-735）漏 `[class*='_input']`，与 723 的选择器集合不一致；`[contenteditable='true']` 只认精确值 | winui3.css:723-726 vs 733-735 |
| F6 | P2 | 强调色静态回退里 hover/pressed 与 fill 同值（`#0067c0`/`#0067c0`、`#4cc2ff`/`#4cc2ff`），只在 Host 路由可用时才由 JS 加 alpha 分层；`--winui-accent-text` 无任何消费方 | winui3.css:176-179、298-301；client-body.js:75；accentCss 60-79 |
| F7 | P2 | 死变量：`--dsw-alias-switch-thumb`（thumb 写死 `rgba(0,0,0,0.6063)`）、`--dsw-focus-ring-width`（规则写死 2px）、`--winui-no-surface`、`--dsw-mask-blur`、`--dsw-menu-backdrop-filter` | winui3.css:142/286 vs 702；150 vs 833；181；155；156 |
| F8 | P2 | 注释与数值不符：按钮「32px」无高度规则；tooltip「padding 9,6,9,8」vs `6px 9px`；滚动条「12px/8px/2px」vs 10px/3px；焦点环「双环」vs 单环；导航「36px 项」vs 32px | 615 vs 617-626；802 vs 815；122 vs 124、127；829-830 vs 832-835；511 vs 578 |
| F9 | P2 | `[class*='_icon']`（617）作为排除项过宽，任何含 `_icon` 子串的按钮类都会被排除出基础按钮样式 | winui3.css:617 |
| F10 | P2 | 设置页三族的 label/hint 自相矛盾（中文「对话框」+「消息输入框」+ 英文 `Composer`），并直接导致 D6-D8 | opacity.js:46-53 |
| F11 | **P1** | 残留临时诊断代码：`client-body.js:319-336` 的 `[probe]`/`[probe3]` 块（`setTimeout` 4000ms + 读几何 + `throw`）留在源文件里，下一次 `node build.mjs` 会把取证代码打进 `client.js`，违反项目「临时诊断代码不得留在产物里」的规则。审计期间该块被并发改写两次（`[probe]` → `[probe3]`），说明它仍在活动使用中 | client-body.js:319-336 |
| F12 | P3 | `.frame` 裸类名可能是死选择器（宿主哈希化后不再匹配），且与同规则 347 行的 `[class*='_frame']` 重复 | winui3.css:346-349 |
| F13 | P3 | `[class*='_material']` 同时被当作菜单表面（458）、不透明回退（850、857）与高对比度回退（910）的目标；若它是整页级容器，叠加模糊会重复。需实机核验 | winui3.css:458、850、857、910 |
| F14 | P3 | `[data-slot='conversation.session'] [class*='_body']`（389）的 `_body` 子串过于通用，`background-color: transparent` 可能波及嵌套的同名子串元素 | winui3.css:389-392 |
| F15 | P3 | `package.json` 的 `peerDependencies: @deepseek-ai/schemastery` 在 `index.js` 中并未 import（该半边只用 `node:child_process`/`node:util`）；`exports` 与 `files` 一致，`dsh.client.inject` 的 5 个包与 `client-body.js` 的 `inject = []`（469）属于两套不同机制，无冲突 | package.json:24-26、33-40；index.js:25-26；client-body.js:469 |
| F16 | P3 | 设置页滑块与按钮是内联样式手绘（`accentColor`、`borderRadius: '4px'`），不复用样式表的 `:focus-visible` 双环/按钮类，焦点环在该页面表现与其他页面不同 | client-body.js:189、238-249 vs winui3.css:832-835 |
| F17 | P3 | 高对比度模式（890-915）只改了 token 与三个表面的 backdrop-filter，`[role='listbox']`/发送框仍保留 blur | winui3.css:908-914 vs 474-506、762-772 |
| F18 | P2 | edge-fade 无 MutationObserver：列表重挂载后要等下一次滚动/resize 才重新挂 mask | client-body.js:431-449；edge-fade.js:72-90 |

---

## 7. 统计

- 控件类别：14 类 → 有实际规则 9 类，部分覆盖 3 类（checkbox、radio、number input），完全无覆盖 2 类（slider/range、date picker）
- 哈希类名违规：**0** 处（裸类名例外 3 处，其中 2 处是插件自有类）
- 代码级问题：18 条（P0 × 1、P1 × 5、P2 × 6、P3 × 6）
- DETAIL.md 不一致：13 条
- edge-fade：实现完整、时机明确；唯一缺口是没有 DOM 变更唤醒（F18）

### 建议的修复顺序（不含改码，仅排序）

1. F1（选中态没有独立填充色）——它直接决定「选中看不看得出来」
2. F11（残留 probe）——任何构建都会把取证代码带进产物
3. F2 / F3 / F5（选择器集合不一致、回退不完整、focus 漏项）——都是小改动的规则缺口
4. D6-D8 + F10（对话框/发送框映射错位）——文案与代码同改，否则用户按文档调不到想调的表面
5. F4（tooltip 钩子）——补 `[role='tooltip']` 即可显著降低脆弱性
6. D1-D5（文档描述的动画机制与实现不符）——按实现重写 DETAIL，或按 WinUI 原生补 `CenterPoint.Y`/`Opacity`
