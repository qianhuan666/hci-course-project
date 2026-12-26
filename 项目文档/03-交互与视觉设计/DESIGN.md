# 校园全天候健康管家｜整体 UI 设计提案

2026 年 12 月 17 日 · 插画陪伴风 · 第一轮视觉评审

**建议先把「接水回来，提醒还在」这一幕做出辨识度。** 学生确认「刚刚走过」，小伙伴把书签收回，卡片变成「已记一次间歇」，旁边保留「补时长」和「撤销」。角色、动画和数据变化在同一个地方发生，学生可以马上检查系统是否理解对了。

[打开四页交互概念稿](./界面概念稿.html) · [查看手机四页预览](./四页预览.png) · [v0.3 开发基线](../04-开发与运行/校园全天候健康管家-开发基线-v0.3.md) · [团队交付计划](../05-项目计划与复盘/校园全天候健康管家-四人分工与交付计划.md)

概念稿可下载后用浏览器直接打开。数据与时间均为演示样例，刷新复位。用于选择视觉与交互方向，正式应用仍保留当前版本。

## 1. 视觉主题与氛围

**一个校园，四段生活。** 用校园钟楼、草坡、水杉和一只头顶嫩芽的小伙伴串起四个入口。角色暂称「杉团」，名称与造型可由王蓉和组员调整。外形以圆润的米白身体、两片绿叶和橘色挎包为主，轮廓缩小到图标尺寸也能看懂。

当前网页的「今天」已有校园插画，其他三页在 390 像素宽的手机上主要是输入框和按钮。运动页第四个选项独自换行，首页三个「待记录」占据了快速入口上方的空间。建议保留校园和四入口，把三个子页的第一屏改成「场景插画 + 一件可以马上做的事」。角色不单独占一张卡。

| 页面 | 场景与角色 | 首屏首先让人看懂 | 进入任务以后 |
| --- | --- | --- | --- |
| 今天 | 晴天的教学楼，杉团挥手 | 有没有进行中的事，现在想做什么 | 进行中显示「返回活动」。无记录时先给行动入口，今日数据在下方 |
| 学习 | 图书馆窗边，杉团翻开书 | 学了多久，能不能等做完这题 | 准备页可查看今日学习概览并设置任务和提醒。开始后进入全画幅专注页，杉团在窗边陪读。到点只夹一次叶片书签，延后后不反复催促 |
| 运动 | 紫霞湖与三迎桥、操场，杉团系上发带 | 今日运动、本周目标、运动方式和时长 | 开始后进入沉浸页，可选手机计步或视频计数。结束时核对实际时长，成功保存才庆祝 |
| 休息 | 月牙湖，杉团抱枕、入睡、醒来 | 午休小憩、呼吸放松、睡前收尾、记录睡眠 | 午休与呼吸采用沉浸布局，收尾成功后熄灯。晨间恢复亮色，作息待本人确认 |

**和后续数字分身的关系。** 这是可选的插画表现层。动作由已知界面状态或用户点击触发，首版不采集相机、定位和生理信号。正式开发时通过已有 `AvatarPort` 接入，关闭角色后文字、按钮和业务状态仍然完整。

## 2. 色彩与用途

首页与学习页沿用深松绿色文字和主按钮，运动页用橘红强调开始和保存，休息页采用蓝紫色按钮与深蓝文字。天空随场景变色。

**休息页**以月牙湖为全景背景，按清晨、白天、傍晚、夜间切换配色。四个入口在页面内切换，手机竖屏分两行，宽屏横排。午休和呼吸引导隐藏导航，操作区靠下。按时长午休可暂停或延长，指定起身时间时保持原定截止时间。到点提示仅在前台生效。睡眠按醒来日汇总，本周平均值只计算有记录的日期。午休、睡前静音和睡眠记录分别保存。

**运动沉浸页**在手机竖屏时上下排列，横屏和电脑采用左右布局。步行与跑步突出计时和计划进度，深蹲与开合跳优先展示镜像画面、骨架和次数。用户主动开启识别，未开启时只记录时长。暂停、退出沉浸或结束运动都会关闭摄像头。退出沉浸可继续计时，结束运动会先暂停，待用户核对并保存后再返回首页或原学习任务。

```css
:root {
  --bg: #f7f8f3; --bg-rgb: 247,248,243;
  --surface: #ffffff; --surface-alt: #edf5eb; --surface-hover: #e2f0e6;
  --border: #dce6df; --border-hover: #82aa9b;
  --text: #193f38; --text-secondary: #405e56; --text-tertiary: #586e66;
  --accent: #146952; --accent-hover: #0e513f; --accent-rgb: 20,105,82;
  --today: #cceef7; --study: #ffe7b6; --move: #ffcfaf; --rest: #343e73;
  --success: #186948; --warning: #8b4b0a; --error: #ab3636;
}
```

