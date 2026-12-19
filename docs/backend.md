# Vista 本地服务与数据边界

## 第五轮 · 交通路线

[高德配置、GET 接口与费用算法](transport.md)。行程的 transfer.mode 增加打车与地铁，继续使用原有版本校验与 JSON 存储，无需新迁移。

## 第四轮 V17 · 推荐去重

[迁移脚本](../database/migrations/V17__discovery_seen.sql) 新增 discovery_seen。已登录客户端以 POST /api/v1/me/discovery/seen 批量发送 1 至 100 个作品 ID，服务端从当前登录身份取得账号，只记录有权限的有效作品，复合主键保证重试幂等。工作区只对当前用户标记 seen。已看作品在推荐中排到最后，由客户端在下一批排除。主动检索和分类浏览仍可打开。此表仅保留账号与作品的对应关系，与主动打开详情的历史记录分开，未设置自动到期。现场与行程接口沿用下文 V15、V16。

## 第三轮变更 V15 和 V16

[现场核验、邀请与共创接口](vista-review-services.md) · [界面验收](vista-page-review.md)。追加 trip_guest、vicinity 及西湖北线三个参考点后，目录共 53 个地点和 107 个点位。新的现场近况提交需要服务端签发的一次性 proof，以此取代早期无位置提交规则。评论与私人记录不受此限制。下文早期版本数量按对应迁移时点保留。

## Windows 启动

在项目根目录打开三个 PowerShell 终端，依次运行。已经运行的服务无需重复启动。用 Ctrl+C 停止对应终端。

```powershell
.\database\start-local.ps1
```

```powershell
.\backend\start-local.ps1 -Build
```

