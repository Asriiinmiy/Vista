---
name: Vista 望野
description: 白底旅行杂志与私人摄影手帐
colors:
  action: "#34668b"
  selected: "#e6f0f8"
  bg: "#fff"
  paper: "#fff"
  ink: "#192e40"
  dim: "#516578"
  mist: "#f6f9fc"
  line: "#dee7ee"
  parchment: "#f8f4eb"
  rust: "#984425"
  apricot: "#f6e8ce"
  cream: "#fff9ea"
  memo-blue: "#dfedf4"
  memo-ink: "#313d45"
  warning-bg: "#fceade"
  action-hover: "#244865"
typography:
  display:
    fontFamily: "Georgia, 'Songti SC', 'Noto Serif CJK SC', SimSun, serif"
    fontSize: "clamp(44px, 4.2vw, 64px)"
    fontWeight: 500
    lineHeight: 1.28
    letterSpacing: "0.055em"
  headline:
    fontSize: "32px"
    lineHeight: 1.42
  title:
    fontSize: "24px"
    lineHeight: 1.42
  body:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "16px"
    lineHeight: 1.65
  meta:
    fontSize: "14px"
  folio-date:
    fontFamily: "Georgia"
    fontSize: "clamp(48px, 5vw, 78px)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.04em"
  prose:
    fontSize: "17px"
    lineHeight: 1.9
    letterSpacing: "0.015em"
rounded:
  radius: "7px"
  field: "7px"
  date: "6px"
  spread: "4px"
  print: "1px"
  dialog: "18px"
spacing:
  row: "12px"
  stack: "18px"
  gap: "24px"
  section: "40px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.bg}"
    rounded: "{rounded.field}"
    padding: "9px 18px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  button-soft:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.action}"
    rounded: "{rounded.field}"
    padding: "9px 18px"
  button-outline:
    textColor: "{colors.action}"
    rounded: "{rounded.field}"
    padding: "9px 18px"
  button-danger:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.rust}"
    rounded: "{rounded.field}"
    padding: "9px 18px"
  input:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "10px 12px"
  navigation-active:
    textColor: "{colors.action}"
    height: "80px"
  chip-selected:
    textColor: "{colors.action}"
    padding: "0 15px"
  journal-date:
    textColor: "{colors.action}"
    backgroundColor: "{colors.selected}"
    padding: "0 18px"
    rounded: "{rounded.date}"
  memo-apricot:
    textColor: "{colors.memo-ink}"
    backgroundColor: "{colors.apricot}"
    padding: "13px 18px"
  print:
    backgroundColor: "{colors.paper}"
    padding: "8px 8px 15px"
    rounded: "{rounded.print}"
---

# Vista 望野 · 山海旅行手记

## Overview

**白底旅行杂志与私人摄影手帐**

在发现页，先看风景，再读照片下方的现场观察。在行程页，先看下一程和出门时间。私人手帐像摊开的相册，让同一天的照片、地点和原话留在一起。

品牌配置见 [brand.ts](../frontend/src/brand.ts)。[山谷标记](../frontend/public/ridge.svg) 用三片蓝色切面勾出 V。桌面以 Vista 为主，望野小字相随。空间不足时保留完整的可访问名称。浏览器标题按页面名、品牌和「山海旅行手记」排列。

- 白底用照片尺寸、字级和留白分组。
- 湖蓝标出可操作项，选中项另有字重、指示线或状态标记。
- 米白纸面只在私人记录中成片出现。

## Colors

[style.css](../frontend/src/style.css) 定义全局变量。[home.css](../frontend/src/home.css) 和 [trip.css](../frontend/src/trip.css) 负责专题和行程。[main.ts](../frontend/src/main.ts) 随后载入 [edition.css](../frontend/src/edition.css) 和 [journal.css](../frontend/src/journal.css)，核对最终样式时要计入这两层覆盖。

| 用途 | 变量与处理 |
| --- | --- |
| 阅读 | `--bg` 与 `--paper` 都是白底。标题、正文和车次用 `--ink`，来源、时刻和辅助说明用 `--dim` |
| 操作 | `--action` 用在主按钮、链接与活动线。日期选中底用 `--selected`，说明区和快记字段用 `--mist` |
| 边界 | `--line` 用于分隔。普通输入框和描边按钮另用较深的 `#7a90a2` |
| 警示 | `--rust` 搭配浅暖底，写清冲突、失败原因或删除动作 |
| 手帐 | `--parchment` 是内页底色。便签按 `.blue`、`.cream`、`.apricot` 设置局部 `--memo`，分别对应 memo-blue、cream、apricot |

## Typography

正文优先苹方、微软雅黑或 Noto Sans CJK SC。短专题标题和手帐书名使用 `--serif`，中文落在宋体系列。日期与时刻采用等宽数字，手帐日期使用 Georgia。字标 Vista 在桌面为粗体 38px，在窄屏为 31px。

