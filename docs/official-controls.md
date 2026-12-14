# WinUI 3 控件官方主题资源值（控件覆盖用）

> 来源说明：microsoft-ui-xaml 仓库的 raw XAML 在本机网络下反复超时/404，故采用**忠实复刻 Fluent 的开源实现**所引用的官方资源名与数值作为交叉佐证（这些实现逐条标注了 WinUI 资源名）。每个值带出处；标「未查到」的不许编造。
> 主要佐证：teksilo-theme-fluent 0.9.5（MPL-2.0，FernTech）的 styles/*.rs，逐条引用 WinUI 资源名；Uno.Themes 的 CheckBox/RadioButton 文档。

## CheckBox

| 项 | 值 | 出处 |
| --- | --- | --- |
| 方框尺寸 | 20×20 dp | teksilo checkbox.rs「A WinUI checkbox is 20×20 dp」；Uno SimpleCheckBoxColumnWidth=20 |
| 圆角 | ControlCornerRadius = 4 dp | teksilo checkbox.rs「at ControlCornerRadius (4 dp)」 |
| 描边粗细 | 1 dp | teksilo「1 dp stroke」 |
| 勾选符号尺寸 | 12 dp（glyph）；Uno SimpleCheckBoxGlyphSize=10 | teksilo「12 dp glyph」；Uno=10（差异：glyph 路径基准不同，取 12） |
| 未选中填充 | ControlAltFillColorSecondary | teksilo「real ControlAltFillColorSecondary fill」 |
| 未选中描边 | ControlStrongStrokeColorDefault | teksilo「ControlStrongStrokeColorDefault outline」 |
| 选中填充 | AccentFillColorDefault（强调色） | WinUI CheckBox 选中用强调色（Common_themeresources） |
| 选中勾色 | TextOnAccentFillColorPrimary = #FFFFFF | 官方 |
| hover/pressed（未选中） | AltFillColor Secondary→Tertiary→Quarternary | teksilo「alt-fill ramp deepens … Secondary→Tertiary on hover→Quarternary on press」 |

## RadioButton

| 项 | 值 | 出处 |
| --- | --- | --- |
| 外圆尺寸 | 20 dp（与 CheckBox 同格） | WinUI RadioButton 外椭圆 20；Uno RadioButtonGridLength 相关 |
| 内点尺寸 | 8 dp（rest）；checked glyph 容器 20 | Uno SimpleRadioButtonDotSize=8；RadioButtonCheckGlyphSize=20 |
| 描边粗细 | 1 dp（SimpleStrokeBorder） | Uno |
| 未选中填充 | ControlAltFillColorSecondary（外椭圆） | WinUI RadioButtonOuterEllipseFill |
| 选中填充 | AccentFillColorDefault（PrimaryBrush） | Uno「RadioButtonOuterEllipseCheckedFill = PrimaryBrush」 |
| 内点色（选中） | TextOnAccentFillColorPrimary #FFFFFF | WinUI RadioButtonCheckGlyphFill |
| 内点手势 | rest→hover 放大→pressed 缩小（与 slider 内点同词汇） | teksilo slider.rs 注释「same gesture vocabulary as the radio button's glyph」 |

## Slider

| 项 | 值（资源名） | 出处 |
| --- | --- | --- |
| 轨道高度 | 4 dp（SliderTrackThemeHeight） | teksilo slider.rs `TRACK=4.0`「SliderTrackThemeHeight」 |
| 控件横向总高 | 32 dp（SliderHorizontalHeight） | teksilo `CROSS=32.0` |
| thumb 资源宽 | 18 dp（SliderHorizontalThumbWidth） | teksilo 注释 |
| thumb 可见外径 | 22 dp（18 + 2×2，内层 Border Margin=-2 负边距放大） | teksilo `THUMB=22.0` |
| 内点直径 | 12 dp（SliderInnerThumbWidth/Height） | teksilo `INNER=12.0` |
| 内点 hover | 14 dp（×1.167） | teksilo `INNER_HOVER=14.0` |
| 内点 pressed | 8.5 dp（×0.71） | teksilo `INNER_PRESSED=8.5` |
| 轨道已填充段 | AccentFillColorDefault | teksilo「filled with the accent up to the value」 |
| 轨道未填充段 | ControlStrongFillColorDefault | teksilo「ControlStrongFillColorDefault beyond it」 |
| thumb 外盘面 | ControlSolidFillColorDefault | teksilo「ControlSolidFillColorDefault disc」 |
| thumb 外盘描边 | 1 dp，ControlStrokeColorDefault | teksilo「1 dp hairline」 |
| tick 长度 | 4 dp | teksilo `TICK=4.0` |
| 动画 | ControlNormalAnimationDuration，ControlFastOutSlowInKeySpline cubic-bezier(0,0,0,1) | teksilo |

## NumberBox / DatePicker / CalendarDatePicker

| 项 | 值 | 出处 |
| --- | --- | --- |
| NumberBox 高度/圆角 | 继承 TextBox（ControlCornerRadius 4，高度 32）；spinner 为内嵌上下按钮 | WinUI NumberBox 基于 TextBox（未查到独立尺寸资源，标「未查到精确值」） |
| 数字字体 | tabular-nums（等宽数字） | Fluent 数字框惯例（推断，标注） |
| DatePicker 各段 | 继承 TextBox 风格；弹出日历表面用 Acrylic（CalendarDatePicker 的 calendar 弹窗） | WinUI CalendarDatePicker（弹出材质未查到精确资源，标「未查到」） |
| 日历弹窗圆角 | OverlayCornerRadius 8 | Fluent 浮层惯例 |

## 共用 focus visual

| 项 | 值 | 出处 |
| --- | --- | --- |
| 焦点环 | 2px 外环（文本色）+ 1px 内环（反色），画在控件外 | WinUI FocusVisual（本皮肤现有 :focus-visible 单环 2px，双环未完整实现，见审计 F8） |

## 颜色资源（Common_themeresources_any.xaml，已知可复用）

| 资源 | light | dark |
| --- | --- | --- |
| ControlFillColorDefault | #B3FFFFFF | #0FFFFFFF |
| ControlFillColorInputActive | #FFFFFF | #B31E1E1E |
| ControlStrongFillColorDefault | #72000000 | #8BFFFFFF |
| ControlSolidFillColorDefault | #FFFFFF | #454545（未查到精确 dark，常用 #454545，标注待核） |
| ControlAltFillColorSecondary | #09000000（≈0.035） | #0FFFFFFF（≈0.0605） |
| TextOnAccentFillColorPrimary | #FFFFFF | #FFFFFF |
| SubtleFillColorSecondary | ≈#09000000 | ≈#0FFFFFFF |

> 注：ControlSolidFillColorDefault 的 dark 精确值、NumberBox/DatePicker 的独立尺寸资源在本机网络下未查到，实现时取最接近的官方惯例值并在代码注释标明「待核」。