```powershell
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

使用 MySQL 8、JDK 17 以上和 Maven 3.9。当前环境已在 .tools 下安装 Maven 3.9.11，其他机器可在 PATH 中提供 mvn.cmd。前端首次安装运行 npm.cmd --prefix frontend ci。MySQL 安装位置不同时向第一个脚本传入 -MySqlBin，指向含 mysqld.exe 的 bin 目录。

第一个脚本以 --no-defaults 启动独立实例，监听 127.0.0.1 的 3307 端口，不读取原有 MySQL 服务配置。首次启动生成随机凭据和签名密钥，数据目录、凭据、初始化 SQL 均在 .tools/vista-local 下。**该目录含数据库和秘密，勿提交、分享或当缓存清理。** 应用用户只授予 vista 库的读写和迁移所需权限。本机开发环境与生产环境需分离。

第二个脚本执行 Maven 构建，并以 local 配置启动 http://127.0.0.1:8080 。后续未改后端时可省略 -Build。数据库结构和示例景点来自 database/migrations，Flyway 记录版本。要增加结构请追加迁移，保留已经执行过的文件。其他环境可以使用 VISTA_DB_URL、VISTA_DB_USER、VISTA_DB_PASSWORD、VISTA_JWT_KEY（至少 32 字节随机数的 Base64 编码）和 VISTA_PORT，不启用 local 配置。只连接本项目专用空库。

第三个终端启动 http://127.0.0.1:5173 ，Vite 代理 /api/v1 到 8080。后端不可用时仍可浏览本机演示。要验证实际连接，请访问 [/api/v1/places](http://127.0.0.1:5173/api/v1/places) 并查看景点和点位。

## 账号及目录

| 请求 | 用途 |
| --- | --- |
| POST /api/v1/auth/register | username 和 password，注册成功返回 201、token 和 data。用户名限 3–32 个英文字母、数字或下划线，按小写存储。重复返回 409 |
| POST /api/v1/auth/login | 同一对字段，错误凭据返回 401。密码使用 BCrypt 保存，最少 8 个字符且最多 72 字节 |
| GET /api/v1/me | 读取当前登录账号、资料、喜欢与隐藏主题 |
| PUT /api/v1/me | 修改当前账号的 name、avatar 和 bio |
| PUT /api/v1/me/preferences | 以 interests、hiddenTopics 两个互斥数组整体替换当前账号的主题偏好。事务内写入，主题来自站内固定主题表 |
| GET /api/v1/places | 公开读取景点和下属点位。前端启动时加载，演示数据作离线备用 |

me 接口从 Authorization 的 Bearer JWT 读取身份。签名和有效期由 Spring Security 校验。令牌在当前标签页的 sessionStorage 中，2 小时过期。活跃页面每 45 分钟尝试续签，同一会话最长 7 天。退出会吊销当前会话，断网时只清除浏览器令牌。新增会话校验后，升级前签发的令牌需要重新登录。仅本地开发使用，尚未配置公网 TLS 或完整的反滥用防护。

## 业务接口

以下路径以 `/api/v1/me` 开头，全部需要 Bearer JWT。客户端只发送当前操作需要的业务数据，服务端用令牌识别操作者。写入成功后重新请求工作区。常见响应为 400 数据不合规，401 未登录，403 无权操作，404 资源不可见，409 重复或版本冲突。

| 方法与相对路径 | 行为 |
|---|---|
| GET /workspace | 获取公开资料、作品与评论、24 小时内的近况、可见招募、授权行程、个人消息。未返回手帐、草稿和照片二进制。组外仅给名额计数，申请记录限发起人或申请本人 |
| POST /media?personal=true 或 false | multipart 表单字段 file。前端将 JPG、PNG、WebP 处理为长边最多 2560 像素的 JPEG，后端限制 10 MB、单边最多 4096，解码后重新编码。201 返回 ref。私有资源和公开副本分开保存 |
| GET /media/{id} | 返回 JPEG。作者可读，其他人仅能读仍有有效公开作品引用的非私人图片，否则 404 |
| POST /posts | kind 为笔记、行程或手帐。title、body、theme、tags、place、images，行程另带 stages，手帐另带 excerpts。只接受作者自己的公开图片或站内景点示意图 |
| POST /observations | place、spot、observedAt、fields、text、images，可带 responding。校验点位、过去 24 小时、最多三图、160 字。关联原文的变化反馈与新记录同事务 |
| DELETE /publications/{id} | 作者撤回，保留原文及审核记录，解除对其他账号的图片可见性 |
| POST /posts/{id}/comments | id、text、可选 reply 目标用户。回复必须指向同一作品的评论作者，同时写入收件箱 |
| PUT /publications/{id}/{kind}?active=true 或 false | likes、favorites 作用于作品，helpful、changed、reports 作用于其他用户的近况。每人每种动作至多一条。举报与收藏仅本人可查 |
| PUT /following/{id}?active=true 或 false | 关注或取消关注 |
| POST /teams | 目的地、起止日期、容量、预算等见 Recruitment。可关联自己的行程 |
| POST /teams/{id}/{action} | apply、leave、pause、resume、close 传空对象。withdraw、approve、reject 传 application 申请 ID。option、vote 传 place，chat 传 text。按招募行串行审核，支持改投。结束招募会拒绝待审申请，保留已成立的小组 |
| PUT /trips/{id}?version=N | 按 Trip 结构整体保存行程和本人的规则。创建传 0，编辑传原版本，返回后重读版本。货币使用分等最小单位，起止时间使用毫秒和时区。共享视图按时间、地点开关重新构造 |
| PUT /trips/{id}/reminders/{item}?version=N | 组员仅能替换共享时间节点上的个人 reminders。与行程版本一起校验。取消、改期、失去成员权限会调整待触发任务 |
| PUT /read | ids 为当前用户要标记已读的消息 ID 列表 |
| GET /documents | 返回当前账号独立的 journal、drafts、settings，每项含 revision 和 data。不存在的项省略 |
| PUT /documents/{kind}?revision=N | 提交单个文档的 data。初次为 0，后续传上次 revision，冲突返回 409。journal 包含封面、内容块、草稿与 15 秒内可撤销的删除记录。退出小组后失效关联按零散随记读取 |

当前使用 MySQL 表保存关联、任务和图片，作品正文、单趟行程和账号私有文档使用 JSON。具体结构见 database/migrations/V3__travel.sql 和 frontend/src/model.ts、journal.ts。接口调用与失败分支见 frontend/test/connected.mjs。服务端约每 3 秒检查到期提醒并事务写入站内信，工作区处于前台时约每 8 秒轮询，焦点恢复时刷新。个人文档在登录或重载时读取，跨窗口冲突不会静默覆盖。用户要更新另一窗口的手帐，需先保留当前未保存的输入再刷新。

## 补充接口 V4–V6

以下路径使用 /api/v1 前缀。开发数据库只保存恢复码摘要，生成新码、修改和重置密码后旧码失效。没有预先保存恢复码时，不能靠用户名重置。用户名在注销后保留占位，已发评论与群聊以「已注销」显示。注销有其他成员的小组发起人需要先处理成员关系。

| 路径 | 说明 |
|---|---|
| GET /me/security，DELETE /me/sessions/{id} | 登录与验证记录。id 可传 current、others 或本人会话 ID |
| POST /me/renew，/me/password，/me/recovery，/me/close | 续签、改密、生成一次性恢复码、注销。后三项要校验当前密码 |
| POST /auth/recover | username、code、password，成功后吊销原会话 |
| GET /explore，/explore/media/{id} | 无需登录。仅列出明确向游客公开的作品、署名和配图，不提供评论或个人文档 |
| PUT /me/posts/{id}/visibility | audience 可取 community、public、followers、personal，默认 community |
| POST /me/posts/{id}/report | reason 为举报原因。每用户每作品保留一份 |
| GET /me/library，POST /me/folders，DELETE /me/folders/{id} | 本人历史和收藏夹，创建或删除收藏夹 |
| PUT /me/folders/{id}/{post}?active=true 或 false | 加入或移出分组。取消收藏会同时移出所有分组 |
| POST /me/history，DELETE /me/history/{kind} | 搜索、作品和地点历史，kind 取 search、post、place |
| GET /me/conversations，GET 或 POST /me/conversations/{peer} | 私信列表、分页读取或发送。before 为上一页最小序号。读取限双方 |
| PUT /me/conversations/{peer}/read | last 为已读到的序号，同时更新信箱 |
| WebSocket /live | 首条消息传当前 JWT，服务端只返回 ready 或 refresh。业务查询和写入走鉴权 HTTP，断线后自动重连 |

## 验收

进入「我的 → 设置 → 账号管理」，创建账号并修改个人资料和兴趣偏好。换一个浏览器会话登录同一账号可读取相同资料和偏好。点击作品标签即在搜索中查看相关作品，隐藏偏好仅作用于发现页。演示角色和服务端账号在不同的本地数据空间中运行。旧版本的浏览器记录未删除，也不会自动上传或合并到新账号。新账号没有预置行程、手帐或样例社区。

运行 npm.cmd --prefix frontend run server-test 可执行跨会话验收。测试会在本项目开发库中注册随机 visitor_ 前缀的测试账号并保留记录。前端其他回归见 README。截图存放在 docs/ui/connected。

运行 npm.cmd --prefix frontend run connected 验证三账号互动、图片权限、最后一个名额、行程冲突、手帐和关页提醒。仅在开发库执行，脚本会保留随机测试账号、图片、行程与消息等，正常结束会撤回公开作品、近况并结束测试招募。验收范围与尚未接通的功能见 [需求进度表](requirements.md)。

## 后续接口增量 V7 至 V12

以下相对路径从 /api/v1 开始。除主动签发的日历订阅和已明确公开的接口外，均通过当前会话鉴权。金额按最小单位传输，时间戳使用毫秒，服务端自然日和日配额使用亚洲上海时区。

| 接口 | 边界 |
|---|---|
| GET /me/space/{team}，POST /me/space/{team}/{action} | 组内角色、清单、公告、收藏、协作记录、关联行程、邀请、评价申诉、共同手帐、AA 分摊与确认。行程及记录更新验证版本 |
| GET /me/ops?q=，POST /me/ops/{action} | 操作台按数据库角色校验，管理员可查账号和日志、设角色、暂停登录及调整模型额度。操作原因写入日志。审核员仅能处理内容、申诉、公告和景点 |
| GET /me/bulletins，GET /me/cases，POST /me/cases/{id} | 未过期公告、本人下架记录和一次申诉。处理结果进站内消息 |
| GET /me/destinations，GET /me/destinations/{place}，PUT /me/destinations/{place}/{kind} | 私有标记和站内评分。kind 支持 wanted、visited、tracked、following、rate。限时订阅使用 starts、ends |
| GET 或 DELETE /me/media/unused | 用户主动检查或清理超过 48 小时、未被文档、发布、小组或实拍评价引用的本人照片 |
| PUT /me/trips/{id}/mark，POST /me/trips/{id}/proposal | item 为空是个人归档，否则为打卡。方案仅允许所有者替换未锁定、未结束且无冲突的计划中景点。apply 必须显式为 true 才写入 |
| POST /me/trips/{id}/calendar?alarms=false，DELETE /me/trips/{id}/calendar | 仅本人签发或撤销。90 天有效，数据库仅存摘要，重置立即废止旧地址。订阅 GET /calendar/{token}.ics 限必要字段，勿把地址放进日志或截图 |
| GET /me/assistant，GET、POST 或 DELETE /me/assistant/{thread} | 本人会话列表、历史、SSE 问答与删除。按轮次校验版本。每轮明确选择模型并确认，外部只附最近 4 轮模型问答和选中地点的公开资料。组内与预算模式禁用外发 |
| POST /me/assistant/plan | 仅在配置模型且用户同意后启用。服务端检查日期范围、每天站数和顺序、必去地点、目录 ID、时间、CNY 和未知价格占位。无行程写入权限，前端预览确认后另行保存 |

本地后台授权、第三方配置、验收边界见 [交付记录](delivery.md)。

## V13、V14 · 评论、推荐、目的地和路线

本机已配置 FFmpeg，重装时在启动 Java 前运行以下命令，或设置 VISTA_FFMPEG 指向具备 libx264 与 AAC 支持的本地 ffmpeg 可执行文件。不随源代码包分发该二进制文件。未配置时视频发送返回 503，其他功能可用。

```powershell
python -m pip install --target .tools/video imageio-ffmpeg==0.6.0
```

所有新增路径使用 /api/v1/me 前缀。

| 请求 | 约定 |
|---|---|
| POST /discussion/{type}/{target} | type 取 post、place 或 moment。multipart 的 body 分段使用 application/json，含 UUID id、text 和可选的 parent 评论 ID、mention 账号 ID。file 可选，最多一份 10 MiB 的 JPEG、MP4 或 WebM，图片发出前归一化。文字最多 1000 字符，允许仅发媒体。parent 需要在同一主题且可见，回复对象由服务端解析。老版 /posts/{id}/comments 也保留 |
| GET /workspace | discussions 按景点 ID 分组，posts 和 observations 在各自 comments 返回。返回 parent、reply、mention、medium、at、reported 等字段。评论视频和图片由客户端按需读取，不随工作区下发 |
| GET /comments/{id}/media | 重新校验原作、屏蔽、过期和移除状态。禁用 HTTP 缓存。审核人员使用 review=true 只能检查待审核的举报附件 |
| POST /comments/{id}/report，DELETE /comments/{id} | 提交举报、删除本人评论或由审核人员复核举报。审核保留使用 keep=true。删除释放二进制数据，子回复可独立保留。审核结果写入 operation_log |
| GET /ops | comments 含待处理评论。站长和审核员可在评论举报页处理 |
| GET /workspace，PUT /documents/settings | 作品 position 从 1 开始，reason 给出推荐理由，未获推荐的作品不带排名。设置保留 noPersonal 和 skipped，后者上限 500 条。继续沿用文档 revision 检查和原有兴趣偏好接口 |
| PUT /trips/{id}?version=… | 每站可选 stayMinutes，进站段 transfer 含 from、start、finish、mode、可选 minutes、buffer、alternative。from 是上一项 ID，start、finish 是地点 ID。原关联变化时旧段失效。服务端检查范围，不在共享副本中输出线路偏好 |
| GET /api/v1/places | 公开目录新增区域与部分拼音、别名。经 V14 共 52 个地点和 104 个点位，49 个地点带参考坐标。目录来自本地库，不调用外部 POI 搜索 |

浏览器只在用户点击后请求道路、底图和天气。路网向 routing.openstreetmap.de 发送两端参考坐标、交通模式，底图向 tile.openstreetmap.org 请求视野内瓦片，天气按坐标查询 api.open-meteo.com。路线形状和预报不写入公开作品。说明及限制见[本轮记录](audit-01.md)。
