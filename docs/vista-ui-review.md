# Vista 望野 · UI 改版与手帐验收

## 改版前

工作目录 D:/Vista。没有 Git 工作树或额外的 AGENTS.md。使用已有 Vue 3、Vite、Pinia、Router、Luxon 及本地仓储，开发服 http://127.0.0.1:5173。无登录页、manifest、真实 API 或旧手帐页。先在独立 Chrome 上下文用 A 林野、2026-12-13 09:40 北京时间，行程票宿用列车 08:59 演示，页面顶部，四个尺寸逐页截图。16 个页面和弹窗 × 4，见 [改前目录](ui/before/)。复核上次 Impeccable critique 的 26/40 与 F1–F16。技术 audit 基线如下。

| 维度 | 得分 | 证据 |
|---|---|---|
| 无障碍 | 2/4 | 原生 dialog、Esc、键盘焦点可用。选中主题和日期只有颜色与样式，点赞只读出数字 |
| 性能 | 3/4 | 首图优先、WebP、路由拆包，上传图 URL 直到重置才统一释放 |
| 主题 | 2/4 | 语义变量与局部写死的绿色并存，背景与控件争夺视线 |
| 响应式 | 3/4 | 360 至 1440 均无整页溢出，390 首页仍有 2 个可点元素某一边不足 44px |
| 实现一致性 | 2/4 | 近况跨页丢失筛选，助手允许改过去时段，个人页被设置占据 |
| 合计 | 12/20 | 需要系统性调整。源码 detect 为 []，不代表交互已合格 |

### 五项优先调整

| 页面和位置 | 证据 | 影响 | 调整 | 验证 |
|---|---|---|---|---|
| P1 发现专题与近况 | 三条记录被等高边框容器包围，首条没有相对时间。手机隐藏来源，点首条会滚过地点名称 | 新鲜度与实拍属性容易误判 | 横幅接一条主观察，显示演示与相对时间，单独设置日落焦点 | 切三专题，比对地点和图注，点首条仍看得到地点 |
| P1 助手与变更预览 | 08:59 仍把 07:00–08:15 排进备选，默认文案称 10:30 为下午的车，双主按钮 | 可能保存过时计划 | 过滤已结束事件，明确日期、前后时段和下一程，单主操作 | 检查过去、未来、无匹配和锁定场景 |
| P1 近况点位和反馈 | 取消助手后点位恢复全部，取消补发仍计数 | 比较失真 | 按景点记忆筛选和展开状态，提交后才确认变化 | 返回核对北岸 1 小时，Esc 检查计数 |
| P2 行程和招募 | 下一程深绿大块、浅绿助手与日期争抢，招募 1/2 人需换算 | 赶车与报名判断慢 | 白底大数字、精简票据、剩余人数直接写出 | 四种尺寸比较出门时间、锁定车次和名额 |
| P2 我的和发布 | 个人页首屏整块设置，弹窗三个同色动作，没有私密选项 | 难找个人内容、可能误发 | 个人页先放手帐和最近记录，私密与公开动作分别说明 | 手机加号和切角色检查 |

其他观察：目的地有两行“全部”，缺少分类名。旅行列表留空一整列。搜索结果地点次行缺点位。票宿编辑首屏无保存，消息行宽过大。保留详情大图、组内权限、观察时间排序、可关闭弹窗及出门计算规则。执行顺序为 harden、clarify、layout、adapt、polish。

## 参考与方向

