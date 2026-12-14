# WinUI 3 / Fluent 控件替换评估（dsh-winui3）

> 口径：本插件是**纯客户端 CSS/JS 皮肤**，只能改外观与轻量行为，不能替换宿主控件的语义/交互逻辑。
> 下表评估「还有哪些宿主控件可以进一步 Fluent 化」，按 收益/风险 排序。✅=已做，🔶=建议下一步，⚠️=需谨慎。

## 已覆盖（现状）

| 控件 | Fluent 目标 | 状态 |
|---|---|---|
| Button（默认/强调/ghost/图标） | Button / AccentButton / SubtleButton | ✅ 本轮修浅色白字白底（特异性排除意图变体） |
| ToggleSwitch | ToggleSwitch | ✅ accent 轨道+白 knob |
| CheckBox / RadioButton | CheckBox / RadioButton | ✅ 原生 accent-color，20×20，不强制裸 role 几何 |
| Slider | Slider | ✅ 原生 range + role=slider thumb，真实不透明度映射 |
| NumberBox / DatePicker | NumberBox / CalendarDatePicker | ✅ tabular-nums + accent 指示器 |
| Menu / ComboBox / Listbox | MenuFlyout / ComboBox | ✅ 单层 Acrylic，内层 _material/_viewport 压制 |
| ToolTip | ToolTip | ✅ 4px 圆角 |
| ScrollBar | ScrollBar | ✅ 圆角 thumb |
| NavigationView 指示条 | NavigationView | ✅ 侧栏+设置轨 600ms 三关键帧；弹层竖条按用户要求移除 |
| 设置/插件页卡片 | SettingsCard / Layer | ✅ 本轮 8b：页签透明+选择卡半透明 |
| 焦点环 | FocusVisual | ✅ 双环 |

## 建议下一步（🔶 收益高、CSS-only 风险低）

| 控件 | 宿主现状 | Fluent 目标 | 做法 | 风险 |
|---|---|---|---|---|
| **SelectorBar / TabView**（对话/轨迹/上下文/编队；已安装/插件市场/发现/MCP） | 宿主 pill/下划线混用 | Fluent SelectorBar：选中项 accent 下划线 + 14px semibold | 统一 `[role=tab]`/`_tab` 选中态下划线与字重 | 低 |
| **ProgressRing / ProgressBar**（加载圈、底部百分比环） | 宿主自定义环 | Fluent ProgressRing：accent 弧、2px 轨 |  restyle SVG stroke / conic-gradient 为 accent | 低 |
| **Badge / Tag**（Beta、实验性 pill） | 宿主灰/蓝 pill | Fluent Badge：浅 accent 底 + accent 字、4px | `[class*=_badge]/_tag` 配色 | 低 |
| **InfoBar**（处理失败/警告横幅） | 宿主红字块 | Fluent InfoBar：severity 色底 + 图标 + 8px | `[class*=_error]/_banner` 配色圆角 | 低 |
| **MenuBar**（顶部 应用/编辑） | 宿主文本菜单 | Fluent MenuBar：hover 浅底、4px | 顶部 menu 触发器 hover | 低 |

## 需谨慎（⚠️ 收益中、可能干扰宿主）

| 控件 | 说明 | 风险 |
|---|---|---|
| TreeView 展开-chevron | 侧栏工作区折叠箭头可换 Fluent ChevronRight 旋转动画 | 中：宿主自带动画，叠加易冲突 |
| CommandBar 溢出 | 右上图标条可加 Fluent 溢出省略 | 中：需 JS 测量，纯 CSS 难 |
| TeachingTip | 引导气泡可换 Fluent TeachingTip 箭头 | 中：定位逻辑在宿主 |
| 壁纸渲染 Mica | 无需壳层补丁；构建时壁纸快照 + 不透明根 + 统一高斯模糊 | 低：快照不随系统壁纸自动更新 |

## 不建议替换

- **RatingControl / ColorPicker / PipsPager**：宿主未使用，无的放矢。
- **控件语义/键盘逻辑**（如 listbox 的 aria-selected 指针行为）：属宿主交互，皮肤只改外观；本轮已用「移除弹层竖条」规避而非改写宿主逻辑。

## 结论

下一步优先做 **SelectorBar、ProgressRing、Badge、InfoBar** 四个纯 CSS、低风险、视觉收益明显的 Fluent 化；其余保持现状或单独授权。