| 层次 | 桌面 | 不宽于 860px |
| --- | --- | --- |
| 专题标题 | 44–64px | 30–43px，480px 及以下为 27–36px |
| 默认三级标题 | 32 / 24 / 18px | 25 / 21 / 17px |
| 正文与辅助说明 | 16 / 14px | 15 / 13px |
| 手帐书名、记录时间、正文 | 30 / 24 / 17px | 22 / 21 / 16px |
| 快记正文 | 17px，行距 34px 对齐横线 | 同桌面 |

## Layout

内容居中，常规宽度 90%，上限 1280px。横向同组间隔 12px，纵向表单间隔 18px，网格间隔 24px，章节间距 40px。1120px 及以下内容宽 93%，网格间隔收至 18px。860px 及以下两侧各留 18px，网格间隔 16px，章节间距 26px。570px 及以下页边距收至 16px。

- **发现与近况**　专题横幅左下排标题和地点，右下手动切换。按湖面、雪线和日落分别设裁切焦点。横幅下紧接同一景点最近三小时的最新一条观察，保留点位、相对时间和示意说明。无记录时显示时间范围。进入近况详情后按景点记住筛选和展开状态。下方笔记从宽屏四列收至三列，再收至手机两列。
- **目的地与搭子**　目的地照片桌面略宽，手机改竖幅。招募用横图，先列日期和空余人数，再看兴趣、费用和报名状态。申请、审核和成员权限沿用原流程。
- **行程与助手**　桌面以 22% 日期栏、弹性时间轴和 27% 详情栏并排，栏距 3%。1100px 及以下收为两栏，860px 及以下日期横排、时间轴单列。下一程突出出门时间和车次。确认变更前并列核对原安排、替换时段与下一程，保留锁定和冲突提示。
- **手帐与个人页**　书架四列，窄屏两列。个人页先展示封面与最近记录。手帐内页按 1 比 1.04 分栏，左侧是日期、地点与代表照，右侧按发生时间排列。860px 及以下改为单页纵读，保留横向日期栏和上下日操作。

## Elevation & Depth

普通列表用间隔和细线组织。弹窗与浮动提示使用 `--shadow`（`0 12px 42px #0c24451c`）。手帐以书脊明暗和纸边区分左右页，相纸叠加两层轻影，便签只留一层浅影。半透明胶带贴在白边上，可换边或取消。日期章可关闭，正文始终保持水平。

## Shapes

图片和字段通常用 7px 圆角。手帐内页收至 4px，相纸收至 1px。日期按钮为 6px，头像与独立图标按钮用圆形。弹窗圆角 18px，手机底部面板只保留上方圆角。行程节点用细线串联，票宿和预算用局部虚线。

## Components

### 导航与操作

桌面导航高 80px，当前栏目加粗并带 24 × 3px 指示线。手机顶栏高 62px，底部固定五个入口，加号打开发布菜单。筛选条可横向滚动，当前项加粗并带 2px 下划线。手帐日期用雾蓝底和 `aria-current="date"`，小圆点表示当天有记录。图标来自 lucide-vue-next。

### 图片浏览、工具入口和空状态

- 顶栏用书本表示私人手帐，信封表示消息，未读状态使用圆点和可访问说明。桌面悬停和键盘聚焦时提供文字提示。低频操作、含义不明确的图标和发布范围仍用文字说明。
- [照片浏览组件](../frontend/src/components/PhotoGallery.vue) 用于攻略、现场图和手帐当天的照片。切换时保持原图直到下一张可用，再以约半秒的轻微虚化与淡入完成交接。页码在右上角短暂显示，1.3 秒后淡出。单张图省略翻页控件。手机允许水平滑动、正常上下滚动和浏览器双指缩放。键盘可用方向键和 Esc。减少动效偏好下立即换图。
- [空状态组件](../frontend/src/components/QuietState.vue) 区分没有新近况、没有个人内容和没有匹配结果。景区使用「风景还在路上～」与原创山水线稿，补充时间范围和查看更早记录的操作。暂无分享并不代表现场没有游客。个人收藏、招募、笔记和信箱分别解释内容来源。权限、存储失败和时间冲突保持直白。

主按钮用于提交，悬停时加深。雾蓝底与描边按钮承接次要操作，危险操作写明后果。按钮按下缩至 97%，禁用时不透明度 55%。常规触控目标至少 44 × 44px。键盘焦点为 3px 蓝色轮廓，滚动条内的按钮向内绘制焦点。默认过渡 200ms，开启减少动效时关闭动画与过渡。

### 表单与弹窗

常规输入使用 16px 字、最小高度 46px。原生对话框支持 Esc，打开时锁定背景滚动，标题栏吸顶。手机底栏、浮动提示和表单操作区留出安全区。票宿保存栏贴底，快记保存按钮留在滚动区上方。快记在桌面从右侧打开，宽 510px，570px 及以下铺满视口。

### 记录与发布