访问以下页面，以可读的页面结构、作者说明与色板为依据。Dribbble 三份作品未稳定取得完整原图，不声称复刻或看过整套设计稿。[Behance](https://www.behance.net/search/projects/travel%20journal%20app) 返回访问错误，[YAMAP](https://yamap.com/search/activities) 需要人机验证，未作为证据。

| 界面 | 主参考 | 局部参考 | 取舍 |
|---|---|---|---|
| 发现、笔记 | [TRANSIT](https://transit.jp/) | [Visit Finland](https://www.visitfinland.com/en/)、[Siteinspire](https://www.siteinspire.com/websites/category/travel) | 地点摄影、期刊节奏、冷色留白，去掉营销与订阅入口 |
| 目的地、近况、搭子 | [Web Design Clip 旅行](https://webdesignclip.com/category/travel/) | [Dribbble Travel App](https://dribbble.com/tags/travel-app) | 照片图注紧邻、地点线索、移动筛选。保留观察原话，不给出天气推论 |
| 行程、助手、消息 | [Wanderlog](https://wanderlog.com/) | [Visit Finland](https://www.visitfinland.com/en/) | 按日期关联地点和票宿，去掉地图及预订、营销区域 |
| 手帐与我的 | [Victoria Grinevich](https://dribbble.com/shots/26772110-Travel-Journal-Mobile-App) | [10am Space](https://dribbble.com/shots/27656369-Travel-Journey-App)、[Vintage Postcard Journal](https://dribbble.com/shots/27263101-Travel-Mobile-App-UI-Vintage-Postcard-Journal-Retro) | 时间叙事、白边照片、胶带和日期章。保留正文字向，避免满幅纹理和公开共享 |

Taste 的 place 场景用近邻的 hotel 检索，取得白底深墨、衬线主标题的组合。UI UX Pro Max 的设计系统与 Vue 检索提供非对称网格、语义控件、状态同步及低动效建议。按任务固定的白底冰川蓝与中文字体执行，舍弃橙粉强调、滚动营销模板与预订模式。

## 改版后与截图

[离线界面对照页](ui/index.html) 可切换 20 个场景和四个视口，图片均可打开原图。开发服的 [发现](http://127.0.0.1:5173/discover)、[旅行](http://127.0.0.1:5173/trips)、[手帐](http://127.0.0.1:5173/journals) 可直接体验。示例均为虚构记录和示意摄影，数据独立于日常浏览器。

| 页面 | 1440 × 900 | 1024 × 768 | 390 × 844 | 360 × 800 |
|---|---|---|---|---|
| 发现 | [前](ui/before/discover-1440.png) / [后](ui/after/discover-1440.png) | [前](ui/before/discover-1024.png) / [后](ui/after/discover-1024.png) | [前](ui/before/discover-390.png) / [后](ui/after/discover-390.png) | [前](ui/before/discover-360.png) / [后](ui/after/discover-360.png) |
| 景区此刻 | [前](ui/before/place-1440.png) / [后](ui/after/place-1440.png) | [前](ui/before/place-1024.png) / [后](ui/after/place-1024.png) | [前](ui/before/place-390.png) / [后](ui/after/place-390.png) | [前](ui/before/place-360.png) / [后](ui/after/place-360.png) |
| 找搭子 | [前](ui/before/mates-1440.png) / [后](ui/after/mates-1440.png) | [前](ui/before/mates-1024.png) / [后](ui/after/mates-1024.png) | [前](ui/before/mates-390.png) / [后](ui/after/mates-390.png) | [前](ui/before/mates-360.png) / [后](ui/after/mates-360.png) |
| 旅行列表 | [前](ui/before/trips-1440.png) / [后](ui/after/trips-1440.png) | [前](ui/before/trips-1024.png) / [后](ui/after/trips-1024.png) | [前](ui/before/trips-390.png) / [后](ui/after/trips-390.png) | [前](ui/before/trips-360.png) / [后](ui/after/trips-360.png) |
| 行程时间轴 | [前](ui/before/trip-1440.png) / [后](ui/after/trip-1440.png) | [前](ui/before/trip-1024.png) / [后](ui/after/trip-1024.png) | [前](ui/before/trip-390.png) / [后](ui/after/trip-390.png) | [前](ui/before/trip-360.png) / [后](ui/after/trip-360.png) |
| 票宿录入 | [前](ui/before/hotel-1440.png) / [后](ui/after/hotel-1440.png) | [前](ui/before/hotel-1024.png) / [后](ui/after/hotel-1024.png) | [前](ui/before/hotel-390.png) / [后](ui/after/hotel-390.png) | [前](ui/before/hotel-360.png) / [后](ui/after/hotel-360.png) |
| 旅行助手 | [前](ui/before/assistant-1440.png) / [后](ui/after/assistant-1440.png) | [前](ui/before/assistant-1024.png) / [后](ui/after/assistant-1024.png) | [前](ui/before/assistant-390.png) / [后](ui/after/assistant-390.png) | [前](ui/before/assistant-360.png) / [后](ui/after/assistant-360.png) |
| 变更预览 | [前](ui/before/change-1440.png) / [后](ui/after/change-1440.png) | [前](ui/before/change-1024.png) / [后](ui/after/change-1024.png) | [前](ui/before/change-390.png) / [后](ui/after/change-390.png) | [前](ui/before/change-360.png) / [后](ui/after/change-360.png) |
| 目的地 | [前](ui/before/places-1440.png) / [后](ui/after/places-1440.png) | [前](ui/before/places-1024.png) / [后](ui/after/places-1024.png) | [前](ui/before/places-390.png) / [后](ui/after/places-390.png) | [前](ui/before/places-360.png) / [后](ui/after/places-360.png) |
| 笔记 | [前](ui/before/note-1440.png) / [后](ui/after/note-1440.png) | [前](ui/before/note-1024.png) / [后](ui/after/note-1024.png) | [前](ui/before/note-390.png) / [后](ui/after/note-390.png) | [前](ui/before/note-360.png) / [后](ui/after/note-360.png) |
| 招募详情 | [前](ui/before/mate-1440.png) / [后](ui/after/mate-1440.png) | [前](ui/before/mate-1024.png) / [后](ui/after/mate-1024.png) | [前](ui/before/mate-390.png) / [后](ui/after/mate-390.png) | [前](ui/before/mate-360.png) / [后](ui/after/mate-360.png) |
| 小组 | [前](ui/before/group-1440.png) / [后](ui/after/group-1440.png) | [前](ui/before/group-1024.png) / [后](ui/after/group-1024.png) | [前](ui/before/group-390.png) / [后](ui/after/group-390.png) | [前](ui/before/group-360.png) / [后](ui/after/group-360.png) |
| 我的 | [前](ui/before/me-1440.png) / [后](ui/after/me-1440.png) | [前](ui/before/me-1024.png) / [后](ui/after/me-1024.png) | [前](ui/before/me-390.png) / [后](ui/after/me-390.png) | [前](ui/before/me-360.png) / [后](ui/after/me-360.png) |
| 消息 | [前](ui/before/inbox-1440.png) / [后](ui/after/inbox-1440.png) | [前](ui/before/inbox-1024.png) / [后](ui/after/inbox-1024.png) | [前](ui/before/inbox-390.png) / [后](ui/after/inbox-390.png) | [前](ui/before/inbox-360.png) / [后](ui/after/inbox-360.png) |
| 搜索 | [前](ui/before/search-1440.png) / [后](ui/after/search-1440.png) | [前](ui/before/search-1024.png) / [后](ui/after/search-1024.png) | [前](ui/before/search-390.png) / [后](ui/after/search-390.png) | [前](ui/before/search-360.png) / [后](ui/after/search-360.png) |
| 发布 | [前](ui/before/publish-1440.png) / [后](ui/after/publish-1440.png) | [前](ui/before/publish-1024.png) / [后](ui/after/publish-1024.png) | [前](ui/before/publish-390.png) / [后](ui/after/publish-390.png) | [前](ui/before/publish-360.png) / [后](ui/after/publish-360.png) |
| 手帐封面 | [新增](ui/after/covers-1440.png) | [新增](ui/after/covers-1024.png) | [新增](ui/after/covers-390.png) | [新增](ui/after/covers-360.png) |
| 手帐内页 | [新增](ui/after/journal-1440.png) | [新增](ui/after/journal-1024.png) | [新增](ui/after/journal-390.png) | [新增](ui/after/journal-360.png) |
| 快记编辑器 | [新增](ui/after/editor-1440.png) | [新增](ui/after/editor-1024.png) | [新增](ui/after/editor-390.png) | [新增](ui/after/editor-360.png) |
| 手帐整页 | [新增](ui/after/spread-1440.png) | [新增](ui/after/spread-1024.png) | [新增](ui/after/spread-390.png) | [新增](ui/after/spread-360.png) |

改前 64 张，改后 76 张视口截图和 4 张手帐长图。长图使用浏览器 fullPage，单独隐去固定底栏以连续展示正文。常规手机截图保留实际底栏，其他页面保持改版前相同的演示账号、时钟、尺寸与滚动位置。测试脚本为 [review.mjs](../frontend/test/review.mjs)，重跑使用 `npm.cmd --prefix frontend run review`。改前证据来自修改源码前的运行，执行新版脚本不能重建旧界面。

### 两轮自查与修正

1. [第一轮截图](ui/round1/) 核对主流程。将挤在同一行的地区、主题拆开，保留两组筛选各自的选中态。票宿弹层固定保存操作，助手小屏提交区避开底栏。重新安排手帐日期导航与左右页间距。双图调整焦点以露出小狗，手机也按原顺序并置，图注和纸条独立向下流动。发布近况、笔记和私密手帐使用不同动词。
2. [第二轮截图](ui/round2/) 比对窄屏、平板、宽屏和整页。增加不同点位的首条观察摘要，修正窄屏日期栏、跨日查看和纵向滚动误切日。快记写图失败时需重选或明确跳过，避免掉图后误报成功。连续保存、删除时复现两个提示争抢点击，改为优先撤销删除，按钮按压时保持居中。
3. Impeccable 检测 `detect --json frontend/src` 返回空列表。Impeccable 独立视觉复核初评为 fix。移除专题照片上压住船只的眉题和行程多余色条，导航链接采用 Lucide 图标。封面按地点与标题分行，增加独立地点小字，优先作者的原地点快照，空白册只取允许查看的计划地点。四项修正的限定复评结果为 ship。最终图片见上表。

### 可验证的交互与范围

- [原有浏览器流程](../frontend/test/browser.mjs) 覆盖时间筛选、近况发布与撤回、申请审核、投票、行程提取和变更、提醒、改签、取消、跨夜时区、公开副本、住宿、助手失败重试、发布评论和个人提醒隔离。
- [手帐浏览器流程](../frontend/test/journal.mjs) 覆盖旧存储键和旧照片库、收藏与提醒，取消补发后计数不变、点位筛选与展开状态，地点和手机加号入口，空白禁存、文字、照片、混排、便签、图序、图注、放大、补记、迁移、撤销、草稿恢复、容量与图片写入失败重试、封面独立、跨账号直接链接、小组标记、公开副本、删除行程节点后按地点查找、多趟同时进行、9 张上限及跨时区日期。
- `typecheck`、`lint`、`test`（11 项）、`build`、`acceptance`、`journal` 和 `review` 均通过。Chrome 各视口没有页面级横向溢出、运行异常或控制台警告。窄屏使用 Chrome 触控视口，未实测真机键盘、原生拍照、iOS Safari、读屏和全站逐像素对比度。
- 主要变更在 `frontend/src` 下的 App、main、brand、各页面、公共组件和样式，以及 planning、store、repository、journal。SVG 和本地摄影在 `frontend/public`，见[摄影来源](photos.md)。[界面规范](design.md) 与[后续接口边界](api.md) 已同步。旧应用身份、v1 键和数据库继续使用。
- 演示手帐按用户保存在浏览器，保存后可见，关闭页签不会自动上传。组员隔离仅在本地应用中模拟，无法防止持有同一浏览器的人切换演示身份或读出本地存储。手帐照片单独使用 IndexedDB，纸条与图文按有序块保存。零散随记可归档，封面名独立，删除仅最近一条可在 15 秒内撤销。旧行程和公开照片使用原来的重置逻辑。
- 暂缓私人记录转公开笔记。当前没有完整的元数据清除、敏感地点脱敏和服务端授权流程。保留独立的公开发布入口。Spring Boot、MySQL、真实模型、云同步、预订和离线推送未接入。


## 交互细节复查

使用 UI UX Pro Max 的手势、键盘、图标规则和 Taste 的动效检查项，结合 Impeccable 的 polish 检查页面层次和状态。新增 `npm.cmd --prefix frontend run details`，使用独立 Chrome 会话模拟触控及鼠标。覆盖方向判定、原图到下一张的 CSS 过渡、临时页码、单图、全屏保留位置、键盘、减少动效、景区现场多图、手帐、空状态和搜索恢复。未实测实体手机。

| 专项截图 | 1440 | 1024 | 390 | 360 |
|---|---|---|---|---|
| 攻略 | [查看](ui/details/note-1440.png) | [查看](ui/details/note-1024.png) | [查看](ui/details/note-390.png) | [查看](ui/details/note-360.png) |
| 切换时的页码 | [查看](ui/details/switch-1440.png) | [查看](ui/details/switch-1024.png) | [查看](ui/details/switch-390.png) | [查看](ui/details/switch-360.png) |
| 暂无近况的首页 | [查看](ui/details/quiet-home-1440.png) | [查看](ui/details/quiet-home-1024.png) | [查看](ui/details/quiet-home-390.png) | [查看](ui/details/quiet-home-360.png) |
| 暂无近况的地点 | [查看](ui/details/quiet-place-1440.png) | [查看](ui/details/quiet-place-1024.png) | [查看](ui/details/quiet-place-390.png) | [查看](ui/details/quiet-place-360.png) |
| 个人页 | [查看](ui/details/profile-1440.png) | [查看](ui/details/profile-1024.png) | [查看](ui/details/profile-390.png) | [查看](ui/details/profile-360.png) |
| 空信箱 | [查看](ui/details/mail-1440.png) | [查看](ui/details/mail-1024.png) | [查看](ui/details/mail-390.png) | [查看](ui/details/mail-360.png) |
| 手帐看图 | [查看](ui/details/journal-gallery-1440.png) | [查看](ui/details/journal-gallery-1024.png) | [查看](ui/details/journal-gallery-390.png) | [查看](ui/details/journal-gallery-360.png) |