白底提示用深字，深色夜景上用白字。小面积浅绿只用作衬底。选中状态同时带文字、图标或描边。错误信息写清楚能怎么改，例如「醒来早于入睡，请核对日期」。

## 3. 字体与数字

沿用本机中文无衬线字族，无需外部字体请求。可选字体为 [Noto Sans SC](https://fonts.google.com/noto/specimen/Noto+Sans+SC)。插画已经有足够的细节，标题只用纯色。手写体、渐变和重投影不用于提醒、时间或表单。

```css
body { font-family: "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif;
       font-size: 16px; line-height: 1.7; letter-spacing: .02em; }
.timer { font-variant-numeric: tabular-nums; letter-spacing: 0; }
```

| 用途 | 手机 / 桌面字号 | 字重与行高 |
| --- | --- | --- |
| 场景主标题 | 25 / 34 px | 700，1.35 |
| 分区标题 | 18 / 20 px | 650，1.5 |
| 正文和操作 | 15–16 / 16 px | 400–600，1.7 |
| 标签与时间来源 | 13 / 14 px | 500，1.5 |
| 活动计时 | 44 / 64 px | 650，1.15，等宽数字 |

## 4. 组件与文案

| 组件 | 设计约定 | 对应现有代码 |
| --- | --- | --- |
| 场景插画 | 背景、角色、道具分层。标题在独立留白区，插画隐藏后自动收起空间 | `src/features/today/`、`AvatarSlot` |
| 一条主操作 | 让动作词和结果放在一起，例如「走 3 分钟」「继续核对图 3」 | `Page`、`Jump` |
| 时长选择 | 常用分钟数横排，另留自定义。运动类型在窄屏用 2×2 排列，选中后有明显边框 | `features/move`、`features/rest` |
| 书签提醒 | 保留「现在休息」「做完这题」。原有「5 分钟后」「本次静音」放入次级选项 | `features/study` |
| 记录反馈 | 显示事实、来源和恢复入口。「已记 1 次间歇 · 补时长 · 撤销」 | `TimerCard`、`Records` |
| 偏好控制 | 「减少动效」「隐藏伙伴」独立控制，跟随系统减少动效设置 | `Preferences`、`SettingsPage` |

```css
.action, .choice { min-height: 46px; border-radius: 16px; padding: 10px 18px;
  border: 1px solid transparent; font: inherit; font-weight: 600; cursor: pointer; }
.action { background: var(--accent); color: white; }
.choice, .card { background: var(--surface); border: 1px solid var(--border); color: var(--text); }
.card { border-radius: 22px; padding: 20px; }
.choice[aria-pressed="true"], nav a[aria-current="page"] {
  background: var(--surface-hover); color: var(--accent); box-shadow: inset 0 0 0 2px var(--accent); }
nav a { display: grid; place-items: center; min-height: 48px; border-radius: 14px; }
a { color: var(--accent); text-underline-offset: 4px; }
.tag { background: var(--surface-alt); color: var(--text); border-radius: 99px; padding: 4px 10px; }
@media (hover: hover) {
  .action:hover { background: var(--accent-hover); }
  .choice:hover, .card[href]:hover { border-color: var(--border-hover); }
  a:hover { text-decoration: underline; }
}
:focus-visible { outline: 3px solid var(--accent); outline-offset: 4px; }
button:active:not(:disabled) { transform: scale(.98); }
button:disabled { background: var(--surface-alt); color: var(--text-tertiary); cursor: default; }
```

## 5. 布局与任务顺序

**手机、平板和电脑首页**共用铺满视口的和平园插画，昼夜随当前场景切换。问候下方左侧显示校园天气与穿衣建议，右侧显示今日足迹。点学习间歇、运动时长或昨夜睡眠，在两栏下方展开明细。未填写时显示「待记录」，与已确认的零值区分。概览下方直接显示快捷入口，有进行中的任务或到点提醒时优先显示对应操作。活动推荐及调整栏默认关闭，可在「设置 → 提醒与显示」中开启。宽屏上感受和最近记录并排，窄屏依次排列。补记睡眠入口在最近记录旁。

**学习准备页**与专注页共用随时段变化的图书馆窗景。上方展示今日学习时长、学习次数与间歇次数。下方提供「我正坐着」「坐姿提示」「肩颈放松」「使用回顾」四个入口，手机竖屏排成两行，电脑宽屏横排。填写任务、选择休息提醒间隔后可预览提醒时间，再点「开始学习」。任务选填，坐姿提示需单独授权相机。

**学习专注页**在开始学习后隐藏全局导航，横屏左侧放等宽数字计时、任务和提醒，右侧放窗景与杉团。竖屏上方计时，中间陪读，底部操作分两行。日间、黄昏与夜间随本地时间切换。底栏保留坐姿提示、坐着状态、疲劳自评、暂停和结束。退出专注可继续计时并使用便签、短休和其他学习工具。结束学习须二次确认，再返回首页查看本次小结。全屏由用户主动开启，关闭动态效果时仍保留状态变化。

间距按 4、8、12、16、24、32、48 px 取值。单个表单建议上限 560 px，避免桌面上一个分钟输入框横跨整屏。页面切换保持导航位置，进入沉浸式短休后保留退出和提前结束。

```css
.workspace { width: min(1120px, 100%); margin-inline: auto; padding: 24px; }
.columns { display: grid; grid-template-columns: minmax(0,1.6fr) minmax(300px,1fr); gap: 24px; }
.form { width: min(100%,560px); display: grid; gap: 16px; }
```

## 6. 层次与阴影

页面使用暖白底。场景图占据最上层视觉注意力，普通记录用细分隔线。只给可点入口和悬浮菜单加轻影，避免按钮、图标、卡片同时浮起。夜间模式以明度区分层级。

```css
:root { --shadow-card: 0 4px 14px rgba(var(--accent-rgb),.05);
        --shadow-pop: 0 12px 36px rgba(var(--accent-rgb),.14); }
```

## 7. 动效与反馈

采用 **L2 流畅交互**，以本地 SVG 和 CSS 为主。把动效留给「进入、选择、完成」这几个能表达含义的瞬间。正在做题、离屏放松和静音期间保持安静。

| 触发 | 杉团和界面 | 节奏与退出 |
| --- | --- | --- |
| 打开今天 | 挥手，头顶嫩芽轻摆 | 约 800 ms，一次。点角色可重播 |
| 翻到学习 | 翻书，书签滑进页边 | 约 400 ms。点击「做完这题」后书签停住 |
| 核实刚走过 | 书签收回，确认文字出现 | 约 220 ms。撤销按钮保留，不跟着动画消失 |
| 运动确认保存 | 轻跳一下，落下几片彩纸 | 约 600 ms。失败时保留输入，取消庆祝 |
| 进入睡前收尾 | 合眼，灯光渐暗 | 约 500 ms。结束后无循环动作 |

```css
@keyframes arrive { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes wave { 0%,100% { transform: rotate(0); } 30% { transform: rotate(-22deg); } 65% { transform: rotate(14deg); } }
@media (prefers-reduced-motion: no-preference) {
  .scene { animation: arrive 220ms ease-out both; }
  .greet .hand { transform-box: fill-box; transform-origin: 10% 90%; animation: wave 800ms ease-out; }
  .action, .choice { transition: transform 140ms ease-out, background-color 160ms ease; }
}
[data-reduced="true"] *, [data-reduced="true"] *::before, [data-reduced="true"] *::after {
  animation: none !important; transition: none !important; }
```

## 8. 评审与实现边界

1. 所有建议都给出依据。只知道计时 52 分钟时，文案写「学习已计时 52 分钟」。
2. 学生确认起身但没填时长时，只记一次间歇。运动分钟保留未知。
3. 「做完这题」期间学习计时继续，学生可以主动提前休息。
4. 夜间静音与睡眠记录分开，合书不代表入睡。
5. 拒绝建议不会使伙伴伤心、枯萎或扣分。
6. 不要求学生盯着短休动画，也不通过动画强制等待。
7. 时间、错误和撤销入口始终有可读文字。角色消失后仍可独立完成任务。
8. 运动时长允许本人纠正，只有保存成功才出现庆祝反馈。
9. 无感知权限时保留完整手动流程，所有选择都能点按完成。

## 9. 响应式与下一步验证

| 视口 | 布局处理 |
| --- | --- |
| 320–599 px | 单列与底部四导航，外边距 16 px，给底部安全区留白。触摸目标至少 44 × 44 px |
| 600–899 px | 内容居中，快捷入口三列，长任务名允许折行 |
| 900 px 起 | 概念稿用顶栏切换四页，主任务和辅助记录分栏。正式接入时先保留现有侧栏与 HashRouter，比较导航占用和切换效率 |
| 放大文字或减少动效 | 允许卡片增高和控件换行，避免文字压住人物。关动效后直接显示最终状态 |

**先验证学习，再铺开其余页面。** 王蓉在高保真原型中补全「收到提醒 → 做完这题 → 走过了 → 撤销」的状态。要一凡检查文案是否贴近真实场景。杨宇航让真实学生分别试用带伙伴和静态文字的等价任务，交替顺序，记录是否理解延后、是否误以为被监控、独立完成率与打扰感。索南尖措依据结果改造公共样式和学习页，再扩至运动与休息。

概念稿只演示视觉、部分选项和状态变化，不代替 T1–T4 完整原型、真实程序或两轮用户研究。预览图中的记录均为虚构数据。