| 入口 | 提交动作 | 读者 |
| --- | --- | --- |
| 记一笔 | 保存到手帐 | 仅当前账号 |
| 发近况 | 发布近况 | 查看景区近况的人 |
| 写笔记 | 发布笔记 | 社区读者 |

行程与手帐切换保留所选日期。从行程节点打开时预填地点，可自行改写。没有明确归属时可先放入「零散随记」。封面优先用自选照片，其次用第一张记录照片，纯文字手帐保留远山线条。改手帐书名不影响行程名。

文字、照片或有内容的便签任一项即可保存。每笔最多 9 张，单张不超过 15 MB，支持 JPG、PNG、WebP。相纸按照片比例展示，可放大查看。单图占整行，双图并置，多图突出主图。正文和独立便签跨栏，便签可选窄条或方形，高度随内容增长。点按便签进入编辑，用按钮调整块顺序，删除照片时关联便签转为独立。最近一次删除可在 15 秒内撤销。

## Do's and Don'ts

### Do

- **Do** 把点位、时间和演示来源放在观察原文旁。
- **Do** 在保存前显示「仅自己可见」，写入失败时保留输入并说明原因。
- **Do** 用文本和图标说明锁定、冲突与审核状态。

### Don't

- **Don't** 自动轮换专题，或用统一滤镜改变摄影色彩。
- **Don't** 用满版色块、胶囊标签和卡片边框切碎日程。
- **Don't** 将私人手帐写入公开行程副本、群聊、社区或助手输入。

## 参考与独立创作

本轮参考、取舍与验收记录见 [UI 改版与手帐验收](vista-ui-review.md)，页面示例见[改版后截图](ui/after/)。上一版从 [Siteinspire 旅行分类](https://www.siteinspire.com/websites/category/travel) 和 [Trippin](https://www.siteinspire.com/website/8763-trippin) 的公开分类与编辑说明提炼旅行选题，参考 [Travel Planner App](https://dribbble.com/shots/26783573-Travel-Planner-App) 和 [WANDER](https://dribbble.com/shots/27729580-WANDER-Travel-Planner-App-UI-Concept) 的日程与移动端说明。未完整查看这些案例的原始大图。界面与标记独立实现，未导入他站代码或设计稿。摄影来源见[本地摄影清单](photos.md)。

## 未登录演示的边界与运行

本节描述本地演示模式。登录账号采用独立服务端数据，参见 [实际接口与数据边界](backend.md) 和 [功能清单](requirements.md)。

从项目根目录依次执行 `npm --prefix frontend ci` 和 `npm --prefix frontend run dev -- --host 127.0.0.1`。首次初始化生成四位用户、三片区域八处景点、十一篇笔记、五条招募和两份基础行程。演示账号 A 另有白沙行程及首次初始化的两天四笔手帐。人物、班次、观察和社区互动均为演示。首图优先加载，列表按需加载，公共图片不可用时回退到自绘的 `fallback.svg`。正式接入前需替换点位示意和模拟头像。

- [clock.ts](../frontend/src/clock.ts) 处理时区。[store.ts](../frontend/src/store.ts) 用 Pinia 管理角色和时钟，每 10 秒及窗口重新获得焦点、页面恢复可见时检查提醒。过期事件只记入消息，关闭页面后无法保证按时送达。固定时钟需手动推进。
- [repository.ts](../frontend/src/repository.ts) 沿用 localStorage 的 `Vista:v1` 和 IndexedDB 的 `Vista:photos`。缺少现行记录时才读 `trip-moment:v1`，旧库图片按需复制。未知版本保留原记录并进入临时会话。重置会替换基础演示数据并清理公共图片库。
- [journal.ts](../frontend/src/journal.ts) 按 `Vista:journal:v1:<ownerId>` 分存记录、封面、草稿和最近删除项。发生日期、当地时间、时区和地点快照独立于行程节点。按发生日期归页，最近记录按编辑时间排序。旅程不可访问时，记录显示在零散随记。版本冲突或其他窗口已更新时停止覆盖。
- 手帐照片以 Blob 存入 `Vista:photos:journal`，读取时核对账号前缀。[JournalPhoto.vue](../frontend/src/components/JournalPhoto.vue) 在预览切换或卸载时释放对象 URL。清理前检查记录、草稿、封面与可撤销项的引用。重置公共演示数据不会清除私人手帐。上传原图可能含定位等元数据，请使用示例图片。分享手帐时仅复制明确选中的内容，经预览确认后生成独立作品。
- `community.ts` 处理近况与审核，`travel.ts` 处理票宿、脱敏与提醒，`planning.ts` 提供规则模板与单日替换。助手依据地点、天数、晚起偏好或指定备选生成方案，支持修订和重试。价格与时间未知时保留待补充状态。没有实时价格、预算求解、路况或开放状态判断。
- 角色隔离用于同一浏览器内的顺序演示。登录模式下服务端逐请求校验账号及资源权限。天气、公告、预订、支付、模型、对象存储、外部推送及管理端仍未接入。