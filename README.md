# Vista 望野

望野把旅行发现、行程规划、景区近况、同行招募与手帐放进同一个旅行时间轴。通过地点串起一日的行程，可以预览路程、交通费用以及下一站是否赶得上。

**从西湖开始**　打开[我的旅行](http://127.0.0.1:5173/trips)，展开「试排行程 · 西湖一日」，创建行程后点地图右上角查看路线。可切换交通方式或预览全天方案。默认开放路网无需密钥，高德底图及同城地铁查询按需启用。详见[地图、计费与接入说明](docs/transport.md)。

[逐页审查](docs/vista-page-review.md) · [推荐和布局优化](docs/vista-review4.md) · [服务边界](docs/vista-review-services.md) · [图片来源](docs/photos.md)

公开仓库包含源代码、数据库迁移、启动脚本和测试。过往审查文档中的本机截图、对照网页和评审附件仅在开发工作区保留。依赖、工具缓存、本地数据库、账号与私有配置均不随仓库分发。

山海旅行手记 · 本科毕业设计。本地版使用 Spring Boot 3、MyBatis-Plus、Spring Security、JWT 和 MySQL 8。前端使用 Vue 3、Vite、TypeScript、Vue Router、Pinia 与自定义 CSS。项目在独立根目录初始化，未创建子仓库。产品原始要求见 [Vista-Codex-Start.md](Vista-Codex-Start.md)。

早期版本按 [UI 与手帐规范](Vista-Codex-UI-Journal.md) 改版。[诊断、参考和浏览器对照](docs/vista-ui-review.md) 包含 4 种视口下的旧版和新版截图。

**首次全站审查** 已在当前项目完成。先看[开发约定](AGENTS.md)、[逐页结论、实测证据和已知限制](docs/audit-01.md)。进入[我的旅行](http://127.0.0.1:5173/trips)，点击「创建西湖示例行程」及「计算道路路线」即可试排。未登录时仍可使用演示行程，登录后可测试跨账号讨论和个性化推荐。

## 从根目录启动

完整联调先按 [后端启动说明](docs/backend.md) 启动 Vista 独立数据库和 Spring Boot，再启动前端。当前仅支持本机开发使用。

建议 Node.js 22.13 或更新的 22.x 和 npm 10。PowerShell 下可用 npm.cmd。在仓库根目录执行以下命令。

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

本轮预览入口为 [发现页](http://127.0.0.1:5173/discover)。端口占用时以 Vite 输出为准。依赖已安装时直接使用第二条 npm 命令。手机可在浏览器设备模式预览。若需真机局域网预览，在可信网络下使用 `npm.cmd --prefix frontend run dev -- --host 0.0.0.0` 并访问 Vite 输出的 Network 地址。不同浏览器和来源的数据独立。

## 三分钟体验

从「我的」内容区下方进入手帐，最后一栏为[设置](http://127.0.0.1:5173/settings)。在账号管理中可注册和登录 Vista 账号，登录后可用两个浏览器会话验证真实的发布、评论、招募审核、组内投票和个人提醒。登录账号的行程、手帐、草稿、照片、屏蔽名单和站内消息由服务端保存。未登录时仍是本机演示，以下固定示例只在演示模式提供。

先看 [白沙手帐](http://127.0.0.1:5173/journals/baisha) 的两天记录。点照片放大，点纸条编辑，点「记一笔」只写一句话也可保存。手机底栏中央「发布」可选择私人记录或公开发布。我的手帐里还有零散随记和空白旅行。草稿在本机按演示账号保存。请勿输入真实敏感信息。

1. 打开右上角头像或手机底栏「我的」，在手帐下方打开「设置」→ [演示设置](http://127.0.0.1:5173/settings/demo)。选择「列车 08:59」，确认重置。此操作会重置公开内容、行程和提醒，私人手帐保留。手机先关闭车票详情。
2. 从时间轴第一站进入雾岚湖「此刻」。看观察时间与补发时间，点「查看替代行程」。此时早间游览已结束，助手会提示不可替换。回到行程，点「调整这一天」，对照 16:00 的方案。车次 VS103、10:30 发车、住宿与提醒仍保留。
3. 点顶部「+1 分钟」。09:00 收到一条站内提醒，点击消息回到车票。10:30 减去路程 45 分钟与预留 30 分钟，09:15 出门。编辑车次可试改到 11:00。关页无法保证及时送达。
4. 单独复现近况验收时可在设置选择「雾岚湖 09:40」。1 小时有两条，3 小时有三条，北岸两条。推进 25 小时后即使查看 24 小时也为空。

## 双角色申请审核

默认 A 林野已有「大鹏半岛，找人一起拍日落」招募。也可用 A 点「找搭子 → 发布招募」，把上限设为 2 并关联自己的行程。在「我的 → 设置 → 账号管理」切 B 游客小黎，筛选摄影后申请。切回 A，从消息或「我的招募」进入并同意。切回 B，点击通过通知进入小组，投票、发言或设置个人提醒。切到 C 远山后原小组详情不可读。角色切换只在同一浏览器中模拟。

## 验证与文档

```powershell
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
# 保留开发服务器，在另一个终端执行浏览器流程
npm.cmd --prefix frontend run acceptance
npm.cmd --prefix frontend run journal
npm.cmd --prefix frontend run details
npm.cmd --prefix frontend run refine
npm.cmd --prefix frontend run settings
npm.cmd --prefix frontend run review
# 以下各项需要后端和本地开发数据库
npm.cmd --prefix frontend run server-test
npm.cmd --prefix frontend run connected
npm.cmd --prefix frontend run security
npm.cmd --prefix frontend run library
npm.cmd --prefix frontend run messages
npm.cmd --prefix frontend run space
npm.cmd --prefix frontend run ops
npm.cmd --prefix frontend run journey
npm.cmd --prefix frontend run assistant
npm.cmd --prefix frontend run destination
npm.cmd --prefix frontend run book
npm.cmd --prefix frontend run quality
# 以下为联网抽查
npm.cmd --prefix frontend run providers
```

浏览器验收使用 Playwright Core 与本机 Chrome，默认程序位于 `C:/Program Files/Google/Chrome/Application/chrome.exe`。可用环境变量 CHROME_PATH 和 BASE_URL 覆盖。测试使用独立临时浏览器上下文。新版截图写入 docs/ui/after。历史截图保留在 docs/screens 和 docs/ui/before。

- [设计与本地数据边界](docs/design.md)
- [摄影来源及许可](docs/photos.md)
- [接口草案](docs/api.md)
- [验收与截图索引](docs/acceptance.md)

已启用 [业务接口](docs/backend.md)，[按需求逐项核对的进度表](docs/requirements.md) 记录当前边界，景点目录通过 Vite 代理加载。登录后由服务端执行个性化排序与多样性调整，未登录使用本地规则。[交付与预览](docs/delivery.md) 包含后台初始化、模型配置、地图天气来源和验证说明。使用 npm.cmd --prefix frontend run server-test 验证注册、跨会话同步及数据隔离。
## 第三方依赖与素材

图片来源见[署名清单](docs/photos.md)，Glasswork 许可见[项目内声明](frontend/src/vendor/glasswork/LICENSE)。仓库未分发 node_modules 或个人授权码。使用当前主题包前请核对包内许可与 [PrimeUI Community License](https://primeui.dev/licenses/community)，符合条件的个人与学生可免费申请。第三方地图与天气服务各有单独的使用条款。
