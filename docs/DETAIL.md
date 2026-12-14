# WinUI 3 外观

按 Windows 11 / WinUI 3 与 Fluent 2 规范重绘 DeepSeek Harness 的整个界面：工作区与设置导航使用 NavigationView 的竖向选中指示条，侧栏与设置使用 Acrylic，会话区使用 Mica，深色/浅色与 Windows 主题强调色跟随系统。

## 它会改变什么

| 区域 | 处理 |
| --- | --- |
| 工作区会话列表 | NavigationView 行样式（8px 圆角、SubtleFill 悬停/选中）+ **3×16px 选中指示条**；选中态用填充色 + 指示条标记，**不改字重**（字重无法过渡，会造成跳变） |
| 设置导航 | 同样的 NavigationView 行样式与指示条，32px 项 + 4px 内缩 |
| 侧栏 | Acrylic：30px 模糊 + 饱和 + tint + 1.6% 颗粒 |
| 设置面板 | Acrylic + 8px 圆角 + 1px 描边，遮罩为 Fluent 的 SmokeFill |
| 会话区 | Mica 基底：`SolidBackgroundFillColorBase` + 一层极淡的强调色 wash |
| 强调色 | 读取注册表里的 Windows 强调色阶，映射成 WinUI 的 `AccentFillColorDefault` 等 |
| 深色 / 浅色 | 完整两套 Fluent 语义色，跟随应用主题（`system` 时跟随系统） |
| 控件 | 按钮 / 开关 / 输入框 / 菜单 / 选单 / 工具提示 / 滚动条 / 焦点环 / 导航按 WinUI 重绘；复选 / 单选 / 滑块 / 数字框 / 日期按官方主题资源逐步补齐 |
| 字体 | 默认栈换成 Segoe UI Variable + 微软雅黑 UI（用户自己选过字体时保留其选择） |

## 选中指示条的动画

这是本插件最较真的一处。WinUI 的 `NavigationView` 不是把条「滑」过去，而是 **600ms 的一条动画、两段曲线**（实现为一条 Web Animations 动画 + 3 个关键帧，位置与高度同时关键帧化）：

- 位置在 **前 1/3（200ms）保持不变**，随后在 `cubic-bezier(0.1,0.9,0.2,1)` 上移到新项；
- 高度在 **前 1/3** 用 `cubic-bezier(0.9,0.1,1,0.2)` 从 16px 拉长到 `16px + 位移`，在 **后 2/3** 用 `cubic-bezier(0.1,0.9,0.2,1)` 收回到 16px。

净效果是「先拉长 → 在 200ms 处位置阶跃 → 再收短」。拉伸时有一条边在 200–600ms 之间数值上保持不变（向下移动时是底边领先、向上移动时是顶边领先），这正是「非线性移动」的观感来源；用常规 `transition` 或弹簧都做不出来。动画结束后会把终值写回行内样式并清理动画对象，因此指示条之后仍能跟随列表滚动。

## 已知限制（必须说清楚）

1. **这不是系统级 Mica（默认）。** Windows 的 Mica 是窗口背景材质。本机上该窗口的 DWM 属性 `DWMWA_SYSTEMBACKDROP_TYPE` 已经是 `2`（Mica），但被 Chromium 窗口的不透明背景（`#202020` / `#f9fafb`）整块挡住——那是 Electron 主进程的 `backgroundColor`，`windowMaterial()` 在 Windows 上恒返回 `"off"`。纯客户端插件改不到它，所以默认给的是 **微软文档规定的 Mica 回退色**（`SolidBackgroundFillColorBase`）加一层淡 wash，看起来接近，但**不采样桌面壁纸**。
   设置页的「系统色 Mica」是**可选额外功能**（默认关）：插件用 Windows 系统强调色（注册表 `AccentPalette` / `ColorizationColor`，与控件同一来源）对不透明基底做几个百分点的均匀着色，所有半透明层共用同一个 `blur(30px) saturate(125%)`。这条路径不修改 DSH、不读壁纸文件，也不会遇到透明 Electron 窗口的纯文字 backdrop 采样缺陷。旧的 `optional/apply-mica-patch.mjs` 壳层补丁仍保留为独立、可逆的原生 DWM 选项，但插件不依赖它。
2. **Acrylic 模糊页面内的内容**；Mica 基底是不透明纯色 tint，不参与 backdrop 采样链。
3. **抓取不到「关闭透明度」之外的能耗策略**：Battery Saver 由系统决定，本插件只能读注册表的 `EnableTransparency`。

## 跟随系统

- 深色/浅色跟随应用主题；应用主题设为 `system` 时跟随 Windows。
- 强调色逐次读取 `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Accent\AccentPalette`，这是 Windows 自己发布的 7 级强调色阶，正好对应 WinUI 使用的 Light3…Dark3，所以这里的强调色是**真实值**而不是近似（注册表不可读时回退到出厂蓝）。
- `EnableTransparency = 0`（或系统「减少透明度」）时，Acrylic/Mica 自动回退到实色：通过把共享的 `--winui-acrylic-blur` 变量置为 `none`、各浓度置为 100%，一次性让所有毛玻璃表面退玻璃（这是微软文档规定的降级）。

## 设置页：毛玻璃不透明度

设置里新增一页 **WinUI 3 外观**，可分别调节三类浮层的毛玻璃底色浓度：

| 项 | 影响的表面 |
| --- | --- |
| 菜单 | 弹出菜单、模型选择器、设置面板等浮层（读 `--winui-alpha-menu`） |
| 选单 | 各处组合框下拉的弹出列表（读 `--winui-alpha-select`） |
| 发送框 | 会话区下方的消息输入框卡片（读 `--winui-alpha-dialog`） |
| 系统色 Mica | 可选额外功能，默认关；无需壳层补丁。以 Windows 系统强调色对不透明基底做 8%/14% 均匀着色，所有半透明层统一 `blur(30px) saturate(125%)`；失焦退中性色 |

滑块即时生效，选择会记在本机（浏览器 localStorage），重开应用仍然保留。**恢复默认**按钮把三项一起交还给本皮肤样式表的每主题默认值。

数值是「官方 tint 色 × 百分比」，色相由样式表固定，所以这里只能调浓度、不会把配色调坏。默认值参考 `AcrylicBrush_themeresources.xaml` 的 in-app Acrylic（暗 `#2C2C2C@0.15`、亮 `#FCFCFC@0.0`），但因为 Web 端缺少 WinUI 的 luminosity 图层，纯 tint 会让表面完全没有底色，所以默认值取得更高一些，让表面读起来仍是一层材质；具体浓度正是留给这里调的。

侧栏使用固定浓度，不在此页调节。

> 一处与官方默认的偏差：WinUI 的 `ContentDialog` 官方是**实色**（`SolidBackgroundFillColorBase`）配 `#4D000000` smoke 遮罩，不是 Acrylic。本插件按需求把设置面板做成了 Acrylic（它读「菜单」浓度）；想要官方那种实色观感，把「菜单」滑块拉到 100% 即可。

## 卸载后

插件新增两条 `<style>`（外观样式 + 由 Windows 强调色生成的令牌覆盖）、开启 Mica 时第三条壁纸样式、每个列表至多一条指示条 DOM，以及设置页写入的行内不透明度变量；全部挂在插件的 effect 上。停用插件会移除样式、移除指示条、撤回行内透明度变量并清掉根元素上的皮肤属性，界面恢复原样。

## 构建

`client.js` 由 `src/client-body.js`、`src/selection-bar.js`、`src/opacity.js`、`src/edge-fade.js`、`src/mica.js`、`src/wallpaper.json` 与 `src/winui3.css` 生成（拼接进同一个 factory body）。改动这几个文件后：

```
node build.mjs
node --check client.js
node --test tests/
```

然后在插件管理里把 `include:winui3` 关一次再开一次（或重载页面）让浏览器换新 rev。